/**
 * hair.ts: hair as a sculptor would do it, in masses. A cap that follows the skull out from the
 * crown, given thickness, combed with grooves; and what hangs, is tied or is wound from it.
 * Also what else goes on a head.
 */
import { base, target, type Body } from "./mh";
import { type V3, add, sub, mul, mad, norm, dot, cross, len, clamp, smooth, mix, noise3, qrot, qarc } from "./vec";
import { SLOT, part, tube, ball, join, type Part } from "./geom";
import { eyeMid } from "./pose";
import { sheet, type Sheet } from "./cloth";
import type { Garment } from "./dress";

let _ear: Set<number> | undefined;
export const earVerts = () => { if (_ear) return _ear; _ear = new Set(); for (const s of ["l", "r"]) for (const t of ["scale-incr", "wing-incr", "trans-backward"]) for (const i of target(`ears/${s}-ear-${t}`)!.i) _ear.add(i); return _ear; };

export interface Skull { c: V3; k: number; eyeY: number; r: (d: V3) => number; pole: V3; b: Body }
/** the skull without its ears: how far out it is in any direction from the middle of the head */
export function skull(b: Body): Skull {
  const e = eyeMid(b), bb = base(); let top = 0, back = 1e9; const ear = earVerts(), pts: V3[] = []; for (let i = 0; i < 13380; i++) if (bb.v[i * 3 + 1] > 6.5 && Math.abs(bb.v[i * 3]) < 1.2) { top = Math.max(top, b.v[i * 3 + 1]); back = Math.min(back, b.v[i * 3 + 2]); }
  const k = (top - e[1]) / 0.118, c: V3 = [0, e[1] + 0.022 * k, (e[2] + back) / 2 + 0.004 * k]; for (let i = 0; i < 13380; i++) if (bb.v[i * 3 + 1] > 6.4 && !ear.has(i) && Math.abs(bb.v[i * 3]) < 1.1) pts.push(sub([b.v[i * 3], b.v[i * 3 + 1], b.v[i * 3 + 2]], c));
  const u = pts.map((p) => norm(p)), l = pts.map(len);
  return { c, k, eyeY: e[1], b, pole: norm([0.05, 1, -0.38]), r: (d) => { let s = 0, w = 0; for (let i = 0; i < u.length; i++) { const q = dot(d, u[i]); if (q < 0.965) continue; const z = Math.pow((q - 0.965) / 0.035, 2) + 1e-4; s += z * l[i]; w += z; } return w ? s / w : 0.09 * k; } };
}
/** where hair stops: how high above level, for a direction round the head (0 the front, pi the back) */
export function hairline(a: number, up = 0): number { const q = Math.abs(a), pts: [number, number][] = [[0, 0.68 + up], [0.45, 0.63 + up], [0.8, 0.47 + up * 0.8], [1.0, 0.2 + up * 0.3], [1.14, -0.18], [1.27, -0.36], [1.42, -0.2], [1.7, -0.13], [1.95, -0.32], [2.2, -0.6], [2.6, -0.76], [3.15, -0.8]]; for (let i = 0; i < pts.length - 1; i++) if (q <= pts[i + 1][0]) { const t = (q - pts[i][0]) / (pts[i + 1][0] - pts[i][0]); return mix(pts[i][1], pts[i + 1][1], t * t * (3 - 2 * t)); } return -0.8; }

