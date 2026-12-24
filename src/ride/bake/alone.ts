/**
 * alone.ts: what hangs over a name. The people whose names everybody knows aren't here themselves: nobody's face is
 * borrowed. There is one thing for each of them, about as big as they are, with a light of its own and nobody near it.
 * No maker's mark on any of them, and none of them is red.
 */
import type { Person } from "./person";
import { type V3, add, mul, norm, lerp3, cross, smooth, mix, D2R } from "./vec";
import { SLOT, PAINT, box, ball, lathe, tube, slab, place, join, part, type Part } from "./geom";
import * as T from "./things";

const { prop } = SLOT, in_ = (paint: string, ...l: Part[]): Part => ({ ...join(...l), slot: prop, paint: PAINT[paint] });
const disc = (r: number, d: number, seg = 24, dome = 0): Part => lathe(prop, [[0, -d / 2], [r * 0.94, -d / 2], [r, -d * 0.3], [r, d * 0.3], [r * 0.94, d / 2], ...(dome ? [[r * 0.6, d / 2 + dome * 0.7] as [number, number]] : []), [0, d / 2 + dome]], seg);
/** something turned on a wheel, laid on its side: its top looks along x, or ahead */
const along = (q: Part, at: V3, s = 1) => place(q, at, [0, 0, 1], [s, 0, 0]), ahead = (q: Part, at: V3) => place(q, at, [1, 0, 0], [0, 0, 1]);

/* ── a projector, running ── */
/** a reel: two pressed plates with five holes each, a hub, and as much film as `full` */
function reel(c: V3, r: number, full: number, life: number): Part[] {
  const plate = (x: number): Part => { const q = part(prop), n = 60, R = [0, 0.26, 0.38, 0.8, 0.9, 1].map((k) => k * r); for (const e of R) for (let a = 0; a < n; a++) { const t = (a / n) * 2 * Math.PI; q.p.push(x, Math.cos(t) * e, Math.sin(t) * e); q.uv.push(0, 0); } for (let k = 0; k < R.length - 1; k++) for (let a = 0; a < n; a++) { if (k === 2 && a % 12 > 2) continue; const A = k * n + a, B = k * n + ((a + 1) % n), l = x > 0 ? [A, B, B + n, A, B + n, A + n] : [A, B + n, B, A, A + n, B + n]; q.tris.push(...(k ? l : l.slice(3))); } q.two = true; return q; };
  const rim = (x: number) => tube(prop, Array.from({ length: 41 }, (_, i) => { const t = (i / 40) * 2 * Math.PI; return [x, Math.cos(t) * r, Math.sin(t) * r] as V3; }), 0.006, 5), w = 0.034;
  const l = [{ ...in_("steel", plate(w), plate(-w), rim(w), rim(-w)), two: true }, in_("chrome", along(disc(r * 0.2, w * 2.7, 20), [0, 0, 0])), in_("film", along(disc(r * full, w * 1.8, 40), [0, 0, 0]))]; for (const q of l) { place(q, c); q.life = new Array(q.p.length / 3).fill(life); } return l;
}
const UP: V3 = [0.02, 1.02, 0.16], BACK: V3 = [0.02, 0.86, -0.42], LENS: V3 = [0, 0.5, 0.53];
const projector = (): Part[] => {
  const arm = (to: V3, from: V3) => tube(prop, [from, lerp3(from, to, 0.5), to], 0.024, 8, 1, 0.4), slit = (k: number) => place(box(SLOT.glow, 0.004, 0.011, 0.13, 0.001), [0.158, 0.55 - k * 0.026, -0.14]);
  return [
    in_("machine", place(box(prop, 0.3, 0.42, 0.5, 0.03), [0, 0.38, 0]), place(box(prop, 0.24, 0.1, 0.24, 0.02), [0, 0.62, -0.1]), place(box(prop, 0.2, 0.18, 0.1, 0.02), [0, 0.5, 0.27])),
    in_("dark", place(box(prop, 0.36, 0.05, 0.58, 0.015), [0, 0.15, 0]), ...[-1, 1].flatMap((s) => [-1, 1].map((e) => place(disc(0.028, 0.05, 12), [s * 0.14, 0.105, e * 0.23]))), ahead(disc(0.058, 0.05, 24), [0, 0.5, 0.47]), along(disc(0.03, 0.05, 14), [0.17, 0.3, 0.14]), along(disc(0.02, 0.05, 12), [0.17, 0.3, 0.05])),
    in_("chrome", ahead(lathe(prop, [[0.048, -0.16], [0.05, 0], [0.056, 0.01], [0.056, 0.035], [0.044, 0.035], [0.043, 0.012]], 26), LENS), along(disc(0.045, 0.02, 20, 0.01), [0.155, 0.3, 0.14]), arm([-0.03, UP[1], UP[2]], [-0.03, 0.6, 0.1]), arm([-0.03, BACK[1], BACK[2]], [-0.03, 0.55, -0.2]), along(disc(0.02, 0.12, 12), UP), along(disc(0.02, 0.12, 12), BACK)),
    { ...in_("film", tube(prop, [[0.02, 0.94, 0.33], [0.02, 0.8, 0.335], [0.02, 0.66, 0.325], [0.02, 0.6, 0.3]], 0.014, 6, 1, 0.12), tube(prop, [[0.02, 0.44, 0.33], [0.02, 0.36, 0.32], [0.02, 0.335, 0.27], [0.02, 0.36, 0.2]], 0.014, 6, 1, 0.12), tube(prop, [[0.02, 0.5, -0.25], [0.02, 0.56, -0.31], [0.02, 0.66, -0.36], [0.02, 0.72, -0.4]], 0.014, 6, 1, 0.12)) },
    { ...join(...[0, 1, 2, 3, 4].map(slit)), slot: SLOT.glow }, { ...ahead(lathe(SLOT.glow, [[0, 0], [0.042, 0], [0.034, 0.012], [0, 0.016]], 22), [LENS[0], LENS[1], LENS[2] + 0.018]), slot: SLOT.glow },
    ...reel(UP, 0.25, 0.7, -1), ...reel(BACK, 0.25, 0.5, -2),
  ];
};

