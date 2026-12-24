import { expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import world from "../src/data/world.json";
import whereData from "../src/data/where.json";
import perspData from "../src/data/perspectives.json";
import whoData from "../src/data/who.json";
import index from "../src/data/countries.index.json";
import type { CountryData, WorldData } from "../src/lib/types";
import { fracBelow, incomeAtF } from "../src/lib/tower";
import { CURRENCY_FIXES, MEDIAN_CEILING, ODD_PRICE_LEVELS, PRICE_LEVEL_BAND, distAt, implausible } from "../scripts/build-data";

// ADR-0006. Seven countries once sat on the market-rate curve at prices off by up to
// 10,000x, and nothing here noticed. These read the committed data, not the code.
const W = world as unknown as WorldData;
type Where = { name: string; iso2: string; pop: number; a: number[]; xmin: number; alpha: number; pl: number | null };
const where = whereData as Where[];
const DIR = "public/data/countries/";
const files = readdirSync(DIR).map((f) => JSON.parse(readFileSync(DIR + f, "utf8")) as CountryData);
const file = (iso: string) => files.find((c) => c.iso === iso)!;
const [LO, HI] = PRICE_LEVEL_BAND;

test("no country's price level is outside the band without a written reason", () => {
  const odd = files.filter((c) => c.priceLevel != null && (c.priceLevel < LO || c.priceLevel > HI)).map((c) => c.iso);
  // both ways: a new odd one has to be explained, and an old excuse has to go when it's no longer needed
  expect(odd.sort()).toEqual(Object.keys(ODD_PRICE_LEVELS).sort());
  for (const why of Object.values(ODD_PRICE_LEVELS)) expect(why.length).toBeGreaterThan(60);
  // Kosovo is in the curve but has no file of its own
  const kosovo = where.find((w) => w.iso2 === "XK")!;
  expect(kosovo.pl!).toBeGreaterThan(LO);
  expect(kosovo.pl!).toBeLessThan(HI);
});

test("nobody's typical person makes $200 a day, or less than ten cents", () => {
  for (const w of where) {
    if (w.pl == null) continue;
    const median = w.a[0] * w.pl;
    if (median > MEDIAN_CEILING || median < 0.1) throw new Error(`${w.name}: a median of $${median.toPrecision(3)} a day`);
  }
});

test("the check refuses the prices we shipped", () => {
  const shipped: [string, number][] = [["VEN", 8536], ["BLR", 2916], ["SLE", 279.5], ["HRV", 4.846], ["MRT", 3.817], ["ZWE", 0.0004037], ["IRN", 2.372]];
  expect(shipped.map((s) => s[0]).sort()).toEqual(Object.keys(CURRENCY_FIXES).sort());
  for (const [iso, pl] of shipped) expect(implausible(iso, pl, file(iso).dist[49])).toContain(iso);
});

test("the fixed PPPs are the World Bank's own, in the money each country uses now", () => {
  // WDI PA.NUS.PRVT.PP, 2021, read 2026-12-24. PIP and WDI round and revise a little differently.
  const WDI = { BLR: 0.739586, SLE: 3.170732, MRT: 12.115998, HRV: 0.480586 };
  for (const [iso, ppp] of Object.entries(WDI)) expect(Math.abs(file(iso).ppp2021 / ppp - 1)).toBeLessThan(0.005);
  // Zimbabwe in US dollars: WDI's PPP over WDI's dollar rate, PA.NUS.ATLS
  expect(file("ZWE").ppp2021).toBeCloseTo(0.0289888 / 0.044997, 3);
  expect(file("ZWE").currency).toBe("USD");
});

test("price level is ppp × cpi ÷ fx in every country file", () => {
  for (const c of files) {
    if (c.priceLevel == null) continue;
    const pl = (c.ppp2021 * c.cpiRatio!) / c.fx!;
    if (Math.abs(pl / c.priceLevel - 1) > 0.002) throw new Error(`${c.iso}: ${pl} against ${c.priceLevel}`);
  }
});

test("a country with no honest price is left out everywhere, not only on the curve", () => {
  const ven = file("VEN");
  expect([ven.priceLevel, ven.fx, ven.fxYear, ven.cpiRatio]).toEqual([null, null, null, null]);
  const unpriced = files.filter((c) => c.priceLevel == null).map((c) => c.iso);
  for (const iso of unpriced) {
    expect(index.some((c) => c.iso === iso)).toBe(false);
    expect(whoData.countries.some((c) => c.iso === iso)).toBe(false);
  }
  expect(index.length).toBe(files.length - unpriced.length);
});

test("the files that carry a price level agree", () => {
  const persp = new Map(perspData.map((p) => [p.name, p]));
  for (const c of files) {
    const w = where.find((x) => x.iso2 === c.iso2)!, p = persp.get(c.name)!;
    for (const got of [w.pl, p.pl]) {
      if (c.priceLevel == null || got == null) expect(got).toBe(c.priceLevel);
      else if (Math.abs(got / c.priceLevel - 1) > 0.006) throw new Error(`${c.iso}: ${got} against ${c.priceLevel}`);
    }
  }
});

test("the market-rate curve is the sum of the countries it is made of", () => {
  const parts = where.filter((w) => w.pl != null).map((w) => {
    const c = files.find((x) => x.iso2 === w.iso2);
    const supW = c ? c.dist.slice(0, 90) : w.a.slice(0, 3), supF = c ? supW.map((_, i) => (i + 1) / 100) : [0.5, 0.75, 0.9];
    return { pop: w.pop, pl: c?.priceLevel ?? w.pl!, dist: { supW, supF, xmin: c ? c.tail.xmin : w.xmin, alpha: c ? c.tail.alpha : w.alpha } };
  });
  const all = parts.reduce((s, p) => s + p.pop, 0), p99 = incomeAtF(W.cdfNom, 0.99);
  for (const [x, f] of W.cdfNom) {
    if (x >= p99) break; // WID's shape from here up
    const F = parts.reduce((s, p) => s + p.pop * distAt(p.dist, x / p.pl), 0) / all;
    // Below $10 the Philippines, Haiti and St. Lucia are on the curve with two surveys
    // mixed (ADR-0006, "Found and left alone"), which their own files don't show.
    if (Math.abs(F - f) > (x >= 10 ? 1e-4 : 2.5e-3)) throw new Error(`$${x} a day: the countries say ${F}, the curve says ${f}`);
  }
});

test("where the ranks people see have landed", () => {
  const top = (usdPerDay: number) => (1 - fracBelow(W.cdfNom, usdPerDay)) * 100;
  expect(top((50_000 * 12) / 365 / file("IND").fx!)).toBeCloseTo(16.8, 1);
  expect(top(72_000 / 365)).toBeCloseTo(0.8, 1);
  expect(Math.round(incomeAtF(W.cdfNom, 0.99))).toBe(174);
});