export interface CapSpec {
  thick: (a: number, e: number, t: number) => number; // round, up, crown 0 .. edge 1 → metres on an adult
  groove?: number; combs?: number; bump?: number; bumps?: number; line?: (a: number) => number; fade?: (a: number, e: number, t: number) => number; seg?: number; rows?: number; slot?: number; pole?: V3; seed?: number; edge?: number; share?: number;
}
/** a shell over the skull from the crown to the hairline */
export function cap(s: Skull, o: CapSpec): Part {
  const nA = o.seg ?? 72, nR = o.rows ?? 20, q = part(o.slot ?? SLOT.hair, o.share ?? 1), pole = norm(o.pole ?? s.pole), rot = qarc([0, 1, 0], pole), line = o.line ?? ((a) => hairline(a)), sd = o.seed ?? 0, thin = (o.edge ?? 0.15) >= 0.4 ? 0.93 : o.thick(0, 0.6, 0.8) > 0.011 ? 0.978 : 1; // only hair cut close fades into skin q.two = true; q.solid = false;
  const ang = (d: V3): [number, number] => [Math.atan2(d[0], d[2]), Math.asin(clamp(d[1], -1, 1))];
  const P = (d: V3, h: number) => add(s.c, mul(d, s.r(d) + h * s.k));
  for (let r = 0; r <= nR; r++) for (let i = 0; i < (r ? nA : 1); i++) {
    const th = (i / nA) * Math.PI * 2, at = (g: number) => qrot(rot, [Math.sin(th) * Math.sin(g), Math.cos(g), Math.cos(th) * Math.sin(g)]);
    // find where this meridian meets the hairline
    let lo = 0.1, hi = 2.75; for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2, [a, e] = ang(at(m)); if (e > line(a)) lo = m; else hi = m; }
    const t = r / nR, d = at(lo * t), [a, e] = ang(d), comb = o.combs ?? 26, w = noise3(d[0] * 3 + sd, d[1] * 3, d[2] * 3) * 0.7, g = Math.abs(((((th / Math.PI / 2) * comb + w + t * 0.6) % 1) + 1) % 1 - 0.5) * 2, g2 = Math.abs(((((th / Math.PI / 2) * comb * 2.3 + w * 2.6) % 1) + 1) % 1 - 0.5) * 2;
    let h = o.thick(a, e, t) - (o.groove ?? 0) * (1 - g) * (1 - g) * smooth(0.02, 0.3, t) - (o.groove ?? 0) * 0.45 * (1 - g2) ** 2 * smooth(0.1, 0.4, t);
    if (o.bump) { const f = o.bumps ?? 16; h += o.bump * (Math.abs(noise3(d[0] * f + sd, d[1] * f, d[2] * f)) + 0.6 * Math.abs(noise3(d[0] * f * 2.1, d[1] * f * 2.1 + sd, d[2] * f * 2.1))); }
    h *= 1 - Math.pow(t, 9) * (1 - (o.edge ?? 0.15)); q.p.push(...P(d, Math.max(0.0012, h))); q.uv.push(...(q.slot === SLOT.hair ? [i / nA, 2 + Math.max(t * thin, o.fade?.(a, e, t) ?? 0)] : [(i / nA) * 0.56 * s.k, 0.1 + (1 - t) * 0.17 * s.k]));
  }
  const V = (r: number, i: number) => (r ? 1 + (r - 1) * nA + (i % nA) : 0);
  for (let r = 0; r < nR; r++) for (let i = 0; i < nA; i++) { if (r) q.tris.push(V(r, i), V(r + 1, i), V(r + 1, i + 1), V(r, i), V(r + 1, i + 1), V(r, i + 1)); else q.tris.push(0, V(1, i), V(1, i + 1)); }
  // tuck the edge in
  const b0 = q.p.length / 3; for (let i = 0; i < nA; i++) { const v = V(nR, i), p: V3 = [q.p[v * 3], q.p[v * 3 + 1], q.p[v * 3 + 2]], d = norm(sub(p, s.c)); q.p.push(...add(s.c, mul(d, s.r(d) - 0.004 * s.k))); q.uv.push(q.uv[v * 2], q.uv[v * 2 + 1]); } for (let i = 0; i < nA; i++) { const a = V(nR, i), b = V(nR, i + 1), c = b0 + i, d = b0 + ((i + 1) % nA); q.tris.push(a, c, d, a, d, b); }
  return q;
}
const front = (a: number) => Math.max(0, Math.cos(a)), side = (a: number) => Math.abs(Math.sin(a));

