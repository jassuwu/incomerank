/**
 * bake.ts: everybody in cast.ts, and your own legs → ../people.json, ../people.bin, ../people-fine.bin and ../people-last.bin.
 *   bun bake.ts                  dress whoever changed, light everybody again if the recipe changed, write
 *   bun bake.ts --drape a,b      dress these again whatever happened (--drape all): when a shared recipe for clothes changes
 *   bun bake.ts --part 0/4       only those, and write nothing: for doing it in bites
 *   bun bake.ts --stale          write what there is, make nothing
 * Dressed people are kept in ~/.cache/people-real/draped (cloth takes seconds), lit ones in …/built.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { serialize, deserialize } from "bun:jsc";
import { CAST, YOURS } from "./cast";
import { build, drape, LEVELS, type Built, type Draped, type Person, type Mesh } from "./person";
import { sculpt, type Cast } from "./sculpt";
import { ME } from "./me";
import { pack, type Shape } from "./pack";
import { SLOT, ZONES } from "./geom";
import { FIRST, posture } from "../company";
import type { Field } from "../unpack";

const HERE = import.meta.dir, KEEP = `${homedir()}/.cache/people-real/`, arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : ""; }, has = (n: string) => process.argv.includes(n);
mkdirSync(KEEP + "draped", { recursive: true }); mkdirSync(KEEP + "built", { recursive: true });
const again = arg("--drape"), part = arg("--part"), stale = has("--stale"), H = (s: string) => Bun.hash(s).toString(36), read = (f: string) => readFileSync(`${HERE}/${f}`, "utf8");
const lines = new Map(read("cast.ts").split(/\n  \{\n    id: "/).slice(1).map((t) => [t.slice(0, t.indexOf('"')), t.split("\n  },")[0]] as [string, string]));
/** your own legs, finest first. The first of them comes with everybody else's close-ups */
const MINE = [28000, 9000];
/** the ones you wake up right next to are a little finer than the rest, and so is the first you see of them */
const isFirst = (id: string) => FIRST.includes(id), share = (id: string) => (isFirst(id) ? 1 : 0.8);
// their light can be moved, and more or less of them kept, without dressing them again
const text = (id: string): string => (lines.get(id) ?? id).replace(/ worn: \[[^\]]*\],/, ""), own = (o: Person) => text(o.id).replace(/like\("([\w-]+)"\)/, (_, id) => text(id)), dressed = (o: Person) => o.make ? H(read("alone.ts") + read("things.ts") + read("geom.ts")) : H(own(o).replace(/light: \{ at: .*?\}(?=, move|, things|,? ?\n|$)/s, "").replace(/rich: [\d.]+,? ?/, "")), recipe = H(read("person.ts").split("/* ── from everything to a little ── */")[1].replace(/\n {2}(  )?if \(o\.make\) .*?(?=\n {2}\S)/gs, "") + read("rays.ts") + read("far.ts") + read("things.ts").split("/* ── lights.")[1].split("export const radio")[0]), lit = (o: Person) => H((o.make ? dressed(o) : own(o)) + recipe + share(o.id));
async function kept<T>(dir: string, id: string, key: string, make: () => T | Promise<T>, force = false): Promise<T> {
  const D = KEEP + dir + "/", f = `${D}${id}.${key}.bin`; if (!force && existsSync(f)) return deserialize(readFileSync(f)) as T;
  if (stale) { const g = readdirSync(D).find((x) => x.startsWith(id + ".")); if (g) return deserialize(readFileSync(D + g)) as T; }
  const v = await make(); for (const g of readdirSync(D)) if (g.startsWith(id + ".")) rmSync(D + g); writeFileSync(f, Buffer.from(serialize(v))); return v;
}
const legs = () => kept<Cast>("built", "me", H(read("me.ts") + read("sculpt.ts") + read("sdf.ts") + MINE), () => sculpt(ME(), MINE));
let cast = CAST.filter((o) => o.id !== "me"); if (part) { const [k, n] = part.split("/").map(Number); cast = cast.filter((_, i) => i % n === k); if (k === n - 1) await legs(); }
const made: Built[] = [], t0 = performance.now();
for (const o of cast) {
  const redo = again === "all" || again.split(",").includes(o.id);
  made.push(await kept("built", o.id, lit(o), async () => { const d = await kept<Draped>("draped", o.id, dressed(o), () => drape(o), redo), b = await build({ ...o, rich: (o.rich ?? 1) * share(o.id) }, d); console.log(b.stats); return b; }, redo));
}
console.log(`made in ${((performance.now() - t0) / 1000).toFixed(0)}s`); if (part) process.exit(0);

