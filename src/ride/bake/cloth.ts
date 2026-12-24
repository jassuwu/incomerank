/**
 * cloth.ts: an offline cloth simulator (XPBD, small steps). A garment starts fitted round the
 * body at rest and is carried into the posture with it, so the folds are where the body put them.
 */
import type { Body } from "./mh";
import { type Posed, between, deform } from "./pose";
import { type V3, clamp, qid } from "./vec";

/** a mesh being worked on. Every vertex knows which bones it would follow, and where it is on the cloth. */
export interface Sheet {
  p: number[];            // rest position, xyz
  uv: number[];           // metres: round from the centre front, up from the hem
  wi: number[]; ww: number[]; // four bones each
  pin: number[];          // 0 loose .. 1 follows the body
  tag: number[];          // whatever the maker wants to remember
  tris: number[];
}
export const sheet = (): Sheet => ({ p: [], uv: [], wi: [], ww: [], pin: [], tag: [], tris: [] });

/** the volume something is kept out of: points with outward normals, moving */
export interface Box { c: V3; h: V3; yaw?: number }
export interface SimOpts {
  frames?: number; settle?: number; steps?: number;
  thick: number;          // how far off the skin it rides
  stretch?: number; bendy?: number; damp?: number; friction?: number; gravity?: number;
  floor?: number | null; boxes?: Box[];
  /** lengths grow or shrink against the starting shape */
  ease?: number;
  under?: Float64Array[][]; // earlier layers: per layer, positions per frame
  underTris?: number[][];
  underThick?: number;
  self?: number;
  armsLag?: number;
  wind?: V3;
  /** how firmly the skeleton leads the cloth while it moves, and where */
  follow?: number; lead?: ArrayLike<number>;
  /** a sheet laid over somebody already in place: nothing carries it but its own fall */
  world?: boolean;
  /** cut to fit the posture: cloth is let out wherever the pose would strain it */
  tailor?: number;
}

export function vertexNormals(p: ArrayLike<number>, tris: ArrayLike<number>, n = new Float32Array(p.length)): Float32Array {
  n.fill(0);
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    n[a] += x; n[a + 1] += y; n[a + 2] += z; n[b] += x; n[b + 1] += y; n[b + 2] += z; n[c] += x; n[c + 1] += y; n[c + 2] += z;
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; }
  return n;
}

