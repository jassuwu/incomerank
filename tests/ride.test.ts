import { beforeAll, describe, expect, test } from "bun:test";
import { figureCount, figureIncomes, lastFigureIncome } from "../src/lib/crowd";
import { Director, portrait, rehearse } from "../src/ride/director";
import { HOLD, LINE, REST, TURN, mostUnder, stopsFrom } from "../src/ride/path";
import type { View } from "../src/ride/render";
import { N, R, TALL, build, world, type Crowd } from "../src/ride/world";
import { unpack } from "../src/ride/unpack";
import people from "../src/ride/people.json";

/** what people make, from next to nothing to more than everybody the figures can stand for, and more than anybody */
const DAILY = [0.05, 2.4, 19.6, 197, 40_000, 5_000_000, 2e9];
const LAST = { daily: lastFigureIncome(world), id: 5, tone: 4 };
const run = (d: Director, seconds: number, each?: (d: Director) => void) => { for (let i = 0; i < seconds * 60; i++) { d.step(1 / 60); each?.(d); } };
const numbers = (x: unknown): number[] => (typeof x === "number" ? [x] : x && typeof x === "object" ? Object.values(x).flatMap(numbers) : []);
const names = (d: Director) => d.happened.map((m) => m.what);
/** somebody at their own height, who has read both numbers */
const settled = (daily: number) => { const d = new Director(LAST); d.begin(daily); run(d, 6); d.letGo(); run(d, 2 + REST); return d; };

describe("everybody is there", () => {
  let c: Crowd; const income = figureIncomes(world);
  beforeAll(() => { c = build(); }, 60_000);

  test("all 814,181 of them, each once", () => {
    expect(N).toBe(figureCount(world)); expect(c.count).toBe(N);
    const seen = new Uint8Array(N); for (const i of c.rank) seen[i]++;
    expect(seen.every((n) => n === 1)).toBe(true);
  });

  test("each hangs as many metres up as they have dollars", () => {
    let worst = 0;
    for (let o = 0; o < N; o++) {
      const h = Math.hypot(c.pos[o * 3], c.pos[o * 3 + 1], c.pos[o * 3 + 2]) - R, want = income[c.rank[o]];
      if (c.income[o] !== want) throw new Error(`figure ${o} has somebody else's income`);
      worst = Math.max(worst, Math.abs(h - want) / Math.max(1, want / 1000));
    }
    expect(worst).toBeLessThan(0.001); // a millimetre near the ground, a thousandth of a thousandth high up
  });

  test("what is drawn is where they are", () => {
    const at = new Float32Array(c.a.buffer); let off = 0;
    for (let o = 0; o < N; o++) for (let k = 0; k < 3; k++) off = Math.max(off, Math.abs(at[o * 4 + k] - c.pos[o * 3 + k]));
    expect(off).toBe(0);
  });

  test("the people round you when it starts are spread up the curve like everybody else", () => {
    // over TALL metres where they are is a sky, and is composed; under it, it is a fair handful of the world
    let near = 0, low = 0, mid = 0; const all = { n: 0, low: 0, mid: 0 };
    for (let o = 0; o < N; o++) { const x = c.income[o]; if (x > TALL) continue; all.n++; if (x < 1) all.low++; if (x < 3.8) all.mid++; if (c.pos[o * 3 + 1] > 0 && Math.hypot(c.pos[o * 3], c.pos[o * 3 + 2]) < 12) { near++; if (x < 1) low++; if (x < 3.8) mid++; } }
    expect(near).toBeGreaterThan(60);
    expect(Math.abs(low / near - all.low / all.n)).toBeLessThan(0.08);
    expect(Math.abs(mid / near - all.mid / all.n)).toBeLessThan(0.1);
  });
});

describe("you", () => {
  test("are two legs and a pair of shoes: never a face, never a skin, and both feet can swing", async () => {
    const me = people.people.length - 1; expect(people.people[me].name).toBe("me");
    for (const file of ["people.bin", "people-fine.bin"]) {
      const u = unpack(await Bun.file(new URL(`../src/ride/${file}`, import.meta.url).pathname).arrayBuffer()), corner = new DataView(u.corners.buffer, u.corners.byteOffset), mine = u.levels.filter((l) => l.who === me); expect(mine.length).toBeGreaterThan(0);
      for (const { at, count } of mine) {
        const seen = new Set<number>(), swings = [0, 0];
        for (let i = 0; i < count; i++) { const v = u.index[at + i] * u.stride; seen.add(corner.getUint8(v + 6)); if (corner.getUint8(v + 14) > 250) swings[0]++; if (corner.getUint8(v + 15) > 250) swings[1]++; }
        for (const [zone, what] of [[0, "skin"], [3, "hair"], [12, "lips"]] as const) expect(seen.has(zone) ? what : "none").toBe("none");
        for (const zone of [2, 4, 7, 8]) expect(seen.has(zone)).toBe(true); // jeans, rubber, canvas, sock
        for (const n of swings) expect(n).toBeGreaterThan(count / 5);
      }
    }
  });
});

