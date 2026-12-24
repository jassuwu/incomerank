/**
 * dress.ts: garments. Each is cut from the body it will be worn by (or rolled round it), loosened,
 * and handed to cloth.ts to be draped. Nothing here comes from anywhere: only the body does.
 *
 * Distances along limbs: arm 0 shoulder, 1 elbow, 2 wrist. leg 0 hip, 1 knee, 2 ankle.
 */
import { base, target, type Body } from "./mh";
import { Grid, vertexNormals, sheet, type Sheet } from "./cloth";
import { type V3, add, sub, mul, mad, dot, cross, norm, len, lerp3, clamp, smooth, mix } from "./vec";

export interface Marks { hip: V3; hipL: V3; knee: V3[]; ankle: V3[]; hipJ: V3[]; shoulder: V3[]; elbow: V3[]; wrist: V3[]; waist: number; crotch: number; neck: V3; chin: V3; head: V3; crown: number; S: number; chestZ: number }
export function marks(b: Body): Marks {
  const h = (n: string) => b.bones[b.index.get(n)!].head, two = (n: string) => [h(`${n}.L`), h(`${n}.R`)];
  const hipJ = two("upperleg01"), hip = lerp3(hipJ[0], hipJ[1], 0.5), kn = two("lowerleg01"); let crown = 0; for (let i = 0; i < 13380; i++) crown = Math.max(crown, b.v[i * 3 + 1]);
  const neck = h("neck01"), jaw = b.bones[b.index.get("jaw")!].tail;
  return { hip, hipL: hipJ[0], hipJ, knee: kn, ankle: two("foot"), shoulder: two("upperarm01"), elbow: two("lowerarm01"), wrist: two("wrist"), waist: mix(h("spine04")[1], h("spine03")[1], 0.55), crotch: hip[1] - b.stature * 0.045, neck, chin: jaw, head: h("head"), crown, S: b.stature, chestZ: h("spine02")[2] };
}
/** how far along a limb, how far from it, and which way round */
export function along(p: V3, chain: V3[]): { s: number; r: number; d: V3; ax: V3; l: number } {
  let best = { s: 0, r: 1e9, d: [0, 0, 0] as V3, ax: [0, -1, 0] as V3, l: 0 }, L = 0;
  for (let k = 0; k < chain.length - 1; k++) {
    const a = chain[k], e = sub(chain[k + 1], a), l = len(e), ax = mul(e, 1 / l); let t = dot(sub(p, a), ax) / l;
    if (k > 0) t = Math.max(0, t); if (k < chain.length - 2) t = Math.min(1, t);
    const q = mad(a, ax, t * l), d = sub(p, q), r = len(d); if (r < best.r) best = { s: k + t, r, d, ax, l: L + t * l }; L += l;
  }
  return best;
}
const armBones = (b: Body, s: string) => new Set(b.bones.map((x, i) => (/arm|wrist|finger|meta/.test(x.name) && x.name.endsWith(s) ? i : -1)).filter((x) => x >= 0));
const legBones = (b: Body, s: string) => new Set(b.bones.map((x, i) => (/upperleg|lowerleg|foot|toe/.test(x.name) && x.name.endsWith(s) ? i : -1)).filter((x) => x >= 0));
export interface Where { arm: Float32Array[]; leg: Float32Array[]; armS: Float32Array[]; legS: Float32Array[] }
const wcache = new WeakMap<Body, Where>();
/** for every base vertex: how much it belongs to each limb, and how far along it is */
export function where(b: Body): Where {
  const have = wcache.get(b); if (have) return have;
  const n = b.v.length / 3, m = marks(b), W: Where = { arm: [], leg: [], armS: [], legS: [] };
  ["L", "R"].forEach((s, k) => {
    const A = armBones(b, s), G = legBones(b, s), a = new Float32Array(n), g = new Float32Array(n), as = new Float32Array(n), gs = new Float32Array(n), ca = [m.shoulder[k], m.elbow[k], m.wrist[k]], cl = [m.hipJ[k], m.knee[k], m.ankle[k]];
    for (let i = 0; i < n; i++) { for (let j = 0; j < 4; j++) { const w = b.ww[i * 4 + j], q = b.wi[i * 4 + j]; if (A.has(q)) a[i] += w; if (G.has(q)) g[i] += w; } const p: V3 = [b.v[i * 3], b.v[i * 3 + 1], b.v[i * 3 + 2]]; as[i] = along(p, ca).s; gs[i] = along(p, cl).s; }
    W.arm.push(a); W.leg.push(g); W.armS.push(as); W.legS.push(gs);
  });
  wcache.set(b, W); return W;
}