/* ── a corner: twenty bytes. ../render.ts reads them, ../body.ts says what they mean ── */
const STRIDE = 20, me = await legs(), most = (p: Float32Array) => p.reduce((a, x) => Math.max(a, Math.abs(x)), 0), SCALE = Math.ceil(Math.max(most(me.p), ...made.flatMap((b) => b.meshes.map((m) => most(m.p)))) * 1.01 * 20) / 20;
/** a place (32767 is SCALE metres), what it is made of, how far along the thread, which way it faces (folded into two), how much sky it sees, its own lamp, how much of it is head, right arm and left arm, and where on the cloth or the face it is, `fine` to the nearest quarter of a centimetre */
const corner = (fine: boolean): Field[] => [[0, "i16", 16, "on"], [2, "i16", 16, "on"], [4, "i16", 16, "on"], [6, "u8", 1, "same"], [7, "u8", 2, "mid"], [8, "i8", fine ? 3 : 4, "mid"], [9, "i8", fine ? 3 : 4, "mid"], [10, "u8", 6, "mid"], [12, "u8", 4, "mid"], [13, "u8", 17, "mid"], [14, "u8", 17, "mid"], [15, "u8", 17, "mid"], [16, "i16", fine ? 1 : 3, "on"], [18, "i16", fine ? 1 : 3, "on"]];
interface Corner { p: ArrayLike<number>; n: ArrayLike<number>; zone: number; s?: number; ao: number; lamp: number; head?: number; right: number; left: number; uv?: [number, number] }
const c1 = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x)), byte = (x: number) => Math.round(c1(x) * 255);
function corners(n: number, at: (i: number) => Corner): Uint8Array {
  const b = new Uint8Array(n * STRIDE), dv = new DataView(b.buffer);
  for (let i = 0; i < n; i++) {
    const o = i * STRIDE, c = at(i), l = Math.abs(c.n[0]) + Math.abs(c.n[1]) + Math.abs(c.n[2]) || 1; let x = c.n[0] / l, z = c.n[2] / l; if (c.n[1] < 0) { const w = x; x = (1 - Math.abs(z)) * (w < 0 ? -1 : 1); z = (1 - Math.abs(w)) * (z < 0 ? -1 : 1); }
    for (let k = 0; k < 3; k++) dv.setInt16(o + k * 2, Math.round((c.p[k] / SCALE) * 32767), true); b[o + 6] = c.zone; b[o + 7] = c1(Math.round((c.s ?? 0) * 100), 0, 255); dv.setInt8(o + 8, Math.round(x * 127)); dv.setInt8(o + 9, Math.round(z * 127));
    b[o + 10] = byte(c.ao); b[o + 12] = byte(Math.sqrt(c1(c.lamp))); b[o + 13] = byte(c.head ?? 0); b[o + 14] = byte(c.right); b[o + 15] = byte(c.left); for (let k = 0; k < 2; k++) dv.setInt16(o + 16 + k * 2, Math.round(c1(c.uv?.[k] ?? 0, -32767, 32767)), true);
  } return b;
}
const cornersOf = (m: Mesh) => corners(m.slot.length, (i) => { const l = m.life[i], face = m.slot[i] === SLOT.face ? 3200 : 400; return { p: m.p.subarray(i * 3), n: m.n.subarray(i * 3), zone: ZONES[m.slot[i]], s: m.paint[i] / 25 /* the packer keeps this byte to the nearest two */, ao: m.ao[i], lamp: m.glow[i], head: l > 0 ? l : 0, right: l < 0 && l >= -1 ? -l : 0, left: l < -1 ? -l - 1 : 0, uv: [m.uv[i * 2] * face, m.uv[i * 2 + 1] * face] }; });
/** the last one you meet can move: after the twenty bytes, how far each corner is from there a moment later, then from that to the two after, with its lamp; and which way it faces by then, with how much sky it sees */
const MOVING = 56, MOVES: Field[] = [0, 1, 2].flatMap((k) => [[20 + k * 8, "i16", 16, "mid"], [22 + k * 8, "i16", 16, "mid"], [24 + k * 8, "i16", 16, "mid"], [26 + k * 8, "i16", 514, "mid"], [44 + k * 4, "i8", 2, "mid"], [45 + k * 4, "i8", 2, "mid"], [46 + k * 4, "i8", 2, "mid"], [47 + k * 4, "i8", 5, "mid"]] as Field[]);
function moving(m: Mesh): Uint8Array {
  const still = cornersOf(m), n = m.slot.length, b = new Uint8Array(n * MOVING), dv = new DataView(b.buffer), shine = (x: number) => Math.sqrt(c1(x)), [L, H, U] = m.later!;
  for (let i = 0; i < n; i++) {
    b.set(still.subarray(i * STRIDE, (i + 1) * STRIDE), i * MOVING); for (const [k, [a, z]] of [[m, L], [L, H], [L, U]].entries()) {
      const o = i * MOVING + 20 + k * 8, q = i * MOVING + 44 + k * 4; for (let j = 0; j < 3; j++) { dv.setInt16(o + j * 2, Math.round(((z.p[i * 3 + j] - a.p[i * 3 + j]) / SCALE) * 32767), true); dv.setInt8(q + j, Math.round((z.n[i * 3 + j] - a.n[i * 3 + j]) * 63)); }
      dv.setInt16(o + 6, Math.round((shine(z.glow[i]) - shine(a.glow[i])) * 32767), true); dv.setInt8(q + 3, Math.round((c1(z.ao[i]) - c1(a.ao[i])) * 127)); }
  } return b;
}
/** only the corners these levels use, for a file that doesn't have the others */
function only(who: number, all: Uint8Array, levels: { level: number; tris: Uint32Array }[]): Shape {
  const num = new Map<number, number>(), index = levels.map(({ level, tris }) => ({ level, index: tris.map((q) => { let j = num.get(q); if (j === undefined) num.set(q, (j = num.size)); return j; }) })), b = new Uint8Array(num.size * STRIDE); for (const [q, j] of num) b.set(all.subarray(q * STRIDE, (q + 1) * STRIDE), j * STRIDE); return { who, corners: b, levels: index };
}
/* what comes first is enough for the whole evening. What comes after is the same people from up close */
const files: Shape[][] = [[], [], []]; const ME_AT = made.length;
const thing = (id: string) => !!CAST.find((c) => c.id === id)!.make;
made.forEach((b, who) => b.meshes.forEach((m, k) => { if (m.later) { files[2].push({ who, corners: moving(m), levels: m.levels.map((l) => ({ level: l.level, index: l.tris })) }); return; } const all = cornersOf(m); if (thing(b.id)) files[1].push(only(who, all, m.levels)); else if (k) files[0].push(only(who, all, m.levels)); else if (isFirst(b.id)) { files[0].push(only(who, all, m.levels.slice(1))); files[1].push(only(who, all, m.levels.slice(0, 1))); } else files[1].push(only(who, all, m.levels)); }));
{ const all = corners(me.zone.length, (i) => ({ p: me.p.subarray(i * 3), n: me.n.subarray(i * 3), zone: me.zone[i], s: me.s[i], ao: me.ao[i], lamp: me.lamp[i] / 40, right: me.right[i], left: me.left[i] })); me.levels.forEach((tris, level) => files[level ? 0 : 1].push(only(ME_AT, all, [{ level, tris }]))); }