describe("the ride, for anybody", () => {
  for (const daily of DAILY) test(`$${daily} a day`, () => {
    const { d, log } = rehearse({ last: LAST, daily, guess: 3.8, t: 60 }), way = log.slice(0, log.findIndex((m) => m.what === "top") + 1), what = way.map((m) => m.what);
    expect(what.filter((m) => !["last", "name", "moon", "ball"].includes(m))).toEqual(["lit", "letGo", "cold", "arrive", "other", "rest", "goOn", "top"]);
    const above = stopsFrom(LAST).filter((s) => s.daily > (daily + 1.25) * 1.02), by = above.filter((s) => s !== above.at(-1) && s.kind !== "last").map((s) => s.daily); if (daily < LINE) by.unshift(LINE);
    expect(way.filter((m) => m.what === "last" || m.what === "name" || m.what === "moon").map((m) => m.daily)).toEqual(by);
    expect(log[1].daily).toBe(3.8); for (const m of log) if (["cold", "arrive", "other", "rest"].includes(m.what)) expect(m.daily).toBe(daily);
    expect(d.cold).toBe(true);
  });

  test("nothing is ever not a number, wide or tall", () => {
    for (const daily of DAILY) for (const aspect of [1.6, 0.46]) for (let t = 0; t < 50; t += 1.7) {
      const { d } = rehearse({ last: LAST, daily, guess: 50, t, tall: aspect < 1 }), v = d.view(aspect); if (numbers(v).some((x) => !Number.isFinite(x))) throw new Error(`$${daily} at ${t}s`);
      if (v.fov <= 0 || Math.abs(v.pitch) > 1.56 || v.h < 0) throw new Error(`$${daily} at ${t}s looks the wrong way`);
    }
  });

  test("somebody who types nonsense still gets one", () => {
    for (const daily of [NaN, -5, 0, Infinity, 1e300]) { const { d } = rehearse({ last: LAST, daily, guess: NaN, t: 40 }); expect(numbers(d.view(1.6)).every(Number.isFinite)).toBe(true); }
  });

  test("the picture never jumps, except where it is meant to hit", () => {
    for (const daily of [2.4, 19.6, 197]) {
      const d = new Director(LAST); d.begin(daily); let was = d.pose(), cuts = d.cuts;
      run(d, 60, () => {
        const p = d.pose(); if (d.cuts === cuts && d.phase !== "up" && !(d.phase === "here" && d.phaseT < 0.5)) for (const k of ["pitch", "yaw", "fov"] as const) if (Math.abs(p[k] - was[k]) > 0.09) throw new Error(`$${daily}: ${k} jumped in ${d.phase} at ${d.phaseT}`);
        was = p; cuts = d.cuts; if (d.phase === "guess" && d.waiting) d.letGo(); if (d.phase === "here" && d.waiting && d.phaseT > REST + 3) d.keepGoing();
      });
      expect(d.phase).toBe("top");
    }
  });
});

describe("your guess", () => {
  test("you hang from it: it goes where you put it and you go with it", () => {
    for (const guess of [0.3, 3.8, 20, 300]) { const d = new Director(LAST); d.begin(19.6); run(d, 7); d.hang(guess); run(d, 2); expect(Math.abs(d.h / guess - 1)).toBeLessThan(0.03); expect(d.cold).toBe(false); }
  });
  /* on a phone the page writes in the top left: 62% of the width, 24% of the height */
  test("on a phone the lantern is in the picture, and never behind the words", () => {
    const aspect = 390 / 844;
    for (const guess of [0.3, 1, 3.8, 8, 20, 90]) {
      const d = new Director(LAST); d.tall = true; d.begin(19.6); d.hang(guess); run(d, 9); const v = d.view(aspect), [x, z] = v.guessAt, g = [x - v.x, Math.sqrt((R + v.guess!) ** 2 - x * x - z * z) - R - v.h, z - v.z];
      const cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch), f = 1 / Math.tan(v.fov / 2), ahead = sy * cp * g[0] + sp * g[1] + cy * cp * g[2];
      const X = 0.5 + (((sy * g[2] - cy * g[0]) / ahead) * f) / aspect / 2, Y = 0.5 - ((cp * g[1] - sp * (sy * g[0] + cy * g[2])) / ahead) * f / 2;
      expect(ahead).toBeGreaterThan(1); expect(X).toBeGreaterThan(0.2); expect(X).toBeLessThan(0.8); expect(Y).toBeGreaterThan(0.26); expect(Y).toBeLessThan(0.75);
    }
  });
});

