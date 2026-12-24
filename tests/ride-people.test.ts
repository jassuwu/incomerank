import { beforeAll, describe, expect, test } from "bun:test";
import { CHILD, HELLO, ME, PEOPLE, named } from "../src/ride/cast";
import { frame, mirrored, turnOf, turnTo, yawOf } from "../src/ride/frame";
import { NAMES } from "../src/ride/path";
import { PAINTS, WEAR, isYou } from "../src/ride/wear";
import { R, build, who, type Crowd } from "../src/ride/world";

const THINGS = NAMES.map((n) => n.char), folk = PEOPLE.map((_, i) => i).filter((i) => i !== ME && !THINGS.includes(i));

describe("who they are", () => {
  test("nobody wears the red that is you, and nothing is made of it", () => {
    for (const [k, rows] of Object.entries(WEAR)) for (const r of rows) for (const c of r.split(" ")) expect(`${k} ${c} ${isYou(c)}`).toBe(`${k} ${c} false`); for (const [k, c] of Object.entries(PAINTS)) expect(`${k} ${isYou(c)}`).toBe(`${k} false`); expect(isYou("df2f1b")).toBe(true);
  });
  test("everybody has a light within reach, and a face", () => {
    for (const i of folk) { const p = PEOPLE[i], [x, y, z] = p.light.at, h = p.pivots.head; expect(`${p.name} ${Math.hypot(x - h[0], y - h[1], z - h[2]) < (p.light.kind === "tv" ? 2.2 : 1.25)}`).toBe(`${p.name} true`); expect(`${p.name} ${!!p.face}`).toBe(`${p.name} true`); expect(Math.hypot(...p.face!.to)).toBeCloseTo(1, 1); }
  });
  test("the ones with a name aren't here: there is a thing, a light, and nobody", () => {
    expect(new Set(THINGS).size).toBe(5); for (const i of THINGS) { const p = PEOPLE[i]; expect(p.face).toBeUndefined(); expect(p.tall[1] - p.tall[0]).toBeGreaterThan(0.5); expect(p.tall[1] - p.tall[0]).toBeLessThan(2.2); expect(p.round.r).toBeLessThan(1.6); }
  });
});

describe("where they are", () => {
  let c: Crowd; const near: { id: number; k: number; x: number; y: number; z: number }[] = [];
  beforeAll(() => { c = build(); for (let i = 0; i < c.count; i++) if (c.ch[i] < CHILD && c.pos[i * 3 + 1] > 0) { const x = c.pos[i * 3], z = c.pos[i * 3 + 2]; if (Math.hypot(x, z) < 16) near.push({ id: i, k: c.ch[i], x, y: c.income[i], z }); } }, 60_000);

  test("no thing hangs in the crowd, and there is one who looks up", () => { for (const i of THINGS) expect(c.ch.includes(i)).toBe(false); expect(c.ch.filter((k) => k === HELLO).length).toBe(1); });
  test("nobody is right under your shoes", () => {
    // straight down from the way up, whatever you make: a column as wide as a person, and more than that where your feet point
    const under = near.filter((p) => p.y < 25 && Math.hypot(p.x, p.z) - PEOPLE[p.k].foot[2] * 0.6 < 0.35); expect(under.map((p) => `${PEOPLE[p.k].name} at $${p.y.toFixed(2)}`)).toEqual([]);
  });
  test("nobody near you is inside somebody else", () => {
    const ring = near.filter((p) => p.y < 25).map((p) => { const f = PEOPLE[p.k].foot, { T, F } = frame([c.pos[p.id * 3], c.pos[p.id * 3 + 1], c.pos[p.id * 3 + 2]], yawOf(c, p.id)), s = mirrored(c, p.id) ? -1 : 1; return { ...p, x: p.x + T[0] * f[0] * s + F[0] * f[1], z: p.z + T[2] * f[0] * s + F[2] * f[1], r: f[2], lo: p.y + PEOPLE[p.k].tall[0], hi: p.y + PEOPLE[p.k].tall[1] }; });
    const in_: string[] = []; for (let i = 0; i < ring.length; i++) for (let j = i + 1; j < ring.length; j++) { const a = ring[i], b = ring[j]; if (Math.abs(a.y - b.y) < 0.125 && Math.hypot(a.x - b.x, a.z - b.z) < 2.4) continue; /* they sit together, and were put there one by one */ if (Math.min(a.hi, b.hi) - Math.max(a.lo, b.lo) > 0.05 && Math.hypot(a.x - b.x, a.z - b.z) < (a.r + b.r) * 0.72) in_.push(`${PEOPLE[a.k].name} at $${a.y.toFixed(2)} and ${PEOPLE[b.k].name} at $${b.y.toFixed(2)}`); }
    expect(in_).toEqual([]);
  });
  test("nobody can see a copy of themselves next to them", () => {
    // there are fifty of them for eight hundred thousand places, so further off there always is one: in other clothes, and nobody can tell
    let least = 99, w = ""; for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) { const a = near[i], b = near[j]; if (a.k !== b.k || Math.max(a.y, b.y) > 25) continue; const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z); if (d < least) { least = d; w = PEOPLE[a.k].name; } }
    expect(`${w} ${least > 2.5}`).toBe(`${w} true`);
  });
  test("what skin somebody has, and what they do, says where they're from and nothing about what they make", () => {
    const tone = (i: number) => (c.b[i * 4 + 1] & 255) / 28, of = new Map<number, number[]>(); for (let i = c.tall; i < c.tall + 60_000; i++) { /* the ones near enough to have a skin at all */ const k = c.country(i); (of.get(k) ?? of.set(k, []).get(k)!).push(i); }
    let seen = 0; for (const [k, l] of of) { if (l.length < 900) continue; seen++; const s = [...l].sort((a, b) => c.income[a] - c.income[b]), n = s.length / 3, mean = (q: number[]) => q.reduce((a, i) => a + tone(i), 0) / q.length; expect(`${who.countries[k].name} ${Math.abs(mean(s.slice(0, n)) - mean(s.slice(-n))) < 0.2}`).toBe(`${who.countries[k].name} true`); }
    expect(seen).toBeGreaterThan(6);
  });
});

