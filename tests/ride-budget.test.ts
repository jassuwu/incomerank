import { beforeAll, describe, expect, test } from "bun:test";
import { rehearse } from "../src/ride/director";
import { Near, budgetFor, eyeOf, slices, GRASS, type Eye } from "../src/ride/near";
import { CHILD, PEOPLE } from "../src/ride/cast";
import { Renderer, type View } from "../src/ride/render";
import { lastOf, lessOf } from "../src/ride/scene";
import { unpack } from "../src/ride/unpack";
import { KNOWN, LASTS } from "../src/ride/tail";
import { R, build, type Crowd } from "../src/ride/world";

/**
 * What a picture costs, counted by the renderer itself with a GPU that only nods. native.ts prints the same number
 * under every picture it draws.
 */
const nod = () => { const gl = new Proxy({ getParameter: () => 8192, getExtension: () => ({}), isContextLost: () => false, getProgramParameter: () => true } as Record<string, unknown>, { get: (o, k: string) => (k in o ? o[k] : /^[A-Z_0-9]+$/.test(k) ? 1 : () => ({})) }); return { width: 1, height: 1, getContext: () => gl } as unknown as HTMLCanvasElement; };
const files = async () => Promise.all(["people", "people-fine"].map(async (n) => unpack(await Bun.file(new URL(`../src/ride/${n}.bin`, import.meta.url).pathname).arrayBuffer())));
const SCREENS = [{ name: "a phone", css: [390, 844], w: 780, h: 1688, most: 600_000 }, { name: "a laptop", css: [1280, 800], w: 2332, h: 1458, most: 1_200_000 }];

