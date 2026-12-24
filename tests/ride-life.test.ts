import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { eyeOf } from "../src/ride/near";
import { Renderer } from "../src/ride/render";
import { Scene, type Now, type Options } from "../src/ride/scene";
import { unpack, type Unpacked } from "../src/ride/unpack";
import { build, type Crowd } from "../src/ride/world";

/* A canvas with nothing behind it, and a clock that goes when it is told to: everything about a ride but the picture. */
const disk = async (n: string) => unpack(await Bun.file(new URL(`../src/ride/${n}`, import.meta.url).pathname).arrayBuffer());
let crowd: Crowd, first: Unpacked, finer: Unpacked;
beforeAll(async () => { crowd = build(); [first, finer] = await Promise.all([disk("people.bin"), disk("people-fine.bin")]); }, 30_000);

let queue: Map<number, FrameRequestCallback>, clock = 0, ids = 0; const was = { raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame };
beforeEach(() => { queue = new Map(); clock = 1000; globalThis.requestAnimationFrame = (f) => { queue.set(++ids, f); return ids; }; globalThis.cancelAnimationFrame = (n) => { queue.delete(n); }; });
afterEach(() => { globalThis.requestAnimationFrame = was.raf; globalThis.cancelAnimationFrame = was.caf; });
/** so many pictures, so many milliseconds apart */
const frames = (n: number, gap = 1000 / 60) => { for (let i = 0; i < n; i++) { clock += gap; const now = [...queue.values()]; queue.clear(); for (const f of now) f(clock); } };

/** how many things are alive on this GPU, and which it was asked to use after they were gone */
function stage(w = 1440, h = 900) {
  let age = 0, lost = false, draws = 0, stale = 0, slow = false; const heard = new Map<string, ((e: Event) => void)[]>(), made = () => ({ age });
  const mine = (o: unknown) => { if (o && typeof o === "object" && "age" in o && (o as { age: number }).age !== age) stale++; };
  const gl: Record<string, unknown> = { MAX_VERTEX_TEXTURE_IMAGE_UNITS: 1, MAX_TEXTURE_SIZE: 2, MAX_SAMPLES: 3, getParameter: (q: number) => [0, 16, 8192, 4][q] ?? 0, isContextLost: () => lost, getExtension: (n: string) => (n === "WEBGL_lose_context" ? { loseContext: () => { lost = true; fire("webglcontextlost"); } } : n === "KHR_parallel_shader_compile" ? { COMPLETION_STATUS_KHR: 99 } : {}), getProgramParameter: (_: unknown, q: number) => (q === 99 ? !slow : !lost), getProgramInfoLog: () => "", getShaderInfoLog: () => "", getAttachedShaders: () => [], getSyncParameter: () => 1, SIGNALED: 1, SYNC_STATUS: 2 };
  for (const n of ["Texture", "Buffer", "Framebuffer", "Renderbuffer", "VertexArray", "Program", "Shader"]) gl["create" + n] = () => (lost ? null : made());
  const all = new Proxy(gl, { get: (o, k: string) => (k in o ? o[k] : /^[A-Z_0-9]+$/.test(k) ? 1000 : (...a: unknown[]) => { if (/^draw/.test(k)) draws++; if (!/^delete/.test(k)) a.forEach(mine); return {}; }) });
  const canvas = { width: 1, height: 1, clientWidth: w, clientHeight: h, getContext: () => all, addEventListener: (n: string, f: (e: Event) => void) => { heard.set(n, [...(heard.get(n) ?? []), f]); }, removeEventListener: (n: string, f: (e: Event) => void) => { heard.set(n, (heard.get(n) ?? []).filter((g) => g !== f)); } };
  gl.canvas = canvas; const fire = (n: string) => { let kept = false; for (const f of heard.get(n) ?? []) f({ preventDefault: () => { kept = true; } } as Event); return kept; };
  return { canvas: canvas as unknown as HTMLCanvasElement, size: (a: number, b: number) => { canvas.clientWidth = a; canvas.clientHeight = b; }, take: () => { lost = true; return fire("webglcontextlost"); }, give: () => { lost = false; age++; fire("webglcontextrestored"); }, compiling: (on: boolean) => { slow = on; }, get draws() { return draws; }, get stale() { return stale; }, listeners: () => [...heard.values()].reduce((n, l) => n + l.length, 0) };
}
/** `drawn`: with everything the renderer does, and not only where its camera is */
function opened(o: Options = {}, s = stage(), drawn = false) {
  const rd = new Renderer(s.canvas); for (const work of [rd.fill(crowd, first), rd.check()]) for (const _ of work); const moments: string[] = [], pictures: Now[] = []; if (!drawn) rd.draw = (v) => { rd.cam = eyeOf(v, rd.w, rd.ht); };
  const scene = new Scene(s.canvas, rd, crowd, { ...o, onFrame: (n) => pictures.push(n), onMoment: (m) => moments.push(m) }, first); scene.finer(finer); scene.resume(); return { s, rd, scene, moments, pictures };
}
/** a scene that has come to rest at somebody's own height */
const here = (r: ReturnType<typeof opened>, daily = 19.6) => { const draw = r.rd.draw; r.rd.draw = (v) => { r.rd.cam = eyeOf(v, r.rd.w, r.rd.ht); }; r.scene.begin(daily); frames(60 * 6); r.scene.letGo(); frames(60 * 14); r.rd.draw = draw; frames(2); expect(r.scene.now.phase).toBe("here"); return r; };
/** real time, for what happens a little at a time; the pictures go on meanwhile */
const until = async (ok: () => boolean) => { const from = performance.now(); while (!ok()) { if (performance.now() - from > 15_000) throw new Error("it never came"); frames(1); await new Promise((r) => setTimeout(r, 0)); } };