/** The smooth surface through nearby body points: signed distance and the way out. */
export class Skin {
  n: Float32Array; g: Grid; private near = new Int32Array(8);
  constructor(public p: Float64Array, tris: number[], cell = 0.06, keep?: Uint8Array) { this.n = vertexNormals(p, tris); this.g = new Grid(p, cell, keep); }
  at(x: number, y: number, z: number): { d: number; n: V3; i: number } | null {
    const c = this.g.nearest(x, y, z, 5, this.near, 0); if (!c) return null; let sw = 0, d = 0; const n: V3 = [0, 0, 0];
    for (let k = 0; k < c; k++) { const q = this.near[k] * 3, dx = x - this.p[q], dy = y - this.p[q + 1], dz = z - this.p[q + 2], w = 1 / (dx * dx + dy * dy + dz * dz + 1e-5); sw += w; d += w * (dx * this.n[q] + dy * this.n[q + 1] + dz * this.n[q + 2]); for (let j = 0; j < 3; j++) n[j] += w * this.n[q + j]; }
    return { d: d / sw, n: norm(n), i: this.near[0] };
  }
}
let _bt: number[] | undefined;
export const bodyTris = () => (_bt ??= shut(base().faces.get("body")!.flatMap((q) => (q.length === 4 ? [q[0], q[1], q[2], q[0], q[2], q[3]] : q))));
/** no holes in a face: what is behind lips and lids goes, and the surface runs on across the gap. The eyes are painted there afterwards, open. Looked at with the lids already down. */
function shut(T: number[]): number[] {
  const v = base().v.slice(), nb = new Map<number, Set<number>>(); for (const s of ["left", "right"]) for (const r of ["african", "asian", "caucasian"]) { const t = target(`expression/units/${r}/eye-${s}-closure`)!; for (let k = 0; k < t.i.length; k++) for (let j = 0; j < 3; j++) v[t.i[k] * 3 + j] += t.d[k * 3 + j] / 3; }
  for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) for (const j of [1, 2]) (nb.get(T[t + k]) ?? nb.set(T[t + k], new Set()).get(T[t + k])!).add(T[t + ((k + j) % 3)]);
  const near: number[] = []; for (let t = 0; t < T.length; t += 3) if (Math.abs(v[T[t] * 3]) < 1 && v[T[t] * 3 + 1] > 6 && v[T[t] * 3 + 1] < 7.8 && v[T[t] * 3 + 2] > 0.3) near.push(T[t] * 3, T[t + 1] * 3, T[t + 2] * 3);
  /** how much nearer the front something else is, straight ahead of this */
  const behind = (i: number) => { const x = v[i * 3], y = v[i * 3 + 1], z = v[i * 3 + 2]; let far = 0; for (let t = 0; t < near.length; t += 3) { const a = near[t], b = near[t + 1], c = near[t + 2]; const d = (v[b + 1] - v[c + 1]) * (v[a] - v[c]) + (v[c] - v[b]) * (v[a + 1] - v[c + 1]); if (Math.abs(d) < 1e-9) continue; const l = ((v[b + 1] - v[c + 1]) * (x - v[c]) + (v[c] - v[b]) * (y - v[c + 1])) / d, m = ((v[c + 1] - v[a + 1]) * (x - v[c]) + (v[a] - v[c]) * (y - v[c + 1])) / d; if (l < 0 || m < 0 || l + m > 1) continue; far = Math.max(far, l * v[a + 2] + m * v[b + 2] + (1 - l - m) * v[c + 2] - z); } return far; };
  let out = T; for (const [cx, cy, wx, wy, deep] of [[0, 6.62, 0.45, 0.6, 0.08], [0.325, 7.262, 0.27, 0.22, 0.06], [-0.325, 7.262, 0.27, 0.22, 0.06]]) {
    const box = (i: number) => Math.abs(v[i * 3] - cx) < wx && Math.abs(v[i * 3 + 1] - cy) < wy && v[i * 3 + 2] > 0.3, st = [...nb.keys()].filter((i) => Math.abs(v[i * 3] - cx) < 0.12 && Math.abs(v[i * 3 + 1] - cy) < 0.06 && box(i) && behind(i) > deep), inn = new Set(st);
    while (st.length) for (const j of nb.get(st.pop()!)!) if (!inn.has(j) && box(j) && behind(j) > 0.004) { inn.add(j); st.push(j); }
    const cut: number[] = []; for (let t = 0; t < out.length; t += 3) if (!inn.has(out[t]) && !inn.has(out[t + 1]) && !inn.has(out[t + 2])) cut.push(out[t], out[t + 1], out[t + 2]);
    const loop = rims(cut).filter((l) => l.every(box)).sort((a, b) => b.length - a.length)[0]; if (!loop) { console.warn("no edge to sew at", cx, cy, inn.size); continue; }
    // the loop runs one way along the upper edge and back along the lower: walk both from one corner and sew
    const n = loop.length, at = (i: number) => loop[((i % n) + n) % n]; let l = 0, r = 0; for (let i = 0; i < n; i++) { if (v[at(i) * 3] < v[at(l) * 3]) l = i; if (v[at(i) * 3] > v[at(r) * 3]) r = i; }
    let a = l, b = l; const endA = r > l ? r : r + n, endB = r > l ? r - n : r; while (a < endA || b > endB) { if (a < endA && (b <= endB || v[at(a + 1) * 3] < v[at(b - 1) * 3])) { if (at(b) !== at(a + 1) && at(a) !== at(b)) cut.push(at(a + 1), at(a), at(b)); a++; } else { if (at(a) !== at(b - 1) && at(a) !== at(b)) cut.push(at(a), at(b), at(b - 1)); b--; } }
    out = cut;
  }
  return out;
}
export const tightTris = () => base().faces.get("helper-tights")!.flatMap((q) => (q.length === 4 ? [q[0], q[1], q[2], q[0], q[2], q[3]] : q));

/* ── cutting ── */