/* ── a football: twelve dark pieces and twenty light ones, each a little proud of its seams ── */
function football(c: V3, r: number): Part[] {
  const g = (1 + Math.sqrt(5)) / 2, ico: V3[] = []; for (const s of [-1, 1]) for (const e of [-1, 1]) ico.push(norm([0, s, e * g]), norm([s, e * g, 0]), norm([e * g, 0, s])); const near = (a: V3) => ico.filter((b) => b !== a && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < 1.2);
  const round = (l: V3[], n: V3) => { const x = norm(cross(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], n)), y = cross(n, x), a = (p: V3) => Math.atan2(p[0] * y[0] + p[1] * y[1] + p[2] * y[2], p[0] * x[0] + p[1] * x[1] + p[2] * x[2]); return [...l].sort((p, q) => a(p) - a(q)); };
  const patch = (l: V3[]): Part => { const q = part(prop), m = mul(l.reduce(add, [0, 0, 0] as V3), 1 / l.length), E = 3, K = 4, rim = l.flatMap((p, i) => Array.from({ length: E }, (_, e) => lerp3(p, l[(i + 1) % l.length], e / E))), put = (p: V3, k: number) => { const h = r * (1 - 0.03 * smooth(0.72, 1, k)); q.p.push(...add(c, mul(norm(p), h))); q.uv.push(0, 0); }; put(m, 0); const F = [0.4, 0.74, 0.93, 1]; for (let k = 0; k < K; k++) for (const p of rim) put(lerp3(m, p, F[k]), F[k]); const n = rim.length; for (let a = 0; a < n; a++) { const b = (a + 1) % n; q.tris.push(0, 1 + a, 1 + b); for (let k = 0; k < K - 1; k++) { const A = 1 + k * n; q.tris.push(A + a, A + a + n, A + b + n, A + a, A + b + n, A + b); } } return q; };
  const five = ico.map((a) => patch(round(near(a).map((b) => lerp3(a, b, 1 / 3)), a))), six: Part[] = [];
  for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) for (let k = j + 1; k < 12; k++) if (near(ico[i]).includes(ico[j]) && near(ico[j]).includes(ico[k]) && near(ico[i]).includes(ico[k])) { const t = [ico[i], ico[j], ico[k]]; six.push(patch(round(t.flatMap((a) => t.filter((b) => b !== a).map((b) => lerp3(a, b, 1 / 3))), norm(add(add(t[0], t[1]), t[2]))))); }
  return [in_("dark", ...five), in_("leather", ...six)];
}

