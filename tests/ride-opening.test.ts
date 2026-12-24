import { describe, expect, test } from "bun:test";
import { gather, type News } from "../src/ride/gather";
import { Renderer } from "../src/ride/render";
import { headOf, unpack } from "../src/ride/unpack";
import { build, FACTS } from "../src/ride/world";

const disk = (n: string) => Bun.file(new URL(`../src/ride/${n}`, import.meta.url).pathname), first = await disk("people.bin").arrayBuffer(), finer = await disk("people-fine.bin").arrayBuffer();
/** a server with both files on it, unless one of them is missing */
const serve = (missing = "") => { const s = Bun.serve({ port: 0, fetch: (q) => { const n = new URL(q.url).pathname.slice(1); return n === missing ? new Response("", { status: 404 }) : new Response(n === "first" ? first : finer); } }); return { people: ["first", "finer"].map((n) => s.url.href + n), stop: () => s.stop(true) }; };

/** a GPU that keeps count of what it is handed, and has nothing to say */
function counting() {
  const handed: number[] = []; let programs = 0;
  const gl: Record<string, unknown> = { MAX_VERTEX_TEXTURE_IMAGE_UNITS: 1, MAX_TEXTURE_SIZE: 2, MAX_SAMPLES: 3,
    getParameter: (q: number) => [0, 16, 8192, 4][q] ?? 0, getExtension: (n: string) => (n === "KHR_parallel_shader_compile" ? { COMPLETION_STATUS_KHR: 99 } : {}), isContextLost: () => false,
    getProgramParameter: (_: unknown, q: number) => { if (q !== 99) asked++; return true; }, createProgram: () => ({ n: programs++ }),
    bufferData: (_: number, d: number | ArrayBufferView) => { if (typeof d !== "number") handed.push(d.byteLength); }, bufferSubData: (_k: number, _o: number, d: Uint8Array, s: number, n: number) => { handed.push(n * d.BYTES_PER_ELEMENT); void s; },
    texSubImage2D: (_t: number, _l: number, _x: number, _y: number, w: number, h: number) => { handed.push(w * h * 16); } };
  let asked = 0; const all = new Proxy(gl, { get: (o, k: string) => (k in o ? o[k] : /^[A-Z_0-9]+$/.test(k) ? 1000 : () => ({})) });
  return { canvas: { width: 1, height: 1, getContext: () => all } as unknown as HTMLCanvasElement, handed, asked: () => asked };
}

describe("opening it doesn't hold the page up", () => {
  test("the worker's errand comes back with the same crowd, and says how far along it is", async () => {
    const at = serve(), news: News[] = [];
    try { await gather({ facts: structuredClone(FACTS), people: at.people }, (n) => news.push(structuredClone(n))); } finally { at.stop(); }
    const seats = news.find((n) => n.kind === "seats"), people = news.flatMap((n) => (n.kind === "people" ? [n] : [])), along = news.flatMap((n) => (n.kind === "along" ? [n.done] : [])), here = build();
    expect(news.some((n) => n.kind === "failed")).toBe(false); expect(people.map((n) => n.last)).toEqual([false, true]);
    // the first file is enough to begin with, and the second only has more of the same people
    expect(Bun.hash(people[0].people.corners)).toBe(Bun.hash(unpack(first).corners)); const had = new Set(people[0].people.levels.map((l) => `${l.who} ${l.level}`)); for (const l of people[1].people.levels) expect(had.has(`${l.who} ${l.level}`)).toBe(false);
    if (seats?.kind !== "seats") throw new Error("nobody sat down");
    for (const k of ["a", "b", "pos", "rank"] as const) expect(Bun.hash(seats.seats[k])).toBe(Bun.hash(here[k]));
    expect(along.length).toBeGreaterThan(4); expect(along.at(-1)).toBe(1); expect(along.every((x, i) => !i || x >= along[i - 1])).toBe(true);
  }, 30_000);

  test("when the first file doesn't come, it says so; when only the finer one doesn't, that's how it stays", async () => {
    for (const [missing, end] of [["first", { kind: "failed", why: "the people didn't come: 404" }], ["finer", { kind: "enough" }]] as const) {
      const at = serve(missing), news: News[] = []; try { await gather({ facts: FACTS, people: at.people }, (n) => news.push(n)); } finally { at.stop(); }
      expect(news.at(-1)).toEqual(end); expect(news.filter((n) => n.kind === "people").length).toBe(missing === "first" ? 0 : 1);
    }
  }, 30_000);

  test("what has to come first is under a megabyte, and all of it under two and a half", async () => {
    // what the page itself takes on the way, squeezed as a server does it: words, styles and scripts; and the letters. Measured on a build
    const PAGE = 195_000, LETTERS = 115_000, late = (await disk("people-last.bin").arrayBuffer()).byteLength + (await disk("hand.bin").arrayBuffer()).byteLength;
    expect(first.byteLength + PAGE).toBeLessThan(1_000_000); expect(first.byteLength + finer.byteLength + late + PAGE + LETTERS).toBeLessThan(2_500_000); expect(headOf(first).head.shapes.length).toBeGreaterThan(10);
  });

  test("the GPU gets everything by the spoonful, and isn't asked about a shader before its time", () => {
    const g = counting(), rd = new Renderer(g.canvas), crowd = build(); expect(g.asked()).toBe(0); expect(rd.compiled()).toBe(true); expect(g.asked()).toBe(0);
    let most = 0, steps = 0; for (const _ of rd.fill(crowd, unpack(first))) { most = Math.max(most, g.handed.splice(0).reduce((a, b) => a + b, 0)); steps++; }
    expect(most).toBeLessThanOrEqual(1 << 20); expect(steps).toBeGreaterThan(50); expect(g.asked()).toBe(0);
    let each = 0; for (const _ of rd.check()) { expect(g.asked() - each).toBeLessThanOrEqual(1); each = g.asked(); } expect(each).toBeGreaterThan(10);
  }, 30_000);
});