/** a rope of hair hung from a point, already in the posture: it falls, and lies on whatever is under it */
export function hang(from: V3, dir: V3, length: number, n: number, keepOut: (p: V3, r: number) => V3, r: number, floor: number | null): V3[] {
  const seg = length / (n - 1), p: V3[] = Array.from({ length: n }, (_, i) => mad(from, norm(dir), i * seg)), o = p.map((q) => [...q] as V3);
  for (let it = 0; it < 420; it++) { for (let i = 1; i < n; i++) { const v = mul(sub(p[i], o[i]), 0.94); o[i] = p[i]; p[i] = add(add(p[i], v), [0, -0.0007, 0]); } p[0] = from; p[1] = lerpv(p[1], mad(from, norm(dir), seg), 0.4); for (let k = 0; k < 8; k++) { for (let i = 1; i < n; i++) { const d = sub(p[i], p[i - 1]), l = len(d) || 1e-9, m = (l - seg) / l; if (i === 1) p[i] = mad(p[i], d, -m); else { p[i] = mad(p[i], d, -m / 2); p[i - 1] = mad(p[i - 1], d, m / 2); } } for (let i = 2; i < n; i++) { const d = sub(p[i], p[i - 2]), l = len(d) || 1e-9; if (l < seg * 1.86) { const m = (l - seg * 1.86) / l; p[i] = mad(p[i], d, -m * 0.5); if (i > 2) p[i - 2] = mad(p[i - 2], d, m * 0.5); } } } for (let i = 1; i < n; i++) { p[i] = keepOut(p[i], r); if (floor !== null && p[i][1] < floor + r) p[i][1] = floor + r; } }
  return p;
}
const lerpv = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

