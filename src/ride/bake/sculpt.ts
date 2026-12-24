/**
 * sculpt.ts: your own legs, from shapes that melt into each other (sdf.ts). Nobody else is made like this: they are
 * bodies with clothes on (person.ts). It leaves corners with the sky and the one light that is yours on them.
 */
import { MeshoptSimplifier } from "meshoptimizer";
import { type V, type Group, evalGroup, limbS, gradient, mesh, settle, sub, dot, len, norm, mad, add, clamp, cross, smooth } from "./sdf";
import { ZONE } from "./geom";

export interface Sculpture { groups: Group[]; light: { at: V; size: number; power: number }; /** each knee, and the ankle below it */ knees: [V, V]; ankles: [V, V]; axes: [V, V]; swing: number }
/** corners: where, which way they face, what of, how far along the cloth, how open, their own light, and how much they go with each leg */
export interface Cast { p: Float32Array; n: Float32Array; zone: Uint8Array; s: Float32Array; ao: Float32Array; lamp: Float32Array; right: Float32Array; left: Float32Array; levels: Uint32Array[] }

const seg = (p: V, a: V, b: V) => { const d = sub(b, a), t = clamp(dot(sub(p, a), d) / (dot(d, d) || 1)); return { t, d: len(sub(p, mad(a, d, t))) }; };

