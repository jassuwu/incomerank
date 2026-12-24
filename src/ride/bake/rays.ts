/** bake.ts: rays. How much sky each point sees, how much of its own small light, and what can't be seen at all. */
import { type V3, norm, cross, dot, clamp, rng } from "./vec";

export class Bvh {
  private bx: Float32Array; private nd: Int32Array; private T: Float32Array; private count = 0; nTris: number;
  constructor(p: ArrayLike<number>, tris: ArrayLike<number>) {
    const n = (this.nTris = (tris.length / 3) | 0), T = (this.T = new Float32Array(n * 9)), c = new Float32Array(n * 3), id = new Int32Array(n).map((_, i) => i), src = new Float32Array(n * 9);
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) { const v = p[tris[t * 3 + k] * 3 + j]; src[t * 9 + k * 3 + j] = v; c[t * 3 + j] += v / 3; }
    this.bx = new Float32Array(n * 2 * 6 + 12); this.nd = new Int32Array(n * 2 * 2 + 4);
    const build = (a: number, b: number): number => {
      const me = this.count++, B = this.bx, o = me * 6; B[o] = B[o + 1] = B[o + 2] = 1e9; B[o + 3] = B[o + 4] = B[o + 5] = -1e9; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let i = a; i < b; i++) { const t = id[i]; for (let k = 0; k < 9; k++) { const v = src[t * 9 + k], j = k % 3; if (v < B[o + j]) B[o + j] = v; if (v > B[o + 3 + j]) B[o + 3 + j] = v; } for (let j = 0; j < 3; j++) { const v = c[t * 3 + j]; if (v < lo[j]) lo[j] = v; if (v > hi[j]) hi[j] = v; } }
      if (b - a <= 4) { this.nd[me * 2] = -1 - a; this.nd[me * 2 + 1] = b - a; return me; }
      let ax = 0; for (let j = 1; j < 3; j++) if (hi[j] - lo[j] > hi[ax] - lo[ax]) ax = j; const m = (lo[ax] + hi[ax]) / 2; let i = a, k = b - 1; while (i <= k) { if (c[id[i] * 3 + ax] < m) i++; else { const q = id[i]; id[i] = id[k]; id[k] = q; k--; } }
      if (i === a || i === b) i = (a + b) >> 1; build(a, i); const r = build(i, b); this.nd[me * 2] = r; this.nd[me * 2 + 1] = 0; return me;
    };
    if (n) build(0, n); for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) T[i * 9 + k] = src[id[i] * 9 + k];
  }
  private st = new Int32Array(64);
  /** does anything stand between here and `max` along d? */
  hit(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number): boolean {
    if (!this.nTris) return false; const B = this.bx, nd = this.nd, T = this.T, st = this.st, ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9); let sp = 0; st[sp++] = 0;
    while (sp) {
      const m = st[--sp], o = m * 6; const x1 = (B[o] - ox) * ix, x2 = (B[o + 3] - ox) * ix, y1 = (B[o + 1] - oy) * iy, y2 = (B[o + 4] - oy) * iy, z1 = (B[o + 2] - oz) * iz, z2 = (B[o + 5] - oz) * iz;
      const a = Math.max(Math.min(x1, x2), Math.min(y1, y2), Math.min(z1, z2)), b = Math.min(Math.max(x1, x2), Math.max(y1, y2), Math.max(z1, z2)); if (b < 0 || a > b || a > max) continue;
      const l = nd[m * 2]; if (l >= 0) { st[sp++] = l; st[sp++] = m + 1; continue; }
      const s = -1 - l, e = s + nd[m * 2 + 1];
      for (let t = s; t < e; t++) { const q = t * 9, ax = T[q], ay = T[q + 1], az = T[q + 2], ux = T[q + 3] - ax, uy = T[q + 4] - ay, uz = T[q + 5] - az, vx = T[q + 6] - ax, vy = T[q + 7] - ay, vz = T[q + 8] - az, px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx, det = ux * px + uy * py + uz * pz; if (det > -1e-12 && det < 1e-12) continue; const id = 1 / det, sx = ox - ax, sy = oy - ay, sz = oz - az, u = (sx * px + sy * py + sz * pz) * id; if (u < 0 || u > 1) continue; const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (dx * qx + dy * qy + dz * qz) * id; if (v < 0 || u + v > 1) continue; const w = (vx * qx + vy * qy + vz * qz) * id; if (w > 1e-5 && w < max) return true; }
    }
    return false;
  }
}
/** directions over a hemisphere round +z, thicker towards the middle */
const R = rng(7), HEMI: V3[] = Array.from({ length: 256 }, (_, i) => { const u = (i + 0.5) / 256, a = i * 2.399963 + R() * 0.3, r = Math.sqrt(u); return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)]; });
const SPH: V3[] = Array.from({ length: 96 }, (_, i) => { const y = 1 - (2 * (i * 37 % 96 + 0.5)) / 96, a = i * 2.399963, r = Math.sqrt(1 - y * y); return [r * Math.cos(a), y, r * Math.sin(a)]; });