describe("when the GPU is taken away", () => {
  test("it says so, waits, puts everything back and goes on from the same second", async () => {
    const told: boolean[] = [], r = here(opened({ onLost: (g) => told.push(g) }, stage(), true)), { s, scene, rd } = r, h = scene.now.h, t = scene.now.t;
    expect(s.take()).toBe(true); expect(told).toEqual([true]); const n = s.draws; frames(120); expect(s.draws).toBe(n); // unless it is told not to, the browser never gives it back
    scene.keepGoing(); scene.home(); await expect(scene.still({ daily: 3, w: 10, h: 10, shot: "down" })).rejects.toThrow();
    s.give(); await until(() => told.length === 2); expect(told).toEqual([true, false]); expect(rd.tris.flat().filter((x) => x > 0).length).toBeGreaterThan(100); expect(rd.tris[0].some((x) => x > 0)).toBe(true);
    const stale = s.stale; frames(60); expect(s.draws).toBeGreaterThan(n + 60); expect(s.stale).toBe(stale); expect(scene.now.h).toBeCloseTo(h, 1); expect(t).toBeGreaterThan(5); scene.close();
  }, 30_000);

  test("taken again half way through, and given back again", async () => {
    const told: boolean[] = [], { s, scene } = here(opened({ onLost: (g) => told.push(g) }, stage(), true));
    s.take(); s.compiling(true); s.give(); frames(2); await new Promise((r) => setTimeout(r, 5)); s.take(); s.compiling(false); s.give(); await until(() => told.at(-1) === false); expect(told.filter((g) => !g).length).toBe(1);
    const n = s.draws, stale = s.stale; frames(30); expect(s.draws).toBeGreaterThan(n); expect(s.stale).toBe(stale); scene.close();
  }, 30_000);

  test("everybody's picture went with it, and is taken again: half way through, or when they were all there", async () => {
    let back = 0; const { s, scene, rd } = here(opened({ onLost: (g) => { back += g ? 0 : 1; } }, stage(), true)); frames(60 * 9); expect(rd.pictures.ripe).toBe(1); expect(rd.stats.pictures).toBeGreaterThan(3000); const few = rd.stats.bodies;
    s.take(); s.give(); await until(() => back === 1); expect(rd.pictures.ripe).toBe(0); frames(30); expect(rd.pictures.ripe).toBe(0); expect(rd.stats.pictures).toBe(0); expect(rd.stats.bodies).toBeGreaterThan(3000); // until they are there again everybody has a body
    s.take(); s.give(); await until(() => back === 2); const stale = s.stale; frames(60 * 9); expect(rd.pictures.ripe).toBe(1); expect(rd.stats.pictures).toBeGreaterThan(3000); expect(Math.abs(rd.stats.bodies - few)).toBeLessThan(40); expect(s.stale).toBe(stale); scene.close();
  }, 30_000);

  test("the finer people don't wait for the pictures, and the pictures don't wait for ever", () => {
    const r = opened({}, stage(), true); let fine = 0, all = 0; for (let i = 1; i < 60 * 9 && !all; i++) { frames(1); if (!fine && r.rd.tris[0].some((x) => x > 0)) fine = i; if (r.rd.pictures.ripe === 1) all = i; } expect(fine).toBeGreaterThan(0); expect(all).toBeGreaterThan(fine); expect(fine).toBeLessThan(200); r.scene.close();
  }, 30_000);

  test("while the page had it paused, it stays paused", async () => {
    let back = false; const { s, scene } = here(opened({ onLost: (g) => { back = !g; } }, stage(), true)); scene.pause(); s.take(); s.give(); await until(() => back); const n = s.draws; frames(30); expect(s.draws).toBe(n); scene.resume(); frames(3); expect(s.draws).toBeGreaterThan(n); scene.close();
  }, 30_000);
});