/** points in a grid, for finding the few nearest. A flat hash table: this is most of the work. */
export class Grid {
  private head: Int32Array; private next: Int32Array; private mask: number;
  constructor(private p: ArrayLike<number>, private cell: number, keep?: Uint8Array) {
    const n = (p.length / 3) | 0; let sz = 1024; while (sz < n * 2) sz *= 2; this.mask = sz - 1; const head = (this.head = new Int32Array(sz).fill(-1)), next = (this.next = new Int32Array(n)), inv = 1 / cell;
    for (let i = 0, j = 0; i < n; i++, j += 3) { if (keep && keep[i] === 0) continue; const h = this.key(Math.floor(p[j] * inv), Math.floor(p[j + 1] * inv), Math.floor(p[j + 2] * inv)); next[i] = head[h]; head[h] = i; }
  }
  private key(x: number, y: number, z: number): number { return (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & this.mask; }
  /** the K nearest within one cell's reach; fills `out` from `o`, returns how many */
  nearest(x: number, y: number, z: number, K: number, out: Int32Array, o: number, grp?: Uint8Array, not = 0, got = 0, base = 0): number {
    const c = this.cell, c2 = c * c, inv = 1 / c, P = this.p, head = this.head, next = this.next, d2 = NEAR;
    const fx = x * inv, fy = y * inv, fz = z * inv, X = Math.floor(fx), Y = Math.floor(fy), Z = Math.floor(fz);
    for (let i = -1; i <= 1; i++) { const ex = i === 0 ? 0 : i < 0 ? fx - X : X + 1 - fx; for (let j = -1; j <= 1; j++) { const ey = j === 0 ? 0 : j < 0 ? fy - Y : Y + 1 - fy; for (let k = -1; k <= 1; k++) {
      const ez = k === 0 ? 0 : k < 0 ? fz - Z : Z + 1 - fz, reach = ex * ex + ey * ey + ez * ez; if (reach > 1 || (got === K && reach * c2 > d2[K - 1])) continue;
      const cx = X + i, cy = Y + j, cz = Z + k;
      for (let v = head[this.key(cx, cy, cz)]; v >= 0; v = next[v]) {
        if (not !== 0 && (not & (1 << grp![v])) !== 0) continue;
        const w = v * 3, dx = x - P[w], dy = y - P[w + 1], dz = z - P[w + 2], d = dx * dx + dy * dy + dz * dz; if (d > c2 || (got === K && d >= d2[K - 1])) continue;
        if (Math.floor(P[w] * inv) !== cx || Math.floor(P[w + 1] * inv) !== cy || Math.floor(P[w + 2] * inv) !== cz) continue; // another cell with the same hash
        let q = got < K ? got++ : K - 1; while (q > 0 && d2[q - 1] > d) { d2[q] = d2[q - 1]; out[o + q] = out[o + q - 1]; q--; } d2[q] = d; out[o + q] = v + base;
      }
    } } }
    return got;
  }
}
const NEAR = new Float64Array(32);

/** which part of which limb each bone is: a bent knee puts the calf inside the thigh, and the cloth of one mustn't be pushed about by the flesh of the other */
export function limbOf(b: Body): Uint8Array { return new Uint8Array(b.bones.map((x) => { const r = x.name.endsWith(".R") ? 1 : 0; return /upperleg/.test(x.name) ? 1 + r : /lowerleg|foot|toe/.test(x.name) ? 3 + r : /upperarm/.test(x.name) ? 5 + r : /lowerarm|wrist|finger|meta/.test(x.name) ? 7 + r : 0; })); }

export interface SimOut { p: Float64Array; path: Float64Array[] }

/** the body on its way from rest into the posture is the same for every garment: work it out once */
interface Step { p: Float64Array; n: Float32Array; grid?: Grid }
const walks = new WeakMap<Posed, Map<string, Step>>(), CELL = 0.045, flesh = 13380;
function step(b: Body, to: Posed, t: number, ta: number, tris: number[], gridToo: boolean): Step {
  const m = walks.get(to) ?? walks.set(to, new Map()).get(to)!, k = `${t.toFixed(5)}|${ta.toFixed(5)}`; let q = m.get(k);
  if (!q) { const pose = between(b, to, t, ta), p = new Float64Array(flesh * 3); deform(b, pose.R, pose.P, b.v.subarray(0, flesh * 3), b.wi, b.ww, p); q = { p, n: vertexNormals(p, tris) }; m.set(k, q); }
  if (gridToo) q.grid ??= new Grid(q.p, CELL); return q;
}
const layerN = new WeakMap<Float64Array, Float32Array>();

export function simulate(b: Body, to: Posed, g: Sheet, bodyTris: number[], o: SimOpts): SimOut {
  const n = (g.p.length / 3) | 0, F = o.frames ?? 48, G = o.settle ?? 36, S = o.steps ?? 6, dt = 1 / 45 / S, pin = new Float32Array(g.pin), x = new Float64Array(g.p), v = new Float64Array(n * 3), px = new Float64Array(n * 3);
  const rest = new Float64Array(g.p), wi = new Int32Array(g.wi), ww = new Float32Array(g.ww);
  // springs: along the edges, and across each pair of triangles to resist folding
  const E: number[] = [], EL: number[] = [], EC: number[] = [], opp = new Map<number, number>(), ease = o.ease ?? 1;
  let D = (a: number, c: number) => Math.hypot(rest[a * 3] - rest[c * 3], rest[a * 3 + 1] - rest[c * 3 + 1], rest[a * 3 + 2] - rest[c * 3 + 2]);
  // a seated skirt has more cloth in it than a standing one looks to need
  if (o.tailor) { const q = deform(b, to.R, to.P, rest, wi, ww), D0 = D; const far = (a: number, c: number) => Math.hypot(q[a * 3] - q[c * 3], q[a * 3 + 1] - q[c * 3 + 1], q[a * 3 + 2] - q[c * 3 + 2]); D = (a, c) => { const l = D0(a, c); return l * clamp((far(a, c) / (l || 1e-6)) * 0.97 * o.tailor!, 1, 3); }; }
  const cs = (o.stretch ?? 2e-7) / (dt * dt), cb = (o.bendy ?? 2e-4) / (dt * dt);
  for (let t = 0; t < g.tris.length; t += 3) for (let k = 0; k < 3; k++) {
    const a = g.tris[t + k], c = g.tris[t + ((k + 1) % 3)], d = g.tris[t + ((k + 2) % 3)], key = Math.min(a, c) * 1e6 + Math.max(a, c), q = opp.get(key);
    if (q === undefined) { opp.set(key, d); E.push(a, c); EL.push(D(a, c) * ease); EC.push(cs); } else if (q >= 0) { E.push(q, d); EL.push(D(q, d) * ease); EC.push(cb); opp.set(key, -1); }
  }
  const ne = EL.length, Ei = new Int32Array(E), El = new Float64Array(EL), Ec = new Float64Array(EC);
  // go round in a scrambled order so no direction gets solved first
  const ord = new Int32Array(ne).map((_, i) => i); { let s = 12345; for (let i = ne - 1; i > 0; i--) { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; const j = s % (i + 1); const t = ord[i]; ord[i] = ord[j]; ord[j] = t; } }

  const Ea = new Int32Array(ne), Eb = new Int32Array(ne), Sl = new Float64Array(ne), Sc = new Float64Array(ne); for (let e = 0; e < ne; e++) { const k = ord[e]; Ea[e] = Ei[k * 2] * 3; Eb[e] = Ei[k * 2 + 1] * 3; Sl[e] = El[k]; Sc[e] = Ec[k]; }
  const bodyV = flesh, K = 4, near = new Int32Array(n * K), cnt = new Uint8Array(n), cq = new Float64Array(n * 3), cm = new Float64Array(n * 3), cn = new Float64Array(n * 3), ct = new Float64Array(n);
  let sA = new Float64Array(n * 3), sB = new Float64Array(n * 3);
  const layers = (o.under ?? []), extra = layers.reduce((a, l) => a + l[0].length / 3, 0), tot = bodyV + extra;
  let cA = new Float64Array(tot * 3), cB = new Float64Array(tot * 3); const cN = new Float32Array(tot * 3), thick = new Float32Array(tot).fill(o.thick);
  for (let i = bodyV; i < tot; i++) thick[i] = o.underThick ?? 0.006;
  const ease3 = (t: number) => t * t * (3 - 2 * t), when = (f: number): [number, number] => (o.world ? [1, 1] : [ease3(clamp(f / F)), ease3(clamp((f - (o.armsLag ?? 0) * F) / (F * (1 - (o.armsLag ?? 0)))))]);
  let gridB: Grid, gridL: { g: Grid; off: number }[] = [];
  /** where everything is at frame f. false: nothing has moved since the last one */
  const frame = (f: number, skinOut: Float64Array<ArrayBuffer>, colOut: Float64Array<ArrayBuffer>, search: boolean) => {
    const [t, ta] = when(f), st = step(b, to, t, ta, bodyTris, search); if (o.world) skinOut.set(rest); else { const pose = between(b, to, t, ta); deform(b, pose.R, pose.P, rest, wi, ww, skinOut); }
    colOut.set(st.p); cN.set(st.n); if (search) { gridB = st.grid!; gridL = []; } let off = bodyV * 3; layers.forEach((l, k) => { const q = l[Math.min(f, l.length - 1)]; let nn = layerN.get(q); if (!nn) layerN.set(q, (nn = vertexNormals(q, o.underTris![k]))); colOut.set(q, off); cN.set(nn, off); if (search) gridL.push({ g: new Grid(q, CELL), off: off / 3 }); off += q.length; });
  };
  const limb = limbOf(b), grp = new Uint8Array(tot), not = new Int32Array(n), pal: Record<number, number> = { 1: 3, 2: 4, 3: 1, 4: 2, 5: 7, 6: 8, 7: 5, 8: 6 };
  for (let i = 0; i < bodyV; i++) grp[i] = limb[b.wi[i * 4]];
  if (!o.world) for (let i = 0; i < n; i++) { const own = limb[wi[i * 4]], other = pal[own]; if (!other) continue; let w = 0; for (let k = 0; k < 4; k++) if (limb[wi[i * 4 + k]] === other) w += ww[i * 4 + k]; if (w < 0.12) not[i] = 1 << other; }
  let pairs: number[] = [];
  // while the body moves, the cloth on it is led by the skeleton; then it's let go and falls
  const lead = new Float32Array(n); for (let i = 0; i < n; i++) lead[i] = o.lead ? o.lead[i] : 1;
  frame(0, sA, cA, false); const path: Float64Array[] = [];
  x.set(sA); // start where the skeleton carries it
  const fr = o.friction ?? 0.35, damp = Math.pow(o.damp ?? 0.985, 8 / S), gy = -(o.gravity ?? 9.8) * dt * dt, wind = o.wind;
  for (let f = 1; f <= F + G; f++) {
    // (layers underneath go on settling for as long as this one does, so only the body can be taken as still)
    const look = f <= F ? f % 2 === 1 || f === F : f % 3 === 1; frame(f, sB, cB, look);
    if (look) for (let i = 0, j = 0; i < n; i++, j += 3) { let c = gridB!.nearest(x[j], x[j + 1], x[j + 2], K, near, i * K, grp, not[i]); for (const l of gridL) c = l.g.nearest(x[j], x[j + 1], x[j + 2], K, near, i * K, undefined, 0, c, l.off); cnt[i] = c; }
    // the piece of surface each point is over, as one plane that moves through the frame
    for (let i = 0; i < n; i++) {
      const c = cnt[i], j = i * 3; if (c === 0) continue; let sw = 0, ax = 0, ay = 0, az = 0, mx = 0, my = 0, mz = 0, nx = 0, ny = 0, nz = 0, th = 0;
      for (let k = 0; k < c; k++) { const q = near[i * K + k] * 3, qx = cA[q], qy = cA[q + 1], qz = cA[q + 2], dx = x[j] - qx, dy = x[j + 1] - qy, dz = x[j + 2] - qz, w = 1 / (dx * dx + dy * dy + dz * dz + 1e-5); sw += w; ax += w * qx; ay += w * qy; az += w * qz; mx += w * (cB[q] - qx); my += w * (cB[q + 1] - qy); mz += w * (cB[q + 2] - qz); nx += w * cN[q]; ny += w * cN[q + 1]; nz += w * cN[q + 2]; th += w * thick[q / 3]; }
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; cq[j] = ax / sw; cq[j + 1] = ay / sw; cq[j + 2] = az / sw; cm[j] = mx / sw; cm[j + 1] = my / sw; cm[j + 2] = mz / sw; cn[j] = nx / l; cn[j + 1] = ny / l; cn[j + 2] = nz / l; ct[i] = th / sw;
    }
    // cloth against itself
    const sd = o.self ?? 0.008;
    if (sd > 0 && f % 3 === 1) { pairs = []; const sg = new Grid(x, sd * 1.8), tmp = new Int32Array(12); for (let i = 0; i < n; i++) { const c = sg.nearest(x[i * 3], x[i * 3 + 1], x[i * 3 + 2], 10, tmp, 0); for (let k = 0; k < c; k++) { const j = tmp[k]; if (j > i && D(i, j) > sd * 2.6) pairs.push(i, j); } } }
    const late = f > F ? 0.97 : 1, fol = (o.follow ?? 0.14) * clamp((F + 4 - f) / 8), fy0 = o.floor === null || o.floor === undefined ? -1e9 : o.floor - (o.world ? 0 : (1 - clamp((f + 6) / F)) * 1.4);
    for (let s = 1; s <= S; s++) {
      const u = s / S;
      for (let i = 0; i < n * 3; i++) { px[i] = x[i]; v[i] *= damp * late; x[i] += v[i] * dt; }
      for (let i = 0; i < n; i++) x[i * 3 + 1] += gy;
      if (wind) for (let i = 0; i < n; i++) { x[i * 3] += wind[0] * dt * dt; x[i * 3 + 1] += wind[1] * dt * dt; x[i * 3 + 2] += wind[2] * dt * dt; }
      for (let i = 0; i < n; i++) { const w = Math.max(pin[i], fol * lead[i]); if (w > 0) for (let k = 0; k < 3; k++) { const q = i * 3 + k, tt = sA[q] + (sB[q] - sA[q]) * u; x[q] += (tt - x[q]) * w; } }
      for (let e = 0; e < ne; e++) {
        const a = Ea[e], c = Eb[e];
        const dx = x[a] - x[c], dy = x[a + 1] - x[c + 1], dz = x[a + 2] - x[c + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9, m = (l - Sl[e]) / (l * (2 + Sc[e]));
        x[a] -= dx * m; x[a + 1] -= dy * m; x[a + 2] -= dz * m; x[c] += dx * m; x[c + 1] += dy * m; x[c + 2] += dz * m;
      }
      for (let k = 0; k < pairs.length; k += 2) {
        const a = pairs[k] * 3, c = pairs[k + 1] * 3, dx = x[a] - x[c], dy = x[a + 1] - x[c + 1], dz = x[a + 2] - x[c + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l >= sd || l < 1e-7) continue;
        const m = ((sd - l) / l) * 0.4; x[a] += dx * m; x[a + 1] += dy * m; x[a + 2] += dz * m; x[c] -= dx * m; x[c + 1] -= dy * m; x[c + 2] -= dz * m;
      }
      for (let i = 0; i < n; i++) {
        if (cnt[i] > 0) {
          const j = i * 3, nx = cn[j], ny = cn[j + 1], nz = cn[j + 2], mx = cm[j], my = cm[j + 1], mz = cm[j + 2], d = (x[j] - cq[j] - mx * u) * nx + (x[j + 1] - cq[j + 1] - my * u) * ny + (x[j + 2] - cq[j + 2] - mz * u) * nz, th = ct[i];
          if (d < th && d > -0.05) {
            const m = Math.min(th - d, 0.004); x[j] += nx * m; x[j + 1] += ny * m; x[j + 2] += nz * m;
            // grip: slide less than the body does
            const ix = x[j] - px[j] - mx / S, iy = x[j + 1] - px[j + 1] - my / S, iz = x[j + 2] - px[j + 2] - mz / S, dn = ix * nx + iy * ny + iz * nz;
            x[j] -= (ix - nx * dn) * fr; x[j + 1] -= (iy - ny * dn) * fr; x[j + 2] -= (iz - nz * dn) * fr;
          }
        }
        if (o.boxes) for (const bx of o.boxes) {
          const cy = Math.cos(bx.yaw ?? 0), sy = Math.sin(bx.yaw ?? 0), rx = x[i * 3] - bx.c[0], ry = x[i * 3 + 1] - bx.c[1] + (!o.world && f < F - 6 ? (1 - (f + 6) / F) * 1.4 : 0), rz = x[i * 3 + 2] - bx.c[2], lx = rx * cy - rz * sy, lz = rx * sy + rz * cy, T = o.thick;
          const ex = bx.h[0] + T - Math.abs(lx), ey = bx.h[1] + T - Math.abs(ry), ez = bx.h[2] + T - Math.abs(lz); if (ex <= 0 || ey <= 0 || ez <= 0) continue;
          if (ey <= ex && ey <= ez) { x[i * 3 + 1] += ey * Math.sign(ry); x[i * 3] += (px[i * 3] - x[i * 3]) * 0.5; x[i * 3 + 2] += (px[i * 3 + 2] - x[i * 3 + 2]) * 0.5; }
          else { const a = ex < ez ? ex * Math.sign(lx) : 0, c2 = ex < ez ? 0 : ez * Math.sign(lz); x[i * 3] += a * cy + c2 * sy; x[i * 3 + 2] += -a * sy + c2 * cy; }
        }
        if (x[i * 3 + 1] < fy0 + 0.004) { x[i * 3 + 1] = fy0 + 0.004; x[i * 3] += (px[i * 3] - x[i * 3]) * 0.6; x[i * 3 + 2] += (px[i * 3 + 2] - x[i * 3 + 2]) * 0.6; }
      }
      for (let i = 0; i < n * 3; i++) { let q = (x[i] - px[i]) / dt; if (q > 6) q = 6; else if (q < -6) q = -6; v[i] = q; }
    }
    path.push(Float64Array.from(x));
    let t = sA; sA = sB; sB = t; t = cA; cA = cB; cB = t;
  }
  return { p: x, path };
}

/** take the jitter out and leave the folds (Taubin: in a little, then back out) */
export function calm(p: Float64Array, tris: ArrayLike<number>, times: number, hold?: ArrayLike<number>): void {
  const n = p.length / 3, nb: Set<number>[] = Array.from({ length: n }, () => new Set()), edge = new Map<number, number>();
  for (let t = 0; t < tris.length; t += 3) for (let k = 0; k < 3; k++) { const a = tris[t + k], b = tris[t + ((k + 1) % 3)]; nb[a].add(b); nb[b].add(a); const q = Math.min(a, b) * 1e6 + Math.max(a, b); edge.set(q, (edge.get(q) ?? 0) + 1); }
  const rim = new Map<number, number[]>(); for (const [q, c] of edge) if (c === 1) { const a = Math.floor(q / 1e6), b = q % 1e6; (rim.get(a) ?? rim.set(a, []).get(a)!).push(b); (rim.get(b) ?? rim.set(b, []).get(b)!).push(a); }
  const L = nb.map((s, i) => rim.get(i) ?? [...s]), d = new Float64Array(p.length);
  for (let k = 0; k < times; k++) for (const w of [0.45, -0.47]) {
    for (let i = 0; i < n; i++) { const l = L[i]; if (!l.length) { d[i * 3] = d[i * 3 + 1] = d[i * 3 + 2] = 0; continue; } let x = 0, y = 0, z = 0; for (const j of l) { x += p[j * 3]; y += p[j * 3 + 1]; z += p[j * 3 + 2]; } d[i * 3] = x / l.length - p[i * 3]; d[i * 3 + 1] = y / l.length - p[i * 3 + 1]; d[i * 3 + 2] = z / l.length - p[i * 3 + 2]; }
    for (let i = 0; i < n; i++) { const h = hold ? 1 - hold[i] : 1; for (let j = 0; j < 3; j++) p[i * 3 + j] += d[i * 3 + j] * w * h; }
  }
}
export const still = (b: Body): Posed => ({ R: b.bones.map(() => qid()), P: b.bones.map((x) => x.head), at: () => [0, 0, 0], hand: {} as Posed["hand"] });