export interface HairMade { rest: Part[]; late?: (o: { head: (p: V3) => V3; turn: (d: V3) => V3; out: (p: V3, r: number) => V3; floor: number | null }) => Part[]; fall?: Garment }
export type HairStyle = "crop" | "buzz" | "side" | "curls" | "afro" | "bun" | "topbun" | "tail" | "braid" | "bob" | "long" | "bald" | "puffs" | "pigtails" | "rows" | "short" | "wisps" | "mop" | "none";
export function hair(b: Body, style: HairStyle, seed = 1): HairMade {
  const s = skull(b), k = s.k, at = (a: number, e: number, h = 0): V3 => { const d: V3 = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)]; return add(s.c, mul(d, s.r(d) + h * k)); }, dir = (a: number, e: number): V3 => [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)];
  const tight = (g = 0.0022, th = 0.008) => cap(s, { thick: (_, __, t) => th * (0.75 + 0.35 * Math.sin(t * Math.PI)), groove: g, combs: 34, seed, edge: 0.2 });
  switch (style) {
    case "none": return { rest: [] };
    case "buzz": return { rest: [cap(s, { thick: () => 0.0042, groove: 0.0006, fade: () => 0.955, seed, rows: 14, seg: 56, edge: 0.3 })] };
    case "crop": return { rest: [cap(s, { thick: (a, e) => mix(0.008, 0.02, smooth(-0.1, 0.8, e)) + 0.004 * front(a), groove: 0.0045, combs: 24, seed })] };
    case "short": return { rest: [cap(s, { thick: (a, e) => mix(0.01, 0.026, smooth(-0.1, 0.9, e)), groove: 0.006, combs: 19, bump: 0.004, bumps: 9, seed })] };
    case "side": return { rest: [cap(s, { pole: [0.42, 1, -0.2], thick: (a, e) => mix(0.008, 0.03, smooth(0, 0.8, e)) + 0.01 * front(a) * smooth(0.3, 0.9, e), groove: 0.005, combs: 20, seed })] };
    case "mop": return { rest: [cap(s, { thick: (a, e, t) => mix(0.016, 0.034, smooth(-0.2, 0.9, e)) + 0.008 * t, groove: 0.009, combs: 15, seed, edge: 0.5, line: (a) => hairline(a) - 0.2 * front(a) - 0.12 * side(a) })] };
    case "curls": return { rest: [cap(s, { thick: (a, e) => mix(0.012, 0.03, smooth(-0.2, 0.8, e)), bump: 0.02, bumps: 13, groove: 0, seed, edge: 0.45 })] };
    case "afro": return { rest: [cap(s, { thick: (a, e, t) => (0.052 - 0.014 * front(a) * t) * (1 - 0.35 * t ** 3), bump: 0.012, bumps: 17, groove: 0, seed, edge: 0.62 })] };
    case "wisps": return { rest: [cap(s, { thick: () => 0.006, groove: 0.002, combs: 18, seed, edge: 0.15, rows: 14, seg: 48, line: (a) => hairline(a, 0.12) })] };
    case "bald": { const lim = (a: number) => 0.4 - 0.27 * Math.max(0, Math.cos(a)), c = cap(s, { thick: (a, e) => 0.0095 * smooth(lim(a), lim(a) - 0.3, e) * smooth(0.6, 0.2, Math.cos(a)), fade: (a, e) => Math.max(smooth(lim(a) - 0.24, lim(a) - 0.02, e), smooth(0.3, 0.55, Math.cos(a))), groove: 0.002, combs: 22, seed, edge: 0.25 }); // a band round the back and sides, nothing above
      const keep: number[] = []; for (let t = 0; t < c.tris.length; t += 3) { const y = [0, 1, 2].map((j) => { const v = c.tris[t + j] * 3, d = norm(sub([c.p[v], c.p[v + 1], c.p[v + 2]], s.c)); return Math.asin(d[1]) < lim(Math.atan2(d[0], d[2])) && Math.cos(Math.atan2(d[0], d[2])) < 0.58; }); if (y.every(Boolean)) keep.push(c.tris[t], c.tris[t + 1], c.tris[t + 2]); } c.tris = keep; return { rest: [c] }; }
    case "rows": { const c = cap(s, { thick: () => 0.009, groove: 0.0065, combs: 15, seed, edge: 0.3 }), bun = ball(SLOT.hair, 0.028 * k, 9, 12, 0.3, (d) => 0.08 * Math.sin(Math.atan2(d[0], d[2]) * 6)); shift(bun, at(Math.PI, 0.55, 0.016)); return { rest: [c, bun] }; }
    case "bun": case "topbun": { const e = style === "bun" ? -0.05 : 1.15, r = (style === "bun" ? 0.036 : 0.034) * k, B = ball(SLOT.hair, [r * 1.08, r, r * 0.86], 12, 18, 0.45, (d) => 0.09 * Math.sin(Math.atan2(d[0], d[1]) * 2 + Math.acos(clamp(d[2], -1, 1)) * 7)), o = dir(Math.PI, e), rt = qarc([0, 0, 1], norm(o)); for (let i = 0; i < B.p.length; i += 3) { const v = qrot(rt, [B.p[i], B.p[i + 1], B.p[i + 2]]); B.p[i] = v[0]; B.p[i + 1] = v[1]; B.p[i + 2] = v[2]; } shift(B, at(Math.PI, e, 0.022)); return { rest: [cap(s, { pole: o.map((x, j) => x + [0, 0.12, 0][j]) as V3, thick: (_, __, t) => 0.012 - 0.003 * t, groove: 0.003, combs: 30, seed, edge: 0.25 }), B] }; }
    case "puffs": { const c = tight(0.002, 0.006), l = [1, -1].map((x) => { const B = ball(SLOT.hair, 0.046 * k, 10, 14, 0.4, (d) => 0.13 * Math.abs(noise3(d[0] * 5 + seed, d[1] * 5, d[2] * 5))); shift(B, at(x * 1.9, 0.62, 0.032)); return B; }); return { rest: [c, ...l] }; }
    case "tail": case "braid": case "pigtails": {
      const c = cap(s, { pole: style === "pigtails" ? undefined : dir(Math.PI, style === "tail" ? 0.42 : -0.12), thick: (_, __, t) => 0.012 - 0.003 * t, groove: 0.003, combs: 30, seed, edge: 0.25 });
      return { rest: [c], late: ({ head, turn, out, floor }) => (style === "pigtails" ? [1, -1] : [0]).flatMap((x) => {
        const a = x ? x * 2.0 : Math.PI, e = style === "tail" ? 0.42 : style === "pigtails" ? 0.1 : -0.22, o = head(at(a, e, 0.012)), L = (style === "tail" ? 0.26 : style === "pigtails" ? 0.15 : 0.36) * k, R = (style === "tail" ? 0.021 : 0.017) * k, n = 26, pth = hang(o, turn(add(dir(a, e), [0, style === "tail" ? 0.5 : -0.4, 0])), L, n, out, R * 0.9, floor);
        const plait = style !== "tail", fine: V3[] = []; for (let i = 0; i < n - 1; i++) for (let j = 0; j < 2; j++) fine.push(lerpv(pth[i], pth[i + 1], j / 2)); fine.push(pth[n - 1]);
        const T = tube(SLOT.hair, fine, (t) => R * (plait ? (0.78 + 0.26 * Math.abs(Math.sin(t * Math.PI * (L / R) * 0.32))) * (t > 0.9 ? 0.75 : 1) * (1 - 0.3 * t) : (0.62 + 0.75 * Math.sin(Math.min(1, t * 1.5 + 0.12) * Math.PI * 0.5)) * (1 - smooth(0.55, 1, t) * 0.82)), plait ? 9 : 11, 0.6); if (!plait) groove(T, 11, 0.12); return [T]; }) };
    }
    case "bob": case "long": {
      const c = cap(s, { thick: (a, e, t) => 0.02 + 0.006 * t, groove: 0.004, combs: 24, seed, edge: 1, pole: [0.12, 1, -0.1] });
      return { rest: [cap(s, { thick: () => 0.008, groove: 0, seed, edge: 0.2, rows: 10, seg: 40, share: 0.25 })], fall: curtain(b, s, style === "long" ? 0.3 : 0.115, seed), late: undefined, ...(c ? {} : {}) };
    }
  }
}
const shift = (q: Part, o: V3) => { for (let i = 0; i < q.p.length; i += 3) { q.p[i] += o[0]; q.p[i + 1] += o[1]; q.p[i + 2] += o[2]; } };
const groove = (q: Part, seg: number, k: number) => { const n = Math.floor(q.p.length / 3 / seg); for (let r = 0; r < n; r++) { const c: V3 = [0, 0, 0]; for (let a = 0; a < seg; a++) for (let j = 0; j < 3; j++) c[j] += q.p[(r * seg + a) * 3 + j] / seg; for (let a = 0; a < seg; a++) if (a % 2) for (let j = 0; j < 3; j++) { const i = (r * seg + a) * 3 + j; q.p[i] = mix(q.p[i], c[j], k); } } };