describe("a picture never costs more than its screen can carry", () => {
  let rd: Renderer, crowd: Crowd;
  beforeAll(async () => { crowd = build(); rd = new Renderer(nod()); const [first, fine] = await files(); for (const work of [rd.fill(crowd, first), rd.more(fine), rd.check()]) for (const _ of work); }, 30_000);
  /** the second when the whole ball is in the picture */
  const ballAt = (() => { let t = 20; while (rehearse({ last: { daily: 51468, id: 5, tone: 4 }, daily: 19.6, guess: 3.8, t }).d.h < 1240) t += 0.1; return t; })();
  const at = (s: (typeof SCREENS)[number], daily: number, t: number, sharp = 1): View => { rd.size(s.w, s.h, sharp); return rehearse({ last: lastOf(crowd), daily, guess: 3.8, t, tall: s.css[0] < s.css[1] }).d.view(s.css[0] / s.css[1]); };

  for (const s of SCREENS) test(`${s.name}, all the way through the evening`, () => {
    for (const daily of [0.5, 19.6, 900]) for (let t = 0; t < 40; t += 1.3) { rd.draw(at(s, daily, t)); if (rd.stats.tris > s.most) throw new Error(`${Math.round(rd.stats.tris)} triangles ${t.toFixed(1)} s into $${daily} a day`); }
  }, 30_000);

  test("and when it has to be drawn softer, it costs less", () => {
    const s = SCREENS[1]; rd.draw(at(s, 19.6, 2.6)); const all = rd.stats.tris; rd.draw(at(s, 19.6, 2.6, 0.7)); expect(rd.stats.tris).toBeLessThan(all * 0.7);
  });

  test("standing still, nobody keeps changing shape", () => {
    const v = at(SCREENS[1], 19.6, 7), seen = new Set<number>(); for (let i = 0; i < 20; i++) { rd.draw({ ...v, yaw: v.yaw + Math.sin(i) * 1e-4 }); seen.add(rd.stats.squeeze); } expect(seen.size).toBeLessThanOrEqual(2);
  });

  test("whoever is left out can't be seen: behind you, off to the side, or over the edge of the ground", () => {
    const near = new Near(crowd, PEOPLE.map((p) => p.round), 8), tris = Array.from({ length: 8 }, (_, l) => PEOPLE.map(() => [13000, 4300, 1700, 650, 280, 140, 72, 28][l]));
    for (const [daily, t] of [[19.6, 2.6], [19.6, 9], [19.6, 20]] as const) {
      const v = at(SCREENS[1], daily, t), e = eyeOf(v, SCREENS[1].w, SCREENS[1].h); near.look(e, tris, 1e9); const has = new Set<number>(); for (const l of near.lists) for (const k of l) for (let i = 0; i < k.n; i++) has.add(k.a[i]); expect(has.size).toBe(near.bodies);
      let out = 0; for (let i = 0; i < crowd.count; i++) { if (has.has(i) || crowd.ch[i] >= CHILD) continue;
        // a point on them, at five heights: is any in the picture, in front of the ground, and big enough?
        for (const up of [0.05, 0.4, 0.8, 1.2]) { const l = Math.hypot(crowd.pos[i * 3], crowd.pos[i * 3 + 1], crowd.pos[i * 3 + 2]), k = (l + up) / l, q = [0, 1, 2].map((a) => crowd.pos[i * 3 + a] * k - e.p[a]), d = Math.hypot(...q); if (d > 60) break; if ((e.px * 1.25) / d < near.from * 1.2) break; if (seen(e, q, d)) out++; } }
      expect(out).toBe(0);
    }
  }, 30_000);
  const seen = (e: Eye, q: number[], d: number) => { const dot = (a: number[]) => a[0] * q[0] + a[1] * q[1] + a[2] * q[2], z = dot(e.Z); if (z < 0.1 || Math.abs(dot(e.X)) > z * e.tx || Math.abs(dot(e.Y)) > z * e.ty) return false; const b = -dot(e.p) / d, c = e.p[0] ** 2 + e.p[1] ** 2 + e.p[2] ** 2 - R * R, k = b * b - c; return !(b > 0 && k > 0 && b - Math.sqrt(k) < d); };

  test("no grass is missing from the picture", () => {
    for (const s of SCREENS) for (const t of [0, 2.6, 6, 9, 14, 20]) { const e = eyeOf(at(s, 19.6, t), s.w, s.h); for (const g of [GRASS.near, GRASS.far]) { const runs = slices(e, g.from, g.to);
      for (let a = 0; a < 720; a++) for (let r = g.from + 0.05; r < g.to; r += 0.7) { const x = Math.cos((a / 360) * Math.PI) * r, z = Math.sin((a / 360) * Math.PI) * r, q = [x - e.p[0], Math.sqrt(R * R - x * x - z * z) + 0.1 - e.p[1], z - e.p[2]], slice = Math.floor(((a / 360) * Math.PI / (2 * Math.PI)) * GRASS.slices); if (seen(e, q, Math.hypot(...q)) && !runs.some(([f, n]) => slice >= f && slice < f + n)) throw new Error(`a hole ${r.toFixed(1)} m out`); } } }
  });

  test("on the way out there are only as many lights as the ball has room for, and whoever hangs clear of it is still there", () => {
    const v = { ...at(SCREENS[1], 19.6, ballAt), tail: { on: 1, known: Array.from({ length: KNOWN }, () => 1), rise: 0 } }, px = eyeOf(v, SCREENS[1].w, SCREENS[1].h).px;
    rd.draw({ ...v, h: 20, tail: undefined }); expect(rd.stats.ones).toBe(0); const all = rd.stats.lights; rd.draw({ ...v, h: 20 }); expect(rd.stats.ones).toBe(LASTS); expect(rd.stats.lights).toBe(all - 1); /* the last figure is those */ expect(rd.stats.lights).toBeGreaterThan(200_000); let was = Infinity;
    for (const h of [3000, 5000, 8000, 13_000, 20_000, 30_000, 51_000]) {
      rd.draw({ ...v, h }); const clear = crowd.income.reduce((a, m) => a + (m >= h * 0.06 ? 1 : 0), 0) - 1, ball = Math.PI * ((R / (R + h)) * px) ** 2;
      expect(rd.stats.lights).toBeGreaterThanOrEqual(clear); expect(rd.stats.lights).toBeLessThan(clear * 2 + 12 * ball + 6400); expect(rd.stats.lights).toBeLessThan(was); expect(rd.stats.dots).toBeLessThan(3000); was = rd.stats.lights;
    }
  });

  test("when it can't keep up it is detail that goes first, then sharpness, and never so much that outlines come apart", () => {
    for (const k of [1, 1.62, 2]) {
      let a = lessOf(0, k); expect(a).toEqual({ sharp: 1, detail: 1 }); expect(lessOf(0.45, k).sharp).toBe(1); expect(lessOf(0.45, k).detail).toBeLessThan(0.55);
      for (let e = 0; e <= 1.001; e += 0.05) { const b = lessOf(e, k); expect(b.sharp).toBeLessThanOrEqual(a.sharp); expect(b.detail).toBeLessThanOrEqual(a.detail); expect(b.sharp * k).toBeGreaterThanOrEqual(0.899); expect(b.detail).toBeGreaterThan(0.25); a = b; }
    }
  });

  test("the numbers", () => { for (const s of SCREENS) console.log(s.name.padEnd(9), `may cost ${Math.round(budgetFor(s.w, s.h) / 1000)}k  `, [["grass", 3], ["guess", 6.5], ["the snap", 9.5], ["looking up", 14], ["yours", 20], ["the ball", ballAt]].map(([n, t]) => { const v = at(s, 19.6, t as number); rd.draw(v); return `${n} (${v.h.toFixed(1)} m) ${(rd.stats.tris / 1000).toFixed(0)}k of ${rd.stats.bodies} squeezed ${rd.stats.squeeze.toFixed(2)}`; }).join("   ")); });
});
