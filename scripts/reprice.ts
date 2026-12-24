/**
 * reprice.ts: applies CURRENCY_FIXES to the committed data without downloading
 * anything, so no other country moves to a newer vintage (ADR-0006).
 *
 *   bun run scripts/reprice.ts && bun run scripts/build-who.ts
 *
 * Starts from the data as it stood before the fix, read out of git, so running it
 * twice changes nothing. The world curve is a sum over countries, so it takes the
 * wrongly priced ones out of the committed curve and puts them back at the right
 * price. Everyone else keeps exactly the contribution they had. `bun run data`
 * applies the same table to fresh downloads and makes this file unnecessary. It also
 * adds the points under the median that where.json didn't have.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import type { CountryData, CountryIndexEntry, WorldData } from "../src/lib/types";
import { CURRENCY_FIXES, LOWER, distAt, implausible, round, spliceWidTail, type Dist } from "./build-data";

const BEFORE = "af0123e"; // the last commit with the old prices
const NXMIN = 0.05, NXMAX = 8000; // build-data's grid for the market-rate curve

type Where = { name: string; iso2: string; pop: number; a: number[]; b?: number[]; xmin: number; alpha: number; pl: number | null };
type Persp = { name: string; median: number; pop: number; pl: number | null };
const before = <T>(path: string): T => JSON.parse(execFileSync("git", ["show", `${BEFORE}:${path}`], { encoding: "utf8" })) as T;
const save = (path: string, v: unknown) => writeFileSync(path, JSON.stringify(v));

const world = before<WorldData>("src/data/world.json");
const where = before<Where[]>("src/data/where.json");
const persp = before<Persp[]>("src/data/perspectives.json");
let index = before<CountryIndexEntry[]>("src/data/countries.index.json");
const usCpi = world.usCpiRatio!;

const distOf = (c: CountryData): Dist => ({
  supW: c.dist.slice(0, 90), supF: c.dist.slice(0, 90).map((_, i) => (i + 1) / 100), xmin: c.tail.xmin, alpha: c.tail.alpha,
});

const moved: { dist: Dist; pop: number; from: number; to: number | null }[] = [];
for (const [iso, fix] of Object.entries(CURRENCY_FIXES)) {
  const path = `public/data/countries/${iso}.json`;
  const c = before<CountryData>(path), from = c.priceLevel!;
  if (fix.unpriced) c.priceLevel = c.fx = c.fxYear = c.cpiRatio = null;
  else if (fix.usd) {
    c.currency = "USD";
    c.fx = 1;
    c.fxYear = before<CountryData>("public/data/countries/USA.json").fxYear;
    c.cpiRatio = usCpi;
    c.priceLevel = round(c.ppp2021 * usCpi, 4);
  } else {
    const fx = fix.rate?.[1] ?? c.fx!;
    if (fix.rate && fix.rate[0] !== c.fxYear) throw new Error(`${iso}: the rate is for ${fix.rate[0]}, the data for ${c.fxYear}`);
    c.ppp2021 = round(c.ppp2021 / (fix.per ?? 1), 6);
    c.priceLevel = round((from / (fix.per ?? 1)) * (c.fx! / fx), 4);
    c.fx = round(fx, 4);
  }
  const wrong = implausible(iso, c.priceLevel, c.dist[49]);
  if (wrong) throw new Error(wrong);
  save(path, c);

  const w = where.find((x) => x.iso2 === c.iso2)!, p = persp.find((x) => x.name === c.name)!;
  w.pl = p.pl = c.priceLevel == null ? null : round(c.priceLevel, 3);
  if (c.priceLevel == null) index = index.filter((x) => x.iso !== iso);
  else index.find((x) => x.iso === iso)!.currency = c.currency;
  moved.push({ dist: distOf(c), pop: w.pop, from, to: c.priceLevel });
  console.log(`${iso}  price level ${from} -> ${c.priceLevel}  median $${round(c.dist[49] * from, 3)} -> ${c.priceLevel == null ? "not priced" : "$" + round(c.dist[49] * c.priceLevel, 3)} a day`);
}

const popBefore = before<Where[]>("src/data/where.json").reduce((s, w) => s + (w.pl == null ? 0 : w.pop), 0);
const popAfter = where.reduce((s, w) => s + (w.pl == null ? 0 : w.pop), 0);
const n = world.cdfNom.length;
const mix = world.cdfNom.map(([x, f], k): [number, number] => {
  const X = NXMIN * Math.pow(NXMAX / NXMIN, k / (n - 1)); // the grid point before it was rounded
  let people = f * popBefore;
  for (const m of moved) {
    people -= m.pop * distAt(m.dist, X / m.from);
    if (m.to != null) people += m.pop * distAt(m.dist, X / m.to);
  }
  return [x, round(Math.min(people / popAfter, 1), 6)];
});
// Above the old p99 the committed curve is WID's shape, not the mixture. That part is
// replaced again here, and only holds if the new p99 is lower than the old one.
const p99 = (cdf: [number, number][]) => cdf.find((p) => p[1] >= 0.99)![0];
if (p99(mix) >= p99(world.cdfNom)) throw new Error("the new top 1% starts above the old one, so the old mixture there is gone");
world.cdfNom = spliceWidTail(mix);

// the points under the median, which the old file didn't have: straight out of each country's own percentiles
for (const { iso, iso2 } of before<CountryIndexEntry[]>("src/data/countries.index.json")) {
  const w = where.find((x) => x.iso2 === iso2), c = JSON.parse(readFileSync(`public/data/countries/${iso}.json`, "utf8")) as CountryData;
  if (w) w.b = LOWER.map((f) => round(c.dist[Math.round(f * 100) - 1], 3));
}

save("src/data/world.json", world);
save("src/data/where.json", where);
save("src/data/perspectives.json", persp);
save("src/data/countries.index.json", index);
console.log(`top 1% starts at $${p99(world.cdfNom)} a day · ${index.length} countries to pick · ${(popAfter / 1e9).toFixed(3)}B priced`);