/** loose hair: a heavy cloth that starts on the crown and hangs from the sides and the back, parted from the face */
function curtain(b: Body, s: Skull, length: number, seed: number): Garment {
  const g: Sheet = sheet(), nA = 84, k = s.k, H = b.index.get("head")!, open = 0.8, rot = qarc([0, 1, 0], norm([0.1, 1, 0.08])), rows: number[][] = [], step = 0.011 * k, R = Math.round((0.17 * k + length * k) / step), wave = (th: number, l: number) => (0.0042 * Math.sin(th * 9 + noise3(th * 2, l * 9, seed) * 2.5) + 0.0016 * Math.sin(th * 23 + 1)) * k; let nv = 0;
  for (let i = 0; i <= nA; i++) {
    const th = mix(open, Math.PI * 2 - open, i / nA), col: number[] = []; let hung: V3 | null = null, l = 0, prev: V3 | null = null;
    for (let r = 0; r <= R; r++) {
      const ga = 0.06 + r * (step / (0.105 * k)); let p: V3, pin = 1; const d = qrot(rot, [Math.sin(th) * Math.sin(ga), Math.cos(ga), Math.cos(th) * Math.sin(ga)]), e = Math.asin(clamp(d[1], -1, 1));
      if (!hung) { p = add(s.c, mul(d, s.r(d) + (0.024 + 0.004 * smooth(0, 1, ga)) * k + wave(th, l) * smooth(0.2, 0.8, ga))); if (e < 0.02) hung = p; pin = e > 0.25 ? 1 : 0.5 * smooth(0, 0.25, e); } else { const o = norm([d[0], 0, d[2]]); p = [hung[0] + o[0] * (0.004 * k + wave(th, l) * 0.8), prev![1] - step, hung[2] + o[2] * (0.004 * k + wave(th, l) * 0.8)]; pin = 0; }
      if (prev) l += len(sub(p, prev)); prev = p; g.p.push(...p); g.uv.push(i / nA, l); g.wi.push(H, 0, 0, 0); g.ww.push(1, 0, 0, 0); g.pin.push(pin); g.tag.push(0); col.push(nv++);
    } rows.push(col);
  }
  for (let i = 0; i < nA; i++) for (let r = 0; r < R; r++) { const A = rows[i][r], B = rows[i + 1][r], C = rows[i][r + 1], D = rows[i + 1][r + 1]; g.tris.push(A, C, D, A, D, B); }
  return { g, slot: SLOT.hair, thick: 0.012 * k, name: "hair", panel: new Uint8Array(g.tris.length / 3), uv2: new Float32Array((g.p.length / 3) * 2), covers: () => false, vTop: 9, double: 0.008 * k, bendy: 2e-6, self: 0.006, friction: 0.2 };
}

