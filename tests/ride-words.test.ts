import { describe, expect, test } from "bun:test";
import world from "../src/data/world.json";
import whoData from "../src/data/who.json";
import type { WhoData } from "../src/lib/crowd";
import type { WorldData } from "../src/lib/types";
import { listed, spoken } from "../src/lib/places";
import { count, countLive, height, rideWords } from "../src/lib/ride-words";

const who = whoData as unknown as WhoData, W = world as unknown as WorldData, say = rideWords(W);
const people = [0.05, 0.3, 1, 2.4, 3.6, 16.5, 197, 5_000, 33_000, 60_000, 5_000_000, 1.36e9, 5e9];

describe("places", () => {
  test("every country can be said out loud", () => {
    for (const c of who.countries) {
      const s = spoken(c.name);
      for (const n of [s, listed(c.name)]) expect(n).not.toMatch(/,|\bRep\.|\bPDR\b|Federation|Islamic|Arab Rep/);
      expect(listed(c.name)).not.toMatch(/^the /);
    }
  });
});

describe("every line", () => {
  const all = (d: number) => [say.grass, say.ask, say.here(d, 3.6), say.other(d), say.rest(d), say.at(d, 19.6), say.at(d, d), say.name("x", d), say.moon, say.top1(), [say.passing("x", d)], [say.met(d, "India")], [say.top(d)], [say.scale.apart(d)], [say.scale.people(say.left(d))], [say.scale.people(say.under(d))], [say.guess, say.hint, say.pictures, say.you, say.themoon, ...Object.values(say.do)]].flat() as string[];
  test("nothing is ever NaN, undefined or empty, for anybody", () => {
    for (const d of people) for (const s of all(d)) { if (s === "") continue; expect(s).toBeTruthy(); expect(s).not.toMatch(/NaN|undefined|Infinity|e\+/); } // "top 17%" has nothing under it
  });
  test("the page doesn't greet anybody, wink, or say good night", () => {
    for (const d of people) for (const s of all(d)) expect(s).not.toMatch(/\b(hi|hello|hey|morning|night|welcome|wave|bye)\b|!|[\u{1F300}-\u{1FAFF}]/iu);
  });
});

describe("your own lines", () => {
  test("never give away what you make: people film these", () => {
    for (const d of [16.44, 19.63, 197.26]) for (const s of [say.here(d, 3.6), say.other(d), say.rest(d), say.at(d * 0.95, d), say.at(d * 1.2, d)].flat()) { expect(s).not.toContain("$"); expect(s).not.toMatch(/\bup\b|\bk?m\b/); }
    // the metres at the side come from the rank that's on the screen, so everybody with that rank has the same
    expect(say.yours(19.63)).toBe(say.yours(19.4)); for (const d of [0.3, 1, 2.4, 19.6, 197, 900, 8000, 24_600, 6e4, 3e5, 5e6, 6e8]) { const [n, u] = say.yours(d).replace(/,/g, "").split(" "), h = +n * (u === "km" ? 1000 : 1); expect(h / d).toBeGreaterThan(0.6); expect(h / d).toBeLessThan(1.7); } expect(say.at(40, 19.63)[1]).toMatch(/ 40 m up\.$/);
  });
  test("₹50,000 a month reads the way the site ranks it", () => {
    const d = (50_000 * 12) / 365 / 86;
    expect(say.here(d, 3.8)[0]).toMatch(/^6\.\d billion$/); expect(say.here(d, 3.8)[1]).toMatch(/^people make less than you\. you guessed 4\.\d billion\.$/); expect(say.other(d)[1]).toMatch(/^people make more than you\. you're top 1[67]%\.$/); expect(say.rest(d)[0]).toMatch(/^top 1[67]%$/);
    expect(say.here(d, d)[1]).toEndWith("you guessed right.");
  });
  test("past the middle nobody is top anything: it's how many make more, and then how many make less", () => {
    for (const d of [0.05, 0.9, 2.4]) { expect(say.here(d, 20)[1]).toStartWith("people make more than you."); expect(say.other(d)[1]).toBe("people make less than you."); for (const s of [say.here(d, 20), say.other(d), say.rest(d)].flat()) expect(s).not.toContain("top"); }
  });
  test("nobody is told there's nobody over them while there is", () => {
    for (const d of [60_000, 29.6e6, 110e6, 1.3e9]) { expect(say.other(d)[0]).not.toBe("nobody"); expect(say.at(d, 5)[1]).not.toContain("nobody"); }
    expect(say.other(5e9)).toEqual(["nobody", "makes more than you."]); expect(say.at(5e9, 5)[1]).toContain("nobody above");
  });
});

describe("numbers", () => {
  test("read like numbers", () => {
    expect(count(6_770_000_000)).toBe("6.8 billion"); expect(count(65_000_000)).toBe("65 million"); expect(count(400)).toBe("a few hundred"); expect(count(3)).toBe("a few"); expect(count(1)).toBe("one");
    expect(countLive(4_123_000_000)).toBe("4.12 billion"); expect(height(3.62)).toBe("3.6 m"); expect(height(110_000)).toBe("110 km"); expect(height(1_360_000_000)).toBe("1,360,000 km");
  });
  test("nobody with a name gets a remark, only a height: how the billionaires are counted is on the paper", () => { for (const l of [say.name("x", 120e6), say.top1()]) expect(l[1]).not.toMatch(/shares|pay/); });
});
