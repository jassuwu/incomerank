/** geom.ts: the pieces a figure is made of, and the simple solids its things are made of. */
import { type V3, type Q, add, sub, mul, mad, dot, cross, norm, len, perp, qrot, clamp, mix, lerp3 } from "./vec";
import type { HandFrame } from "./pose";
import { PAINTS } from "../wear";

/** what a piece is, so it can be coloured per person */
export const SLOT = { skin: 0, face: 1, hair: 2, top: 3, bottom: 4, over: 5, shoe: 6, wood: 7, pale: 8, metal: 9, glow: 10, prop: 11, shade: 12 } as const;
/** and what the shader calls it (../body.ts): a number for each of those, in the same order */
export const ZONE = { skin: 0, top: 1, bottom: 2, hair: 3, pale: 4, wood: 5, shade: 6, shoe: 7, over: 8, metal: 9, glow: 10, face: 11, prop: 12 } as const;
export const ZONES = (Object.keys(SLOT) as (keyof typeof SLOT)[]).map((k) => ZONE[k]);
/** colours that belong to a thing and not to whoever holds it: which of ../wear.ts, from 1 */
export const PAINT = Object.fromEntries(Object.keys(PAINTS).map((k, i) => [k, i + 1]));
export interface Part { /** one of PAINT */ paint?: number; p: number[]; tris: number[]; uv: number[]; slot: number; n?: Float32Array; share: number; life?: number[]; two?: boolean; name?: string; solid?: boolean; keep?: boolean; dim?: boolean }

/** split vertices where the surface turns sharply, and give everything a normal */
export function crease(q: Part, deg = 40): Part {
  const nt = q.tris.length / 3, fn: V3[] = [], P = (i: number): V3 => [q.p[i * 3], q.p[i * 3 + 1], q.p[i * 3 + 2]], inc = new Map<number, number[]>(), lim = Math.cos((deg * Math.PI) / 180);
  for (let t = 0; t < nt; t++) { const [a, b, c] = [P(q.tris[t * 3]), P(q.tris[t * 3 + 1]), P(q.tris[t * 3 + 2])]; fn.push(cross(sub(b, a), sub(c, a))); for (let k = 0; k < 3; k++) { const v = q.tris[t * 3 + k]; (inc.get(v) ?? inc.set(v, []).get(v)!).push(t); } }
  const o: Part = { ...q, p: [], uv: [], tris: new Array(q.tris.length), life: q.life ? [] : undefined }, N: number[] = [];
  for (const [v, l] of inc) {
    const left = new Set(l); while (left.size) { const s = left.values().next().value as number, grp = [s]; left.delete(s); for (let i = 0; i < grp.length; i++) for (const t of [...left]) if (dot(norm(fn[grp[i]]), norm(fn[t])) > lim) { grp.push(t); left.delete(t); } const n = norm(grp.reduce((a, t) => add(a, fn[t]), [0, 0, 0] as V3)), j = o.p.length / 3; o.p.push(...P(v)); o.uv.push(q.uv[v * 2] ?? 0, q.uv[v * 2 + 1] ?? 0); if (q.life) o.life!.push(q.life[v]); N.push(...n); for (const t of grp) for (let k = 0; k < 3; k++) if (q.tris[t * 3 + k] === v) o.tris[t * 3 + k] = j; }
  }
  o.n = new Float32Array(N); return o;
}
export const part = (slot: number, share = 1): Part => ({ p: [], tris: [], uv: [], slot, share, solid: true });
/** move a part: x, y, z are where its own axes go */
export function place(q: Part, o: V3, x: V3 = [1, 0, 0], y: V3 = [0, 1, 0], s = 1): Part { const X = norm(x), Y = perp(y, X), Z = cross(X, Y); for (let i = 0; i < q.p.length; i += 3) { const r = add(o, add(mul(X, q.p[i] * s), add(mul(Y, q.p[i + 1] * s), mul(Z, q.p[i + 2] * s)))); q.p[i] = r[0]; q.p[i + 1] = r[1]; q.p[i + 2] = r[2]; } return q; }
export function spin(q: Part, r: Q, o: V3 = [0, 0, 0]): Part { for (let i = 0; i < q.p.length; i += 3) { const v = add(qrot(r, [q.p[i], q.p[i + 1], q.p[i + 2]]), o); q.p[i] = v[0]; q.p[i + 1] = v[1]; q.p[i + 2] = v[2]; } return q; }
export function join(...l: Part[]): Part { const o = part(l[0].slot, l.reduce((a, q) => a + q.share, 0)); for (const q of l) { const b = o.p.length / 3; o.p.push(...q.p); o.uv.push(...q.uv); for (const t of q.tris) o.tris.push(t + b); } return o; }