/** beard and moustache, from the skin they grow on. Where, in the base head's own measurements. */
export function beard(b: Body, kind: "full" | "long" | "moustache" | "stubble", seed = 1): Part {
  const bb = base(), q = part(SLOT.hair, 0.5), k = skull(b).k, T = bb.faces.get("body")!, m = new Map<number, number>(), th = { full: 0.012, long: 0.02, moustache: 0.0042, stubble: 0.0014 }[kind];
  const grow = (i: number): number => { const x = Math.abs(bb.v[i * 3]), y = bb.v[i * 3 + 1], z = bb.v[i * 3 + 2]; if (y > 7.4 || y < 5.9 || z < 0.35) return 0; const tache = smooth(0.4, 0.26, x) * smooth(6.66, 6.72, y) * smooth(6.95, 6.86, y) * smooth(1.2, 1.4, z); if (kind === "moustache") return tache; const lip = smooth(0.3, 0.2, x) * smooth(6.4, 6.46, y) * smooth(6.7, 6.64, y), edge = 6.66 + Math.max(0, x - 0.34) * 0.95, jaw = smooth(edge + 0.07, edge - 0.08, y) * smooth(5.98, 6.14, y) * (1 - lip) * smooth(0.55, 0.85, z + x * 0.25); return Math.max(tache, jaw); };
  const seq = new Map<number, V3>(); const N = new Map<number, V3>(); for (const f of T) { const p = (i: number): V3 => [b.v[i * 3], b.v[i * 3 + 1], b.v[i * 3 + 2]], n = cross(sub(p(f[2]), p(f[0])), sub(p(f[3] ?? f[1]), p(f[1]))); for (const i of f) N.set(i, add(N.get(i) ?? [0, 0, 0], n)); }
  void seq; const V = (i: number) => { let j = m.get(i); if (j !== undefined) return j; const g = grow(i), n = norm(N.get(i)!), p: V3 = [b.v[i * 3], b.v[i * 3 + 1], b.v[i * 3 + 2]], c = noise3(p[0] * 90, p[1] * 30, p[2] * 90 + seed) * 0.25 + 1, low = smooth(6.7, 6.2, bb.v[i * 3 + 1]); const h = g * th * k * c * (1 + low); const o = add(mad(p, n, h + (g > 0.05 ? 0.001 : -0.002)), [0, kind === "long" ? -0.05 * k * g * low : -0.006 * k * g * low, 0]); j = q.p.length / 3; q.p.push(...o); q.uv.push(1 + p[0] * 5, kind === "stubble" ? 3.5 - 0.4 * smooth(0.1, 0.8, g) : 3 - 0.6 * smooth(0.02, 0.9, g)); m.set(i, j); return j; };
  for (const f of T) if (f.some((i) => grow(i) > 0.12)) { const v = f.map(V); q.tris.push(v[0], v[1], v[2]); if (v.length > 3) q.tris.push(v[0], v[2], v[3]); }
  q.solid = false; q.name = "beard"; return q;
}