/* ── a guitar with a round hole ── */
function acoustic(): Part[] {
  const ol = (grow = 0): [number, number][] => Array.from({ length: 64 }, (_, k) => { const t = (k / 64) * Math.PI * 2, y = Math.cos(t), w = 0.186 - 0.044 * smooth(-0.35, 0.75, y), waist = 1 - 0.27 * Math.exp(-(((y - 0.14) / 0.3) ** 2)), square = Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** 0.86; return [square * (w * waist + grow), y * (0.245 + grow)]; });
  const D = 0.1, F = D / 2 + 0.004, neck = 0.21, end = 0.62, fret = (k: number) => end - (end - (-0.115)) * (1 - 2 ** (-k / 12));
  const peg = (s: number, k: number): Part => join(place(disc(0.0055, 0.02, 8), [s * 0.02, end + 0.055 + k * 0.045, F + 0.012], [1, 0, 0], [0, 0, 1]), tube(prop, [[s * 0.034, end + 0.055 + k * 0.045, F - 0.004], [s * 0.052, end + 0.055 + k * 0.045, F - 0.004]], 0.003, 5), place(box(prop, 0.017, 0.022, 0.009, 0.003), [s * 0.06, end + 0.055 + k * 0.045, F - 0.004]));
  const hole = [0, 0.052, 0.0] as V3, ring = (r: number, w: number) => tube(prop, Array.from({ length: 37 }, (_, i) => { const t = (i / 36) * 2 * Math.PI; return [hole[0] + Math.sin(t) * r, hole[1] + Math.cos(t) * r, F + 0.001] as V3; }), w, 5, 1, 1);
  const l = [
    in_("rosewood", slab(prop, ol(), D, 0.006), place(box(prop, 0.052, end - neck + 0.12, 0.024, 0.01), [0, (end + neck) / 2 - 0.02, F - 0.012])), in_("spruce", place(slab(prop, ol(0.002), 0.008, 0.003), [0, 0, F - 0.004])), in_("cream", place(slab(prop, ol(0.0045), 0.005, 0.002), [0, 0, F - 0.0115]), ring(0.049, 0.0016), ring(0.057, 0.0012), place(box(prop, 0.046, 0.005, 0.009, 0.001), [0, end, F + 0.005]), place(box(prop, 0.075, 0.003, 0.006, 0.001), [0, -0.115, F + 0.011])),
    in_("dark", ahead(disc(0.044, 0.003, 26), [hole[0], hole[1], F + 0.001]), place(box(prop, 0.047, end - 0.1, 0.012, 0.004), [0, (end + 0.1) / 2, F + 0.002]), place(slab(prop, [[-0.075, -0.012], [-0.05, -0.02], [0.05, -0.02], [0.075, -0.012], [0.075, 0.01], [0.04, 0.014], [-0.04, 0.014], [-0.075, 0.01]], 0.012, 0.003), [0, -0.118, F + 0.004])),
    in_("rosewood", place(slab(prop, [[-0.024, 0], [0.024, 0], [0.036, 0.03], [0.034, 0.17], [0.012, 0.18], [0, 0.172], [-0.012, 0.18], [-0.034, 0.17], [-0.036, 0.03]], 0.016, 0.003), [0, end, F - 0.006], [1, 0, 0], [0, 1, -0.16])),
    in_("chrome", ...[-1, 1].flatMap((s) => [0, 1, 2].map((k) => peg(s, k))), ...Array.from({ length: 14 }, (_, k) => place(box(prop, 0.046, 0.0022, 0.0035, 0.0008), [0, fret(k + 1), F + 0.0085])), ...[0, 1, 2, 3, 4, 5].map((k) => { const x = (k - 2.5) / 2.5; return tube(prop, [[x * 0.027, -0.115, F + 0.0135], [x * 0.0195, end, F + 0.0105]], 0.0011 + (5 - k) * 0.0002, 4); })),
  ];
  for (const q of l) place(q, [0.05, 0.36, 0], [Math.cos(0.16), Math.sin(0.16), 0.12], [-Math.sin(0.16), Math.cos(0.16), 0.07], 1.32); return l;
}