describe("a ride that is left alone", () => {
  test("a tab that sleeps for an hour comes back to the second it left", () => {
    const r = opened(); r.scene.begin(197); frames(60 * 6); r.scene.letGo(); frames(60 * 6); r.scene.keepGoing(); frames(60 * 9); expect(r.scene.now.phase).toBe("away"); const { h, t } = r.scene.now; frames(1, 3_600_000); expect(r.scene.now.phase).toBe("away"); expect(r.scene.now.t - t).toBeLessThan(0.05); expect(r.scene.now.h / h).toBeLessThan(1.05); r.scene.close();
  });

  test("a slow picture doesn't slow the evening", () => {
    const timed = (gap: number) => { const r = opened(); r.scene.begin(19.6); let n = 0; while (r.scene.now.phase !== "here" && n < 1e4) { frames(1, gap); n++; if (r.scene.now.phase === "guess") r.scene.letGo(); } r.scene.close(); return n * gap; }, quick = timed(1000 / 60), slow = timed(140);
    expect(Math.abs(slow - quick)).toBeLessThan(450); // a picture or two
  });

  test("put away and brought out again, nothing has gone by", () => {
    const r = here(opened()), { t } = r.scene.now, n = r.pictures.length; r.s.size(0, 0); (r.scene as unknown as { measure(): void }).measure(); frames(200); expect(r.pictures.length).toBe(n); r.s.size(1440, 900); frames(2); expect(r.pictures.length).toBeGreaterThan(n); expect(r.scene.now.t - t).toBeLessThan(0.1); r.scene.close();
  });
});

describe("a phone that is turned round", () => {
  test("the eyes come round to it and nothing starts again", () => {
    const r = here(opened({}, stage(390, 844))), turn = (w: number, h: number) => { r.s.size(w, h); (r.scene as unknown as { measure(): void }).measure(); };
    for (const [w, h] of [[844, 390], [390, 844], [844, 390]]) {
      const { h: high, look, t } = r.scene.now; turn(w, h); let last = look; for (let i = 0; i < 90; i++) { frames(1); expect(Math.abs(r.scene.now.look - last)).toBeLessThan(0.02); last = r.scene.now.look; }
      expect(r.scene.now.phase).toBe("here"); expect(r.scene.now.h).toBe(high); expect(r.scene.now.t - t).toBeCloseTo(1.5, 1); expect(r.s.canvas.width / r.s.canvas.height).toBeCloseTo(w / h, 1);
    } r.scene.close();
  });

  test("with less motion it is simply the other way round", () => {
    const r = opened({ calm: true }, stage(390, 844)); r.scene.begin(19.6); frames(40); r.scene.skip(); r.scene.skip(); r.scene.skip(); frames(40); r.s.size(844, 390); (r.scene as unknown as { measure(): void; dirty: boolean }).measure(); r.scene.turn(0, 0); frames(40); const a = r.scene.now.look, b = opened({ calm: true }, stage(844, 390)); b.scene.begin(19.6); frames(40); b.scene.skip(); b.scene.skip(); b.scene.skip(); frames(40); expect(a).toBeCloseTo(b.scene.now.look, 3); r.scene.close(); b.scene.close();
  });
});

