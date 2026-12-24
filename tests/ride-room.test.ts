import { beforeAll, describe, expect, test } from "bun:test";
import { lastFigureIncome } from "../src/lib/crowd";
import { PEOPLE } from "../src/ride/cast";
import { Director } from "../src/ride/director";
import { frame, mirrored, yawOf } from "../src/ride/frame";
import { eyeOf } from "../src/ride/near";
import { unpack } from "../src/ride/unpack";
import { R, build, world, type Crowd } from "../src/ride/world";

/** metres of air between your eyes and anybody's body, clothes, chair or lamp */
const ROOM = 1.2;
const NEXT_TO_NOTHING = 0.06, POOR = 0.5, MIDDLING = 19.6, RICH = 300, SHAPES = { "a laptop": 1440 / 900, "a phone on its side": 844 / 390, "a phone": 390 / 844 };

let crowd: Crowd, bodies: Float32Array[];
beforeAll(async () => {
  crowd = build();
  // what they are made of, at the coarsest level that still has arms: the corners, and the middle of every triangle and edge
  const u = unpack(await Bun.file(new URL("../src/ride/people.bin", import.meta.url).pathname).arrayBuffer()), dv = new DataView(u.corners.buffer, u.corners.byteOffset), size = (await import("../src/ride/people.json")).default.scale / 32767;
  bodies = PEOPLE.map((_, who) => {
    const l = u.levels.find((x) => x.who === who && x.level === 3); if (!l) return new Float32Array(0); const p: number[] = [], seen = new Set<number>(), at = (i: number) => [0, 2, 4].map((k) => dv.getInt16(i * u.stride + k, true) * size);
    for (let t = l.at; t < l.at + l.count; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => { const i = u.index[t + k], q = at(i); if (!seen.has(i)) { seen.add(i); p.push(...q); } return q; }); for (let k = 0; k < 3; k++) p.push((a[k] + b[k] + c[k]) / 3); for (const [x, y] of [[a, b], [b, c], [c, a]]) for (let k = 0; k < 3; k++) p.push((x[k] + y[k]) / 2); }
    return new Float32Array(p);
  });
}, 30_000);

/** where the eyes are through a whole ride, and what is going on there */
function eyes(daily: number, aspect: number): { at: number[]; doing: string }[] {
  const d = new Director({ daily: lastFigureIncome(world), id: 5, tone: 4 }), way: { at: number[]; doing: string }[] = [];
  const see = () => { const v = d.view(aspect), at = eyeOf(v, 100 * aspect, 100).p, was = way.at(-1); if (v.h < 2000 && (!was || was.doing !== d.phase || Math.hypot(at[0] - was.at[0], at[1] - was.at[1], at[2] - was.at[2]) > 0.06)) way.push({ at, doing: d.phase }); };
  const go = (s: number) => { for (let i = 0; i < s * 60; i++) { d.step(1 / 60); see(); } };
  d.tall = aspect < 0.8; d.begin(daily); see(); go(9); d.letGo(); go(14); d.pull(90); go(3); d.home(); go(4); d.keepGoing(); go(12); return way;
}
/** the nearest anybody comes to any of these places */
function nearest(way: { at: number[]; doing: string }[]) {
  const { pos, ch, count } = crowd, best = new Map<string, { off: number; who: string; at: number[] }>(), rows: { o: number; T: number[]; U: number[]; F: number[]; side: number }[] = [];
  let low = 1e9, high = 0; for (const { at } of way) { low = Math.min(low, at[1]); high = Math.max(high, at[1]); }
  for (let o = 0; o < count; o++) { const x = pos[o * 3], y = pos[o * 3 + 1], z = pos[o * 3 + 2]; if (y < low - 5 || y > high + 5 || x * x + z * z > 100 || !bodies[ch[o]]?.length) continue; rows.push({ o, ...frame([x, y, z], yawOf(crowd, o)), side: mirrored(crowd, o) ? -1 : 1 }); }
  for (const { at, doing } of way) for (const { o, T, U, F, side } of rows) {
    const e = [0, 1, 2].map((k) => at[k] - pos[o * 3 + k]); if (e[0] ** 2 + e[1] ** 2 + e[2] ** 2 > 16) continue; const x = (e[0] * T[0] + e[1] * T[1] + e[2] * T[2]) * side, y = e[0] * U[0] + e[1] * U[1] + e[2] * U[2], z = e[0] * F[0] + e[1] * F[1] + e[2] * F[2], b = bodies[ch[o]]; let d = 99;
    for (let i = 0; i < b.length; i += 3) { const q = (b[i] - x) ** 2 + (b[i + 1] - y) ** 2 + (b[i + 2] - z) ** 2; if (q < d) d = q; }
    d = Math.sqrt(d); const was = best.get(doing); if (!was || d < was.off) best.set(doing, { off: d, who: PEOPLE[ch[o]].name, at: [pos[o * 3], crowd.income[o], pos[o * 3 + 2], at[0], at[1] - 250, at[2]] });
  }
  return best;
}

describe("there is air between you and everybody", () => {
  for (const [name, daily] of [["next to nothing", NEXT_TO_NOTHING], ["poor", POOR], ["middling", MIDDLING], ["rich", RICH]] as const) for (const [shape, aspect] of Object.entries(SHAPES)) test(`the whole way, ${name}, on ${shape}`, () => {
    const way = eyes(daily, aspect), near = nearest(way), been = new Set(way.map((w) => w.doing)); for (const doing of ["grass", "guess", "up", "here", "visit", "away"]) expect(been.has(doing)).toBe(true);
    if (process.env.SAY) console.log(name, shape, [...near].map(([doing, n]) => `${doing}: ${n.who} ${n.off.toFixed(2)} [${n.at.map((q) => q.toFixed(1)).join(" ")}]`).join(" | "));
    expect([...near].filter(([, n]) => n.off < ROOM).map(([doing, n]) => `${doing}: ${n.who} is ${n.off.toFixed(2)} m away`)).toEqual([]);
  }, 30_000);

  test("and at any height you drag yourself to", () => {
    const way = Array.from({ length: 1600 }, (_, i) => ({ at: [0, R + 1.25 + i * 0.25, 0], doing: "visit" })), near = nearest(way).get("visit")!; expect(near.off).toBeLessThan(2); // somebody is always about
    expect(`${near.who} ${near.off >= ROOM ? "has room" : near.off.toFixed(2)}`).toEndWith("has room");
  }, 30_000);

  test("they are measured by what they are made of, not by where they stand", () => {
    for (const [i, p] of PEOPLE.entries()) { if (!p.face) continue; const b = bodies[i], h = p.pivots.head; let off = 9, top = 0; for (let k = 0; k < b.length; k += 3) { off = Math.min(off, Math.hypot(b[k] - h[0], b[k + 1] - h[1], b[k + 2] - h[2])); top = Math.max(top, b[k + 1]); } expect(`${p.name} ${off < 0.15 && top < p.tall[1] + 0.05}`).toBe(`${p.name} true`); }
  });
});
