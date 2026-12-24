/**
 * build-who.ts: at each income, who is there? Bakes src/data/who.json.
 *
 *   bun run scripts/build-who.ts
 *
 * Reads only what build-data.ts already committed: every country's curve
 * (public/data/countries), its price level, and its population (where.json).
 * For each narrow band of US$ a day it counts how many people each country has
 * in the band. No new source, no new number, just the same mixture un-mixed.
 */
import { readFileSync, writeFileSync } from "node:fs";
import type { CountryData } from "../src/lib/types";

const MIN = 0.05, MAX = 8000, BINS = 180;
const index = JSON.parse(readFileSync("src/data/countries.index.json", "utf8")) as { iso: string; iso2: string; name: string }[];
const where = JSON.parse(readFileSync("src/data/where.json", "utf8")) as { iso2: string; pop: number }[];
const popOf = new Map(where.map((w) => [w.iso2, w.pop]));

const countries: { iso: string; iso2: string; name: string; pop: number; c: CountryData; pl: number }[] = [];
for (const e of index) {
  const c = JSON.parse(readFileSync(`public/data/countries/${e.iso}.json`, "utf8")) as CountryData;
  const pop = popOf.get(e.iso2);
  if (!pop || c.priceLevel == null) continue; // same rule as the world curve: no rate, not in the mixture
  countries.push({ ...e, pop, c, pl: c.priceLevel });
}
countries.sort((a, b) => b.pop - a.pop);

/** Fraction of a country below `x` (its own 2021-PPP dollars). Same shape as build-data's. */
function distAt(c: CountryData, x: number): number {
  const d = c.dist, t = c.tail;
  if (x >= t.xmin) return 1 - (1 - t.fromF) * Math.pow(t.xmin / x, t.alpha);
  if (x <= d[0]) return 0.01 * Math.max(0, x / d[0]);
  let lo = 0, hi = d.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (d[m] < x) lo = m; else hi = m; }
  return (lo + 1 + (x - d[lo]) / (d[hi] - d[lo])) / 100;
}

const edge = (k: number) => MIN * Math.pow(MAX / MIN, k / BINS);
const shares: number[][] = [];
for (let k = 0; k < BINS; k++) {
  const a = edge(k), b = edge(k + 1);
  const n = countries.map((e, i) => [i, e.pop * Math.max(0, distAt(e.c, b / e.pl) - distAt(e.c, a / e.pl))] as [number, number]);
  const sum = n.reduce((s, v) => s + v[1], 0) || 1;
  const row = n.map(([i, v]) => [i, Math.round((v / sum) * 1e4)] as [number, number]).filter((v) => v[1] >= 5).sort((p, q) => q[1] - p[1]);
  shares.push(row.flat());
}
const out = { min: MIN, max: MAX, bins: BINS, countries: countries.map(({ iso, iso2, name, pop }) => ({ iso, iso2, name, pop })), shares };
writeFileSync("src/data/who.json", JSON.stringify(out));
console.log(`who.json: ${countries.length} countries × ${BINS} bands, ${(JSON.stringify(out).length / 1024).toFixed(0)} KB`);
