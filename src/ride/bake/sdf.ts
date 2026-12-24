/**
 * Just enough signed-distance modelling to make people out of. Everything is in
 * metres. A Group is one material (skin, shirt, hair …): its parts melt into each
 * other, and it meets the other groups with a clean edge, the way cloth meets skin.
 */
export type V = [number, number, number];
export type M = [V, V, V]; // columns: x, y, z axes

export const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: V, s: number): V => [a[0] * s, a[1] * s, a[2] * s];
export const mad = (a: V, b: V, s: number): V => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const clamp = (x: number, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const apply = (m: M, v: V): V => [
  m[0][0] * v[0] + m[1][0] * v[1] + m[2][0] * v[2],
  m[0][1] * v[0] + m[1][1] * v[1] + m[2][1] * v[2],
  m[0][2] * v[0] + m[1][2] * v[1] + m[2][2] * v[2]];
export const at = (o: V, m: M, v: V): V => add(o, apply(m, v));
export const mm = (a: M, b: M): M => [apply(a, b[0]), apply(a, b[1]), apply(a, b[2])];
export const ID: M = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
/** yaw about y, then pitch (forward +), then roll (to the figure's right +) */
export function rot(yaw = 0, pitch = 0, roll = 0): M {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  const Y: M = [[cy, 0, -sy], [0, 1, 0], [sy, 0, cy]];
  const P: M = [[1, 0, 0], [0, cp, sp], [0, -sp, cp]];
  const R: M = [[cr, sr, 0], [-sr, cr, 0], [0, 0, 1]];
  return mm(Y, mm(P, R));
}
/** a basis whose y runs along `d` and whose z leans toward `z` */
export function along(d: V, z: V): M {
  const y = norm(d); let x = cross(y, z); if (len(x) < 1e-4) x = cross(y, [0.3, 0.1, 1]); x = norm(x);
  return [x, y, cross(x, y)];
}

/* ── noise ── */
const hash = (x: number, y: number, z: number) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
export function noise(x: number, y: number, z: number): number { // value noise, -1..1
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  let u = x - i, v = y - j, w = z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  return 2 * l(l(l(hash(i, j, k), hash(i + 1, j, k), u), l(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v),
    l(l(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), l(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v), w) - 1;
}

/* ── parts ── */
export interface Prim {
  f: (x: number, y: number, z: number) => number;
  c: V; r: number;      // a sphere that holds it
  k?: number;           // how far it melts into what came before
  s?: (x: number, y: number, z: number) => number; // metres along the limb, for stripes
}
export interface Group {
  zone: number; k: number; prims: Prim[];
  /** thrown away where this is negative */
  keep?: (x: number, y: number, z: number) => number;
  bump?: (x: number, y: number, z: number) => number;
  /** 'head' | 'armR' | 'armL' | undefined: what it moves with */
  anim?: string;
  cell?: number; share?: number; tint?: number;
  /** how far apart to look when asking which way the surface faces: small for small things */
  eps?: number;
}

export function rc(a: V, b: V, r1: number, r2: number, k?: number): Prim {
  const ba = sub(b, a), l2 = dot(ba, ba) || 1e-9, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2, L = Math.sqrt(l2);
  const [ax, ay, az] = a, [bx, by, bz] = ba;
  return {
    k, c: mix(a, b, 0.5), r: L / 2 + Math.max(r1, r2),
    s: (x, y, z) => clamp(((x - ax) * bx + (y - ay) * by + (z - az) * bz) * il2) * L,
    f(x, y, z) {
      const px = x - ax, py = y - ay, pz = z - az;
      const yy = px * bx + py * by + pz * bz, zz = yy - l2;
      const qx = px * l2 - bx * yy, qy = py * l2 - by * yy, qz = pz * l2 - bz * yy;
      const x2 = qx * qx + qy * qy + qz * qz, y2 = yy * yy * l2, z2 = zz * zz * l2;
      const kk = Math.sign(rr) * rr * rr * x2;
      if (Math.sign(zz) * a2 * z2 > kk) return Math.sqrt(x2 + z2) * il2 - r2;
      if (Math.sign(yy) * a2 * y2 < kk) return Math.sqrt(x2 + y2) * il2 - r1;
      return (Math.sqrt(x2 * a2 * il2) + yy * rr) * il2 - r1;
    },
  };
}
export function el(c: V, r: V, m: M = ID, k?: number): Prim {
  const [cx, cy, cz] = c, [X, Y, Z] = m, [a, b, d] = r;
  return {
    k, c, r: Math.max(a, b, d), s: (x, y, z) => (x - cx) * Y[0] + (y - cy) * Y[1] + (z - cz) * Y[2] + 0.5,
    f(x, y, z) {
      const px = x - cx, py = y - cy, pz = z - cz;
      const u = (px * X[0] + py * X[1] + pz * X[2]) / a, v = (px * Y[0] + py * Y[1] + pz * Y[2]) / b, w = (px * Z[0] + py * Z[1] + pz * Z[2]) / d;
      const k0 = Math.sqrt(u * u + v * v + w * w); if (k0 < 1e-5) return -Math.min(a, b, d);
      const k1 = Math.sqrt((u / a) ** 2 + (v / b) ** 2 + (w / d) ** 2);
      return k0 * (k0 - 1) / k1;
    },
  };
}
export const sp = (c: V, r: number, k?: number): Prim => ({ k, c, r, s: () => 0, f: (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r });
export function box(c: V, h: V, rad: number, m: M = ID, k?: number): Prim {
  const [X, Y, Z] = m;
  return {
    k, c, r: Math.hypot(...h) , s: (x, y, z) => (x - c[0]) * Y[0] + (y - c[1]) * Y[1] + (z - c[2]) * Y[2] + 0.5,
    f(x, y, z) {
      const px = x - c[0], py = y - c[1], pz = z - c[2];
      const u = Math.abs(px * X[0] + py * X[1] + pz * X[2]) - h[0] + rad, v = Math.abs(px * Y[0] + py * Y[1] + pz * Y[2]) - h[1] + rad, w = Math.abs(px * Z[0] + py * Z[1] + pz * Z[2]) - h[2] + rad;
      return Math.hypot(Math.max(u, 0), Math.max(v, 0), Math.max(w, 0)) + Math.min(Math.max(u, v, w), 0) - rad;
    },
  };
}
/** a cone/cylinder along the basis y, flat-ended, radius r1 at the bottom, r2 at the top; `shell` hollows it */
export function cone(c: V, h: number, r1: number, r2: number, m: M = ID, shell = 0, rad = 0.003, k?: number): Prim {
  const [X, Y, Z] = m, sl = Math.cos(Math.atan2(Math.abs(r1 - r2), 2 * h));
  return {
    k, c, r: Math.hypot(h, Math.max(r1, r2)), s: (x, y, z) => (x - c[0]) * Y[0] + (y - c[1]) * Y[1] + (z - c[2]) * Y[2] + 0.5,
    f(x, y, z) {
      const px = x - c[0], py = y - c[1], pz = z - c[2];
      const u = px * X[0] + py * X[1] + pz * X[2], v = px * Y[0] + py * Y[1] + pz * Y[2], w = px * Z[0] + py * Z[1] + pz * Z[2];
      let q = (Math.hypot(u, w) - (r1 + (r2 - r1) * clamp((v + h) / (2 * h)))) * sl;
      if (shell) q = Math.abs(q) - shell;
      const e = Math.abs(v) - h, a = q + rad, b = e + rad;
      return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - rad;
    },
  };
}
export function torus(c: V, R: number, r: number, m: M = ID, k?: number): Prim {
  const [X, Y, Z] = m;
  return { k, c, r: R + r, s: () => 0, f(x, y, z) {
    const px = x - c[0], py = y - c[1], pz = z - c[2];
    const u = px * X[0] + py * X[1] + pz * X[2], v = px * Y[0] + py * Y[1] + pz * Y[2], w = px * Z[0] + py * Z[1] + pz * Z[2];
    return Math.hypot(Math.hypot(u, w) - R, v) - r; } };
}
/** the same part, a little bigger */
export const grow = (p: Prim, g: number): Prim => ({ ...p, r: p.r + g, f: (x, y, z) => p.f(x, y, z) - g });

export function evalGroup(g: Group, x: number, y: number, z: number): number {
  let d = 1e3;
  const ps = g.prims;
  for (let i = 0; i < ps.length; i++) {
    const p = ps[i], k = p.k ?? g.k;
    const dx = x - p.c[0], dy = y - p.c[1], dz = z - p.c[2], far = Math.sqrt(dx * dx + dy * dy + dz * dz) - p.r;
    if (far > d + k) continue;
    const e = far > 0.35 ? far : p.f(x, y, z), h = k > 0 ? Math.max(k - Math.abs(d - e), 0) / k : 0;
    d = Math.min(d, e) - h * h * k * 0.25;
  }
  if (g.bump && Math.abs(d) < 0.06) d -= g.bump(x, y, z);
  if (g.keep) d = Math.max(d, -g.keep(x, y, z));
  return d;
}
/** metres along whichever limb is nearest */
export function limbS(g: Group, x: number, y: number, z: number): number {
  let best = 1e3, s = 0;
  for (const p of g.prims) { if (!p.s) continue; const d = p.f(x, y, z); if (d < best) { best = d; s = p.s(x, y, z); } }
  return s;
}
export function gradient(f: (x: number, y: number, z: number) => number, p: V, e: number): V {
  return norm([f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)]);
}

/* ── surface nets, skipping blocks the surface can't be in ── */
export function mesh(g: Group, cell: number): { pos: number[]; idx: number[] } {
  const lo: V = [9, 9, 9], hi: V = [-9, -9, -9], pad = g.k * 0.3 + 0.012 + cell * 2;
  for (const p of g.prims) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p.c[a] - p.r - pad); hi[a] = Math.max(hi[a], p.c[a] + p.r + pad); }
  const B = 6, n = lo.map((l, a) => Math.ceil((hi[a] - l) / cell / B) * B + 1) as V;
  const [nx, ny, nz] = n, F = new Float32Array(nx * ny * nz).fill(1), id = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const half = (B * cell * Math.sqrt(3)) / 2 + cell;
  const touched = new Uint8Array(((nx - 1) / B) * ((ny - 1) / B) * ((nz - 1) / B));
  const bx = (nx - 1) / B, by = (ny - 1) / B, bz = (nz - 1) / B;
  const done = new Uint8Array(F.length);
  for (let c = 0; c < bz; c++) for (let b = 0; b < by; b++) for (let a = 0; a < bx; a++) {
    const x = lo[0] + (a + 0.5) * B * cell, y = lo[1] + (b + 0.5) * B * cell, z = lo[2] + (c + 0.5) * B * cell;
    const d = evalGroup(g, x, y, z);
    if (Math.abs(d) > half * 1.35 + 0.02) { continue; }
    touched[a + bx * (b + by * c)] = 1;
    for (let k = c * B; k <= (c + 1) * B; k++) for (let j = b * B; j <= (b + 1) * B; j++) for (let i = a * B; i <= (a + 1) * B; i++) {
      const q = id(i, j, k); if (done[q]) continue; done[q] = 1;
      F[q] = evalGroup(g, lo[0] + i * cell, lo[1] + j * cell, lo[2] + k * cell);
    }
  }
  const pos: number[] = [], idx: number[] = [], vid = new Int32Array(F.length).fill(-1);
  const cx = [0, 1, 0, 1, 0, 1, 0, 1], cy = [0, 0, 1, 1, 0, 0, 1, 1], cz = [0, 0, 0, 0, 1, 1, 1, 1];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const each = (fn: (i: number, j: number, k: number) => void) => {
    for (let c = 0; c < bz; c++) for (let b = 0; b < by; b++) for (let a = 0; a < bx; a++) if (touched[a + bx * (b + by * c)])
      for (let k = c * B; k < (c + 1) * B; k++) for (let j = b * B; j < (b + 1) * B; j++) for (let i = a * B; i < (a + 1) * B; i++) fn(i, j, k);
  };
  const v = new Float32Array(8);
  each((i, j, k) => {
    let m = 0;
    for (let q = 0; q < 8; q++) { v[q] = F[id(i + cx[q], j + cy[q], k + cz[q])]; if (v[q] < 0) m |= 1 << q; }
    if (m === 0 || m === 255) return;
    let sx = 0, sy = 0, sz = 0, c = 0;
    for (const [a, b] of E) { const fa = v[a], fb = v[b]; if (fa < 0 === fb < 0) continue; const t = fa / (fa - fb); sx += cx[a] + (cx[b] - cx[a]) * t; sy += cy[a] + (cy[b] - cy[a]) * t; sz += cz[a] + (cz[b] - cz[a]) * t; c++; }
    vid[id(i, j, k)] = pos.length / 3;
    pos.push(lo[0] + (i + sx / c) * cell, lo[1] + (j + sy / c) * cell, lo[2] + (k + sz / c) * cell);
  });
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d); };
  each((i, j, k) => {
    if (!i || !j || !k) return;
    const f0 = F[id(i, j, k)] < 0;
    if (i + 1 < nx && f0 !== F[id(i + 1, j, k)] < 0) quad(vid[id(i, j - 1, k - 1)], vid[id(i, j, k - 1)], vid[id(i, j, k)], vid[id(i, j - 1, k)], !f0);
    if (j + 1 < ny && f0 !== F[id(i, j + 1, k)] < 0) quad(vid[id(i - 1, j, k - 1)], vid[id(i - 1, j, k)], vid[id(i, j, k)], vid[id(i, j, k - 1)], !f0);
    if (k + 1 < nz && f0 !== F[id(i, j, k + 1)] < 0) quad(vid[id(i - 1, j - 1, k)], vid[id(i, j - 1, k)], vid[id(i, j, k)], vid[id(i - 1, j, k)], !f0);
  });
  return { pos, idx };
}

/** pull a point on to the true surface */
export function settle(g: Group, p: V, cell: number): V {
  const f = (x: number, y: number, z: number) => evalGroup(g, x, y, z);
  for (let it = 0; it < 2; it++) { const d = f(...p); if (Math.abs(d) < 0.0002) break; p = mad(p, gradient(f, p, cell * 0.4), -clamp(d, -cell * 0.7, cell * 0.7)); }
  return p;
}

/** a knee: the third corner, on the side of `hint` */
export function joint(a: V, b: V, l1: number, l2: number, hint: V): [V, V] {
  let d = sub(b, a), L = len(d); const max = (l1 + l2) * 0.998;
  if (L > max) { b = mad(a, norm(d), max); d = sub(b, a); L = max; }
  const u = norm(d), x = (l1 * l1 - l2 * l2 + L * L) / (2 * L), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  let p = sub(hint, mul(u, dot(hint, u))); p = norm(p);
  return [add(mad(a, u, x), mul(p, h)), b];
}
