import { beforeAll, describe, expect, test } from "bun:test";
import { CHILD, PEOPLE, named } from "../src/ride/cast";
import { Director } from "../src/ride/director";
import { MOST, Near, TALLNESS, WHO, budgetFor, eyeOf } from "../src/ride/near";
import { CROWD_F, FINEST, LISTS, PICTURE_F, REACH, ROOM, SIDES, SIZES, WIDE, plan, reaches, sidesOf, sitters, type Plan } from "../src/ride/pictures";
import { Renderer, type View } from "../src/ride/render";
import { lastOf } from "../src/ride/scene";
import { unpack, type Unpacked } from "../src/ride/unpack";
import { ACCENTS } from "../src/ride/wear";
import { build, type Crowd } from "../src/ride/world";

/* Whoever is a little way off is a picture of themselves: pictures.ts takes them, near.ts says who. */
const file = async (n: string) => unpack(await Bun.file(new URL(`../src/ride/${n}.bin`, import.meta.url).pathname).arrayBuffer());
let crowd: Crowd, first: Unpacked, fine: Unpacked, kinds: number[], reach: Float32Array;
beforeAll(async () => { crowd = build(); [first, fine] = await Promise.all([file("people"), file("people-fine")]); kinds = sitters(crowd.ch); reach = new Float32Array(64 * SIDES.length * REACH); for (const _ of reaches(first, kinds, reach)); }, 30_000);
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** so many ways of looking at somebody, spread evenly all the way round */
const ways = (n: number) => Array.from({ length: n }, (_, i) => { const y = 1 - (2 * (i + 0.5)) / n, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [r * Math.sin(a), y, r * Math.cos(a)]; });

describe("from which sides", () => {
  test("wherever you are, one of them is near, and nearer from above, where the ride looks from most", () => {
    const off = (d: number[]) => { const { who, much } = sidesOf(d); return (Math.acos(Math.min(1, dot(SIDES[who[much.indexOf(Math.max(...much))]], d))) * 180) / Math.PI; };
    for (const d of ways(4000)) expect(off(d)).toBeLessThan(d[1] > 0.05 ? 24 : 42);
  });
  test("going round somebody, none of the three comes or goes all at once", () => {
    for (const d of ways(4000)) {
      const to = d.map((q, i) => q + [1e-4, -7e-5, 4e-5][i]), l = Math.hypot(...to), much = new Map<number, number>(), a = sidesOf(d), b = sidesOf(to.map((q) => q / l)); expect(a.much[0] + a.much[1] + a.much[2]).toBeCloseTo(1, 9); expect(Math.min(...a.much)).toBeGreaterThan(-1e-9);
      a.who.forEach((k, j) => much.set(k, (much.get(k) ?? 0) + a.much[j])); b.who.forEach((k, j) => much.set(k, (much.get(k) ?? 0) - b.much[j])); for (const x of much.values()) expect(Math.abs(x)).toBeLessThan(2e-3);
    }
  });
});

describe("where they go", () => {
  const check = (p: Plan) => { const taken = new Uint8Array(((p.w >> 3) + 1) * ((p.h >> 3) + 1)); for (const k of kinds) for (let s = 0; s < SIDES.length; s++) { const [x, y, w, h] = p.cells.subarray((k * SIDES.length + s) * 4, (k * SIDES.length + s) * 4 + 4); if ((x | y | w | h) & 7) throw new Error("not on an eighth"); if (w < 8 || h < 8 || w > 1023 || h > 1023 || x + w > p.w || y + h > p.h) throw new Error("off the edge"); for (let j = y >> 3; j < (y + h) >> 3; j++) for (let i = x >> 3; i < (x + w) >> 3; i++) { if (taken[j * (p.w >> 3) + i]++) throw new Error("two in one place"); } } };
  test("everybody from every side, in no more memory than a phone has", () => {
    const p = plan(kinds, reach, 8192); check(p); expect(p.bytes).toBeLessThanOrEqual(ROOM); expect(ROOM).toBeLessThanOrEqual(32 * 2 ** 20); expect(p.fine).toBeGreaterThan(44); expect(p.fine).toBeLessThanOrEqual(FINEST); expect(kinds.length).toBeGreaterThan(40); expect(SIZES).toBe(4);
  });
  test("and on a GPU that can't have a sheet that big, or has less room, they are smaller", () => { const p = plan(kinds, reach, 2048); check(p); expect(p.h).toBeLessThanOrEqual(2048); const q = plan(kinds, reach, 8192, ROOM / 4); check(q); expect(q.bytes).toBeLessThanOrEqual(ROOM / 4); expect(q.fine).toBeGreaterThan(15); });
  test("nobody sticks out of their own picture", () => { const p = plan(kinds, reach, 8192); for (const k of kinds) for (let s = 0; s < SIDES.length; s++) { const c = k * SIDES.length + s; for (let q = 0; q < 2; q++) { expect(p.from[c * 2 + q]).toBeLessThan(reach[c * REACH + q]); expect(p.from[c * 2 + q] + p.cells[c * 4 + 2 + q] / p.fine).toBeGreaterThan(reach[c * REACH + 3 + q]); } expect(Math.max(-reach[c * REACH + 2], reach[c * REACH + 5])).toBeLessThanOrEqual(PEOPLE[k].round.r + 1e-3); } });
});

