/**
 * mh.ts: the MakeHuman body (CC0): base mesh, shape targets, skeleton and skin weights.
 * `makeBody` turns a handful of human facts (age, build, height, where the features lean)
 * into a mesh with a skeleton in it, in metres, standing on y = 0, facing +z, its left at +x.
 *
 * The files are fetched by fetch.ts into ~/.cache/people-real. See LICENCES.md.
 */
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { type V3, clamp } from "./vec";

export const DATA = `${homedir()}/.cache/people-real/src/makehuman/makehuman/data`;

/** the same targets, parsed once: text to numbers is most of the start-up time */
const CACHE = `${homedir()}/.cache/people-real/bin`;

export interface Base { v: Float64Array; n: number; quads: Int32Array; group: Map<string, Set<number>>; faces: Map<string, number[][]> }
let _base: Base | undefined;
export function base(): Base {
  if (_base) return _base;
  const v: number[] = [], faces = new Map<string, number[][]>(), group = new Map<string, Set<number>>();
  let g = "";
  for (const l of readFileSync(`${DATA}/3dobjs/base.obj`, "utf8").split("\n")) {
    if (l.startsWith("v ")) { const p = l.trim().split(/\s+/); v.push(+p[1], +p[2], +p[3]); }
    else if (l.startsWith("g ")) { g = l.slice(2).trim(); if (!faces.has(g)) { faces.set(g, []); group.set(g, new Set()); } }
    else if (l.startsWith("f ")) {
      const q = l.trim().split(/\s+/).slice(1).map((s) => parseInt(s) - 1);
      faces.get(g)!.push(q); for (const i of q) group.get(g)!.add(i);
    }
  }
  const body = faces.get("body")!;
  return (_base = { v: new Float64Array(v), n: v.length / 3, quads: new Int32Array(body.flatMap((q) => (q.length === 4 ? q : [q[0], q[1], q[2], q[2]]))), group, faces });
}

const cache = new Map<string, { i: Int32Array; d: Float32Array } | null>();
export function target(path: string) {
  if (cache.has(path)) return cache.get(path)!;
  const f = `${DATA}/targets/${path}.target`, bin = `${CACHE}/${path.replaceAll("/", "_")}.bin`;
  if (existsSync(bin)) { const a = readFileSync(bin), n = a.readUInt32LE(0), t = { i: new Int32Array(a.buffer.slice(a.byteOffset + 4, a.byteOffset + 4 + n * 4)), d: new Float32Array(a.buffer.slice(a.byteOffset + 4 + n * 4, a.byteOffset + 4 + n * 16)) }; cache.set(path, t); return t; }
  if (!existsSync(f)) { cache.set(path, null); return null; }
  const i: number[] = [], d: number[] = [];
  for (const l of readFileSync(f, "utf8").split("\n")) {
    if (!l || l[0] === "#") continue;
    const p = l.trim().split(/\s+/); if (p.length < 4) continue;
    i.push(+p[0]); d.push(+p[1], +p[2], +p[3]);
  }
  const t = { i: new Int32Array(i), d: new Float32Array(d) }; cache.set(path, t);
  mkdirSync(CACHE, { recursive: true }); writeFileSync(bin, Buffer.concat([Buffer.from(new Uint32Array([i.length]).buffer), Buffer.from(t.i.buffer), Buffer.from(t.d.buffer)]));
  return t;
}

export interface BodySpec {
  sex: number;            // 0 female, 1 male
  age: number;            // years
  weight?: number;        // 0..1, 0.5 average
  muscle?: number;        // 0..1
  height?: number;        // 0..1 for that age and sex
  tall?: number;          // or metres, and the height is found
  proportions?: number;   // 0..1
  /** where the features lean: african, asian, caucasian. Blends are the usual case. */
  from: [number, number, number];
  /** any other target, by path under targets/, with a weight */
  more?: Record<string, number>;
  seed?: number;
}

const tri = (x: number): [number, number, number] => { const hi = Math.max(0, x * 2 - 1), lo = Math.max(0, 1 - x * 2); return [lo, 1 - lo - hi, hi]; };

/** Years to the mix of the four sculpted ages. */
function ages(y: number): [string, number][] {
  const at: [string, number][] = [["baby", 1], ["child", 10], ["young", 25], ["old", 88]];
  if (y <= 1) return [["baby", 1]];
  for (let k = 0; k < 3; k++) if (y <= at[k + 1][1]) { const t = (y - at[k][1]) / (at[k + 1][1] - at[k][1]); return [[at[k][0], 1 - t], [at[k + 1][0], t]]; }
  return [["old", 1]];
}