describe("when somebody is touched", () => {
  const face = (k: number, you: number[], beside = false) => { const t = turnTo(k, you, beside), f = PEOPLE[k].face!, [x, y, z, a] = t.nod, C = Math.cos(a), S = Math.sin(a), v = f.to, d = x * v[0] + y * v[1] + z * v[2], n = [v[0] * C + (y * v[2] - z * v[1]) * S + x * d * (1 - C), v[1] * C + (z * v[0] - x * v[2]) * S + y * d * (1 - C), v[2] * C + (x * v[1] - y * v[0]) * S + z * d * (1 - C)], c = Math.cos(t.yaw), s = Math.sin(t.yaw); return { t, to: [n[0] * c + n[2] * s, n[1], n[2] * c - n[0] * s] }; };
  test("they look at you, wherever you are, chair and all if they're on their own", () => {
    for (const k of folk) { if (PEOPLE[k].lids > 0.95) continue; for (const you of [[0, 1, 3], [3, 1.5, 0], [-2, 0.5, -3], [0.2, 4, -4]]) { const { to } = face(k, you), h = PEOPLE[k].pivots.head, v = you.map((q, i) => q - h[i]), l = Math.hypot(...v); expect(`${PEOPLE[k].name} ${(to[0] * v[0] + to[1] * v[1] + to[2] * v[2]) / l > 0.93}`).toBe(`${PEOPLE[k].name} true`); } }
  });
  /** how far to the side they end up looking, from where they were looking */
  const over = (k: number, you: number[]) => { const { to } = face(k, you, true), f = PEOPLE[k].face!.to; return Math.atan2(to[0], to[2]) - Math.atan2(f[0], f[2]); };
  test("at a table they stay in their seat and look over their shoulder, and no neck goes further than a neck does", () => { for (const k of folk) for (const you of [[0, 1, -3], [2, 1, -2], [-3, 2, 0]]) { const t = turnTo(k, you, true); expect(Math.abs(t.yaw)).toBeLessThanOrEqual(0.3); expect(Math.abs(Math.atan2(Math.sin(over(k, you)), Math.cos(over(k, you))))).toBeLessThan(1.5); } });
  test("whoever is asleep stays asleep", () => { expect(turnTo(named("asleep"), [0, 2, -3], false)).toEqual({ yaw: 0, neck: [0, 0, 0], nod: [0, 1, 0, 0] }); });
  test("one of the crowd is turned the same way the shader turns them", () => { const c = { pos: new Float32Array([0, R + 3, 0]), b: new Uint32Array([0]), ch: new Uint8Array([named("reading")]) } as unknown as Crowd, { T, U, F } = frame([0, R + 3, 0], yawOf(c, 0)), eye = [0, 1, 2].map((i) => [0, R + 3, 0][i] + T[i] * 2 + U[i] * 1 + F[i] * 2); expect(turnOf(c, 0, eye, false)).toEqual(turnTo(named("reading"), [2, 1, 2], false)); });
});
