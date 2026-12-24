/**
 * pose.ts: putting a body into a posture by hand.
 *
 * Everything is said the way you'd say it to a person: where the hand is, which way the palm
 * faces, where the elbow points, what they're looking at. Lengths are fractions of stature, so
 * a posture survives being given to somebody shorter. Directions are in figure space: +z is
 * forward, +x is their left, y is up.
 */
import type { Body } from "./mh";
import { type V3, type Q, D2R, add, sub, mul, mad, dot, cross, norm, len, perp, qid, qaxis, qmul, qinv, qrot, qframe, qslerp, qtwist, clamp, lerp3 } from "./vec";

/** a place: in stature units from the ground under them, or from a part of them, turned with it */
export type At = V3 | [string, number, number, number];
export interface Fingers { curl: [number, number, number, number]; tip?: number; spread?: number; thumb: [number, number, number] }
/** curl: index to little finger, 0 straight, 1 closed. thumb: [across the palm, in towards it, bent] */
export const GRIPS: Record<string, Fingers> = {
  relaxed: { curl: [0.26, 0.34, 0.4, 0.46], thumb: [0.25, 0.2, 0.2] },
  flat: { curl: [0.03, 0.03, 0.04, 0.06], spread: 0.1, thumb: [0.05, 0.1, 0.05] },
  soft: { curl: [0.14, 0.18, 0.22, 0.26], spread: 0.2, thumb: [0.2, 0.15, 0.15] },
  cup: { curl: [0.34, 0.36, 0.38, 0.4], spread: 0.55, thumb: [0.55, 0.05, 0.15] },
  hold: { curl: [0.55, 0.6, 0.64, 0.68], thumb: [0.75, 0.3, 0.35] },
  phone: { curl: [0.36, 0.42, 0.46, 0.5], spread: 0.25, thumb: [0.6, 0.12, 0.3] },
  fist: { curl: [0.9, 0.94, 0.96, 0.98], thumb: [0.8, 0.55, 0.6] },
  pinch: { curl: [0.5, 0.56, 0.66, 0.74], tip: 0.7, thumb: [0.8, 0.28, 0.25] },
  write: { curl: [0.52, 0.62, 0.72, 0.78], tip: 0.75, thumb: [0.8, 0.3, 0.35] },
  point: { curl: [0.08, 0.72, 0.8, 0.85], thumb: [0.7, 0.4, 0.4] },
  spread: { curl: [0.05, 0.05, 0.06, 0.08], spread: 0.9, thumb: [0.05, 0, 0.05] },
  bag: { curl: [0.72, 0.76, 0.78, 0.8], tip: 1.1, thumb: [0.6, 0.5, 0.4] },
};
export interface Arm { hand?: At; upper?: V3; fore?: V3; palm?: V3; fingers?: V3; dirs?: string; elbow?: V3; grip?: string | Fingers; shrug?: number; fwd?: number }
export interface Leg { foot?: At; ankle?: At; thigh?: V3; shin?: V3; knee?: V3; toes?: V3; sole?: V3; toeBend?: number }
export interface Pose {
  pelvis: { at: V3; pitch?: number; yaw?: number; roll?: number };
  /** degrees: forward, to their left, turned to their left */
  spine?: V3; chest?: V3; neck?: V3; head?: V3;
  look?: At; tilt?: number; nod?: number; neckShare?: number;
  L: { arm: Arm; leg: Leg }; R: { arm: Arm; leg: Leg };
  first?: "L" | "R";
  /** how low the lids are, 0 open 1 closed; a small smile */
  lids?: number; smile?: number;
}
export interface Posed { R: Q[]; P: V3[]; at: (a: At) => V3; hand: { L: HandFrame; R: HandFrame } }
/** where a prop goes: the middle of the palm, and the hand's own directions */
export interface HandFrame { c: V3; fingers: V3; palm: V3; thumb: V3; q: Q }