/** a GPU that only counts what it is asked to do */
const counting = () => { const n = { draws: 0 }, gl = new Proxy({ getParameter: () => 8192, getExtension: () => ({}), isContextLost: () => false, getProgramParameter: () => true } as Record<string, unknown>, { get: (o, k: string) => (k in o ? o[k] : /^[A-Z_0-9]+$/.test(k) ? 1 : () => { if (/^draw(Arrays|Elements)/.test(k)) n.draws++; return {}; }) }); return { n, canvas: { width: 1, height: 1, getContext: () => gl } as unknown as HTMLCanvasElement }; };
/** "16.4:down" is $16.4 a day, two seconds after the snap; also up, once you look the other way, and rest, when it's yours */
const viewAt = (t: string, w: number, h: number): View => { const [daily, what] = t.split(":"), d = new Director(lastOf(crowd)), run = (s: number) => { for (let i = 0; i < s * 60; i++) d.step(1 / 60); }; d.tall = w < h * 0.8; d.begin(parseFloat(daily)); d.hang(3.8); run(9); d.letGo(); run(({ down: 3.2, up: 8 } as Record<string, number>)[what] ?? 14); return d.view(w / h, 1); };
const VIEWS = ["16.4:down", "50:down", "5:down", "3:rest", "137:up", "16.4:up", "16.4:rest"], SCREENS = [{ name: "a laptop", css: [1440, 900], w: 1440, h: 900, most: 520_000 }, { name: "a dense laptop", css: [1440, 900], w: 2332, h: 1458, most: 1_000_000 }, { name: "a phone", css: [390, 844], w: 780, h: 1688, most: 480_000 }];