const blend = (g: Sheet, a: number, b: number, t: number): number => {
  const m = g.p.length / 3; for (let k = 0; k < 3; k++) g.p.push(mix(g.p[a * 3 + k], g.p[b * 3 + k], t)); for (let k = 0; k < 2; k++) g.uv.push(mix(g.uv[a * 2 + k], g.uv[b * 2 + k], t));
  const w = new Map<number, number>(); for (const [v, s] of [[a, 1 - t], [b, t]]) for (let k = 0; k < 4; k++) { const q = g.ww[v * 4 + k]; if (q) w.set(g.wi[v * 4 + k], (w.get(g.wi[v * 4 + k]) ?? 0) + q * s); }
  const l = [...w].sort((x, y) => y[1] - x[1]).slice(0, 4), s = l.reduce((x, y) => x + y[1], 0) || 1; for (let k = 0; k < 4; k++) { g.wi.push(l[k]?.[0] ?? 0); g.ww.push((l[k]?.[1] ?? 0) / s); }
  g.pin.push(mix(g.pin[a], g.pin[b], t)); g.tag.push(mix(g.tag[a], g.tag[b], t)); return m;
};
/** keep the part of the tights where f > 0, cut cleanly along the line */
function cut(b: Body, f: Float64Array): { g: Sheet; f: number[] } {
  const g = sheet(), T = tightTris(), map = new Map<number, number>(), F: number[] = [];
  const near = new Map<number, [number, number]>(); // rather move a vertex onto the line than leave a sliver
  for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = T[t + k], c = T[t + ((k + 1) % 3)]; for (const [i, j] of [[a, c], [c, a]]) if (f[i] * f[j] < 0) { const q = f[i] / (f[i] - f[j]); if (q < 0.3 && (!near.has(i) || near.get(i)![1] > q)) near.set(i, [j, q]); } }
  const add1 = (i: number): number => { let m = map.get(i); if (m !== undefined) return m; m = g.p.length / 3; const mv = near.get(i), q = mv ? mv[1] : 0, j = mv ? mv[0] : i; for (let k = 0; k < 3; k++) g.p.push(mix(b.v[i * 3 + k], b.v[j * 3 + k], q)); g.uv.push(0, 0); for (let k = 0; k < 4; k++) { g.wi.push(b.wi[i * 4 + k]); g.ww.push(b.ww[i * 4 + k]); } g.pin.push(0); g.tag.push(0); F.push(mv ? 0 : f[i]); map.set(i, m); return m; };
  const cuts = new Map<string, number>(), cutE = (i: number, j: number) => { const k = i < j ? `${i},${j}` : `${j},${i}`; let m = cuts.get(k); if (m === undefined) { const a = add1(i), c = add1(j); m = blend(g, a, c, F[a] / (F[a] - F[c])); F.push(0); cuts.set(k, m); } return m; };
  for (let t = 0; t < T.length; t += 3) {
    const v = [T[t], T[t + 1], T[t + 2]], s = v.map((i) => (near.has(i) ? 0 : f[i])); if (s.every((x) => x <= 0)) continue; if (s.every((x) => x >= 0)) { g.tris.push(add1(v[0]), add1(v[1]), add1(v[2])); continue; }
    const poly: number[] = []; for (let k = 0; k < 3; k++) { const i = v[k], j = v[(k + 1) % 3], a = s[k], c = s[(k + 1) % 3]; if (a >= 0) poly.push(add1(i)); if (a * c < 0) poly.push(cutE(i, j)); }
    for (let k = 1; k < poly.length - 1; k++) g.tris.push(poly[0], poly[k], poly[k + 1]);
  }
  return tidy(g, F);
}
/** drop vertices no triangle uses */
export function tidy(g: Sheet, F?: number[]): { g: Sheet; f: number[] } {
  const o = sheet(), f: number[] = [], m = new Map<number, number>();
  for (const i of g.tris) { let j = m.get(i); if (j === undefined) { j = m.size; m.set(i, j); o.p.push(...g.p.slice(i * 3, i * 3 + 3)); o.uv.push(...g.uv.slice(i * 2, i * 2 + 2)); o.wi.push(...g.wi.slice(i * 4, i * 4 + 4)); o.ww.push(...g.ww.slice(i * 4, i * 4 + 4)); o.pin.push(g.pin[i]); o.tag.push(g.tag[i]); f.push(F ? F[i] : 0); } o.tris.push(j); }
  return { g: o, f };
}
/** split every edge longer than L until none is */
export function refine(g: Sheet, L: number): void {
  for (let pass = 0; pass < 5; pass++) {
    const mid = new Map<number, number>(), key = (a: number, b: number) => (a < b ? a * 1e6 + b : b * 1e6 + a), D = (a: number, b: number) => Math.hypot(g.p[a * 3] - g.p[b * 3], g.p[a * 3 + 1] - g.p[b * 3 + 1], g.p[a * 3 + 2] - g.p[b * 3 + 2]); let any = false;
    for (let t = 0; t < g.tris.length; t += 3) for (let k = 0; k < 3; k++) { const a = g.tris[t + k], b = g.tris[t + ((k + 1) % 3)], q = key(a, b); if (!mid.has(q) && D(a, b) > L) { mid.set(q, blend(g, a, b, 0.5)); any = true; } }
    if (!any) return; const out: number[] = [];
    for (let t = 0; t < g.tris.length; t += 3) {
      const [a, b, c] = [g.tris[t], g.tris[t + 1], g.tris[t + 2]], x = mid.get(key(a, b)), y = mid.get(key(b, c)), z = mid.get(key(c, a)), n = +(x !== undefined) + +(y !== undefined) + +(z !== undefined);
      if (n === 0) out.push(a, b, c); else if (n === 3) out.push(a, x!, z!, x!, b, y!, z!, y!, c, x!, y!, z!);
      else if (n === 1) { if (x !== undefined) out.push(a, x, c, x, b, c); else if (y !== undefined) out.push(b, y, a, y, c, a); else out.push(c, z!, b, z!, a, b); }
      else { // two: the corner between them, then the short way over the rest
        const [p, q, r, m1, m2] = x !== undefined && y !== undefined ? [a, b, c, x, y] : y !== undefined && z !== undefined ? [b, c, a, y, z] : [c, a, b, z!, x!]; // m1 on pq, m2 on qr
        out.push(m1, q, m2); if (D(p, m2) < D(m1, r)) out.push(p, m1, m2, p, m2, r); else out.push(p, m1, r, m1, m2, r);
      }
    }
    g.tris = out;
  }
}
/** open edges, as loops in the direction the triangles run */
export function rims(tris: ArrayLike<number>): number[][] {
  const has = new Set<number>(), nx = new Map<number, number>(); for (let t = 0; t < tris.length; t += 3) for (let k = 0; k < 3; k++) has.add(tris[t + k] * 1e6 + tris[t + ((k + 1) % 3)]);
  for (const q of has) { const a = Math.floor(q / 1e6), b = q % 1e6; if (!has.has(b * 1e6 + a)) nx.set(a, b); }
  const out: number[][] = []; while (nx.size) { const s = nx.keys().next().value as number, l: number[] = []; let c: number | undefined = s; while (c !== undefined && nx.has(c)) { l.push(c); const d: number = nx.get(c)!; nx.delete(c); c = d === s ? undefined : d; } if (l.length > 2) out.push(l); }
  return out;
}
const nbrs = (tris: number[], n: number) => { const s: Set<number>[] = Array.from({ length: n }, () => new Set()); for (let t = 0; t < tris.length; t += 3) for (let k = 0; k < 3; k++) { s[tris[t + k]].add(tris[t + ((k + 1) % 3)]); s[tris[t + ((k + 1) % 3)]].add(tris[t + k]); } return s.map((x) => [...x]); };

/** Take the body out of the cloth: smooth it over the hollows, never closer than `off`. */
function fill(g: Sheet, sk: Skin, times: number, off: (i: number) => number): void {
  const n = g.p.length / 3, N = nbrs(g.tris, n), rim = new Map<number, number[]>(); for (const l of rims(g.tris)) l.forEach((v, k) => rim.set(v, [l[(k + 1) % l.length], l[(k + l.length - 1) % l.length]])); const d = new Float64Array(n * 3);
  for (let it = 0; it < times; it++) {
    for (let i = 0; i < n; i++) { const L = rim.get(i) ?? N[i]; for (let k = 0; k < 3; k++) { let s = 0; for (const j of L) s += g.p[j * 3 + k]; d[i * 3 + k] = s / L.length; } }
    for (let i = 0; i < n; i++) { const w = rim.has(i) ? 0.25 : 0.6; for (let k = 0; k < 3; k++) g.p[i * 3 + k] = mix(g.p[i * 3 + k], d[i * 3 + k], w); const q = sk.at(g.p[i * 3], g.p[i * 3 + 1], g.p[i * 3 + 2]); if (q) { const o = off(i); if (q.d < o) for (let k = 0; k < 3; k++) g.p[i * 3 + k] += q.n[k] * (o - q.d); } }
  }
}

/** one finished piece of clothing, before it's draped */
export interface Garment {
  g: Sheet; slot: number; thick: number; name: string;
  /** which panel each triangle is cut from: sleeves carry their own pattern direction */
  panel: Uint8Array; uv2: Float32Array;
  /** how far it is all the way round, for what goes round: a triangle across the seam is measured from one side of it */
  wrap?: number;
  hem?: number[];            // the loop at the bottom, to be closed from inside
  cap?: number;              // how far up inside, in metres
  bendy?: number; stretch?: number; friction?: number; self?: number; ease?: number; tailor?: number; world?: boolean; settle?: number; damp?: number;
  /** body vertices this covers for certain */
  covers: (i: number) => boolean;
  /** where the skeleton leads it while the body moves */
  lead?: Float32Array;
  vTop: number;              // how long it is, hem to neck
  double?: number;           // thickness given to it afterwards
}
const never = () => false;