export function handRest(b: Body, s: "L" | "R"): { c: V3; fingers: V3; palm: V3; thumb: V3 } {
  const H = (n: string) => b.bones[b.index.get(`${n}.${s}`)!].head;
  const w = H("wrist"), i = H("finger2-1"), p = H("finger5-1"), m = H("finger3-1");
  const palm = mul(norm(cross(sub(i, w), sub(p, w))), s === "L" ? -1 : 1), fingers = perp(sub(m, w), palm);
  return { c: add(lerp3(w, m, 0.72), mul(palm, len(sub(m, w)) * 0.16)), fingers, palm, thumb: mul(cross(fingers, palm), s === "L" ? -1 : 1) };
}

export function solve(b: Body, p: Pose): Posed {
  const S = b.stature, n = b.bones.length, R: Q[] = Array.from({ length: n }, qid), P: V3[] = b.bones.map((x) => x.head.slice() as V3);
  const id = (s: string) => { const k = b.index.get(s); if (k === undefined) throw new Error(`no bone ${s}`); return k; };
  const set = new Set<number>();
  /** put a bone's origin where its parent carries it, and give it a turn */
  const place = (k: number, r: Q) => { const q = b.bones[k].parent; if (q >= 0) P[k] = add(P[q], qrot(R[q], sub(b.bones[k].head, b.bones[q].head))); R[k] = r; set.add(k); };
  const follow = () => { for (let k = 0; k < n; k++) if (!set.has(k)) { const q = b.bones[k].parent; if (q >= 0) { P[k] = add(P[q], qrot(R[q], sub(b.bones[k].head, b.bones[q].head))); R[k] = R[q]; } } };
  const eul = (v: V3) => qmul(qaxis([0, 1, 0], v[2] * D2R), qmul(qaxis([1, 0, 0], v[0] * D2R), qaxis([0, 0, 1], -v[1] * D2R)));

  // pelvis
  const root = id("root"), hipMid = mul(add(b.bones[id("upperleg01.L")].head, b.bones[id("upperleg01.R")].head), 0.5);
  R[root] = eul([p.pelvis.pitch ?? 0, p.pelvis.roll ?? 0, p.pelvis.yaw ?? 0]);
  P[root] = add(mul(p.pelvis.at, S), qrot(R[root], sub(b.bones[root].head, hipMid))); set.add(root);
  for (const s of ["L", "R"]) place(id(`pelvis.${s}`), R[root]);

  // spine: lumbar bends most, the ribs hardly at all
  const spread = (names: string[], shares: number[], v: V3) => names.forEach((nm, i) => { const k = id(nm); place(k, qmul(R[b.bones[k].parent], eul(mul(v, shares[i])))); });
  spread(["spine05", "spine04", "spine03"], [0.36, 0.34, 0.3], p.spine ?? [0, 0, 0]);
  spread(["spine02", "spine01"], [0.5, 0.5], p.chest ?? [0, 0, 0]);
  const chest = id("spine01");
  const headC = (): V3 => { const h = id("head"); return add(P[h], qrot(R[h], sub(eyeMid(b), b.bones[h].head))); };
  const poseHead = (withLook: boolean) => {
  if (p.look && withLook) {
      // two passes: turning the head moves the eyes
      let hq = R[chest];
      for (let pass = 0; pass < 3; pass++) {
        const share = p.neckShare ?? 0.62;
        ["neck01", "neck02", "neck03"].forEach((nm, i) => place(id(nm), qslerp(R[chest], hq, share * [0.3, 0.65, 1][i])));
        place(id("head"), hq);
        const f = norm(sub(lateAt(p.look), headC()));
        const up0 = qrot(R[chest], [0, 1, 0]), up = Math.abs(dot(up0, f)) > 0.95 ? qrot(R[chest], [0, 0, dot(up0, f) > 0 ? -1 : 1]) : up0;
        hq = qframe([0, 0, 1], [0, 1, 0], f, up);
        hq = qmul(hq, eul([-(p.nod ?? 0), p.tilt ?? 0, 0]));
        // a neck only goes so far
        // and the eyes do the last of it: somebody looking into their bowl hasn't folded their neck in half
        const rel = qmul(qinv(R[chest]), hq), ang = 2 * Math.acos(clamp(Math.abs(rel[3]), 0, 1)), far = Math.min(ang * 0.84, 50 * D2R); if (ang > 0.05) hq = qslerp(R[chest], hq, far / ang);
      }
      const share = p.neckShare ?? 0.62;
      ["neck01", "neck02", "neck03"].forEach((nm, i) => place(id(nm), qslerp(R[chest], hq, share * [0.3, 0.65, 1][i])));
      place(id("head"), hq);
    } else {
      spread(["neck01", "neck02", "neck03"], [0.35, 0.33, 0.32], p.neck ?? [0, 0, 0]);
      spread(["head"], [1], p.head ?? [0, 0, 0]);
    }
  };

  const hands = {} as { L: HandFrame; R: HandFrame };
  function lateAt(a: At): V3 {
    if (typeof a[0] === "number") return mul(a as V3, S);
    const [n0, x, y, z] = a as [string, number, number, number], flat = n0.endsWith("!"), nm = flat ? n0.slice(0, -1) : n0, d: V3 = [x * S, y * S, z * S]; // "mouth!" is from the mouth, but by the room's directions
    const s = nm.slice(-1) as "L" | "R", B = (bn: string, rest?: V3): V3 => { const k = id(bn), o = sub(rest ?? b.bones[k].head, b.bones[k].head); return flat ? add(add(P[k], qrot(R[k], o)), d) : add(P[k], qrot(R[k], add(o, d))); };
    if (nm === "head") return B("head", eyeMid(b));
    if (nm === "mouth") return B("head", mouth(b));
    if (nm === "chest") return B("spine01", mul(add(b.bones[id("spine01")].head, b.bones[id("spine01")].tail), 0.5));
    if (nm === "belly") return B("spine04");
    if (nm === "pelvis") return B("root");
    if (nm.startsWith("shoulder")) return B(`upperarm01.${s}`);
    if (nm.startsWith("elbow")) return B(`lowerarm01.${s}`);
    if (nm.startsWith("wrist")) return B(`wrist.${s}`);
    if (nm.startsWith("hip")) return B(`upperleg01.${s}`);
    if (nm.startsWith("knee")) return B(`lowerleg01.${s}`);
    if (nm.startsWith("ankle")) return B(`foot.${s}`);
    if (nm.startsWith("foot")) return B(`foot.${s}`, sole(b, s));
    if (nm.startsWith("toe")) return B(`toe2-1.${s}`);
    if (nm.startsWith("hand")) { const h = hands[s]; if (flat) return add(h.c, d); return add(h.c, add(add(mul(h.thumb, d[0]), mul(h.fingers, d[1])), mul(h.palm, d[2]))); } // across to the thumb, along the fingers, out of the palm
    throw new Error(`nowhere called ${nm}`);
  }

  /** the two-bone problem: from a, by way of a bend towards pole, to t */
  const bend = (a: V3, t: V3, l1: number, l2: number, pole: V3): { u: V3; f: V3 } => {
    let d = sub(t, a), l = len(d); const max = (l1 + l2) * 0.998, min = Math.abs(l1 - l2) * 1.02; if (l > max) { d = mul(d, max / l); l = max; } if (l < min) { d = mul(norm(d), min); l = min; }
    const x = norm(d), y = perp(pole, x), c = clamp((l1 * l1 + l * l - l2 * l2) / (2 * l1 * l), -1, 1), s = Math.sqrt(1 - c * c);
    const e = add(mul(x, l1 * c), mul(y, l1 * s)); return { u: norm(e), f: norm(sub(d, e)) };
  };

  const leg = (s: "L" | "R") => {
    const g = p[s].leg, sx = s === "L" ? 1 : -1, H = (x: string) => b.bones[id(`${x}.${s}`)].head;
    const hip = H("upperleg01"), kn = H("lowerleg01"), an = H("foot"), l1 = len(sub(kn, hip)), l2 = len(sub(an, kn));
    const ru = norm(sub(kn, hip)), rf = norm(sub(an, kn)), k1 = id(`upperleg01.${s}`), k2 = id(`upperleg02.${s}`), k3 = id(`lowerleg01.${s}`), k4 = id(`lowerleg02.${s}`), k5 = id(`foot.${s}`);
    place(k1, R[root]);
    const toes = norm(g.toes ?? qrot(R[root], [0.12 * sx, 0, 1])), sl = norm(g.sole ?? [0, -1, 0]), rq = qframe([0.1 * sx, 0, 1], [0, -1, 0], toes, perp(sl, toes));
    let u: V3, f: V3;
    if (g.thigh && g.shin) { u = norm(g.thigh); f = norm(g.shin); }
    else {
      const an2 = g.ankle ? lateAt(g.ankle) : sub(lateAt(g.foot!), qrot(rq, sub(sole(b, s), an)));
      ({ u, f } = bend(P[k1], an2, l1, l2, g.knee ?? qrot(R[root], [0.15 * sx, 0, 1])));
    }
    let h = cross(u, f); const pole = g.knee ?? qrot(R[root], [0.15 * sx, 0, 1]);
    if (len(h) < 0.12) h = cross(pole, u); h = norm(h);
    const rh = perp([1, 0, 0], ru), qu = qframe(ru, rh, u, h), qf = qframe(rf, perp([1, 0, 0], rf), f, perp(h, f));
    // the thigh's roll is shared down its length, so the hip doesn't wring
    const rel = qmul(qinv(R[root]), qu), tw = qtwist(rel, ru), half = qmul(qu, qaxis(ru, -tw * 0.5));
    place(k1, half); place(k2, qu); place(k3, qf);
    const foot = g.toes || g.sole || g.foot ? rq : qmul(qf, qaxis([1, 0, 0], (g.toeBend ?? 0) * 0));
    const t2 = qtwist(qmul(qinv(qf), foot), rf);
    place(k4, qmul(qf, qaxis(rf, clamp(t2, -0.5, 0.5) * 0.6))); place(k5, foot);
    if (g.toeBend) for (let t = 1; t <= 5; t++) place(id(`toe${t}-1.${s}`), qmul(foot, qaxis([1, 0, 0], -g.toeBend * D2R)));
  };
  leg("L"); leg("R");

  const arm = (s: "L" | "R") => {
    const g = p[s].arm, sx = s === "L" ? 1 : -1, H = (x: string) => b.bones[id(`${x}.${s}`)].head;
    const sh = H("upperarm01"), el = H("lowerarm01"), wr = H("wrist"), l1 = len(sub(el, sh)), l2 = len(sub(wr, el)), ru = norm(sub(el, sh)), rf = norm(sub(wr, el)), rh = norm(cross(ru, rf));
    const rest = handRest(b, s), kc = id(`clavicle.${s}`), ks = b.bones[id(`upperarm01.${s}`)].parent, D = (v: V3) => (g.dirs ? qrot(R[g.dirs === "head" ? id("head") : g.dirs === "chest" ? chest : id(g.dirs)], v) : v);
    const pole = D(g.elbow ?? [0.55 * sx, -1, -0.45]);
    let u: V3 = [0, -1, 0], f: V3 = [0, -1, 0], hq: Q | undefined, up = (g.shrug ?? 0) * D2R, fw = (g.fwd ?? 0) * D2R;
    const k1 = id(`upperarm01.${s}`), k2 = id(`upperarm02.${s}`), k3 = id(`lowerarm01.${s}`), k4 = id(`lowerarm02.${s}`), k5 = id(`wrist.${s}`);
    for (let pass = 0; pass < 3; pass++) {
      place(kc, qmul(R[chest], qmul(qaxis([0, 1, 0], -fw * sx), qaxis([0, 0, 1], up * sx))));
      if (ks !== kc) place(ks, R[kc]);
      place(k1, R[ks]);
      const a = P[k1];
      if (g.upper && g.fore) { u = norm(D(g.upper)); f = norm(D(g.fore)); }
      else {
        const t = lateAt(g.hand ?? [`hip${s}`, 0.045 * sx, -0.055, 0.03]);
        const F = g.fingers ? norm(D(g.fingers)) : f, N = perp(g.palm ? D(g.palm) : [-sx, 0, 0], F);
        hq = qframe(rest.fingers, rest.palm, F, N);
        ({ u, f } = bend(a, sub(t, qrot(hq, sub(rest.c, wr))), l1, l2, pole));
      }
      // the shoulder blade goes with the arm once it's past level, and forward with a reach
      const loc = qrot(qinv(R[chest]), u);
      up = (g.shrug ?? 0) * D2R + Math.max(0, Math.asin(clamp(loc[1], -1, 1)) + 0.55) * 0.34; fw = (g.fwd ?? 0) * D2R + Math.max(0, loc[2]) * 0.2 - Math.max(0, -loc[2]) * 0.15 + Math.max(0, -loc[0] * sx) * 0.3;
    }
    let h = cross(u, f); if (len(h) < 0.1) h = cross(pole, u); h = norm(h);
    const qu = qframe(ru, rh, u, h), qf = qframe(rf, perp(rh, rf), f, perp(h, f));
    const F = g.fingers ? norm(D(g.fingers)) : f; hq = g.palm || g.fingers ? qframe(rest.fingers, rest.palm, F, perp(g.palm ? D(g.palm) : qrot(qf, rest.palm), F)) : qmul(qf, qframe(rest.fingers, rest.palm, norm(add(rest.fingers, mul(rf, 1.2))), rest.palm));
    const tw = qtwist(qmul(qinv(R[ks]), qu), ru); place(k1, qmul(qu, qaxis(ru, -tw * 0.55))); place(k2, qu);
    const t2 = qtwist(qmul(qinv(qf), hq), rf); place(k3, qmul(qf, qaxis(rf, t2 * 0.22))); place(k4, qmul(qf, qaxis(rf, t2 * 0.68))); place(k5, hq);
    const c = add(P[k5], qrot(hq, sub(rest.c, wr)));
    hands[s] = { c, fingers: qrot(hq, rest.fingers), palm: qrot(hq, rest.palm), thumb: qrot(hq, rest.thumb), q: hq };
    // fingers
    const G = typeof g.grip === "object" ? g.grip : GRIPS[g.grip ?? "relaxed"];
    for (let i = 0; i < 4; i++) {
      const mc = id(`metacarpal${i + 1}.${s}`); place(mc, hq);
      const c1 = G.curl[i], sp = (G.spread ?? 0) * [10, 2, -7, -16][i] * D2R; let q = hq;
      for (let j = 1; j <= 3; j++) {
        const k = id(`finger${i + 2}-${j}.${s}`), d = norm(sub(b.bones[k].tail, b.bones[k].head)), ax = norm(cross(d, rest.palm)), a = c1 * [78, 98, 62][j - 1] * (j === 1 ? 1 : G.tip ?? 1) * D2R - [4, 5, 3][j - 1] * D2R;
        if (j === 1) q = qmul(q, qaxis(rest.palm, sp * (s === "L" ? 1 : -1)));
        q = qmul(q, qaxis(ax, a)); place(k, q);
      }
    }
    let q = hq;
    for (let j = 1; j <= 3; j++) {
      const k = id(`finger1-${j}.${s}`), d = norm(sub(b.bones[k].tail, b.bones[k].head)), across = norm(add(mul(rest.thumb, -1), mul(rest.palm, 0.35)));
      if (j === 1) { q = qmul(q, qmul(qaxis(rest.fingers, G.thumb[0] * 58 * D2R * (s === "L" ? 1 : -1)), qaxis(norm(cross(d, across)), G.thumb[1] * 38 * D2R))); }
      else q = qmul(q, qaxis(norm(cross(d, norm(mad(across, d, -dot(across, d))))), G.thumb[2] * [0, 60, 75][j - 1] * D2R));
      place(k, q);
    }
  };
  // hands may go to the face, and the eyes to the hands: go round until they agree
  for (let pass = 0; pass < 3; pass++) {
    poseHead(pass > 0);
    if (p.first === "R") { arm("R"); arm("L"); } else { arm("L"); arm("R"); }
  }
  follow();
  return { R, P, at: lateAt, hand: hands };
}