/** `sizes`: how many triangles, finest first */
export async function sculpt(c: Sculpture, sizes: number[]): Promise<Cast> {
  await MeshoptSimplifier.ready;
  const solid = c.groups, shade = solid.filter((g) => g.zone !== ZONE.metal);
  // near things are asked exactly; a coarse grid of distances answers for the rest
  const bound = new Map(c.groups.map((g) => { const lo: V = [9, 9, 9], hi: V = [-9, -9, -9]; for (const p of g.prims) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p.c[a] - p.r); hi[a] = Math.max(hi[a], p.c[a] + p.r); } return [g, [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2, len(sub(hi, lo)) / 2 + 0.03]] as const; }));
  const far = (g: Group, x: number, y: number, z: number) => { const b = bound.get(g)!; return Math.hypot(x - b[0], y - b[1], z - b[2]) - b[3]; };
  const exact = (x: number, y: number, z: number, set: Group[]) => { let d = 1e3; for (const g of set) { if (far(g, x, y, z) > d) continue; const e = evalGroup(g, x, y, z); if (e < d) d = e; } return d; };
  const grid = (set: Group[]) => {
    const lo: V = [9, 9, 9], hi: V = [-9, -9, -9]; for (const g of set) for (const p of g.prims) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p.c[a] - p.r - 0.05); hi[a] = Math.max(hi[a], p.c[a] + p.r + 0.05); }
    const h = 0.026, n = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / h) + 2), F = new Float32Array(n[0] * n[1] * n[2]); let q = 0;
    for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) F[q++] = exact(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h, set);
    return (x: number, y: number, z: number) => { let a = (x - lo[0]) / h, b = (y - lo[1]) / h, d = (z - lo[2]) / h, out = 0; const ca = clamp(a, 0, n[0] - 1.001), cb = clamp(b, 0, n[1] - 1.001), cd = clamp(d, 0, n[2] - 1.001); if (ca !== a || cb !== b || cd !== d) out = Math.hypot(a - ca, b - cb, d - cd) * h;
      const i = ca | 0, j = cb | 0, k = cd | 0, u = ca - i, v = cb - j, w = cd - k, o = i + n[0] * (j + n[1] * k), X = n[0], Y = n[0] * n[1];
      const l = (o2: number) => (F[o2] * (1 - u) + F[o2 + 1] * u) * (1 - v) + (F[o2 + X] * (1 - u) + F[o2 + X + 1] * u) * v; return l(o) * (1 - w) + l(o + Y) * w + out; };
  };
  const world = grid(solid), shadeAt = grid(shade);
  type Vx = { p: V; n: V; zone: number; s: number; ao: number; lamp: number; wr: number; wl: number };
  const parts: { g: Group; idx: Uint32Array; base: number; pos: Float32Array; nrm: Float32Array }[] = []; let total = 0, count = 0;
  for (const g of c.groups) {
    const m = mesh(g, g.cell ?? 0.009), n = m.pos.length / 3, hidden = new Uint8Array(n);
    const worn = [ZONE.top, ZONE.bottom, ZONE.shoe, ZONE.over] as number[], near = worn.includes(g.zone) ? c.groups.filter((o) => o !== g && worn.includes(o.zone)) : [];
    for (let i = 0; i < n; i++) { const x = m.pos[i * 3], y = m.pos[i * 3 + 1], z = m.pos[i * 3 + 2]; for (const o of near) if (far(o, x, y, z) < 0 && evalGroup(o, x, y, z) < -0.007) { hidden[i] = 1; break; } }
    const tri: number[] = []; for (let i = 0; i < m.idx.length; i += 3) if (!(hidden[m.idx[i]] && hidden[m.idx[i + 1]] && hidden[m.idx[i + 2]])) tri.push(m.idx[i], m.idx[i + 1], m.idx[i + 2]);
    if (!tri.length) continue;
    const pos = new Float32Array(m.pos), nrm = new Float32Array(pos.length);
    for (let i = 0; i < tri.length; i += 3) { const [a, b, d] = [tri[i] * 3, tri[i + 1] * 3, tri[i + 2] * 3]; const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[d] - pos[a], vy = pos[d + 1] - pos[a + 1], vz = pos[d + 2] - pos[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; for (const q of [a, b, d]) { nrm[q] += nx; nrm[q + 1] += ny; nrm[q + 2] += nz; } }
    for (let i = 0; i < n; i++) { const l = Math.hypot(nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]) || 1; nrm[i * 3] /= l; nrm[i * 3 + 1] /= l; nrm[i * 3 + 2] /= l; }
    parts.push({ g, idx: new Uint32Array(tri), base: count, pos, nrm }); count += n; total += g.share ?? 1;
  }
  /* each group keeps its share, however few there are */
  const lods: Uint32Array[] = [];
  for (const size of sizes) {
    const o: number[] = [];
    for (const p of parts) { const want = Math.round((size * (p.g.share ?? 1)) / total) * 3, idx = p.idx.length > want ? MeshoptSimplifier.simplifyWithAttributes(p.idx, p.pos, 3, p.nrm, 3, [0.35, 0.35, 0.35], null, want, 0.02, [])[0] : p.idx; for (const q of idx) o.push(q + p.base); }
    lods.push(new Uint32Array(o));
  }
  /* now that we know which points are left, finish those properly */
  const all: (Vx | undefined)[] = new Array(count);
  const dirs: V[] = []; for (let i = 0; i < 14; i++) { const z = 1 - (i + 0.5) / 14, r = Math.sqrt(1 - z * z), a = i * 2.399963; dirs.push([Math.cos(a) * r, Math.sin(a) * r, z]); }
  for (const part of parts) { const g = part.g, n = part.pos.length / 3, used = new Set<number>(); for (const l of lods) for (const q of l) if (q >= part.base && q < part.base + n) used.add(q);
    const f = (x: number, y: number, z: number) => evalGroup(g, x, y, z);
    for (const q of used) {
      const i = q - part.base, p = settle(g, [part.pos[i * 3], part.pos[i * 3 + 1], part.pos[i * 3 + 2]], g.cell ?? 0.009), nn = gradient(f, p, g.eps ?? 0.0026);
      const [wr, wl] = (["armR", "armL"] as const).map((a, k) => (g.anim === a ? smooth(0, 0.4, seg(p, c.knees[k], c.ankles[k]).t) : 0));
      const v: Vx = (all[q] = { p, n: nn, zone: g.zone, s: limbS(g, ...p), ao: 1, lamp: 0, wr, wl });
      /* how much of the sky it sees, past near things only */
      const X = norm(cross(v.n, Math.abs(v.n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), Y = cross(v.n, X), o = mad(v.p, v.n, 0.004); let sum = 0, wt = 0;
      for (const d of dirs) { const r: V = [X[0] * d[0] + Y[0] * d[1] + v.n[0] * d[2], X[1] * d[0] + Y[1] * d[1] + v.n[1] * d[2], X[2] * d[0] + Y[2] * d[1] + v.n[2] * d[2]]; let vis = 1;
        for (const t of [0.03, 0.08, 0.17, 0.32]) { const e = t < 0.05 ? exact(o[0] + r[0] * t, o[1] + r[1] * t, o[2] + r[2] * t, solid) : world(o[0] + r[0] * t, o[1] + r[1] * t, o[2] + r[2] * t); vis = Math.min(vis, clamp(0.5 + e / (t * 0.7))); if (vis <= 0) break; }
        const w = 0.35 + d[2]; sum += vis * w; wt += w; }
      v.ao = sum / wt;
      /* and their own lamp, with its shadows */
      let E = 0;
      const l = c.light; for (const j of [[0, 0, 0], [0.8, 0.5, 0.3], [-0.6, 0.4, -0.7], [0.1, -0.9, 0.5]]) {
        const D3 = sub(add(l.at, [j[0] * l.size, j[1] * l.size, j[2] * l.size]), o), D = len(D3), u = norm(D3);
        let e = Math.max(0, (dot(u, v.n) + 0.12) / 1.12);
        if (e > 0) { let t = 0.03, vis = 1; for (let k = 0; k < 18 && t < D - l.size * 0.6; k++) { const s = shadeAt(o[0] + u[0] * t, o[1] + u[1] * t, o[2] + u[2] * t); vis = Math.min(vis, clamp(0.5 + s / (0.09 * t + 0.004))); if (vis <= 0) break; t += Math.max(0.012, s * 0.9); } e *= vis; }
        E += ((e + 0.05 * v.ao * (0.6 + 0.4 * dot(u, v.n))) * l.power) / (D * D + l.size * l.size + 0.012) / 4;
      }
      v.lamp = E;
    } }
  /* only the corners that are left */
  const use = new Int32Array(all.length).fill(-1), kept: Vx[] = []; for (const l of lods) for (const q of l) if (use[q] < 0) { use[q] = kept.length; kept.push(all[q]!); }
  const each = (f: (v: Vx) => number) => Float32Array.from(kept, f);
  return { p: Float32Array.from(kept.flatMap((v) => v.p)), n: Float32Array.from(kept.flatMap((v) => v.n)), zone: Uint8Array.from(kept, (v) => v.zone), s: each((v) => v.s), ao: each((v) => v.ao), lamp: each((v) => v.lamp), right: each((v) => v.wr), left: each((v) => v.wl), levels: lods.map((l) => l.map((q) => use[q])) };
}