export interface TopSpec { sleeve?: number; length?: number; ease?: number; sleeveEase?: number; flare?: number; neck?: number; v?: number; off?: number; slot?: number; hem?: number; cell?: number; bendy?: number; gather?: number; cap?: number; collar?: number; slip?: number }
/** anything worn from the shoulders: shirt, kurta, dress, gown, coat. length is metres (as part of stature) below the hip joints. */
export function top(b: Body, o: TopSpec = {}): Garment {
  const m = marks(b), w = where(b), S = m.S, sMax = o.sleeve ?? 0.7, n = b.v.length / 3, f = new Float64Array(n).fill(-1), off = o.off ?? 0.008, L = o.length ?? 0.02, cell = o.cell ?? 0.0255 * Math.max(0.62, S / 1.65);
  const yHip = m.hip[1] - Math.min(L, 0.012) * S, neckR = o.neck ?? 0.9, C: V3 = [0, m.neck[1], m.neck[2]];
  // the neck hole: a tilted plane through the base of the neck, lower in front
  const nn = norm([0, 1, 0.62]), drop = mix(-0.018, 0.024, neckR) * S;
  for (const i of base().group.get("helper-tights")!) {
    const p: V3 = [b.v[i * 3], b.v[i * 3 + 1], b.v[i * 3 + 2]]; let q = (p[1] - yHip) * 1;
    for (let k = 0; k < 2; k++) if (w.arm[k][i] > 0.25) q = Math.min(q, (sMax - w.armS[k][i]) * S * 0.16); else if (w.leg[k][i] > 0.5) q = Math.min(q, p[1] - yHip);
    if (w.arm[0][i] < 0.3 && w.arm[1][i] < 0.3) { const e = dot(sub(p, C), nn) - (o.v ? o.v * S * smooth(0.055 * S, 0, Math.abs(p[0])) * (p[2] > C[2] ? -1 : 0) : 0); q = Math.min(q, drop * -1 + 0.03 * S - e); }
    f[i] = q;
  }
  const { g } = cut(b, f); refine(g, cell * 1.35);
  const sk = new Skin(b.v, bodyTris()), N = () => g.p.length / 3, P = (i: number): V3 => [g.p[i * 3], g.p[i * 3 + 1], g.p[i * 3 + 2]], chA = [0, 1].map((k) => [m.shoulder[k], m.elbow[k], m.wrist[k]]);
  const ease = o.ease ?? 0.1, se = o.sleeveEase ?? 0.25, tag = new Float32Array(N());
  const armW = new Float32Array(N()), A = ["L", "R"].map((s) => armBones(b, s)); for (let i = 0; i < N(); i++) for (let k = 0; k < 4; k++) if (A[0].has(g.wi[i * 4 + k]) || A[1].has(g.wi[i * 4 + k])) armW[i] += g.ww[i * 4 + k];
  fill(g, sk, 14, () => off * 1.2);
  // room to move in
  const yc = m.shoulder[0][1] - 0.05 * S, zc = m.chestZ;
  for (let i = 0; i < N(); i++) {
    const p = P(i), k = p[0] > 0 ? 0 : 1, a = along(p, chA[k]), sleeve = smooth(0.35, 0.75, armW[i]) * smooth(0.05, 0.35, a.s);
    const e = se * smooth(0.1, Math.max(0.6, sMax), a.s) + 0.06, q1 = add(p, mul(a.d, e)); const down = smooth(yc, m.waist, p[1]), e2 = ease * (0.35 + 0.65 * down), q2: V3 = [p[0] * (1 + e2), p[1], zc + (p[2] - zc) * (1 + e2 * 1.35)];
    const q = lerp3(q2, q1, sleeve); g.p[i * 3] = q[0]; g.p[i * 3 + 1] = q[1]; g.p[i * 3 + 2] = q[2]; tag[i] = sleeve;
  }
  for (let i = 0; i < N(); i++) g.tag[i] = tag[i];
  // the hem, let down
  const hemLoop = () => rims(g.tris).reduce((a, l) => { const y = (q: number[]) => q.reduce((s, v) => s + g.p[v * 3 + 1], 0) / q.length; return !a || y(l) < y(a) ? l : a; }, undefined as number[] | undefined)!;
  let hem = hemLoop(); const extra = Math.max(0, L - 0.012) * S;
  if (extra > 0.01) hem = letDown(g, hem, extra, cell, o.flare ?? 0.12, o.gather ?? 0, sk, L > 0.12 ? legBlend(b) : undefined);
  const lead = new Float32Array(N()).fill(1); if (L <= 0.12) { const y0 = yHip; for (let i = 0; i < N(); i++) if (g.p[i * 3 + 1] < y0) lead[i] = Math.max(0, 0.6 - (y0 - g.p[i * 3 + 1]) / (0.12 * S)); }
  // pattern directions
  const uv2 = new Float32Array(N() * 2), panel = new Uint8Array(g.tris.length / 3), yHem = Math.min(...hem.map((v) => g.p[v * 3 + 1]));
  // a front and a back, each cut flat and sewn at the sides: how far across the cloth you are, for how far across the person
  let half = 0.08 * S; for (let i = 0; i < N(); i++) { const p = P(i); if (Math.abs(p[1] - m.waist) < 0.04 * S && Math.abs(p[0]) < 0.17 * S) half = Math.max(half, Math.abs(p[0])); } const round = (x: number) => (x < half ? 0.35 * x + 0.65 * half * Math.asin(x / half) : (0.35 + 0.325 * Math.PI) * half + x - half);
  for (let i = 0; i < N(); i++) {
    const p = P(i); g.uv[i * 2] = round(Math.abs(p[0])) * Math.sign(p[0]); g.uv[i * 2 + 1] = p[1] - yHem;
    const k = p[0] > 0 ? 0 : 1, a = along(p, chA[k]), out: V3 = norm([k ? -1 : 1, 0.6, 0]), o1 = norm(cross(a.ax, cross(out, a.ax))), dd = norm(a.d); uv2[i * 2] = Math.acos(clamp(dot(dd, o1), -1, 1)) * 0.045 * S * (dot(dd, cross(a.ax, o1)) < 0 ? -1 : 1); const L1 = len(sub(chA[k][1], chA[k][0])), L2 = len(sub(chA[k][2], chA[k][1])), lm = sMax < 1 ? sMax * L1 : L1 + (sMax - 1) * L2; uv2[i * 2 + 1] = Math.max(0, lm - a.l);
  }
  for (let t = 0; t < panel.length; t++) { const v = [0, 1, 2].map((k) => g.tag[g.tris[t * 3 + k]] ?? 0); panel[t] = (v[0] + v[1] + v[2]) / 3 > 0.5 ? 1 : 0; }
  // held at the collar and along the shoulder seam, by its own weight everywhere else
  const neckLoop = rims(g.tris).reduce((a, l) => { const y = (q: number[]) => q.reduce((s, v) => s + g.p[v * 3 + 1], 0) / q.length; return !a || y(l) > y(a) ? l : a; }, undefined as number[] | undefined)!;
  for (const v of neckLoop) g.pin[v] = 0.35;
  const long = Math.min(L / 0.245 - 0.22, 1.72), cov = (i: number) => { const y = b.v[i * 3 + 1]; if (L > 0.3 && Math.max(w.leg[0][i] > 0.4 ? w.legS[0][i] : -9, w.leg[1][i] > 0.4 ? w.legS[1][i] : -9) > -1 && Math.max(w.arm[0][i], w.arm[1][i]) < 0.2) return (w.leg[0][i] > 0.4 ? w.legS[0][i] : w.legS[1][i]) < long; for (let k = 0; k < 2; k++) if (w.arm[k][i] > 0.3) return w.armS[k][i] < sMax - (o.slip ?? 0.22) && w.armS[k][i] > -0.5; const e = dot(sub([b.v[i * 3], y, b.v[i * 3 + 2]], C), nn); return y > m.hip[1] - 0.02 * S && e < 0.03 * S - drop - 0.012 * S && y < m.neck[1] + 0.03; };
  return { g, slot: o.slot ?? 3, thick: off, name: "top", panel, uv2, wrap: 0.09 * Math.PI * S, hem, cap: o.cap ?? (L > 0.1 ? 0.05 : 0.02), covers: cov, vTop: P(neckLoop[0])[1] - yHem, bendy: o.bendy, lead, tailor: L > 0.12 ? 1 : undefined };
}
/** rows of cloth hung from a loop */
function letDown(g: Sheet, loop: number[], length: number, cell: number, flare: number, gather: number, sk: Skin, both?: ReturnType<typeof legBlend>): number[] {
  const n = loop.length, rows = Math.max(1, Math.round(length / cell)), c: V3 = [0, 0, 0]; for (const v of loop) for (let k = 0; k < 3; k++) c[k] += g.p[v * 3 + k] / n;
  let prev = loop; const start = loop.map((v) => [g.p[v * 3], g.p[v * 3 + 1], g.p[v * 3 + 2]] as V3); let shape = start.map((p) => [p[0] - c[0], p[2] - c[2]]);
  const y0 = start.reduce((s, p) => s + p[1], 0) / n;
  for (let r = 1; r <= rows; r++) {
    const t = r / rows, d = t * length; for (let k = 0; k < 3; k++) shape = shape.map((q, i) => { const a = shape[(i + 1) % n], z = shape[(i + n - 1) % n]; return [mix(q[0], (a[0] + z[0]) / 2, 0.35), mix(q[1], (a[1] + z[1]) / 2, 0.35)]; });
    const row: number[] = [];
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(...shape[i]) || 1, dx = shape[i][0] / l, dz = shape[i][1] / l, a = Math.atan2(dx, dz), wave = gather * Math.sin(a * 13 + Math.sin(a * 3) * 1.4) * smooth(0, 0.35, t), ex = flare * d + 0.004 + wave, y = mix(start[i][1], y0, smooth(0, 0.3, t)) - d;
      let p: V3 = [c[0] + shape[i][0] + dx * ex, y, c[2] + shape[i][1] + dz * ex]; const q = sk.at(...p); if (q && q.d < 0.012) p = mad(p, [q.n[0], 0, q.n[2]], 0.012 - q.d);
      const v = loop[i], j = g.p.length / 3; g.p.push(...p); g.uv.push(0, 0); const lb = both && d > 0.03 ? both(...p) : null; g.wi.push(...(lb ? lb.wi : g.wi.slice(v * 4, v * 4 + 4))); g.ww.push(...(lb ? lb.ww : g.ww.slice(v * 4, v * 4 + 4))); g.pin.push(0); g.tag.push(0); row.push(j);
    }
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = prev[i], b1 = prev[j], d1 = row[i], e = row[j]; if ((i + r) & 1) g.tris.push(b1, a, d1, b1, d1, e); else g.tris.push(b1, a, e, a, d1, e); }
    prev = row;
  }
  return prev;
}