/** turned on a wheel: [radius, height] from the bottom outside, round, and back down the inside */
export function lathe(slot: number, prof: [number, number][], seg = 16, share = 1): Part {
  const q = part(slot, share), n = prof.length;
  prof.forEach(([r, y], k) => { for (let a = 0; a < seg; a++) { const t = (a / seg) * Math.PI * 2; q.p.push(Math.sin(t) * r, y, Math.cos(t) * r); q.uv.push(a / seg, k / n); } });
  for (let k = 0; k < n - 1; k++) for (let a = 0; a < seg; a++) { const A = k * seg + a, B = k * seg + ((a + 1) % seg), C = A + seg, D = B + seg; if (prof[k][0] > 1e-5) q.tris.push(A, B, D); if (prof[k + 1][0] > 1e-5) q.tris.push(A, D, C); }
  return q;
}
/** a round tube through points; radius can change along it */
export function tube(slot: number, path: V3[], r: number | ((t: number) => number), seg = 7, share = 1, flat = 1): Part {
  const q = part(slot, share), n = path.length; let ref: V3 = [0.31, 0.2, 0.93]; let L = 0;
  for (let i = 0; i < n; i++) {
    const d = norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)])), x = perp(ref, d), y = cross(d, x); ref = x; const R = typeof r === "number" ? r : r(i / (n - 1)); if (i) L += len(sub(path[i], path[i - 1]));
    for (let a = 0; a < seg; a++) { const t = (a / seg) * Math.PI * 2; q.p.push(...add(path[i], add(mul(x, Math.cos(t) * R), mul(y, Math.sin(t) * R * flat)))); q.uv.push(a / seg, L); }
  }
  for (let i = 0; i < n - 1; i++) for (let a = 0; a < seg; a++) { const A = i * seg + a, B = i * seg + ((a + 1) % seg); q.tris.push(A, B, B + seg, A, B + seg, A + seg); }
  for (const [e, s] of [[0, -1], [n - 1, 1]]) { const c = q.p.length / 3; q.p.push(...path[e]); q.uv.push(0, 0); for (let a = 0; a < seg; a++) { const A = e * seg + a, B = e * seg + ((a + 1) % seg); if (s > 0) q.tris.push(A, B, c); else q.tris.push(B, A, c); } }
  return q;
}
/** a box with its edges taken off */
export function box(slot: number, w: number, h: number, d: number, r = 0.004, share = 1): Part {
  const q = part(slot, share), x = w / 2, y = h / 2, z = d / 2, R = Math.min(r, x * 0.9, y * 0.9, z * 0.9); const id = new Map<string, number>();
  const V = (sx: number, sy: number, sz: number, ax: number) => { const k = `${sx},${sy},${sz},${ax}`; let i = id.get(k); if (i === undefined) { i = q.p.length / 3; id.set(k, i); q.p.push(sx * (x - (ax === 0 ? 0 : R)), sy * (y - (ax === 1 ? 0 : R)), sz * (z - (ax === 2 ? 0 : R))); q.uv.push((ax === 0 ? sz : sx) * 0.5 + 0.5, (ax === 1 ? sz : sy) * 0.5 + 0.5); } return i; };
  const face = (l: number[], out: V3) => { const P = (i: number): V3 => [q.p[i * 3], q.p[i * 3 + 1], q.p[i * 3 + 2]], n = cross(sub(P(l[1]), P(l[0])), sub(P(l[2]), P(l[0]))); if (dot(n, out) < 0) l.reverse(); for (let k = 1; k < l.length - 1; k++) q.tris.push(l[0], l[k], l[k + 1]); };
  for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) { const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const v = [0, 0, 0]; v[ax] = s; v[(ax + 1) % 3] = a; v[(ax + 2) % 3] = b; return V(v[0], v[1], v[2], ax); }), o: V3 = [0, 0, 0]; o[ax] = s; face(c, o); }
  for (let ax = 0; ax < 3; ax++) { const b = (ax + 1) % 3, c = (ax + 2) % 3; for (const s of [-1, 1]) for (const t of [-1, 1]) { const v = (e: number, m: number) => { const a = [0, 0, 0]; a[ax] = e; a[b] = s; a[c] = t; return V(a[0], a[1], a[2], m); }, o: V3 = [0, 0, 0]; o[b] = s; o[c] = t; face([v(-1, b), v(1, b), v(1, c), v(-1, c)], o); } }
  for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) face([V(a, b, c, 0), V(a, b, c, 1), V(a, b, c, 2)], [a, b, c]);
  return q;
}
export function ball(slot: number, r: number | V3, rows = 8, seg = 12, share = 1, bump?: (d: V3) => number): Part {
  const R: V3 = typeof r === "number" ? [r, r, r] : r, prof: [number, number][] = []; for (let k = 0; k <= rows; k++) { const t = -Math.PI / 2 + (Math.PI * k) / rows; prof.push([Math.max(0, Math.cos(t)), Math.sin(t)]); }
  const q = lathe(slot, prof, seg, share); for (let i = 0; i < q.p.length; i += 3) { const d: V3 = [q.p[i], q.p[i + 1], q.p[i + 2]], b = 1 + (bump?.(norm(d)) ?? 0); q.p[i] *= R[0] * b; q.p[i + 1] *= R[1] * b; q.p[i + 2] *= R[2] * b; } return weld(q);
}
/** a flat outline given depth, with a little edge taken off */
export function slab(slot: number, outline: [number, number][], d: number, r = 0.004, share = 1): Part {
  const q = part(slot, share), n = outline.length, c = outline.reduce((a, o) => [a[0] + o[0] / n, a[1] + o[1] / n], [0, 0]);
  const ring = (inset: number, z: number) => { const b = q.p.length / 3; for (const [x, y] of outline) { const l = Math.hypot(x - c[0], y - c[1]) || 1; q.p.push(x - ((x - c[0]) / l) * inset, y - ((y - c[1]) / l) * inset, z); q.uv.push(x, y); } return b; };
  const R = [ring(r, -d / 2), ring(0, -d / 2 + r), ring(0, d / 2 - r), ring(r, d / 2)]; for (let k = 0; k < 3; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n; q.tris.push(R[k] + i, R[k] + j, R[k + 1] + j, R[k] + i, R[k + 1] + j, R[k + 1] + i); }
  for (const [k, s] of [[0, -1], [3, 1]]) { const m = q.p.length / 3; q.p.push(c[0], c[1], (s * d) / 2); q.uv.push(c[0], c[1]); for (let i = 0; i < n; i++) { const a = R[k] + i, b = R[k] + ((i + 1) % n); if (s > 0) q.tris.push(a, b, m); else q.tris.push(b, a, m); } }
  let ar = 0; outline.forEach((o, i) => { const e = outline[(i + 1) % n]; ar += o[0] * e[1] - e[0] * o[1]; }); if (ar < 0) for (let t = 0; t < q.tris.length; t += 3) { const x = q.tris[t]; q.tris[t] = q.tris[t + 1]; q.tris[t + 1] = x; }
  return q;
}
/** join vertices that sit on each other and drop triangles that have no area */
export function weld(q: Part, e = 1e-5): Part {
  const m = new Map<string, number>(), r: number[] = [], o = { ...q, p: [] as number[], uv: [] as number[], tris: [] as number[], life: q.life ? ([] as number[]) : undefined };
  for (let i = 0; i < q.p.length / 3; i++) { const k = `${Math.round(q.p[i * 3] / e)},${Math.round(q.p[i * 3 + 1] / e)},${Math.round(q.p[i * 3 + 2] / e)}`; let j = m.get(k); if (j === undefined) { j = m.size; m.set(k, j); o.p.push(q.p[i * 3], q.p[i * 3 + 1], q.p[i * 3 + 2]); o.uv.push(q.uv[i * 2] ?? 0, q.uv[i * 2 + 1] ?? 0); if (q.life) o.life!.push(q.life[i]); } r.push(j); }
  for (let t = 0; t < q.tris.length; t += 3) { const a = r[q.tris[t]], b = r[q.tris[t + 1]], c = r[q.tris[t + 2]]; if (a !== b && b !== c && a !== c) o.tris.push(a, b, c); } return o;
}
/** a prop's frame in a hand: across the palm to the thumb, along the fingers, out of the palm */
export const inHand = (h: HandFrame, a: number, b: number, c: number): V3 => add(h.c, add(add(mul(h.thumb, a), mul(h.fingers, b)), mul(h.palm, c)));
export { clamp, mix, lerp3, mad };
