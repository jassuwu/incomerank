import { expect, test } from "bun:test";
import { layout, railAt, railTo } from "../src/scripts/scale";

const TOP = 1.36e9, H = 480, MINE = [0.06, 2.4, 19.6, 900, 5e6, 2e9];
const heights = (mine: number) => Array.from({ length: 200 }, (_, i) => Math.max(0.01, railTo(i / 199, Math.max(TOP, mine))));

test("your finger gets everywhere, and back", () => { for (const h of [0.01, 1, 19.6, 1000, 5e6, TOP]) expect(railTo(railAt(h, TOP), TOP) / h).toBeCloseTo(1, 6); expect(railAt(TOP, TOP)).toBe(1); });

test("whatever is on the line is to scale: twice as high is twice as far up", () => {
  for (const mine of MINE) for (const h of heights(mine)) { const l = layout(h, mine, TOP, H); if (l.now !== null && l.you > 0) expect(l.now / l.you).toBeCloseTo(h / mine, 3); if (l.whole) expect(l.you / l.rich).toBeCloseTo(mine / TOP, 3); }
});

test("nothing is ever written on top of anything else", () => {
  for (const mine of MINE) for (const h of heights(mine)) {
    const l = layout(h, mine, TOP, H), at = [["rich", l.rich, 40], ["now", l.now, 24], ["you", l.you, 40], ["poor", l.both ? null : 0, 40], ["over", l.over, 24], ["under", l.under, 24]].filter((q) => q[1] !== null) as [string, number, number][];
    at.sort((a, b) => b[1] - a[1]); for (let i = 1; i < at.length; i++) { const [up, a, tall] = at[i - 1]!, [down, b] = at[i]!; if (up === "rich" && down === "you" && mine > TOP * 0.8) continue; if (a - b < tall * 0.75) throw new Error(`$${mine} at ${h.toFixed(2)} m: ${up} is on ${down}, ${(a - b).toFixed(0)} px`); }
  }
});