export interface LegSpec { to?: number; ease?: number; flare?: number; off?: number; slot?: number; rise?: number; cell?: number; bendy?: number }
/** trousers, shorts, pyjamas, shalwar */
export function trousers(b: Body, o: LegSpec = {}): Garment {
  const m = marks(b), w = where(b), S = m.S, to = o.to ?? 1.93, n = b.v.length / 3, f = new Float64Array(n).fill(-1), off = o.off ?? 0.004, yW = mix(m.hip[1], m.waist, o.rise ?? 0.8), cell = o.cell ?? 0.026 * Math.max(0.62, S / 1.65);
  for (const i of base().group.get("helper-tights")!) { if (w.arm[0][i] > 0.3 || w.arm[1][i] > 0.3) continue; let q = yW - b.v[i * 3 + 1]; for (let k = 0; k < 2; k++) if (w.leg[k][i] > 0.4) q = Math.min(q, (to - w.legS[k][i]) * S * 0.24); f[i] = q; }
  const { g } = cut(b, f); refine(g, cell * 1.35); const sk = new Skin(b.v, bodyTris()); fill(g, sk, 12, () => off * 1.2);
  const N = g.p.length / 3, ch = [0, 1].map((k) => [m.hipJ[k], m.knee[k], m.ankle[k]]), uv2 = new Float32Array(N * 2), ease = o.ease ?? 0.14, fl = o.flare ?? 0.1;
  const L1 = len(sub(ch[0][1], ch[0][0])), L2 = len(sub(ch[0][2], ch[0][1])), lm = to < 1 ? to * L1 : L1 + (to - 1) * L2;
  for (let i = 0; i < N; i++) {
    const p: V3 = [g.p[i * 3], g.p[i * 3 + 1], g.p[i * 3 + 2]], k = p[0] >= 0 ? 0 : 1, a = along(p, ch[k]), t = smooth(0.1, 0.5, a.s), e = (ease + fl * a.s) * t + ease * 0.4 * (1 - t) * smooth(yW, m.crotch, p[1]); let q = add(p, mul(a.d, e)); if (a.s < 0.35) q = lerp3([p[0] * (1 + e), p[1], m.hip[2] + (p[2] - m.hip[2]) * (1 + e)], q, t);
    if (Math.abs(p[0]) < 1e-3) q[0] = p[0]; g.p.splice(i * 3, 3, ...q);
    const front = norm(cross(a.ax, cross([0, 0, 1], a.ax))); g.uv[i * 2] = uv2[i * 2] = Math.acos(clamp(dot(norm(a.d), front), -1, 1)) * 0.06 * S * (dot(norm(a.d), cross(a.ax, front)) < 0 === !k ? -1 : 1); g.uv[i * 2 + 1] = uv2[i * 2 + 1] = Math.max(0, lm - a.l + (a.s < 0 ? 0 : 0));
  }
  const R = rims(g.tris), y = (q: number[]) => q.reduce((s, v) => s + g.p[v * 3 + 1], 0) / q.length, waist = R.reduce((a, l) => (y(l) > y(a) ? l : a));
  for (const v of waist) g.pin[v] = 0.6; for (let i = 0; i < N; i++) if (g.p[i * 3 + 1] > yW - 0.03 * S) g.pin[i] = Math.max(g.pin[i], 0.12);
  return { g, slot: o.slot ?? 4, thick: off, name: "trousers", panel: new Uint8Array(g.tris.length / 3).fill(1), uv2, wrap: 0.12 * Math.PI * S, vTop: lm + 0.1 * S, bendy: o.bendy, covers: (i) => (w.leg[0][i] > 0.4 || w.leg[1][i] > 0.4 ? Math.max(w.leg[0][i] > 0.4 ? w.legS[0][i] : -9, w.leg[1][i] > 0.4 ? w.legS[1][i] : -9) < to - 0.14 : w.arm[0][i] < 0.1 && w.arm[1][i] < 0.1 && b.v[i * 3 + 1] < yW - 0.02 * S) };
}