/* ── a box that has been taped shut, and opened again ── */
const TIP = [0.92, 0.16], INSIDE: V3 = [0, 0.4 * Math.cos(TIP[0]) + TIP[1], 0.4 * Math.sin(TIP[0])];
function carton(): Part[] {
  const W = 0.8, H = 0.56, D = 0.62, t = 0.012, y0 = 0.16, top = y0 + H, wall = (w: number, h: number, at: V3, x: V3 = [1, 0, 0]) => place(box(prop, w, h, t, 0.003), at, x);
  /** a flap: from the edge it hangs on, `up` degrees from shut */
  const flap = (edge: V3, inn: V3, side: V3, w: number, l: number, up: number): Part => { const a = up * D2R, y: V3 = add(mul(inn, Math.cos(a)), [0, Math.sin(a), 0]); return place(box(prop, w, l, t * 0.8, 0.003), add(edge, mul(y, l / 2)), side, y); };
  const strip = (w: number, h: number, at: V3, x: V3, y: V3) => place(box(prop, w, h, 0.0016, 0.0006), at, x, y), z = D / 2 + 0.001;
  const lift = 128, back = 62, a = lift * D2R, l = D * 0.5, tip = (s: number, up: number): V3 => [0, top + Math.sin(up * D2R) * l, s * (D / 2 - Math.cos(up * D2R) * l)];
  const all: Part[] = [
    in_("card", wall(W, H, [0, y0 + H / 2, D / 2 - t / 2]), wall(W, H, [0, y0 + H / 2, -D / 2 + t / 2]), wall(D - t * 2, H, [W / 2 - t / 2, y0 + H / 2, 0], [0, 0, 1]), wall(D - t * 2, H, [-W / 2 + t / 2, y0 + H / 2, 0], [0, 0, 1]), place(box(prop, W, D, t, 0.003), [0, y0 + t / 2, 0], [1, 0, 0], [0, 0, 1]),
      flap([0, top, D / 2], [0, 0, -1], [1, 0, 0], W, l, lift), flap([0, top, -D / 2], [0, 0, 1], [1, 0, 0], W, l, back), flap([W / 2, top, 0], [-1, 0, 0], [0, 0, 1], D * 0.98, 0.3, 84), flap([-W / 2, top, 0], [1, 0, 0], [0, 0, 1], D * 0.98, 0.3, 118)),
    // it was taped along the middle, and the tape came away with one flap; down the ends it tore
    in_("tape", strip(W * 0.98, 0.075, add(tip(1, lift), mul([0, Math.sin(a), -Math.cos(a)], 0.014)), [1, 0, 0], [0, Math.sin(a), -Math.cos(a)]), ...[1, -1].map((s) => strip(0.075, 0.13, [s * (W / 2 + 0.001), top - 0.075, 0], [0, 0, -s], [0, 1, 0])), strip(0.06, 0.2, [0.02, y0 + 0.1, z], [1, 0, 0], [0, 1, 0])),
    { ...place(ball(SLOT.glow, 0.06, 8, 14), [0, y0 + 0.24, 0]), slot: SLOT.glow },
  ];
  // tipped towards you, as things are that hang by nothing, so that you can see where the light comes from
  for (const q of all) place(q, [0, TIP[1], 0], [1, 0, 0], [0, Math.cos(TIP[0]), Math.sin(TIP[0])]); return all;
}