describe("who is a picture", () => {
  let rd: Renderer; const g = counting(); let steps: number[] = [];
  beforeAll(() => { rd = new Renderer(g.canvas); for (const work of [rd.fill(crowd, first), rd.more(fine), rd.check()]) for (const _ of work); let was = g.n.draws; steps = []; for (const enough of rd.portraits(first)) if (enough) { steps.push(g.n.draws - was); was = g.n.draws; } }, 30_000);

  test("they are taken a few at a time, in the first seconds, and nothing waits for them", () => { expect(Math.max(...steps)).toBeLessThanOrEqual(4 * (1 + SIZES)); expect(steps.length).toBeLessThan(60 * 9); expect(rd.pictures.ripe).toBe(1); });

  test("a card taken away before there is a plan for them leaves it at that, and doesn't stop the page", () => {
    const c = counting(), it = new Renderer(c.canvas); for (const work of [it.fill(crowd, first), it.check()]) for (const _ of work); (c.canvas.getContext("webgl2") as unknown as { getParameter: () => null }).getParameter = () => null;
    for (const _ of it.portraits(first)); expect(it.pictures.plan).toBeNull(); expect(it.pictures.ripe).toBe(0);
  });

  test("the table has room for the sides and every dye, after the last kind of evening", () => {
    expect(Math.max(...kinds)).toBeLessThan(LISTS); expect(PEOPLE.length).toBeLessThanOrEqual(LISTS); expect(ACCENTS.length).toBeLessThanOrEqual(WIDE * (64 - LISTS - 1)); const f = new Float32Array(rd.pictures.table(rd.pictures.plan!).buffer); expect(f.length).toBe(WIDE * 64 * 4);
    SIDES.forEach((d, i) => { const o = (LISTS * WIDE + i) * 4; expect(dot([f[o], f[o + 1], f[o + 2]], d)).toBeCloseTo(1, 4); }); ACCENTS.forEach((h, i) => { const v = parseInt(h.slice(0, 2), 16) / 255; expect(f[((LISTS + 1) * WIDE + i) * 4]).toBeCloseTo(v * v * (v * 0.3 + 0.7), 5); });
  });

  test("the shader has no list of uniforms and none of the bodies' weave in it, or a browser on a Mac takes five times as long", () => { expect(PICTURE_F).not.toMatch(/uniform[^;]*\[\d+\]/); expect(PICTURE_F).not.toContain("weave("); expect(PICTURE_F.replace(/\/\*[\s\S]*?\*\//g, "").match(/\bin vec|\bflat in\b/g)!.length).toBeLessThan(16); });

  test("how much of somebody a pixel shows is a whole number of quarters, or a GPU makes a chequerboard of them, and no pixel picks a side by chance", () => { expect(PICTURE_F).toContain("alpha = floor(alpha*4.+.5)*.25;"); expect(CROWD_F).toContain("o = vec4(c*h.a+h.rgb,floor(vLeft*4.+.5)*.25);"); expect(PICTURE_F.slice(PICTURE_F.indexOf("void main(){"))).not.toMatch(/h\d\d\(gl_FragCoord/); });

  for (const s of SCREENS) test(`${s.name}: what every view costs, with all the time in the world and with half of it`, () => {
    rd.size(s.w, s.h); const said: string[] = [];
    for (const t of VIEWS) for (const detail of [1, 0.5]) {
      rd.detail = detail; rd.draw(viewAt(t, s.css[0], s.css[1])); const { tris, bodies, pictures } = rd.stats; said.push(`${t} ${detail}: ${Math.round(tris / 1000)}k, ${bodies} bodies, ${pictures} pictures`);
      expect(tris).toBeLessThan(s.most); expect(tris).toBeLessThan(budgetFor(s.w, s.h) * detail + (detail < 1 ? 20_000 : 4000)); // whoever is close costs what they cost
    } rd.detail = 1; console.log(s.name, "\n  " + said.join("\n  "));
  }, 30_000);

  test("everybody tall enough is there, whoever has a body has enough of it to be somebody, and nobody is ever half gone", () => {
    const near = new Near(crowd, PEOPLE.map((p) => p.round), 8), tris = Array.from({ length: 8 }, (_, l) => PEOPLE.map(() => [5500, 3000, 1390, 660, 280, 140, 72, 28][l]));
    for (const room of [1e9, 3e5, 1.2e5]) for (const s of SCREENS) for (const t of VIEWS) {
      const e = eyeOf(viewAt(t, s.css[0], s.css[1]), s.w, s.h); near.look(e, tris, room, 1); const left = new Map<number, [number, number]>(); expect(near.from).toBeCloseTo(9 * Math.sqrt(e.px / 860), 5);
      for (let l = 0; l < 8; l++) for (const [c, k] of near.lists[l].entries()) for (let i = 0; i < k.n; i++) { left.set(k.a[i] & WHO, [1 - ((k.a[i] >>> 20) & 63) / 63, 0]); if (room > 1e6 && c !== named("wheelchair")) expect(l).toBeLessThanOrEqual(2); }
      for (let i = 0; i < near.far.n; i++) { const id = near.far.a[i] & WHO, b = left.get(id); left.set(id, [b?.[0] ?? 0, 1 - (near.far.a[i] >>> 26) / 63]); }
      for (const [id, [body, picture]] of left) { const d = Math.hypot(crowd.pos[id * 3] - e.p[0], crowd.pos[id * 3 + 1] + PEOPLE[crowd.ch[id]].round.y - e.p[1], crowd.pos[id * 3 + 2] - e.p[2]), p = (e.px * TALLNESS) / d; if (p > near.from * 1.16) expect(Math.max(body, picture)).toBe(1); if (p > near.from * 6 && room > 1e6 && p > 62 * 1.3 * Math.sqrt(e.px / 860)) expect(body).toBe(1); }
      expect(left.size).toBeLessThan(MOST); expect([...left.keys()].every((id) => crowd.ch[id] < CHILD)).toBe(true);
    }
  }, 30_000);

  test("whoever is touched has a body, however far off they are, and it comes and goes a little at a time", () => {
    const near = new Near(crowd, PEOPLE.map((p) => p.round), 8), tris = Array.from({ length: 8 }, (_, l) => PEOPLE.map(() => [5500, 3000, 1390, 660, 280, 140, 72, 28][l])), e = eyeOf(viewAt("16.4:down", 1440, 900), 1440, 900); near.look(e, tris, 583_000, 1);
    const far = [0.02, 0.5, 0.98].map((q) => near.far.a[Math.floor(q * near.far.n)]).filter((a) => a >>> 20 === 0).map((a) => a & WHO); expect(far.length).toBeGreaterThan(0);
    for (const id of far) { let was = 0; for (let k = 0; k <= 20; k++) { near.look(e, tris, 583_000, 1, { id, warm: k / 20 }); let body = 0; for (const l of near.lists) for (const w of l) for (let i = 0; i < w.n; i++) if ((w.a[i] & WHO) === id) body = 1 - ((w.a[i] >>> 20) & 63) / 63; expect(body).toBeGreaterThanOrEqual(was); if (k < 2) expect(body).toBeLessThan(1); was = body; const picture = near.far.a.subarray(0, near.far.n).some((a) => (a & WHO) === id); if (k >= 3) { expect(body).toBe(1); expect(picture).toBe(false); } } }
  });

  test("whoever is in a wheelchair keeps their body, and so their wheels, for longer", () => {
    const near = new Near(crowd, PEOPLE.map((p) => p.round), 8), tris = Array.from({ length: 8 }, (_, l) => PEOPLE.map(() => [5500, 3000, 1390, 660, 280, 140, 72, 28][l])), chair = named("wheelchair"); let some = 0;
    for (const s of SCREENS) for (const t of VIEWS) { const e = eyeOf(viewAt(t, s.css[0], s.css[1]), s.w, s.h), fine = Math.sqrt(e.px / 860); near.look(e, tris, 1e9, 1); for (let i = 0; i < near.far.n; i++) { const id = near.far.a[i] & WHO; if (crowd.ch[id] !== chair) continue; some++; const d = Math.hypot(crowd.pos[id * 3] - e.p[0], crowd.pos[id * 3 + 1] + PEOPLE[chair].round.y - e.p[1], crowd.pos[id * 3 + 2] - e.p[2]); expect((e.px * TALLNESS) / d).toBeLessThan(34 * fine); } } expect(some).toBeGreaterThan(20);
  });
  test("and it is one of the coarser ones, with wheels that are more than a pixel wide", () => {
    const near = new Near(crowd, PEOPLE.map((p) => p.round), 8), of = [5500, 3000, 1390, 660, 280, 140, 72, 28], tris = of.map((n) => PEOPLE.map(() => n)), chair = named("wheelchair"); let some = 0;
    for (const t of VIEWS) { const e = eyeOf(viewAt(t, 1440, 900), 1440, 900); near.look(e, tris, 1e9, 1); near.lists.forEach((l, i) => { for (let j = 0; j < l[chair].n; j++) { const id = l[chair].a[j] & WHO, d = Math.hypot(crowd.pos[id * 3] - e.p[0], crowd.pos[id * 3 + 1] + PEOPLE[chair].round.y - e.p[1], crowd.pos[id * 3 + 2] - e.p[2]); if ((e.px * TALLNESS) / d > 60) continue; some++; expect(of[i]).toBeLessThan(1000); } }); } expect(some).toBeGreaterThan(10);
  });

  /* This one is what a wheel without a rim was: somebody 200 pixels tall sat by you, and when the page couldn't keep up they got the body meant for 50 */
  test("whoever is close has as fine a body as their size asks for, and all of it, however little there is to spend", () => {
    const near = new Near(crowd, PEOPLE.map((p) => p.round), 8), of = [5500, 3000, 1390, 660, 280, 140, 72, 28], tris = of.map((n) => PEOPLE.map(() => n)); let some = 0;
    for (const s of SCREENS) for (const t of VIEWS) for (const room of [1e9, 3e5, 1.2e5, 1e4]) {
      const e = eyeOf(viewAt(t, s.css[0], s.css[1]), s.w, s.h), close = 120 * Math.sqrt(e.px / 860), tall = (id: number) => (e.px * TALLNESS) / Math.hypot(crowd.pos[id * 3] - e.p[0], crowd.pos[id * 3 + 1] + PEOPLE[crowd.ch[id]].round.y - e.p[1], crowd.pos[id * 3 + 2] - e.p[2]); near.look(e, tris, room, 1);
      for (let i = 0; i < near.far.n; i++) expect(tall(near.far.a[i] & WHO)).toBeLessThan(close);
      near.lists.forEach((l, i) => l.forEach((k) => { for (let j = 0; j < k.n; j++) { const id = k.a[j] & WHO, p = tall(id); if (p < close * 1.12) continue; some++; expect(k.a[j] >>> 20).toBe(0); expect(of[i]).toBeGreaterThanOrEqual(Math.min(5500, 0.12 * (p * 0.9) ** 2)); expect(i).toBeLessThanOrEqual(1); } }));
    } expect(some).toBeGreaterThan(600);
  }, 30_000);

  test("while they are new, everybody goes over to them bit by bit, and the furthest first", () => {
    const near = new Near(crowd, PEOPLE.map((p) => p.round), 8), tris = Array.from({ length: 8 }, (_, l) => PEOPLE.map(() => [5500, 3000, 1390, 660, 280, 140, 72, 28][l])), e = eyeOf(viewAt("16.4:down", 1440, 900), 1440, 900); let was = Infinity, all = 0, most = 0;
    for (let r = 0; r <= 50; r++) { near.look(e, tris, 583_000, r / 50); if (r === 1) all = near.bodies; if (r > 1) { most = Math.max(most, was - near.bodies); expect(near.bodies).toBeLessThanOrEqual(was * 1.08 + 40); } was = near.bodies; } expect(was).toBeLessThan(200); expect(most).toBeLessThan(all / 5);
  });
});
