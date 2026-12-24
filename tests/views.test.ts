import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import world from "../src/data/world.json";
import { incomeAt, type Cdf } from "../src/lib/crowd";
import { downFrom, HEIGHTS, VIEWS, viewSrc } from "../src/lib/views";

describe("the pictures that stand in for the evening", () => {
  test("the nearest height, by how many times over", () => {
    expect(downFrom(19.6)).toBe("down-16");
    expect(downFrom(23)).toBe("down-32");
    expect(downFrom(0.0001)).toBe(`down-${HEIGHTS[0]}`);
    expect(downFrom(1e9)).toBe(`down-${HEIGHTS.at(-1)}`);
  });
  test("every shared rank has one, and the ones at the top look from higher up", () => {
    const seen = Array.from({ length: 99 }, (_, i) => HEIGHTS.indexOf(Number(downFrom(incomeAt(world.cdfNom as Cdf, 1 - (i + 1) / 100)).slice(5))));
    expect(seen.every((i) => i >= 0)).toBe(true);
    expect([...seen].sort((a, b) => b - a)).toEqual(seen);
  });
  test("all of them are there, wide and tall", () => {
    for (const v of VIEWS) for (const tall of [false, true]) expect(existsSync(`${import.meta.dir}/../public${viewSrc(v, tall)}`)).toBe(true);
  });
});