/* ── a small car, nobody in it ── */
function car(): Part[] {
  const wheels = [0.62, -0.62], R = 0.165, arch = (z: number) => { let y = 0.15; for (const w of wheels) { const d = 0.205 ** 2 - (z - w) ** 2; if (d > 0) y = Math.max(y, R + Math.sqrt(d) * 0.98); } return y; };
  /** ribs from the back to the front, each a rounded box: how wide, from what height to what height */
  const loft = (zs: number[], of: (z: number) => [wide: number, low: number, high: number], n = 28, sq = 0.3): Part => { const q = part(prop), P = (x: number) => Math.sign(x) * Math.abs(x) ** sq; for (const z of zs) { const [w, a, b] = of(z); for (let k = 0; k < n; k++) { const t = ((k + 0.5) / n) * Math.PI * 2, y = P(Math.sin(t)); q.p.push(w * P(Math.cos(t)) * (1 - 0.05 * Math.max(0, y)), (a + b) / 2 + ((b - a) / 2) * y, z); q.uv.push(0, 0); } } for (let i = 0; i < zs.length - 1; i++) for (let k = 0; k < n; k++) { const A = i * n + k, B = i * n + ((k + 1) % n); q.tris.push(A, B, B + n, A, B + n, A + n); } for (const [i, s] of [[0, -1], [zs.length - 1, 1]]) { const [, a, b] = of(zs[i]), c = q.p.length / 3; q.p.push(0, (a + b) / 2, zs[i]); q.uv.push(0, 0); for (let k = 0; k < n; k++) { const A = i * n + k, B = i * n + ((k + 1) % n); q.tris.push(...(s > 0 ? [A, B, c] : [B, A, c])); } } return q; };
  const zs = [...new Set([-1.03, -1.015, -0.985, ...Array.from({ length: 49 }, (_, i) => -0.95 + (i / 48) * 1.9), 0.985, 1.015, 1.03, ...wheels.flatMap((w) => [w - 0.2045, w - 0.198, w + 0.198, w + 0.2045])])].sort((a, b) => a - b), ends = (z: number) => smooth(1.05, 0.93, Math.abs(z));
  const body = loft(zs, (z) => [0.4 * (0.9 + 0.1 * ends(z)) - 0.012 * smooth(0.3, 1, Math.abs(z)), Math.min(arch(z) + (1 - ends(z)) * 0.05, 0.36), z > 0.42 ? mix(0.525, 0.455, smooth(0.42, 1.03, z)) - 0.03 * (1 - ends(z)) : z < -0.86 ? 0.52 - 0.03 * (1 - ends(z)) : 0.525]);
  const roof = loft([-0.68, -0.66, -0.6, -0.4, -0.2, 0, 0.12, 0.17, 0.19], (z) => { const e = Math.min(smooth(-0.7, -0.6, z), smooth(0.2, 0.1, z)); return [0.315 * (0.94 + 0.06 * e), 0.778, 0.79 + 0.028 * e]; }, 20, 0.45), post = (s: number, a: [number, number, number], b: [number, number, number], r: number) => tube(prop, [[s * a[0], a[1], a[2]], [s * b[0], b[1], b[2]]], r, 6, 1, 0.8);
  const both = (f: (s: number) => Part[]) => [1, -1].flatMap(f), seat = (x: number, z: number, w: number): Part => join(place(box(prop, w, 0.24, 0.075, 0.03), [x, 0.585, z], [1, 0, 0], [0, 1, -0.16]), place(box(prop, Math.min(w * 0.55, 0.16), 0.07, 0.045, 0.02), [x, 0.735, z - 0.03])), line = (pts: V3[]) => tube(prop, pts, 0.0028, 4), hubs = both((s) => wheels.map((z) => along(disc(0.085, 0.02, 22, 0.018), [s * 0.408, R, z], s)));
  return [
    in_("body", body, roof, ...both((s) => [post(s, [0.375, 0.515, 0.47], [0.3, 0.79, 0.175], 0.016), post(s, [0.385, 0.515, -0.1], [0.305, 0.79, -0.13], 0.014), post(s, [0.375, 0.515, -0.92], [0.3, 0.79, -0.66], 0.03), place(box(prop, 0.05, 0.045, 0.03, 0.012), [s * 0.44, 0.57, 0.36])])),
    in_("rubber", ...both((s) => wheels.map((z) => along(lathe(prop, [[0.09, -0.055], [0.15, -0.055], [R, -0.035], [R, 0.035], [0.15, 0.055], [0.09, 0.055], [0.08, 0.04]], 30), [s * 0.345, R, z], s))), ...both((s) => wheels.map((z) => along(disc(0.1, 0.07, 18), [s * 0.34, R, z], s)))),
    in_("dark", place(box(prop, 0.7, 0.012, 1.24, 0.004), [0, 0.527, -0.22]), place(box(prop, 0.68, 0.07, 0.12, 0.03), [0, 0.55, 0.33]), place(box(prop, 0.4, 0.07, 0.02, 0.006), [0, 0.375, 1.026]), ...both((s) => [line([[s * 0.4035, 0.2, 0.36], [s * 0.4045, 0.36, 0.385], [s * 0.392, 0.5, 0.4]]), line([[s * 0.4035, 0.2, -0.1], [s * 0.4045, 0.36, -0.1], [s * 0.392, 0.5, -0.1]])]), tube(prop, Array.from({ length: 19 }, (_, i) => { const t = (i / 18) * 2 * Math.PI; return [0.17 + Math.cos(t) * 0.075, 0.625 + Math.sin(t) * 0.07, 0.22 - Math.sin(t) * 0.03] as V3; }), 0.007, 5)),
    in_("seat", seat(0.17, -0.02, 0.22), seat(-0.17, -0.02, 0.22), seat(0, -0.52, 0.58)),
    in_("chrome", ...hubs, place(box(prop, 0.8, 0.045, 0.05, 0.018), [0, 0.25, 1.045]), place(box(prop, 0.8, 0.045, 0.05, 0.018), [0, 0.25, -1.045]), ...[0.355, 0.375, 0.395].map((y) => place(box(prop, 0.4, 0.005, 0.01, 0.002), [0, y, 1.036])), ...both((s) => [ahead(lathe(prop, [[0.068, -0.03], [0.07, 0.012], [0.062, 0.018], [0.055, 0.008]], 24), [s * 0.288, 0.385, 1.022]), place(box(prop, 0.006, 0.012, 0.07, 0.003), [s * 0.404, 0.455, 0.0])])),
    in_("amber", ...both((s) => [place(box(prop, 0.075, 0.075, 0.02, 0.008), [s * 0.3, 0.41, -1.03]), place(box(prop, 0.06, 0.022, 0.015, 0.005), [s * 0.31, 0.29, 1.03])])), in_("cream", place(box(prop, 0.2, 0.05, 0.008, 0.003), [0, 0.32, -1.036])),
    { ...join(...[1, -1].map((s) => ahead(lathe(SLOT.glow, [[0, -0.01], [0.056, -0.01], [0.05, 0.012], [0, 0.022]], 22), [s * 0.288, 0.385, 1.022]))), slot: SLOT.glow }, { ...place(ball(SLOT.glow, [0.03, 0.012, 0.03], 4, 10), [0, 0.77, -0.16]), slot: SLOT.glow },
  ];
}

