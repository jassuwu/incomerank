import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import world from "../src/data/world.json";
import index from "../src/data/countries.index.json";
import where from "../src/data/where.json";
import who from "../src/data/who.json";
import { below, type Cdf } from "../src/lib/crowd";
import { localTopPercent } from "../src/lib/percentile";
import { computeReveal } from "../src/lib/rank-copy";
import { whereYoudRank } from "../src/lib/where";
import type { CountryData, WorldData } from "../src/lib/types";

const W = world as unknown as WorldData, load = (iso: string) => JSON.parse(readFileSync(`public/data/countries/${iso}.json`, "utf8")) as CountryData;
const popOf = new Map((where as { iso2: string; pop: number }[]).map((w) => [w.iso2, w.pop])), usa = load("USA");
/** as many dollars a year as this many a day */
const rows = (daily: number) => whereYoudRank(usa, daily * 365 * usa.fx!, "nominal").rows;

describe("the same money, somewhere else", () => {
  test("nobody is over more people in one country than in all of them", () => {
    for (const d of [0.01, 0.03, 0.06, 0.12, 0.3, 0.6, 1, 2, 4, 9, 20, 60]) {
      const all = W.worldPopulation * below(W.cdfNom as Cdf, d);
      for (const r of rows(d)) if (r.iso2 !== "US") expect({ d, in: r.name, more: (popOf.get(r.iso2)! * (1 - r.top / 100)) / Math.max(all, 2e6) > 1.02 }).toEqual({ d, in: r.name, more: false });
    }
  });
  test("it says what the country's own survey says, all the way down", () => {
    const iso = new Map((index as { iso: string; iso2: string }[]).map((c) => [c.iso2, c.iso]));
    for (const d of [0.06, 0.3, 0.7, 1.1, 2, 5, 15]) for (const r of rows(d)) {
      if (r.iso2 === "US") continue; const c = load(iso.get(r.iso2)!), there = d / c.priceLevel!;
      if (there >= c.tail.xmin) continue; const theirs = there <= c.dist[0] ? 100 - there / c.dist[0] : localTopPercent(c, there);
      expect(Math.abs(r.top - theirs)).toBeLessThan(2.6);
    }
  });
  test("more money is never a worse place", () => {
    let was = rows(0.02); for (let d = 0.02; d < 400; d *= 1.25) { const now = rows(d); for (const r of now) expect(r.top).toBeLessThanOrEqual(was.find((q) => q.iso2 === r.iso2)!.top + 1e-9); was = now; }
  });
  test("the countries on the way up are the ones in the comparison", () => { for (const c of (who as { countries: { iso2: string }[] }).countries) expect(popOf.has(c.iso2)).toBe(true); });
});

test("past the last step of the survey, the page doesn't make one up", () => {
  const ind = load("IND"), r = computeReveal(W, ind, 50_000, "nominal"); expect(r.localTop).toBeLessThan(1); expect(r.globalTop).toBeGreaterThan(15);
});