/** between the eyes */
export const eyeMid = (b: Body): V3 => lerp3(b.bones[b.index.get("eye.L")!].head, b.bones[b.index.get("eye.R")!].head, 0.5);
/** a little in front of the lips */
export const mouth = (b: Body): V3 => { const j = b.bones[b.index.get("jaw")!].tail, e = eyeMid(b); return [0, j[1] + (e[1] - j[1]) * 0.3, j[2] + 0.012]; };
/** the middle of the sole */
export const sole = (b: Body, s: "L" | "R"): V3 => { const a = b.bones[b.index.get(`foot.${s}`)!].head, t = b.bones[b.index.get(`toe3-1.${s}`)!].head; return [(a[0] + t[0]) / 2, 0, a[2] * 0.4 + t[2] * 0.6]; };

/** Part of the way from standing at rest into the pose: the cloth is carried in with it. */
export function between(b: Body, to: Posed, t: number, tArms = t): { R: Q[]; P: V3[] } {
  const n = b.bones.length, R: Q[] = new Array(n), P: V3[] = new Array(n);
  for (let k = 0; k < n; k++) {
    const q = b.bones[k].parent;
    if (q < 0) { R[k] = to.R[k]; P[k] = to.P[k]; continue; } // the hips are there from the start; the floor comes up to meet them
    const a = /arm|clav|wrist|finger|meta|shoulder/.test(b.bones[k].name) ? tArms : t;
    R[k] = qmul(R[q], qslerp(qid(), qmul(qinv(to.R[q]), to.R[k]), a)); P[k] = add(P[q], qrot(R[q], sub(b.bones[k].head, b.bones[q].head)));
  }
  return { R, P };
}