/* ── and what there is to know about each of them ── */
const r3 = (v: ArrayLike<number>) => Array.from(v, (x) => +x.toFixed(3)), rad = Math.PI / 180, legsAre = ME();
/** a ball round everything they do whichever way they are turned; and how much of the ground they and their things take up, from what to what height */
function room(p: Float32Array) {
  let lo = 9, hi = -9, wide = 0; for (let i = 0; i < p.length; i += 3) { lo = Math.min(lo, p[i + 1]); hi = Math.max(hi, p[i + 1]); wide = Math.max(wide, Math.hypot(p[i], p[i + 2])); }
  let x = 0, z = 0; for (let k = 1; k < 400; k++) { let far = 0, f = 0; for (let i = 0; i < p.length; i += 3) { const d = (p[i] - x) ** 2 + (p[i + 2] - z) ** 2; if (d > far) { far = d; f = i; } } x += (p[f] - x) / (k + 1); z += (p[f + 2] - z) / (k + 1); } let r = 0; for (let i = 0; i < p.length; i += 3) r = Math.max(r, Math.hypot(p[i] - x, p[i + 2] - z));
  return { round: { y: +((lo + hi) / 2).toFixed(3), r: +(Math.hypot(wide, (hi - lo) / 2) * 1.06).toFixed(3) }, foot: r3([x, z, r]), tall: r3([lo, hi]) };
}
/** which way somebody looks, from the skin round their eyes and nose, and the top of their neck, which is what the head turns on */
function facing(m: Mesh) {
  const at = [0, 0, 0], to = [0, 0, 0]; let k = 0; for (let i = 0; i < m.slot.length; i++) if (m.slot[i] === SLOT.face && Math.abs(m.uv[i * 2] - 0.5) < 0.2 && Math.abs(m.uv[i * 2 + 1] - 0.5) < 0.16) { k++; for (let j = 0; j < 3; j++) { at[j] += m.p[i * 3 + j]; to[j] += m.n[i * 3 + j]; } }
  if (!k) return {}; const l = Math.hypot(...to), f = to.map((x) => x / l), up = [-f[0] * f[1], 1 - f[1] * f[1], -f[2] * f[1]], u = Math.hypot(...up) || 1; return { face: { at: r3(at.map((x, j) => x / k - 0.115 * f[j] - (0.07 * up[j]) / u)), to: r3(f) } };
}
const people = made.map((b) => {
  const o = CAST.find((c) => c.id === b.id)!, hand = o.move?.hand, amp = (o.move?.amp ?? 3) * rad, axis = r3(b.axis);
  return { name: b.id, souls: o.souls ?? 1, posture: posture(b.id), ...(o.make ? {} : { hairdo: o.hat && o.hat !== "kufi" ? "none" : o.hat ? "buzz" : o.hair, ...(o.also?.[0] ? { second: o.also[0].hair } : {}), ...(o.beard ? { beard: o.beard } : {}), ...(o.worn?.length ? { worn: o.worn } : {}) }), wear: o.tint?.wear ?? "plain", hair: o.make ? "dark" : o.tint?.hair === "white" || (!o.tint?.hair && o.body.age > 68) ? "white" : o.tint?.hair === "grey" || (!o.tint?.hair && o.body.age > 52) ? "grey" : "any" /* how fair it can be is theirs: ../origins.ts */, light: { at: r3(b.light), kind: o.light.kind }, ...(o.beams ? { beams: o.beams } : {}), ...(o.round ? { spins: o.round } : {}),
    pivots: { head: r3(b.head), chest: r3(b.chest), armR: r3(b.pivot[0]), armL: r3(b.pivot[1]), axisR: axis, axisL: axis, swing: o.turns ? [0, 1, 1, -o.turns.every] : r3([(o.move?.head ?? 2) * rad, hand === "R" || hand === "both" ? amp : 0, hand === "L" || hand === "both" ? amp : 0, o.move?.every ?? 3]), sway: o.move?.sway ?? 0 },
    ...(b.later ? { later: b.later.map((at, k) => ({ at: r3(at), lids: o.later![k].lids ?? 0.72 })), yours: r3(YOURS.map((x) => x * (o.body.tall ?? 1.65))) } : {}), ...(o.make ? {} : facing(b.meshes[0])), lids: o.pose.lids ?? 0.72, tops: r3([b.vTop[SLOT.top] || 9, b.vTop[SLOT.bottom] || 9, b.vTop[SLOT.over] || 9]), ...room((b.meshes[1] ?? b.meshes[0]).p) };
});
const you = { name: "me", souls: 1, posture: "sit", wear: "plain", hair: "dark", light: { at: legsAre.light.at, kind: "lamp" }, pivots: { head: [0, 9, 0], chest: [0, 9, 0], armR: r3(legsAre.knees[0]), armL: r3(legsAre.knees[1]), axisR: r3(legsAre.axes[0]), axisL: r3(legsAre.axes[1]), swing: [0, legsAre.swing, legsAre.swing, 1], sway: 0 }, lids: 1, tops: [9, 9, 9], ...room(me.p) };
const out = files.map((f, k) => pack(f, k > 1 ? MOVING : STRIDE, [...corner(k > 0), ...(k > 1 ? MOVES : [])])), json = JSON.stringify({ levels: LEVELS.length, scale: SCALE, people: [...people, you] });
writeFileSync(`${HERE}/../people.bin`, out[0]); writeFileSync(`${HERE}/../people-fine.bin`, out[1]); writeFileSync(`${HERE}/../people-last.bin`, out[2]); writeFileSync(`${HERE}/../people.json`, json);
const kb = (n: number) => `${(n / 1000).toFixed(0)} kB`, spread = (k: number) => { const t = made.map((b) => (b.meshes[k >> 1]?.levels[k & 1].tris.length ?? 0) / 3).sort((a, b) => a - b); return `${t[0]}–${t[t.length >> 1]}–${t[t.length - 1]}`; };
console.log(`${people.length} people. Triangles, fewest–middle–most: ${LEVELS.map((_, k) => spread(k)).join(", ")}; you ${me.levels.map((l) => l.length / 3).join(", ")}. ${SCALE} m\n${kb(out[0].length)} to begin with, ${kb(out[1].length)} after, ${kb(out[2].length)} for the last of them, ${kb(json.length)} about them`);
