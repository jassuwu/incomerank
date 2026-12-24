/**
 * me.ts: your own two legs, hanging over everyone, and the hand you hold a light up with (at the end). Jeans with the bottoms turned up, a bit
 * of sock, and red canvas shoes with white rubber. Never a face and never a skin: whoever is
 * looking, these are theirs.
 *
 * Each knee is a pivot, so the feet can swing. Your left is +x and your toes point along +z.
 */
import { type V, type M, type Prim, type Group, add, sub, mul, mad, norm, cross, dot, len, at, clamp, smooth, noise, along, rc, el, sp, cone, torus, joint } from "./sdf";
import { ZONE as Z } from "./geom";
import type { Sculpture } from "./sculpt";
import { DOWN, ELBOW, FIST, SIDE, TIP, WRIST, hangsAt, inFist } from "../hand";

/** a line through a few heights, without corners */
const through = (k: [number, number][]) => (x: number) => {
  let i = 0; while (i < k.length - 2 && x > k[i + 1][0]) i++;
  const g = (j: number) => { const a = k[Math.max(0, j - 1)], b = k[Math.min(k.length - 1, j + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); };
  const [x0, y0] = k[i], [x1, y1] = k[i + 1], h = x1 - x0, t = clamp((x - x0) / h), a = t * t * (3 - 2 * t);
  return y0 * (1 - a) + y1 * a + h * t * (1 - t) * ((1 - t) * g(i) - t * g(i + 1));
};

/* ── one left shoe, in its own space: z from the heel (0) to the toe (0.29), y up from the ground, +x the outside ── */
const heel = rc([0, 0, 0.04], [0.002, 0, 0.118], 0.0375, 0.0345), waist = rc([0.002, 0, 0.118], [0.0045, 0, 0.198], 0.0345, 0.0495), ball = rc([0.0045, 0, 0.198], [-0.005, 0, 0.246], 0.0495, 0.0435);
/** how far outside the sole's outline */
const plan = (x: number, z: number) => Math.min(heel.f(x, 0, z), waist.f(x, 0, z), ball.f(x, 0, z));
const deep = through([[0, 0.035], [0.04, 0.035], [0.118, 0.032], [0.198, 0.047], [0.246, 0.041], [0.29, 0.041]]);
const top = through([[0, 0.088], [0.05, 0.088], [0.112, 0.087], [0.15, 0.0755], [0.2, 0.057], [0.245, 0.0455], [0.292, 0.039]]);
/** toes turn up a little */
const spring = (z: number) => { const t = clamp((z - 0.19) / 0.1); return 0.011 * t * t; };
const LOW = 0.012, P = 2.35;
const collar = (z: number) => 0.066 + 4.7 * (z - 0.058) ** 2;
const slot = rc([0, 0, 0.1], [0, 0, 0.18], 0.0105, 0.0085);
/** metres of cloth between here and the edge of the opening; past the edge it is less than nothing */
const edge = (x: number, y: number, z: number) => Math.min(collar(z) - y, slot.f(x, 0, z));
/** the outside of the cloth */
function upper(x: number, y0: number, z: number): number {
  const y = y0 - spring(z), D = deep(z), u = Math.max(0, plan(x, z) + 0.0025 + D) / D, H = top(z) - LOW, v = Math.max(0, y - LOW) / H, q = (u ** P + v ** P) ** (1 / P);
  const s = q < 1e-4 ? -Math.min(D, H) : (q - 1) / Math.max(1e-6, q ** (1 - P) * Math.hypot(u ** (P - 1) / D, v ** (P - 1) / H));
  return Math.max(s, 0.008 - y);
}
/** the height of the cloth over a point of the sole */
const skinY = (x: number, z: number) => { const D = deep(z), u = clamp((plan(x, z) + 0.0025 + D) / D); return LOW + (top(z) - LOW) * (1 - u ** P) ** (1 / P) + spring(z); };

type Fn = (x: number, y: number, z: number) => number;
function shoe(ankle: V, toe: V, up: V, side: 1 | -1, anim: "armL" | "armR"): Group[] {
  const F = norm(toe), X0 = norm(cross(up, F)), U = cross(F, X0), m: M = [mul(X0, side), U, F], O = sub(ankle, add(mul(U, 0.1), mul(F, 0.052)));
  const w = (x: number, y: number, z: number): V => at(O, m, [x, y, z]);
  const prim = (c: V, r: number, f: Fn, s?: Fn): Prim => { const into = (g: Fn): Fn => (x, y, z) => { const a = x - O[0], b = y - O[1], d = z - O[2]; return g(a * m[0][0] + b * m[0][1] + d * m[0][2], a * U[0] + b * U[1] + d * U[2], a * F[0] + b * F[1] + d * F[2]); }; return { c: w(...c), r, k: 0, f: into(f), s: into(s ?? (() => 0)) }; };
  const all: [V, number] = [[0, 0.045, 0.145], 0.165], G = (zone: number, cell: number, share: number, prims: Prim[], o: Partial<Group> = {}): Group => ({ zone, k: 0, prims, anim, cell, share, eps: 0.0014, ...o });
  const hole: Fn = (x, y, z) => Math.max(plan(x, z) + 0.0062, z - 0.122, 0.03 - y);
  const thread: Fn = (x, y, z) => clamp(edge(x, y, z) * 100, 0, 2.5);
  const tube = (pts: V[], r: number): Prim[] => pts.slice(1).map((p, i) => rc(w(...pts[i]), w(...p), r, r, 0.0012));
  const lace = (a: [number, number], b: [number, number]): Prim[] => { const pts: V[] = []; for (let i = 0; i <= 6; i++) { const t = i / 6, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t; pts.push([x, skinY(x, z) + 0.0008 + 0.0042 * Math.sin(Math.PI * t) ** 0.7, z]); } return tube(pts, 0.0029); };
  const row = [0, 1, 2, 3, 4].map((i) => 0.1165 + i * 0.0152), ex = (i: number) => 0.0195 - i * 0.0006;
  const laces: Prim[] = [...lace([-ex(4), row[4]], [ex(4), row[4]])];
  for (let i = 0; i < 4; i++) laces.push(...lace([-ex(i), row[i]], [ex(i + 1), row[i + 1]]), ...lace([ex(i), row[i]], [-ex(i + 1), row[i + 1]]));
  const ky = skinY(0, 0.112) + 0.0085, K = (x: number, y: number, z: number): V => [x, ky + y, 0.112 + z];
  laces.push(...lace([-ex(0), row[0]], [ex(0), row[0]]), sp(w(...K(0, 0, 0)), 0.0056, 0.003));
  for (const s of [1, -1]) laces.push(
    ...tube([K(0, 0, 0), K(s * 0.014, 0.0085, -0.004), K(s * 0.029, 0.005, 0.001), K(s * 0.0385, -0.0045, 0.009), K(s * 0.0365, -0.0095, 0.017), K(s * 0.026, -0.004, 0.0155), K(s * 0.012, 0.002, 0.007), K(0, 0, 0)], 0.0028),
    ...tube([K(0, 0, 0), K(s * 0.01, 0.0015, 0.012), K(s * 0.021, -0.0065, 0.026), K(s * 0.0315, -0.0165, 0.036)], 0.0027));
  const eyes: Prim[] = []; for (let i = 0; i < 5; i++) for (const s of [1, -1]) { const x = s * ex(i), z = row[i], e = 0.002, n: V = norm([-(skinY(x + e, z) - skinY(x - e, z)) / (2 * e), 1, -(skinY(x, z + e) - skinY(x, z - e)) / (2 * e)]); const N = norm(sub(w(...n), O)); eyes.push(torus(w(x, skinY(x, z) + 0.0012, z), 0.0036, 0.0013, along(N, F))); }
  const soleTop = (z: number) => 0.0255 + 0.0115 * smooth(0.185, 0.225, z);
  return [
    // the cloth: a doubled edge round the opening, a strip up the heel
    G(Z.shoe, 0.0032, 2.3, [prim(...all, (x, y, z) => Math.max(upper(x, y, z) - 0.0013 * smooth(0.0152, 0.0138, edge(x, y, z)) - 0.0016 * smooth(0.0125, 0.011, Math.abs(x)) * smooth(0.034, 0.028, z) - 0.0009 * Math.exp(-(((edge(x, y, z) - 0.0012) / 0.0014) ** 2)), -hole(x, y, z)), thread)], { keep: (x, y, z) => { const a = x - O[0], b = y - O[1], d = z - O[2]; return edge(a * m[0][0] + b * m[0][1] + d * m[0][2], a * U[0] + b * U[1] + d * U[2], a * F[0] + b * F[1] + d * F[2]); } }),
    // the tongue, under the laces and up in front of the shin
    G(Z.shoe, 0.0032, 0.7, [prim([0, 0.085, 0.13], 0.075, (x, y, z) => Math.max(upper(x, y, z) + 0.0032, Math.abs(x) - 0.026, 0.097 - z, z - 0.195, 0.04 - y), () => 2.4),
      { ...prim([0, 0.105, 0.098], 0.045, (x, y, z) => { const t = clamp((y - 0.078) / 0.054), zc = 0.114 - 0.021 * t + 0.9 * x * x * 10 * -0.6, a = Math.abs(x) - (0.0265 + 0.004 * t), b = Math.abs(z - zc) - 0.0024, c = Math.abs(y - 0.103) - 0.0285; return Math.hypot(Math.max(a + 0.002, 0), Math.max(b + 0.002, 0), Math.max(c + 0.002, 0)) + Math.min(Math.max(a, b, c) + 0.002, 0) - 0.002; }, (_x, y) => clamp((0.1315 - y) * 100, 0, 2.5)), k: 0.006 }], { k: 0.006 }),
    G(Z.pale, 0.0034, 1.1, [prim(...all, (x, y0, z) => { const y = y0 - spring(z), h = soleTop(z), a = plan(x, z) - 0.0034 + 0.0025, b = Math.abs(y - h / 2) - h / 2 + 0.0025; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - 0.0025; }, (_x, y, z) => clamp(1 + (y - spring(z) - 0.0195) * 100, 0, 2.5))]),
    G(Z.pale, 0.0024, 1.0, [prim([0, 0.03, 0.25], 0.07, (x, y, z) => { const a = upper(x, y, z) - 0.0024, b = (0.2235 - 8.5 * x * x - z) / Math.hypot(1, 17 * x), h = Math.max(0.004 - Math.abs(a - b), 0) / 0.004; return Math.max(a, b) + h * h * 0.001; }, () => 2.5)]),
    G(Z.pale, 0.0018, 2.1, laces, { k: 0.0012, eps: 0.0011 }), G(Z.metal, 0.001, 0.5, eyes, { eps: 0.0007 }),
  ];
}

/** denim round a bent leg: whiskers at the hip, folds packed behind the knee and running round it, the ankle rumpled where it meets the shoe */
function leg(H: V, K: V, A: V, side: 1 | -1, anim: "armL" | "armR"): Group[] {
  const dt = norm(sub(K, H)), ds = norm(sub(A, K)), Lt = len(sub(K, H)), Ls = len(sub(A, K)), front = norm(sub(dt, ds)), end = mad(K, ds, Ls * 0.8), seed = side * 3.7;
  const frame = (d: V): M => { const f = norm(sub(front, mul(d, dot(front, d)))); return [cross(d, f), d, f]; }, mt = frame(dt), ms = frame(ds);
  /** round the leg from the front of it, and along it */
  const where = (p: V, o: V, m: M): [number, number, number] => { const q = sub(p, o); const a = dot(q, m[0]), c = dot(q, m[2]); return [Math.atan2(a, c), dot(q, m[1]), Math.hypot(a, c)]; };
  const fold = (x: number, w: number) => { const f = Math.abs(((x % 1) + 1) % 1 - 0.5) * 2; return Math.exp(-(((1 - f) / w) ** 2)); };
  const bump: Fn = (x, y, z) => {
    const p: V = [x, y, z], q = sub(p, K), below = dot(q, ds) > -dot(q, dt), [an, s] = below ? where(p, K, ms) : where(p, K, mt), back = 0.5 - 0.5 * Math.cos(an), n = noise(x * 11 + seed, y * 11, z * 11), n2 = noise(x * 27, y * 27 + seed, z * 27);
    let h = 0.0045 * n + 0.0016 * n2;
    const near = Math.exp(-((s / 0.085) ** 2)); // behind the knee, dying out over the front of it
    h += near * (0.0145 * back + 0.0042) * (fold(s * 21 + 0.35 * Math.sin(an * 2 + seed) + 0.5 * n + 0.2, 0.42) - 0.35);
    if (!below) { const w = Math.exp(-(((s + Lt - 0.05) / 0.1) ** 2)); h += w * 0.006 * (fold(s * 17 + 0.9 * Math.cos(an) + 0.4 * n, 0.4) - 0.3); h += 0.0035 * Math.exp(-(((s + 0.19) / 0.07) ** 2)) * (fold(s * 9 - an * 0.55 * side + 0.7 * n, 0.35) - 0.3); }
    else { const u = Ls * 0.63 - s, w = Math.exp(-((u / 0.06) ** 2)); h += w * 0.0095 * (fold(s * 24 + 0.6 * Math.sin(an + seed) + 0.7 * n, 0.45) - 0.35); h += 0.004 * Math.exp(-(((s - 0.15) / 0.06) ** 2)) * (fold(s * 11 + an * 0.7 * side + 0.6 * n, 0.32) - 0.3); }
    if (below) h -= h * smooth(Ls * 0.565, Ls * 0.63, s); // flat where the bottoms are turned up over it
    return h + 0.0016 * Math.exp(-((seam(x, y, z) / 0.0042) ** 2));
  };
  /** metres round the leg from the nearer of its two seams, one up the inside, where you see it, and one opposite */
  const seam: Fn = (x, y, z) => { const p: V = [x, y, z], q = sub(p, K), below = dot(q, ds) > -dot(q, dt), [an] = where(p, K, below ? ms : mt), w = smooth(-0.05, 0.05, dot(q, ds) + dot(q, dt)), a2 = where(p, K, below ? mt : ms)[0], a0 = (side * (below ? ms : mt)[0][0] > 0 ? -1 : 1) * 0.92; return 0.064 * (Math.sin(an - a0) * (below ? w : 1 - w) + Math.sin(a2 - a0) * (below ? 1 - w : w)); }; // the two halves of the leg share it round the knee
  const s: Fn = (x, y, z) => 1.25 + clamp(seam(x, y, z) * 60, -1.2, 1.2);
  const cloth: Prim[] = [{ ...rc(H, K, 0.094, 0.0685), s }, { ...rc(K, end, 0.0675, 0.0575, 0.03), s }, { ...el(add(H, [-side * 0.03, 0.01, -0.03]), [0.115, 0.115, 0.12], undefined, 0.05), s }];
  /* the bottoms, turned up: the inside of the cloth is paler */
  const c = mad(K, ds, Ls * 0.7), m = along(ds, front), band = cone(c, 0.0235, 0.0665, 0.0648, m, 0.0042, 0.003);
  const cuff: Prim = { ...band, f: (x, y, z) => band.f(x, y, z) - 0.0015 * noise(x * 24 + seed, y * 24, z * 24) - 0.0011 * Math.sin(where([x, y, z], c, m)[0] * 3 + seed), r: band.r + 0.006, s: (x, y, z) => clamp(1.2 + dot(sub([x, y, z], c), ds) * 45, 0, 2.5) };
  /* sock, ribbed */
  const foot: Prim[] = [rc(mad(K, ds, Ls * 0.6), mad(A, ds, -0.045), 0.0435, 0.0345), rc(mad(A, ds, -0.045), mad(A, ds, 0.03), 0.0345, 0.032, 0.02)];
  return [
    { zone: Z.bottom, k: 0.03, prims: cloth, bump, anim, cell: 0.0056, share: 4.2, eps: 0.0022, keep: (x, y, z) => dot(sub(mad(K, ds, Ls * 0.745), [x, y, z]), ds) },
    { zone: Z.top, k: 0, prims: [cuff], anim, cell: 0.003, share: 1.2, eps: 0.0014 },
    { zone: Z.over, k: 0.01, prims: foot, anim, cell: 0.003, share: 0.9, eps: 0.0014, bump: (x, y, z) => { const an = where([x, y, z], A, m)[0]; return 0.0011 * Math.cos(an * 30); } },
  ];
}

export const ME = (): Sculpture => {
  const HL: V = [0.095, 0.5, -0.02], HR: V = [-0.095, 0.5, -0.02];
  const [KL, AL] = joint(HL, [0.18, 0.185, 0.645], 0.425, 0.405, [0.16, 1, 0.35]), [KR, AR] = joint(HR, [-0.165, 0.25, 0.7], 0.425, 0.405, [-0.2, 1, 0.35]);
  const toeL: V = [0.2, 0.1, 1], toeR: V = [-0.16, 0.24, 1], up = (t: V, side: number): V => { const f = norm(t), u: V = [side * 0.05, 1, -0.1]; return norm(sub(u, mul(f, dot(u, f)))); };
  const groups = [...leg(HL, KL, AL, 1, "armL"), ...leg(HR, KR, AR, -1, "armR"), ...shoe(AL, toeL, up(toeL, 1), 1, "armL"), ...shoe(AR, toeR, up(toeR, -1), -1, "armR")];
  const across = (K: V, A: V, H: V) => norm(cross(sub(K, H), sub(A, K)));
  return { groups, light: { at: [0, 1.05, 0.55], size: 0.09, power: 0.8 }, knees: [KR, KL], ankles: [AR, AL], axes: [across(KR, AR, HR), across(KL, AL, HL)], swing: 0.11 };
};

/* ── and one hand, for holding a light up: a right one round a stick, seen by whoever it belongs to ──
 * x to the right, y up and z away from you, in metres, with the middle of the fist at nothing. It is only ever seen by the light it holds.
 */
export const HAND = (): Sculpture => {
  const [R, D, B] = FIST as M, h = inFist as (c: number, a: number, b: number) => V, wrist = WRIST as V, elbow = ELBOW as V, down = DOWN as V, bone = (p: V[], r: number[], k: number): Prim[] => p.slice(1).map((q, i) => rc(p[i], q, r[i], r[i + 1], i ? 0.004 : k));
  const fingers: Prim[] = [[0.0335, 0.0098, 1], [0.0125, 0.0102, 1.05], [-0.0085, 0.0096, 1], [-0.0275, 0.0084, 0.88]].flatMap(([a, r, s], i) => {
    const curl = 0.002 * i; // each a little further round than the one above it
    return [...bone([wrist, h(0.0345, a * 0.96, 0.016 - curl)], [0.0135, r * 1.12], 0.012), ...bone([h(0.0345, a * 0.96, 0.016 - curl), h(0.0075, a + 0.001, 0.0415 * s), h(-0.0185, a, 0.0262 * s), h(-0.0165, a - 0.001, 0.0075)], [r * 1.12, r * 1.03, r * 0.95, r * 0.86], 0.0055)];
  });
  const palm: Prim[] = [el(h(0.022, -0.006, -0.002), [0.021, 0.037, 0.024], [R, D, B], 0.012), rc(wrist, mad(wrist, down, 0.07), 0.0245, 0.0265, 0.02), el(h(0.02, -0.036, -0.021), [0.0165, 0.029, 0.0165], [R, D, B], 0.014)];
  const [T0, T1, T2, T3] = [h(0.024, -0.042, -0.024), h(0.0165, -0.009, -0.0315), h(0.0005, 0.0165, -0.0262), h(-0.0165, 0.0335, -0.0125)], thumb = bone([T0, T1, T2, T3], [0.0165, 0.0126, 0.0112, 0.0094], 0.012);
  // the nail: on the side of the thumb that is turned to you
  const tip = norm(sub(T3, T2)), out = norm(sub([-0.25, 0.42, -1], mul(tip, dot([-0.25, 0.42, -1], tip)))), side = cross(tip, out), nail = mad(mad(T3, out, 0.0074), tip, 0.0015);
  const crease = (p: V, w: number, x: number, y: number, z: number) => Math.exp(-((dot(sub([x, y, z], p), tip) / w) ** 2)) * smooth(0.02, 0.008, len(sub([x, y, z], p)) - 0.004);
  const skin: Group = { zone: Z.skin, k: 0.004, prims: [...palm, ...fingers, ...thumb], cell: 0.0024, share: 3, eps: 0.0012, bump: (x, y, z) => 0.00035 * noise(x * 160, y * 160, z * 160) - 0.0007 * crease(T2, 0.0013, x, y, z) - 0.0005 * crease(mad(T2, tip, 0.0036), 0.0011, x, y, z) };
  /* the sleeve of something knitted, a little too long, with a ribbed edge */
  const along1 = (p: V) => dot(sub(p, wrist), down), m = along(down, [0, 0, -1]), round = (p: V) => { const q = sub(p, wrist); return Math.atan2(dot(q, SIDE as V), dot(q, cross(down, SIDE as V))); }, edge = 0.012, turn = 0.062;
  const cuff: Prim = { ...cone(mad(wrist, down, (edge + turn) / 2), (turn - edge) / 2, 0.0345, 0.0375, m, 0.0028, 0.0026), s: (x, y, z) => along1([x, y, z]) };
  const arm: Prim[] = [{ ...rc(mad(wrist, down, turn + 0.03), elbow, 0.0435, 0.061), s: (x, y, z) => along1([x, y, z]) }, { ...rc(mad(wrist, down, turn - 0.006), mad(wrist, down, turn + 0.05), 0.0375, 0.045, 0.02), s: (x, y, z) => along1([x, y, z]) }];
  const folds: Fn = (x, y, z) => { const p: V = [x, y, z], s = along1(p), a = round(p), n = noise(x * 13, y * 13, z * 13); return 0.0052 * Math.exp(-(((s - 0.1) / 0.05) ** 2)) * Math.sin(s * 118 + 1.4 * Math.sin(a + 0.7) + 1.5 * n) + 0.0036 * n * smooth(0.06, 0.12, s) + 0.003 * Math.exp(-(((s - 0.21) / 0.05) ** 2)) * Math.sin(s * 92 - 1.1 * Math.cos(a) + 2 * n); };
  const stick: Prim[] = [rc(mul(D, -0.062), mul(D, len(TIP as V) * 0.55), 0.0046, 0.0042), rc(mul(D, len(TIP as V) * 0.55), TIP as V, 0.0042, 0.0032), sp(TIP as V, 0.0042)];
  return {
    groups: [skin, { zone: Z.pale, k: 0, prims: [el(nail, [0.0056, 0.0078, 0.0016], [side, tip, out])], cell: 0.0012, share: 0.15, eps: 0.0006 },
      { zone: Z.over, k: 0, prims: [cuff], cell: 0.0026, share: 1.6, eps: 0.0011, bump: (x, y, z) => 0.0015 * Math.cos(round([x, y, z]) * 26) },
      { zone: Z.top, k: 0.02, prims: arm, cell: 0.0045, share: 1.5, eps: 0.002, bump: folds, keep: (x, y, z) => along1([x, y, z]) - turn + 0.004 },
      { zone: Z.wood, k: 0.001, prims: stick, cell: 0.0018, share: 0.35, eps: 0.0009 }],
    light: { at: hangsAt([0, -1, 0]) as V, size: 0.034, power: 0.42 }, knees: [wrist, wrist], ankles: [elbow, elbow], axes: [R, R], swing: 0,
  };
};