/** how far out the body reaches at a height, looked at from the middle, all the way round */
export function reach(b: Body, y0: number, y1: number, c: V3, nA: number, only?: (i: number) => boolean): Float64Array {
  const r = new Float64Array(nA), pts: [number, number][] = []; for (let i = 0; i < 13380; i++) { const y = b.v[i * 3 + 1]; if (y >= y0 && y <= y1 && (!only || only(i))) pts.push([b.v[i * 3] - c[0], b.v[i * 3 + 2] - c[2]]); }
  const h = new Float64Array(nA); for (let a = 0; a < nA; a++) { const t = (a / nA) * Math.PI * 2, x = Math.sin(t), z = Math.cos(t); let m = 0; for (const q of pts) m = Math.max(m, q[0] * x + q[1] * z); h[a] = m; }
  // the hull itself, from its supporting lines
  for (let a = 0; a < nA; a++) { let m = 1e9; for (let k = -Math.floor(nA / 4) + 1; k < nA / 4; k++) { const q = Math.cos((k / nA) * Math.PI * 2); if (q > 0.05) m = Math.min(m, h[(a + k + nA) % nA] / q); } r[a] = m; }
  return r;
}
/** below the crotch, cloth goes with both legs at once and more with the nearer: when the knees part, the front is a tent between them */
export function legBlend(b: Body): (x: number, y: number, z: number) => { wi: number[]; ww: number[] } {
  const w = where(b), m = marks(b), near2 = [0, 1].map((s) => { const l: number[] = []; for (let i = 0; i < 13380; i += 3) if (w.leg[s][i] > 0.5 && w.legS[s][i] < 2) l.push(i); return l; }), half = Math.abs(m.hipL[0] || 0.09 * m.S) * 0.9;
  return (x, y, z) => {
    const f = smooth(-half, half, x), wi: number[] = [], ww: number[] = [];
    near2.forEach((l, s) => { let bd = 1e9, bi = l[0]; for (const i of l) { const dy = (b.v[i * 3 + 1] - y) * 2, d = (b.v[i * 3] - x) ** 2 + dy * dy + (b.v[i * 3 + 2] - z) ** 2; if (d < bd) { bd = d; bi = i; } } const i = bi * 4, o4 = [0, 1, 2, 3].sort((p, q) => b.ww[i + q] - b.ww[i + p]), t = b.ww[i + o4[0]] + b.ww[i + o4[1]] || 1, k = s === 0 ? f : 1 - f; for (const j of [o4[0], o4[1]]) { wi.push(b.wi[i + j]); ww.push((b.ww[i + j] / t) * k); } });
    return { wi, ww };
  };
}
export interface SkirtSpec { from?: number; to?: number; ease?: number; flare?: number; pleats?: number; deep?: number; off?: number; slot?: number; cell?: number; bendy?: number; wrap?: boolean; cap?: number; feet?: false }
/** anything wound or gathered round the waist: skirt, lungi, sarong, petticoat of a sari. `to` is how far down the leg. */
export function skirt(b: Body, o: SkirtSpec = {}): Garment {
  const m = marks(b), w = where(b), S = m.S, cell = o.cell ?? 0.026 * Math.max(0.62, S / 1.65), yW = mix(m.hip[1], m.waist, o.from ?? 0.85), to = o.to ?? 1.85, yB = to < 1 ? mix(m.hip[1], m.knee[0][1], to) : mix(m.knee[0][1], m.ankle[0][1], to - 1), off = o.off ?? 0.006;
  const c: V3 = [0, 0, m.hip[2] - 0.005], g = sheet(), only = (i: number) => w.arm[0][i] < 0.2 && w.arm[1][i] < 0.2, ys = Math.max(4, Math.round((yW - yB) / cell)), base0 = reach(b, m.crotch - 0.02, m.crotch + 0.05 * S, c, 96, only), circ = [...base0].reduce((s, r) => s + (r * Math.PI * 2) / 96, 0), nA = 2 * Math.round((circ * (1 + (o.ease ?? 0.08)) * (o.pleats ? 1.25 : 1)) / cell / 2), P = o.pleats ?? 0, deep = (o.deep ?? 0.012) * (S / 1.65);
  let hull = new Float64Array(nA); const sk = new Skin(b.v, bodyTris());
  const both = legBlend(b), legs = (x: number, y: number, z: number) => { const q = both(x, y, z); g.wi.push(...q.wi); g.ww.push(...q.ww); };
  for (let r = 0; r <= ys; r++) {
    const y = mix(yW, yB, r / ys), t = r / ys, h = reach(b, y - 0.02, y + 0.02, c, nA, only), d = yW - y; for (let a = 0; a < nA; a++) hull[a] = r === 0 ? h[a] : Math.max(hull[a] - 0.002, h[a]); if (r) { const k = hull.slice(); for (let a = 0; a < nA; a++) hull[a] = Math.max(h[a], (k[(a + 1) % nA] + k[(a + nA - 1) % nA] + 2 * k[a]) / 4); }
    for (let a = 0; a < nA; a++) {
      const th = (a / nA) * Math.PI * 2, front = Math.pow(Math.max(0, Math.cos(th)), 2), pl = P ? deep * smooth(0, 0.18, t) * (Math.abs(((th * P) / Math.PI / 2 + 0.18 * Math.sin(th * 5)) % 1) * 2 - 1) * (o.wrap ? front * 1.6 : 1) : 0;
      const R = hull[a] * (1 + (o.ease ?? 0.08) * smooth(0, 0.15, t)) + off * 1.3 + (o.flare ?? 0.12) * d + pl; g.p.push(Math.sin(th) * R, y, c[2] + Math.cos(th) * R); g.uv.push((th > Math.PI ? th - 2 * Math.PI : th) * (circ / Math.PI / 2), y - yB); const q = sk.at(Math.sin(th) * hull[a], y, c[2] + Math.cos(th) * hull[a]), v = q ? q.i : 0; if (r < 2 || y > m.crotch) for (let k = 0; k < 4; k++) { g.wi.push(b.wi[v * 4 + k]); g.ww.push(b.ww[v * 4 + k]); } else legs(Math.sin(th) * hull[a], y, c[2] + Math.cos(th) * hull[a]); g.pin.push(r === 0 ? 0.8 : r === 1 ? 0.3 : 0); g.tag.push(0);
      if (r) { const A = (r - 1) * nA + a, B = (r - 1) * nA + ((a + 1) % nA), C = r * nA + a, D1 = r * nA + ((a + 1) % nA); if ((a + r) & 1) g.tris.push(B, A, C, B, C, D1); else g.tris.push(B, A, D1, A, C, D1); }
    }
  }
  // triangles were laid clockwise seen from outside: turn them
  for (let t = 0; t < g.tris.length; t += 3) { const q = g.tris[t]; g.tris[t] = g.tris[t + 1]; g.tris[t + 1] = q; }
  const hem = Array.from({ length: nA }, (_, a) => ys * nA + a);
  return { g, slot: o.slot ?? 4, thick: off, name: "skirt", panel: new Uint8Array(g.tris.length / 3).fill(1), uv2: new Float32Array(g.uv), wrap: circ, hem, cap: o.cap ?? 0.05, vTop: yW - yB, bendy: o.bendy, tailor: 1, covers: (i) => { if (!only(i)) return false; const y = b.v[i * 3 + 1]; return y < yW - 0.03 && (Math.max(w.leg[0][i] > 0.4 ? w.legS[0][i] : -9, w.leg[1][i] > 0.4 ? w.legS[1][i] : -9) < (o.feet === false ? 9 : Math.min(to - 0.15, 1.75))); } };
}