describe("the snap", () => {
  const upTo = (daily: number, guess = 3.8) => { const d = new Director(LAST); d.begin(daily); d.hang(guess); run(d, 9); d.happened.length = 0; d.letGo(); return d; };
  test("first nothing moves at all, not even them, and it is still warm", () => {
    const d = upTo(19.6), a = d.view(1.6); run(d, HOLD - 0.05); const b = d.view(1.6); expect(b.cold).toBe(0); expect(b.time).toBe(a.time); expect(b.h).toBeCloseTo(a.h, 6); expect(b.pitch).toBeCloseTo(a.pitch, 6); expect(b.yaw).toBeCloseTo(a.yaw, 6);
  });
  test("then the lamps are out in one frame, and half a second later you are where you really are", () => {
    for (const daily of DAILY) { const d = upTo(daily); run(d, HOLD + 0.04); expect(d.cold).toBe(true); expect(d.view(1.6).cold).toBe(1); expect(d.phase).toBe("up"); run(d, 0.55); expect(d.phase).toBe("here"); expect(d.h).toBe(daily); expect(names(d).slice(0, 3)).toEqual(["letGo", "cold", "arrive"]); }
  });
  test("it only ever goes one way: from your guess to you", () => {
    for (const daily of DAILY) for (const guess of [0.4, 3.8, 600]) { const d = upTo(daily, guess), way = Math.sign(daily - d.h); let h = d.h; run(d, 2, () => { if (way * (d.h - h) < -1e-6 * (1 + h)) throw new Error(`$${daily} from ${guess}: turned round at ${h}`); h = d.h; }); expect(d.h).toBe(daily); }
  });
  test("it never gets warm again, until somebody else has a go", () => { const d = settled(19.6); d.keepGoing(); run(d, 25); d.home(); run(d, 6); expect(d.cold).toBe(true); d.begin(3); expect(d.cold).toBe(false); });
  test("first you look at whichever is more people, those under you or those over you", () => {
    for (const daily of DAILY) { const d = upTo(daily); run(d, HOLD + 0.55 + 1); const a = d.view(1.6).pitch; run(d, TURN + 1.5); const b = d.view(1.6).pitch; expect(mostUnder(daily) ? a < b : a > b).toBe(true); }
  });
});

