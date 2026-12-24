/**
 * head.ts: a face that is a face and nobody's. The lids are closed over the sockets and the
 * features sanded down like a figure that has been handled; eyes, brows and mouth are painted on
 * later, by the shader, at the same place on every head because every head is the same mesh.
 */
import { base, target, type Body, type BodySpec } from "./mh";
import { smooth, mix, clamp } from "./vec";
import { earVerts } from "./hair";

let _nb: number[][] | undefined;
const nbr = () => { if (_nb) return _nb; const s: Set<number>[] = Array.from({ length: 13380 }, () => new Set()); for (const q of base().faces.get("body")!) for (let k = 0; k < q.length; k++) { const a = q[k], b = q[(k + 1) % q.length]; s[a].add(b); s[b].add(a); } return (_nb = s.map((x) => [...x])); };

/** what goes into every body before the skeleton is found: lids down, mouth at rest */
export const faceTargets = (s: BodySpec, smile = 0): Record<string, number> => {
  const o: Record<string, number> = {}, t = s.from[0] + s.from[1] + s.from[2]; ["african", "asian", "caucasian"].forEach((r, i) => { const w = s.from[i] / t; if (w < 0.02) return; o[`expression/units/${r}/eye-left-closure`] = w; o[`expression/units/${r}/eye-right-closure`] = w; if (smile) o[`expression/units/${r}/mouth-corner-puller`] = w * smile; }); return o;
};
/** Sand the head. `much` 0..1. */
export function soften(b: Body, much = 0.6): void {
  const bb = base(), N = nbr(), ear = earVerts(), ids: number[] = []; for (let i = 0; i < 13380; i++) if (bb.v[i * 3 + 1] > 5.7 && Math.abs(bb.v[i * 3]) < 1.3 && !ear.has(i)) ids.push(i);
  const pass = (p: Float64Array, n: number, w: number) => { const d = new Float64Array(ids.length * 3); for (let k = 0; k < n; k++) { ids.forEach((i, q) => { for (let j = 0; j < 3; j++) { let s = 0; for (const o of N[i]) s += p[o * 3 + j]; d[q * 3 + j] = s / N[i].length; } }); ids.forEach((i, q) => { for (let j = 0; j < 3; j++) p[i * 3 + j] = mix(p[i * 3 + j], d[q * 3 + j], w); }); } };
  const fine = b.v.slice(), broad = b.v.slice(); pass(fine, 4, 0.5); pass(broad, 46, 0.5);
  for (const i of ids) { const y = bb.v[i * 3 + 1], z = bb.v[i * 3 + 2], face = smooth(0.6, 1.0, z) * smooth(5.9, 6.3, y), k = face * much; for (let j = 0; j < 3; j++) b.v[i * 3 + j] = mix(mix(b.v[i * 3 + j], fine[i * 3 + j], Math.min(1, k * 1.5)), broad[i * 3 + j], k * 0.42); }
  // fingers and toes lose their nails, not their shape
  void clamp;
}
/** where each vertex of the head is on the painted face: 0..1 across and up, and whether it's on it at all */
export function faceUV(): { uv: Float32Array; on: Uint8Array } {
  const bb = base(), n = 13380, p = bb.v.slice(), uv = new Float32Array(n * 2), on = new Uint8Array(n), ear = earVerts(); for (const s of ["left", "right"]) for (const r of ["african", "asian", "caucasian"]) { const t = target(`expression/units/${r}/eye-${s}-closure`)!; for (let k = 0; k < t.i.length; k++) for (let j = 0; j < 3; j++) p[t.i[k] * 3 + j] += t.d[k * 3 + j] / 3; }
  for (let i = 0; i < n; i++) { uv[i * 2] = 0.5 + p[i * 3] / 2.2; uv[i * 2 + 1] = 0.5 + (p[i * 3 + 1] - 7.28) / 2.6; on[i] = p[i * 3 + 1] > 5.95 && p[i * 3 + 2] > 0.55 && !ear.has(i) ? 1 : 0; } return { uv, on };
}