/** The sculpted targets, mixed: a position for every vertex of the base mesh, helpers and joints included. */
export function morph(s: BodySpec): Float64Array {
  const b = base(), v = b.v.slice();
  const put = (path: string, w: number) => { if (Math.abs(w) < 1e-4) return; const t = target(path); if (!t) return; for (let k = 0; k < t.i.length; k++) { const j = t.i[k] * 3; v[j] += t.d[k * 3] * w; v[j + 1] += t.d[k * 3 + 1] * w; v[j + 2] += t.d[k * 3 + 2] * w; } };
  const sex: [string, number][] = [["female", 1 - s.sex], ["male", s.sex]];
  const mus = tri(s.muscle ?? 0.5), wei = tri(s.weight ?? 0.5), hei = s.height ?? 0.5, pro = s.proportions ?? 0.6;
  const race = ["african", "asian", "caucasian"], sum = s.from[0] + s.from[1] + s.from[2];
  const M = ["minmuscle", "averagemuscle", "maxmuscle"], W = ["minweight", "averageweight", "maxweight"];
  for (const [g, gw] of sex) for (const [a, aw] of ages(s.age)) {
    if (gw * aw === 0) continue;
    race.forEach((r, k) => put(`macrodetails/${r}-${g}-${a}`, (gw * aw * s.from[k]) / sum));
    for (let m = 0; m < 3; m++) for (let w = 0; w < 3; w++) {
      const k = gw * aw * mus[m] * wei[w]; if (!k) continue;
      put(`macrodetails/universal-${g}-${a}-${M[m]}-${W[w]}`, k);
      const h = hei * 2 - 1; put(`macrodetails/height/${g}-${a}-${M[m]}-${W[w]}-${h > 0 ? "max" : "min"}height`, k * Math.abs(h));
      const p = pro * 2 - 1; put(`macrodetails/proportions/${g}-${a}-${M[m]}-${W[w]}-${p > 0 ? "ideal" : "uncommon"}proportions`, k * Math.abs(p));
    }
  }
  for (const [p, w] of Object.entries(s.more ?? {})) {
    if (p.startsWith("*")) { put(p.replace("*", "l-").replace(/^l-(\w+)\//, "$1/l-"), w); put(p.replace("*", "r-").replace(/^r-(\w+)\//, "$1/r-"), w); }
    else put(p, w);
  }
  return v;
}

export interface Bone { name: string; parent: number; head: V3; tail: V3 }
export interface Body {
  v: Float64Array;            // all base vertices, rest pose, metres
  bones: Bone[]; index: Map<string, number>;
  wi: Int32Array; ww: Float32Array; // four per vertex
  stature: number;
}

let _rig: { bones: Record<string, { head: string; tail: string; parent: string | null }>; joints: Record<string, number[]> } | undefined;
let _wt: { wi: Int32Array; ww: Float32Array } | undefined;
export function rig() {
  if (!_rig) _rig = JSON.parse(readFileSync(`${DATA}/rigs/default.mhskel`, "utf8"));
  return _rig!;
}
/** Parents before children, always the same order. */
export function boneOrder(): string[] {
  const r = rig().bones, out: string[] = [], seen = new Set<string>();
  const go = (n: string) => { if (seen.has(n)) return; const p = r[n].parent; if (p) go(p); seen.add(n); out.push(n); };
  Object.keys(r).forEach(go); return out;
}
export function skin(): { wi: Int32Array; ww: Float32Array } {
  if (_wt) return _wt;
  const n = base().n, idx = new Map(boneOrder().map((b, i) => [b, i])), per: [number, number][][] = Array.from({ length: n }, () => []);
  const w = JSON.parse(readFileSync(`${DATA}/rigs/default_weights.mhw`, "utf8")).weights as Record<string, [number, number][]>;
  for (const [b, l] of Object.entries(w)) for (const [i, k] of l) per[i].push([idx.get(b)!, k]);
  const wi = new Int32Array(n * 4), ww = new Float32Array(n * 4);
  per.forEach((l, i) => { l.sort((a, b) => b[1] - a[1]); const t = l.slice(0, 4), s = t.reduce((a, x) => a + x[1], 0) || 1; t.forEach(([b, k], j) => { wi[i * 4 + j] = b; ww[i * 4 + j] = k / s; }); if (!t.length) ww[i * 4] = 1; });
  return (_wt = { wi, ww });
}

export function makeBody(s: BodySpec): Body {
  if (s.tall) {
    let a = 0, b = 1;
    for (let k = 0; k < 9; k++) { const m = (a + b) / 2, v = morph({ ...s, height: m }); let lo = 1e9, hi = -1e9; for (const i of base().group.get("body")!) { const y = v[i * 3 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; } if ((hi - lo) * 0.1 < s.tall) a = m; else b = m; }
    s = { ...s, height: (a + b) / 2 };
  }
  const v = morph(s), r = rig();
  let lo = Infinity, hi = -Infinity;
  for (const i of base().group.get("body")!) { const y = v[i * 3 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; }
  for (let i = 0; i < v.length; i += 3) { v[i] *= 0.1; v[i + 1] = (v[i + 1] - lo) * 0.1; v[i + 2] *= 0.1; }
  const at = (j: string): V3 => { const l = r.joints[j]; let x = 0, y = 0, z = 0; for (const i of l) { x += v[i * 3]; y += v[i * 3 + 1]; z += v[i * 3 + 2]; } return [x / l.length, y / l.length, z / l.length]; };
  const order = boneOrder(), index = new Map(order.map((b, i) => [b, i]));
  const bones = order.map((name) => { const b = r.bones[name]; return { name, parent: b.parent ? index.get(b.parent)! : -1, head: at(b.head), tail: at(b.tail) }; });
  const { wi, ww } = skin();
  return { v, bones, index, wi, ww, stature: clamp((hi - lo) * 0.1, 0.3, 2.4) };
}