export interface ScarfSpec { slot?: number; long?: number; open?: number; off?: number; bun?: number; loose?: number }
/** hijab, or a dupatta over the hair: a bell round the head, open at the face, let fall on the shoulders */
export function headscarf(b: Body, o: ScarfSpec = {}): Garment {
  const m = marks(b), S = m.S, hs = (m.crown - m.chin[1]) / 0.215, eyeY = b.bones[b.index.get("eye.L")!].head[1], g = sheet(), off = o.off ?? 0.007, nA = 64, hz = b.bones[b.index.get("eye.L")!].head[2] - 0.075 * hs, c: V3 = [0, 0, hz], hc = eyeY + 0.03 * hs;
  const H = b.index.get("head")!, NK = b.index.get("neck02")!, CH = b.index.get("spine01")!, only = (i: number) => i < 13380, yEnd = m.neck[1] - (o.long ?? 0.1) * S, rows: { y: number; r: Float64Array; lift: number }[] = [];
  const sk = new Skin(b.v, bodyTris(), 0.08), id: number[][] = [], bun = o.bun ?? 0.012; let nv = 0;
  const R0 = reach(b, hc - 0.02, hc + 0.02, c, nA, only), crownH = m.crown + off * 1.6 - hc;
  // dome
  const dome = 9; for (let r = 1; r <= dome; r++) { const t = (r / dome) * Math.PI * 0.5; rows.push({ y: hc + Math.cos(t) * crownH, r: R0.map((x) => (x + off * 1.5) * Math.pow(Math.sin(t), 0.82)) as Float64Array, lift: 0 }); }
  const step = 0.014 * Math.max(0.7, hs); let cur = rows[rows.length - 1].r.slice() as Float64Array;
  for (let y = hc - step; y > yEnd; y -= step) { const h = reach(b, y - 0.012, y + 0.012, c, nA, (i) => i < 13380 && Math.abs(b.v[i * 3]) < 0.19 * S), under = smooth(m.chin[1] + 0.02, m.chin[1] - 0.06 * hs, y); const nx = new Float64Array(nA); for (let a = 0; a < nA; a++) { const th = (a / nA) * Math.PI * 2, front = Math.max(0, Math.cos(th)); nx[a] = Math.max(cur[a] * mix(0.985, mix(0.955, 0.9, front), under * (y > m.neck[1] - 0.01 ? 1 : 0)) + (y < m.neck[1] ? 0.010 : 0), h[a] + off * 1.4); } cur = nx; const sm = cur.slice(); for (let a = 0; a < nA; a++) cur[a] = (sm[(a + 1) % nA] + sm[(a + nA - 1) % nA] + 2 * sm[a]) / 4; rows.push({ y, r: cur.slice() as Float64Array, lift: 0 }); }
  const put = (p: V3, u: number, v: number, y: number) => { g.p.push(...p); g.uv.push(u, v); const q = y > m.chin[1] - 0.01 ? H : y > m.neck[1] ? NK : CH; g.wi.push(q, 0, 0, 0); g.ww.push(1, 0, 0, 0); g.pin.push(0); g.tag.push(0); return nv++; };
  const topV = put([0, m.crown + off * 1.6, hz], 0, 1, m.crown), faceTop = eyeY + 0.062 * hs * (o.open ?? 1), faceBot = m.chin[1] - 0.004, wide = 0.074 * hs;
  rows.forEach((row, r) => { id.push([]); for (let a = 0; a < nA; a++) { const th = (a / nA) * Math.PI * 2, back = smooth(-0.2, -1, Math.cos(th)) * bun * smooth(hc - 0.12, hc, row.y); id[r].push(put([Math.sin(th) * (row.r[a] + back), row.y, hz + Math.cos(th) * (row.r[a] + back)], (th > Math.PI ? 2 * Math.PI - th : th) * 0.14, row.y - yEnd, row.y)); } });
  const inFace = (i: number) => { const x = g.p[i * 3], y = g.p[i * 3 + 1], z = g.p[i * 3 + 2], cy = (faceTop + faceBot) / 2, hy = (faceTop - faceBot) / 2; return z > hz + 0.02 && (x / wide) ** 2 + ((y - cy) / hy) ** 2 < 1; };
  const T = (a: number, b1: number, c1: number) => { if (!(inFace(a) || inFace(b1) || inFace(c1))) g.tris.push(a, b1, c1); };
  for (let a = 0; a < nA; a++) T(topV, id[0][a], id[0][(a + 1) % nA]);
  for (let r = 1; r < rows.length; r++) for (let a = 0; a < nA; a++) { const e = (a + 1) % nA, A = id[r - 1][a], B = id[r - 1][e], C = id[r][a], D = id[r][e]; if ((a + r) & 1) { T(A, C, B); T(B, C, D); } else { T(A, C, D); T(A, D, B); } }
  const t = tidy(g).g, R = rims(t.tris), y = (q: number[]) => q.reduce((s, v) => s + t.p[v * 3 + 1], 0) / q.length, face = R.reduce((a, l) => (y(l) > y(a) ? l : a)), hem = R.reduce((a, l) => (y(l) < y(a) ? l : a));
  // round off the opening and lay it on the skin
  for (let k = 0; k < 30; k++) { const q = face.map((v, i) => { const a = face[(i + 1) % face.length], z = face[(i + face.length - 1) % face.length]; return [0, 1, 2].map((j) => mix(t.p[v * 3 + j], (t.p[a * 3 + j] + t.p[z * 3 + j]) / 2, 0.5)); }); face.forEach((v, i) => { const h = sk.at(q[i][0], q[i][1], q[i][2]); for (let j = 0; j < 3; j++) t.p[v * 3 + j] = q[i][j] + (h ? h.n[j] * (off * 0.8 - h.d) : 0); }); }
  for (const v of face) { t.pin[v] = 0.9; for (let k = 0; k < 4; k++) { t.wi[v * 4 + k] = k ? 0 : H; t.ww[v * 4 + k] = k ? 0 : 1; } } for (let i = 0; i < t.p.length / 3; i++) if (t.p[i * 3 + 1] > hc) t.pin[i] = Math.max(t.pin[i], 0.35);
  return { g: t, slot: o.slot ?? 5, thick: off, name: "headscarf", panel: new Uint8Array(t.tris.length / 3), uv2: new Float32Array((t.p.length / 3) * 2), hem, vTop: 9, covers: never, self: 0.007, friction: 0.5 };
}