/** 0 shut in .. 1 open sky. `ground` is how dark the floor under them is, at height y */
export function openness(b: Bvh, p: V3, n: V3, rays: number, reach: number, ground: number | null): number {
  const x = norm(Math.abs(n[1]) < 0.9 ? cross([0, 1, 0], n) : cross([1, 0, 0], n)), y = cross(n, x), o: V3 = [p[0] + n[0] * 0.0025, p[1] + n[1] * 0.0025, p[2] + n[2] * 0.0025]; let s = 0; const st = Math.floor(256 / rays);
  for (let i = 0; i < rays; i++) { const h = HEMI[(i * st) % 256], d: V3 = [x[0] * h[0] + y[0] * h[1] + n[0] * h[2], x[1] * h[0] + y[1] * h[1] + n[1] * h[2], x[2] * h[0] + y[2] * h[1] + n[2] * h[2]]; if (b.hit(o[0], o[1], o[2], d[0], d[1], d[2], reach)) continue; if (ground !== null && d[1] < 0) { const t = (o[1] - ground) / -d[1]; s += t < reach ? 0.3 + 0.7 * clamp(t / reach) : 1; } else s += 1; }
  return s / rays;
}
/** can this be seen from anywhere outside? */
export function seen(b: Bvh, p: V3, n: V3, two: boolean, need = 2, rays = 40): boolean {
  let k = 0; for (let i = 0; i < rays; i++) { const d = SPH[(i * 29) % 96], c = dot(d, n); if (!two && c < 0.05) continue; const s = c >= 0 ? 0.002 : -0.002; if (!b.hit(p[0] + n[0] * s, p[1] + n[1] * s, p[2] + n[2] * s, d[0], d[1], d[2], 6) && ++k >= need) return true; } return false;
}
/** how much of their own lamp lands here, with its shadows. The sum is air's (prototypes/air/bake/bake.ts), so both casts are lit alike */
export function lamp(b: Bvh, p: V3, n: V3, l: V3, size: number, open: number): number {
  let s = 0; const N = 9; for (let i = 0; i < N; i++) { const j = SPH[(i * 11) % 96], q: V3 = [l[0] + j[0] * size - p[0], l[1] + j[1] * size - p[1], l[2] + j[2] * size - p[2]], r = Math.hypot(...q) || 1e-6, d: V3 = [q[0] / r, q[1] / r, q[2] / r], c = dot(d, n); let e = Math.max(0, (c + 0.12) / 1.12); if (e > 0 && b.hit(p[0] + n[0] * 0.004, p[1] + n[1] * 0.004, p[2] + n[2] * 0.004, d[0], d[1], d[2], r - size * 1.2)) e = 0; s += (e + 0.05 * open * (0.6 + 0.4 * c)) / (r * r + size * size + 0.012); } return s / N;
}