describe("what somebody can do", () => {
  test("skip goes to the end of whatever is moving", () => {
    const d = new Director(LAST); d.skip(); expect(d.phase).toBe("grass");
    d.begin(19.6); run(d, 0.5); d.skip(); expect(d.phase).toBe("guess"); d.skip(); expect(d.phase).toBe("up"); d.skip(); expect(d.phase).toBe("up"); run(d, 1.4); expect(d.phase).toBe("here"); // nobody skips the snap: it's a second long
    d.happened.length = 0; d.skip(); run(d, 0.1); expect(names(d)).toEqual(["other"]); d.skip(); run(d, 0.1); expect(names(d)).toEqual(["other", "rest"]); expect(d.h).toBe(19.6);
    d.keepGoing(); expect(d.phase).toBe("away"); run(d, 5); d.skip(); expect(d.phase).toBe("top"); expect(d.stop?.name).toBe("Elon Musk"); d.happened.length = 0; run(d, 1); expect(names(d)).toEqual(["top"]);
  });

  test("pulling yourself anywhere, and the rubber band back", () => {
    for (const to of [0.05, 3.8, 197, 1500, 40_000, 9e8]) {
      const d = settled(19.6), way = Math.sign(to - d.h); let past = 0; d.pull(to); run(d, 2, () => { past = Math.max(past, way * (d.h - to)); }); expect(d.phase).toBe("visit"); expect(d.waiting).toBe(true); expect(Math.abs(d.h / to - 1)).toBeLessThan(1e-6); expect(past).toBeLessThan(1e-6 + to * 1e-6);
      d.home(); let s = 0; while (!(d.phase === "here" && d.waiting) && s < 9) { run(d, 1 / 60); s += 1 / 60; } expect(d.h).toBe(19.6); expect(s).toBeLessThan(5);
    }
  });
  test("a hand that keeps moving is followed, smoothly", () => {
    const d = settled(19.6); let x = Math.log(1 + d.h), v = 0, worst = 0;
    run(d, 12, () => { d.pull(Math.exp(6 + 5 * Math.sin(d.life))); const y = Math.log(1 + d.h), w = (y - x) * 60; if (d.phaseT > 0.5) worst = Math.max(worst, Math.abs(w - v)); x = y; v = w; if (d.h < 0) throw new Error("under the grass"); });
    expect(worst).toBeLessThan(1.5);
  });
  test("near somebody with a name, it's them you come to", () => {
    for (const s of stopsFrom(LAST)) { const d = settled(19.6); d.pull(s.daily * 1.04); run(d, 3); expect(d.stop?.daily).toBe(s.daily); expect(names(d)).toContain(s.kind); }
    const own = settled(19.6); own.pull(129_000); run(own, 3); expect(own.stop).toBeNull(); expect(own.h).toBe(129_000);
  });
  test("nobody can be pulled off their guess, or out of the snap", () => { const d = new Director(LAST); d.begin(19.6); run(d, 6); d.pull(900); expect(d.phase).toBe("guess"); d.letGo(); d.pull(900); d.home(); expect(d.phase).toBe("up"); });

  test("somebody else can go next, on the same planet", () => {
    const d = settled(19.6); d.keepGoing(); run(d, 12); d.begin(2.4); expect(d.phase).toBe("grass"); expect(d.h).toBe(0); expect(d.stop).toBeNull();
    run(d, 8); d.letGo(); run(d, 3); expect(d.phase).toBe("here"); expect(d.h).toBe(2.4);
  });

  test("the one light that is everyone is a quarter of the way up the picture wherever you go up there, wide and upright", () => {
    /** how far up the picture straight down is, 0 to 1 */
    const up = (v: View) => 0.5 + 0.5 * Math.tan(-Math.PI / 2 - v.pitch) / Math.tan(v.fov / 2);
    for (const aspect of [1.6, 0.46]) for (const h of [5000, 129_000, 4e6, 5e8]) { const d = settled(19.6); d.tall = aspect < 0.8; d.pull(h); run(d, 6); const v = d.view(aspect); expect(d.phase).toBe("visit"); expect(up(v)).toBeGreaterThan(0.22); expect(up(v)).toBeLessThan(0.28); }
  });

  test("looking about doesn't fight with the picture", () => {
    const d = settled(19.6), a = d.view(1.6).yaw; d.turn(0.3, 0); run(d, 2); expect(Math.abs(d.view(1.6).yaw - a)).toBeGreaterThan(0.4); const b = d.view(1.6).yaw; run(d, 6); expect(Math.abs(d.view(1.6).yaw - b)).toBeLessThan(0.02);
  });

  test("with less motion, every phase and every stop is a still that waits", () => {
    const d = new Director(LAST, true), seen: string[] = []; d.begin(19.6); d.hang(3.8);
    for (let i = 0; i < 20 && (d.phase !== "top" || !i); i++) { expect(d.waiting).toBe(true); const p = d.pose(); run(d, 1); const q = d.pose(); for (const k of ["h", "pitch", "yaw", "fov", "eye"] as const) expect(q[k]).toBeCloseTo(p[k], 9); seen.push(d.stop ? d.stop.name ?? d.stop.kind : d.phase); d.skip(); }
    expect(d.phase).toBe("top"); expect(d.waiting).toBe(true);
    expect(seen).toEqual(["grass", "guess", "here", "here", "here", "away", ...stopsFrom(LAST).map((s) => s.name ?? s.kind).slice(0, -1)]); expect(d.stop?.name).toBe("Elon Musk");
    expect(names(d).filter((m) => m !== "lit")).toEqual(["letGo", "cold", "arrive", "other", "rest", "goOn", "ball", "last", "name", "name", "name", "name", "moon", "top"]);
    d.pull(900); expect(d.h).toBe(900); expect(d.waiting).toBe(true); d.home(); expect(d.phase).toBe("here"); expect(d.h).toBe(19.6); expect(d.waiting).toBe(true);
  });

  test("the card's pictures say nothing about how much", () => {
    for (const daily of DAILY) for (const shot of ["down", "grass", "ball"] as const) { const v = portrait(shot, daily, 0.8, stopsFrom(LAST)); expect(numbers(v).every(Number.isFinite)).toBe(true); expect(v.guess).toBeNull(); }
    expect(portrait("grass", 2.4, 1, stopsFrom(LAST)).h).toBe(portrait("grass", 40_000, 1, stopsFrom(LAST)).h);
    expect(portrait("grass", 2.4, 1, stopsFrom(LAST)).cold).toBe(0); expect(portrait("down", 2.4, 1, stopsFrom(LAST)).cold).toBe(1);
  });
});