describe("the end, and the next one", () => {
  test("after close() it does nothing, listens to nothing, and doesn't mind being asked", async () => {
    const r = here(opened()), n = r.s.draws, shown = r.pictures.length; r.scene.close(); r.scene.close(); expect(r.s.listeners()).toBe(0);
    r.scene.begin(3); r.scene.lantern(2); r.scene.letGo(); r.scene.skip(); r.scene.keepGoing(); r.scene.pull(5000); r.scene.home(); r.scene.turn(3, 3); r.scene.resume(); r.scene.pause(); r.scene.resume(); r.scene.finer(finer); expect(r.scene.meet(700, 400)).toBeNull();
    frames(60); expect(r.s.draws).toBe(n); expect(r.pictures.length).toBe(shown); expect(queue.size).toBe(0); await expect(r.scene.still({ daily: 3, w: 10, h: 10, shot: "down" })).rejects.toThrow(); expect(() => new Renderer(r.s.canvas)).toThrow("closed");
  });

  test("somebody else can begin from anywhere, and gets the same evening the first one would have", () => {
    const evening = (r: ReturnType<typeof opened>, daily: number) => { r.moments.length = 0; r.scene.begin(daily); r.scene.lantern(12); const track: number[] = []; for (let i = 0; i < 60 * 40; i++) { frames(1); if (i === 400) r.scene.letGo(); track.push(r.scene.now.h); } return { track, moments: [...r.moments] }; };
    const fresh = opened(), want = evening(fresh, 3.2); fresh.scene.close();
    for (const where of ["here", "visit", "away", "top", "guess"]) {
      const r = here(opened(), 900); if (where === "visit") { r.scene.pull(2e5); frames(100); } if (where === "away" || where === "top") { r.scene.keepGoing(); frames(200); } if (where === "top") for (let i = 0; i < 9; i++) { r.scene.skip(); frames(5); } if (where === "guess") { r.scene.begin(4); frames(400); }
      const got = evening(r, 3.2); expect(got.moments.filter((m) => m !== "lit")).toEqual(want.moments.filter((m) => m !== "lit")); got.track.forEach((h, i) => { if (Math.min(...[-1, 0, 1].map((k) => Math.abs(h - (want.track[i + k] ?? h)))) > 0.02) throw new Error(`${where}: ${h} and not ${want.track[i]} after ${i / 60} s`); /* give or take a picture */ }); r.scene.close();
    }
  }, 30_000);
});

describe("what the page can write beside", () => {
  for (const [w, h] of [[1440, 900], [390, 844]]) test(`everybody with a name, while they go by, at ${w}×${h}`, () => {
    const r = here(opened({}, stage(w, h))); r.scene.keepGoing(); r.pictures.length = 0; let i = 0; while (r.scene.now.phase !== "top" && i++ < 60 * 40) frames(1); const seen = new Map<string, { n: number; daily: number; h: number }>();
    for (const n of r.pictures) { expect(n.at.by.length).toBeLessThanOrEqual(2); for (const b of n.at.by) { const p = b.at!; expect(p.x).toBeGreaterThanOrEqual(0); expect(p.x).toBeLessThanOrEqual(w); expect(p.y).toBeGreaterThanOrEqual(0); expect(p.y).toBeLessThanOrEqual(h); expect(p.d).toBeLessThan(9.1); const q = seen.get(b.name) ?? { n: 0, daily: b.daily, h: n.h }; q.n++; seen.set(b.name, q); } }
    expect([...seen.keys()]).toEqual(["Shah Rukh Khan", "Cristiano Ronaldo", "Taylor Swift", "Jeff Bezos"]); for (const q of seen.values()) { expect(q.n / 60).toBeGreaterThan(0.7); expect(q.h).toBeLessThan(q.daily); } expect(r.scene.now.stop?.name).toBe("Elon Musk"); expect(r.scene.now.at.stop).not.toBeNull(); expect(r.scene.now.at.by).toHaveLength(0);
    r.pictures.length = 0; r.scene.home(); frames(60 * 8); expect(r.pictures.every((n) => n.at.by.length === 0 && n.cold)).toBe(true); expect(r.scene.now.phase).toBe("here"); r.scene.close();
  });
});

describe("next to nothing, and more than nearly anybody", () => {
  for (const [w, h] of [[1440, 900], [390, 844]]) for (const daily of [0.05, 0.5, 3000, 5_000_000]) test(`$${daily} a day at ${w}×${h}`, () => {
    const r = opened({}, stage(w, h)); r.scene.begin(daily); frames(60 * 6); r.scene.letGo(); let i = 0; while (!(r.scene.now.phase === "here" && r.scene.now.waiting) && i++ < 60 * 60) frames(1); expect(r.scene.now.h).toBeCloseTo(daily, daily < 10 ? 6 : 0); expect(r.moments.slice(-3)).toEqual(["cold", "arrive", "other"]);
    r.scene.keepGoing(); i = 0; while (r.scene.now.phase !== "top" && i++ < 60 * 60) frames(1); frames(60 * 4); expect(r.moments.at(-1)).toBe("top"); r.scene.home(); i = 0; while (r.scene.now.phase !== "here" && i++ < 60 * 30) frames(1); expect(r.scene.now.h).toBeCloseTo(daily, daily < 10 ? 6 : 0);
    for (const n of r.pictures) { const all = [n.t, n.h, n.speed, n.look, n.near, ...[...Object.values({ ...n.at, by: null }), ...n.at.by.map((b) => b.at)].flatMap((s) => (s ? [s.x, s.y, s.d] : []))]; if (!all.every(Number.isFinite)) throw new Error(JSON.stringify(n)); } r.scene.close();
  });
});