const thing = (id: string, what: string, make: () => Part[], light: Person["light"], more: Partial<Person> = {}): Person => ({ id, what, make, light, body: { sex: 0, age: 40, tall: 1.6, from: [1, 1, 1] }, pose: {} as Person["pose"], hair: "none", wear: () => [], tint: { hair: "dark", wear: "plain" }, ...more });
const LAMP: V3 = [-0.34, 1.04, 0], HANGING: V3 = [-0.4, 1.02, 0.34], CABIN: V3 = [0, 0.745, -0.16];
export const ALONE_UP_THERE: Person[] = [
  thing("projector", "the reel goes round", projector, { at: add(LENS, [0, 0, 0.05]), kind: "bulb", size: 0.03, power: 0.8 }, { turns: { at: [UP, BACK], axis: [1, 0, 0], every: 4.2 }, beams: [{ at: add(LENS, [0, 0, 0.03]), to: [0, -0.02, 1], from: 0.04, wide: 0.62, long: 3.4, power: 0.8 }] }),
  thing("football", "after the game", () => [...football([0.13, 0.29, 0.1], 0.29), ...T.shade(LAMP, 0.96, 1.15)], { at: LAMP, kind: "lamp", size: 0.03, power: 3.2 }),
  thing("acoustic", "in tune", () => [...acoustic(), ...T.pendant(HANGING, 0.5)], { at: HANGING, kind: "lamp", size: 0.03, power: 2 }),
  thing("carton", "it came today", carton, { at: INSIDE, kind: "bulb", size: 0.06, power: 2.2 }),
  thing("car", "the lights are on", car, { at: CABIN, kind: "bulb", size: 0.03, power: 1.2 }, { round: 46, beams: [1, -1].map((s) => ({ at: [s * 0.288, 0.385, 1.045] as V3, to: [s * 0.04, -0.05, 1] as V3, from: 0.055, wide: 0.42, long: 2.3, power: 0.42 })) }),
];
