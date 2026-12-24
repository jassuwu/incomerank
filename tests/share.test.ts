import { describe, expect, test } from "bun:test";
import world from "../src/data/world.json";
import { below, type Cdf } from "../src/lib/crowd";
import { formatTopPercent } from "../src/lib/rank-copy";
import { cardData } from "../src/lib/share";
import type { WorldData } from "../src/lib/types";

const W = world as unknown as WorldData, topOf = (daily: number) => (1 - below(W.cdfNom as Cdf, daily)) * 100;
const card = (daily: number, said = 50) => cardData(W, said, topOf(daily));

describe("the card somebody sends", () => {
  test("says no more about their income than the rank on it does", () => {
    const seen = new Map<string, string>();
    for (let d = 0.05; d < 5e6; d *= 1.013) {
      const c = JSON.stringify(card(d)), rank = formatTopPercent(topOf(d));
      if (seen.has(rank)) expect(c).toBe(seen.get(rank)!); else seen.set(rank, c);
    }
    expect(seen.size).toBeGreaterThan(90);
  });
  test("₹50,000 a month", () => {
    const c = card(19.6); expect(c.rankLabel).toBe("17%"); expect(c.guessLabel).toBe("50%"); expect(c.nailed).toBe(false);
    expect(c.diff).toBe("2.7 billion people"); // and nothing on it to divide by
  });
  test("the very top doesn't pretend to know", () => { for (const d of [5e3, 1e5, 4e6]) expect(card(d).rankLabel).toBe("0.1%"); });
  test("a guess that was right", () => { expect(card(19.6, 17.2).nailed).toBe(true); });
});
