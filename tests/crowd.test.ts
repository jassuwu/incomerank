import { expect, test } from "bun:test";
import world from "../src/data/world.json";
import whoData from "../src/data/who.json";
import type { WorldData } from "../src/lib/types";
import { fracBelow } from "../src/lib/tower";
import { PEOPLE_PER_FIGURE, below, countryOf, figureCount, figureIncomes, figuresAround, incomeAt, lastFigureIncome, whoIsAt, type WhoData } from "../src/lib/crowd";

const W = world as unknown as WorldData;
const WHO = whoData as unknown as WhoData;

test("every figure is ten thousand people, and together they are everyone", () => {
  expect(Math.abs(figureCount(W) * PEOPLE_PER_FIGURE - W.worldPopulation)).toBeLessThan(PEOPLE_PER_FIGURE);
});

test("inside the table, below() is the curve the rank is read from", () => {
  for (const x of [0.1, 1, 3.8, 19.6, 197, 1000, 7000]) expect(below(W.cdfNom, x)).toBeCloseTo(fracBelow(W.cdfNom, x), 9);
});

test("incomeAt and below undo each other, past the end of the table too", () => {
  for (const x of [0.06, 0.5, 3.8, 20, 200, 2000, 7999, 20_000, 500_000]) {
    const back = incomeAt(W.cdfNom, below(W.cdfNom, x));
    // the table rounds to six decimals, so the thin end is only that sharp
    expect(Math.abs(back / x - 1)).toBeLessThan(x > 1000 ? 0.02 : 0.005);
  }
});

test("the figures stand where the data says, at every height", () => {
  const f = figureIncomes(W);
  expect(f.length).toBe(figureCount(W));
  for (let i = 1; i < f.length; i++) if (f[i] < f[i - 1]) throw new Error(`figure ${i} is out of order`);
  for (const x of [1, 3.8, 10, 50, 200, 1000]) {
    let n = 0;
    while (n < f.length && f[n] < x) n++;
    expect(Math.abs(n - figuresAround(W, x).below)).toBeLessThan(2);
  }
});

test("past about $34,000 a day there aren't ten thousand people left", () => {
  const x = lastFigureIncome(W);
  expect(x).toBeGreaterThan(30_000);
  expect(x).toBeLessThan(40_000);
});

test("who is at an income adds up, and drawing figures gives the same answer", () => {
  for (const x of [1.5, 6, 30, 200]) {
    const all = whoIsAt(WHO, x, 200);
    expect(all.reduce((a, c) => a + c.share, 0)).toBeCloseTo(1, 6);
    const n = 20_000, seen = new Map<string, number>();
    for (let i = 0; i < n; i++) { const k = WHO.countries[countryOf(WHO, i, x)].iso2; seen.set(k, (seen.get(k) ?? 0) + 1); }
    for (const c of all.slice(0, 5)) expect(Math.abs((seen.get(c.iso2) ?? 0) / n - c.share)).toBeLessThan(0.01);
  }
});