/** things worn on the head that aren't cloth to be draped */
export function hat(b: Body, kind: "turban" | "wrap" | "kufi" | "beanie" | "cap" | "gele", slot: number = SLOT.over): Part[] {
  const s = skull(b), k = s.k;
  if (kind === "turban") return [cap(s, { slot, seg: 96, rows: 30, pole: [0, 1, -0.12], edge: 0.55, line: (a) => 0.42 - 0.26 * Math.sin(Math.min(Math.abs(a), Math.PI) / 2) + 0.06 * Math.cos(a), thick: (a, e, t) => { const f = (e - 0.75 * Math.abs(Math.sin(a * 0.5)) * (a > 0 ? 1 : 0.85) + 0.1) * 5.2, l = ((f % 1) + 1) % 1; return 0.012 + 0.04 * smooth(0.12, 0.6, t) * (1 - 0.35 * smooth(0.9, 1, t)) * (t < 0.3 ? 0.6 : 1) + 0.0075 * Math.sin(Math.PI * Math.sqrt(l)) * smooth(0.15, 0.35, t); } })];
  if (kind === "wrap" || kind === "gele") { const big = kind === "gele" ? 1.5 : 1, A = cap(s, { slot, seg: 84, rows: 24, pole: [0, 1, -0.5], edge: 0.4, line: (a) => 0.62 * Math.max(0, Math.cos(a)) + 0.05 - 0.4 * Math.max(0, -Math.cos(a)), thick: (a, e, t) => { const f = (e * 0.7 + Math.cos(a) * 0.35 + t * 0.7) * 5, l = ((f % 1) + 1) % 1; return (0.016 + 0.02 * smooth(1, 0.3, t) * big) + 0.006 * Math.sin(Math.PI * l); } });
    const knot = ball(slot, [0.05 * k * big, 0.034 * k * big, 0.036 * k * big], 11, 16, 0.4, (d) => 0.13 * Math.sin(Math.atan2(d[1], d[0]) * 4 + d[2] * 5)); shift(knot, add(s.c, [0.012 * k, 0.128 * k + 0.012 * big * k, 0.02 * k])); return [A, knot]; }
  if (kind === "kufi") return [cap(s, { slot, seg: 64, rows: 18, pole: [0, 1, -0.16], edge: 0.8, line: (a) => 0.66 - 0.32 * (1 - Math.cos(a)) / 2 - 0.18 * Math.sin(Math.abs(a) / 2), thick: (_, e, t) => 0.009 + 0.018 * smooth(0.1, 0.5, t) * smooth(1, 0.55, t) - 0.004 * smooth(0.15, 0, t) })];
  if (kind === "beanie") return [cap(s, { slot, seg: 80, rows: 22, pole: [0, 1, -0.55], edge: 0.9, line: (a) => 0.42 * Math.max(0, Math.cos(a)) + 0.04 - 0.24 * Math.max(0, -Math.cos(a)), groove: 0.0022, combs: 34, thick: (_, __, t) => 0.013 + 0.012 * smooth(0.5, 0, t) + 0.006 * smooth(0.74, 0.78, t) })];
  const A = cap(s, { slot, seg: 64, rows: 18, pole: [0, 1, -0.05], edge: 0.8, line: (a) => 0.42 * Math.max(0, Math.cos(a)) + 0.14 - 0.1 * Math.max(0, -Math.cos(a)), thick: (_, e, t) => 0.012 + 0.006 * Math.sin(t * Math.PI) }), v = part(slot, 0.4); // and a peak
  const n = 15, m = 5; for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) { const a = mix(-0.95, 0.95, i / n), e = 0.4 * Math.max(0, Math.cos(a)) + 0.14, d: V3 = [Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)], q = add(s.c, mul(d, s.r(d) + 0.01 * k)), o = (j / m) * 0.072 * k * Math.pow(Math.cos(a * 1.55), 0.7); v.p.push(q[0] * (1 + 0.1 * (j / m)), q[1] - o * 0.24 - 0.006 * (Math.sin(a) ** 2) * k, q[2] + o); v.uv.push(i / n, j / m); } for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const A1 = j * (n + 1) + i, B = A1 + 1, C = A1 + n + 1; v.tris.push(A1, C, C + 1, A1, C + 1, B); } v.two = true; v.solid = false; return [A, v];
}
export function glasses(b: Body): Part {
  const e = b.bones[b.index.get("eye.L")!].head, f = b.bones[b.index.get("eye.L")!].tail, k = skull(b).k, r = 0.021 * k, l: Part[] = [], ey = e[1]; let lid = -9; for (let i = 0; i < 13380; i++) if (Math.abs(b.v[i * 3] - f[0]) < 0.013 * k && Math.abs(b.v[i * 3 + 1] - ey) < 0.02 * k) lid = Math.max(lid, b.v[i * 3 + 2]); const z = lid + 0.0075 * k, side = (e2: number, back: number): number => { let x = 0; for (let i = 0; i < 13380; i++) if (Math.abs(b.v[i * 3 + 1] - e2) < 0.008 * k && Math.abs(b.v[i * 3 + 2] - back) < 0.008 * k && !earVerts().has(i)) x = Math.max(x, b.v[i * 3]); return (x || 0.07 * k) + 0.0025 * k; }; for (const x of [1, -1]) { const c: V3 = [x * (e[0] + 0.001), e[1] - 0.004 * k, z], ring: V3[] = Array.from({ length: 17 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return add(c, [Math.cos(a) * r * 1.12, Math.sin(a) * r, -Math.abs(Math.cos(a)) * (Math.cos(a) * x > 0 ? 0.004 : 0) * k]); }); l.push(tube(SLOT.metal, ring, 0.0013 * k, 4, 0.2)); l.push(tube(SLOT.metal, [add(c, [x * r * 1.12, 0.006 * k, -0.004 * k]), [x * side(e[1] + 0.004 * k, z - 0.045 * k), e[1] + 0.004 * k, z - 0.045 * k], [x * side(e[1] + 0.001 * k, z - 0.09 * k), e[1] + 0.001 * k, z - 0.09 * k]], 0.0013 * k, 4, 0.1)); } l.push(tube(SLOT.metal, [[r * 0.45, e[1], z + 0.002 * k], [0, e[1] + 0.004 * k, z + 0.004 * k], [-r * 0.45, e[1], z + 0.002 * k]], 0.0013 * k, 4, 0.05)); return join(...l);
}