/** a strip of cloth laid along a path over the body, then let go: sari end, dupatta, shawl, scarf, towel on a shoulder */
export function strip(b: Body, o: { path: V3[]; across: V3[]; width: number[]; slot?: number; off?: number; pins?: [number, number][]; cell?: number; pleat?: number; name?: string; bendy?: number; world?: boolean; crease?: number }): Garment {
  const S = b.stature, cell = o.cell ?? 0.0235 * Math.max(0.65, S / 1.65), off = o.off ?? 0.013, g = sheet(), sk = o.world ? null : new Skin(b.v, bodyTris(), 0.09), n = o.path.length; let L = 0; const at: number[] = [0]; for (let i = 1; i < n; i++) { L += len(sub(o.path[i], o.path[i - 1])); at.push(L); }
  const rows = Math.round((L * S) / cell), W = Math.max(...o.width) * S, cols = Math.max(4, Math.round((W * (1 + (o.pleat ?? 0))) / cell)), cr = (a: number[] | V3[], k: number, t: number): number[] => { const g0 = (i: number) => { const x = a[clamp(i, 0, n - 1)]; return typeof x === "number" ? [x] : (x as number[]); }, p0 = g0(k - 1), p1 = g0(k), p2 = g0(k + 1), p3 = g0(k + 2); return p1.map((_, j) => 0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t * t + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t * t * t)); };
  for (let r = 0; r <= rows; r++) {
    const l = (r / rows) * L; let k = 0; while (k < n - 2 && at[k + 1] < l) k++; const t = (l - at[k]) / (at[k + 1] - at[k] || 1), p = mul(cr(o.path, k, t) as V3, S), ac = norm(cr(o.across, k, t) as V3), w = cr(o.width, k, t)[0] * S;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols - 0.5; let q = mad(p, ac, u * w); if (sk) for (let it = 0; it < 4; it++) { const h = sk.at(...q); if (h && h.d < off * 1.3) q = mad(q, h.n, off * 1.3 - h.d); }
      if (o.pleat) { const h = sk?.at(...q); if (h) q = mad(q, h.n, (0.5 + 0.5 * Math.cos(u * Math.PI * 2 * 6)) * o.pleat * 0.02); }
      g.p.push(...q); g.uv.push((c / cols) * W, (rows - r) * cell); const h = sk?.at(...q), v = h ? h.i : -1; for (let j = 0; j < 4; j++) { g.wi.push(v >= 0 ? b.wi[v * 4 + j] : 0); g.ww.push(v >= 0 ? b.ww[v * 4 + j] : j ? 0 : 1); } let pin = 0; for (const [a, s] of o.pins ?? []) if (Math.abs(r / rows - a) < 0.6 / rows + 0.004) pin = s; g.pin.push(pin); g.tag.push(0);
      if (r && c) { const D = r * (cols + 1) + c, C = D - 1, B = D - cols - 1, A = B - 1; if ((r + c) & 1) g.tris.push(A, C, B, B, C, D); else g.tris.push(A, C, D, A, D, B); }
    }
  }
  // the outside is the side away from the body
  if (sk) { const nn = vertexNormals(g.p, g.tris); let s = 0; for (let i = 0; i < g.p.length / 3; i++) { const h = sk.at(g.p[i * 3], g.p[i * 3 + 1], g.p[i * 3 + 2]); if (h) s += Math.sign(h.n[0] * nn[i * 3] + h.n[1] * nn[i * 3 + 1] + h.n[2] * nn[i * 3 + 2]); } if (s < 0) for (let t = 0; t < g.tris.length; t += 3) { const q = g.tris[t]; g.tris[t] = g.tris[t + 1]; g.tris[t + 1] = q; } }
  return { g, slot: o.slot ?? 5, thick: off, name: o.name ?? "strip", panel: new Uint8Array(g.tris.length / 3), uv2: new Float32Array((g.p.length / 3) * 2), covers: never, vTop: L * S, double: 0.006, bendy: o.bendy, world: o.world, self: 0.009 };
}