/** Carry vertices with the bones. `ids` picks base vertices, or all of them. */
export function deform(b: Body, R: Q[], P: V3[], rest: Float64Array = b.v, wi = b.wi, ww = b.ww, out = new Float64Array(rest.length)): Float64Array {
  const n = b.bones.length, M = new Float64Array(n * 12);
  for (let k = 0; k < n; k++) {
    const [x, y, z, w] = R[k], h = b.bones[k].head, p = P[k], o = k * 12;
    M[o] = 1 - 2 * (y * y + z * z); M[o + 1] = 2 * (x * y - z * w); M[o + 2] = 2 * (x * z + y * w);
    M[o + 4] = 2 * (x * y + z * w); M[o + 5] = 1 - 2 * (x * x + z * z); M[o + 6] = 2 * (y * z - x * w);
    M[o + 8] = 2 * (x * z - y * w); M[o + 9] = 2 * (y * z + x * w); M[o + 10] = 1 - 2 * (x * x + y * y);
    for (let r = 0; r < 3; r++) M[o + r * 4 + 3] = p[r] - (M[o + r * 4] * h[0] + M[o + r * 4 + 1] * h[1] + M[o + r * 4 + 2] * h[2]);
  }
  for (let i = 0, j = 0; i < rest.length; i += 3, j += 4) {
    const x = rest[i], y = rest[i + 1], z = rest[i + 2]; let a = 0, c = 0, d = 0;
    for (let k = 0; k < 4; k++) { const w = ww[j + k]; if (w === 0) continue; const o = wi[j + k] * 12; a += w * (M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3]); c += w * (M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7]); d += w * (M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11]); }
    out[i] = a; out[i + 1] = c; out[i + 2] = d;
  }
  return out;
}
