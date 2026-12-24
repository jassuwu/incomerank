/**
 * cast.ts: who they are and what they're doing this evening.
 * Lengths are fractions of the person's own height. +z is in front of them, +x is their left.
 */
import type { Person, Kit } from "./person";
import type { Leg, Arm, At } from "./pose";
import type { Body } from "./mh";
import { top, trousers, skirt, headscarf, strip, marks, type Garment } from "./dress";
import * as T from "./things";
import { ALONE_UP_THERE } from "./alone";
import { SLOT, inHand, place, type Part, box, ball, lathe, tube, join } from "./geom";
import { add, sub, mul, norm, cross, lerp3, mad, perp, type V3 } from "./vec";
const { stand } = T;

/* ── ways of sitting, standing and lying ── */
type Legs = { L: Leg; R: Leg };
/** legs folded in front, on the floor */
const crossed = (o = 0): Legs => ({ L: { thigh: [0.74 + o, 0.02, 0.66], shin: [-0.96, -0.2, 0.2], sole: [0.55, -0.55, -0.35], toes: [-0.75, -0.25, 0.55] }, R: { thigh: [-0.76 - o, 0.02, 0.62], shin: [0.96, -0.2, 0.02], sole: [-0.55, -0.55, -0.35], toes: [0.75, -0.25, 0.45] } });
/** back on the heels. hips at 0.155 */
const heels = (w = 0.2): Legs => ({ L: { thigh: [w, -0.34, 1], shin: [-w * 0.6, -0.08, -1], sole: [0, 0.9, -0.5], toes: [-0.12, -0.5, -0.9] }, R: { thigh: [-w, -0.34, 1], shin: [w * 0.6, -0.08, -1], sole: [0, 0.9, -0.5], toes: [0.12, -0.5, -0.9] } });
/** both legs folded round to their right */
const aside: Legs = { L: { thigh: [0.32, 0.0, 0.95], shin: [-0.98, -0.12, 0.06], sole: [0.3, -0.3, -0.9], toes: [-0.9, -0.2, 0.2] }, R: { thigh: [-0.62, 0.0, 0.8], shin: [-0.42, -0.12, -0.9], sole: [0.75, 0.2, -0.5], toes: [-0.5, -0.1, -0.85] } };
/** on the floor with the knees up */
const kneesUp = (z = 0.27, w = 0.07): Legs => ({ L: { foot: [w, 0, z], knee: [0.3, 1, 0.3], toes: [0.15, 0, 1] }, R: { foot: [-w, 0, z + 0.02], knee: [-0.3, 1, 0.3], toes: [-0.15, 0, 1] } });
/** on a seat, feet flat */
const seated = (z = 0.27, w = 0.075): Legs => ({ L: { foot: [w, 0, z], knee: [0.25, 1, 1], toes: [0.2, 0, 1] }, R: { foot: [-w, 0, z + 0.03], knee: [-0.25, 1, 1], toes: [-0.2, 0, 1] } });
const squat = (z = 0.1, w = 0.11): Legs => ({ L: { foot: [w, 0, z], knee: [0.5, 0.7, 1], toes: [0.45, 0, 1] }, R: { foot: [-w, 0, z], knee: [-0.5, 0.7, 1], toes: [-0.45, 0, 1] } });
/** weight on one leg, the other easy */
const easy = (on: "L" | "R" = "L", w = 0.06): Legs => { const s = on === "L" ? 1 : -1, a: Leg = { foot: [s * w * 0.8, 0, -0.01], toes: [s * 0.22, 0, 1] }, b: Leg = { foot: [-s * w * 1.2, 0, 0.055], knee: [-s * 0.3, 0, 1], toes: [-s * 0.42, 0, 1] }; return on === "L" ? { L: a, R: b } : { L: b, R: a }; };
/** legs and arms, put together */
const limbs = (g: Legs, L: Arm, R: Arm) => ({ L: { arm: L, leg: g.L }, R: { arm: R, leg: g.R } });
/** a hand laid on a thing: a knee, a cushion, the floor */
const rest = (at: At, fingers: V3, palm: V3 = [0, -1, 0], elbow?: V3, grip = "soft"): Arm => ({ hand: at, fingers, palm, elbow, grip });

/* ── ways of dressing ── */
const shirt = (s = 0.75, o: Parameters<typeof top>[1] = {}) => (b: Body): Garment[] => [trousers(b, { ease: 0.12, flare: 0.06 }), top(b, { sleeve: s, length: -0.022, ease: 0.02, sleeveEase: 0.05, off: 0.007, ...o })];
const kurta = (len = 0.2, s = 1.82) => (b: Body): Garment[] => [trousers(b, { ease: 0.2, flare: 0.04 }), top(b, { sleeve: s, length: len, ease: 0.045, sleeveEase: 0.11, flare: 0.12, off: 0.008 })];
const robe = (len = 0.42, s = 1.7) => (b: Body): Garment[] => [top(b, { sleeve: s, length: len, ease: 0.12, sleeveEase: 0.19, flare: 0.13, off: 0.009, cap: 0.06 })];
const blouseSkirt = (s = 0.7, to = 1.75, pl = 13) => (b: Body): Garment[] => [top(b, { sleeve: s, length: 0.05, ease: 0.02, sleeveEase: 0.08, off: 0.004 }), skirt(b, { to, flare: 0.16, pleats: pl, from: 1.0, off: 0.016 })];
/** the end of a sari: up from the right hip, over the left shoulder, down the back */
const pallu = (b: Body, wide = 1): Garment => { const m = marks(b), S = m.S, q = (p: V3): V3 => mul(p, 1 / S), sh = q(m.shoulder[0]), h = q(m.hip), w = m.waist / S; return strip(b, { slot: SLOT.over, off: 0.017, name: "pallu", path: [[-0.115, w - 0.01, -0.02], [-0.085, w + 0.012, 0.085], [0.0, w + 0.075, 0.115], [0.055, sh[1] - 0.05, 0.085], [0.07, sh[1] + 0.03, 0.02], [0.075, sh[1] - 0.02, -0.075], [0.075, w + 0.06, -0.12], [0.075, h[1] - 0.02, -0.14], [0.075, h[1] - 0.17, -0.15]], across: [[0.1, 1, 0], [-0.25, 1, 0], [-0.62, 0.8, 0], [-0.95, 0.35, 0.1], [-1, 0.12, 0], [-1, 0, 0], [-1, 0, 0], [-1, 0, 0], [-1, 0, 0]], width: [0.16, 0.2, 0.2, 0.13, 0.095, 0.12, 0.17, 0.19, 0.2].map((x) => x * wide), pins: [[0, 0.9], [0.42, 0.12]] }); };
const sari = (s = 0.6, feet?: false, to = 1.93) => (b: Body): Garment[] => [top(b, { sleeve: s, length: 0.055, ease: 0.02, sleeveEase: 0.08, off: 0.005 }), skirt(b, { to, flare: 0.1, pleats: 16, wrap: true, deep: 0.02, from: 1.0, off: 0.012, feet }), pallu(b)];
/** a shawl over both shoulders */
const shawl = (b: Body, long = 0.24): Garment => { const m = marks(b), S = m.S, y = m.shoulder[0][1] / S, x = m.shoulder[0][0] / S; return strip(b, { slot: SLOT.over, off: 0.018, name: "shawl", path: [[x * 0.62, y - long, 0.12], [x * 0.7, y - 0.07, 0.1], [x * 0.75, y + 0.03, 0.03], [x * 0.45, y + 0.045, -0.055], [0, y + 0.03, -0.085], [-x * 0.45, y + 0.045, -0.055], [-x * 0.75, y + 0.03, 0.03], [-x * 0.7, y - 0.07, 0.1], [-x * 0.62, y - long, 0.12]], across: [[1, 0, 0], [1, 0.1, 0], [1, -0.4, -0.4], [0.7, -0.7, -0.6], [0, -1, -0.3], [-0.7, -0.7, -0.6], [-1, -0.4, -0.4], [-1, 0.1, 0], [-1, 0, 0]].map((v, i) => (i > 4 ? v : v)) as V3[], width: [0.15, 0.17, 0.2, 0.24, 0.27, 0.24, 0.2, 0.17, 0.15], pins: [[0.32, 0.03], [0.68, 0.03]] }); };
/** a blanket let fall over somebody already lying there */
const blanket = (k: Kit, at: V3, w: number, l: number, h: number, yaw = 0): Garment => { const S = k.S, c = Math.cos(yaw), s = Math.sin(yaw), P = (u: number, v: number): V3 => [at[0] + u * c + v * s, h, at[2] - u * s + v * c]; return strip(k.b, { slot: SLOT.over, world: true, off: 0.014, name: "blanket", cell: 0.028 * Math.max(0.7, S / 1.6), path: [P(-l / 2, 0), P(-l / 4, 0), P(0, 0), P(l / 4, 0), P(l / 2, 0)], across: [0, 1, 2, 3, 4].map(() => [s, 0, c] as V3), width: [w, w, w, w, w], bendy: 6e-5 }); };
const floorAt = (k: Kit, x: number, z: number): V3 => [x * k.S, k.floor, z * k.S];

/** where your eyes are when the last one looks up, in statures from the ground under them */
export const YOURS: V3 = [0.32, 0.7, 1.51];
/** they look up and their hand goes to the lantern; half way up with it; and it is held up to you */
const HELLO: Person["later"] = (() => {
  const hand = (at: V3, tip: number, elbow: V3): Arm => ({ hand: at, palm: [0.2, -1, 0.05], fingers: [0.12, tip, 1], elbow, grip: "bag" }), side = seated(0.2, 0.062), book: Arm = { hand: [0.03, 0.335, 0.215], palm: [-0.25, 0.75, -0.6], fingers: [-0.7, 0.35, 0.6], elbow: [1, -0.8, -0.2], grip: "soft" };
  return [
    { spine: [10, 0, 0], chest: [6, 0, 0], look: YOURS, lids: 0.32, ...limbs(side, book, hand([-0.245, 0.5, 0.2], -0.05, [-1, -0.8, -0.3])) },
    { spine: [7, -1, 0], chest: [4, -1, 0], look: YOURS, tilt: -2, lids: 0.28, ...limbs(side, book, hand([-0.235, 0.6, 0.255], 0.1, [-1, -0.9, -0.1])) },
    { spine: [5, -2, 0], chest: [2, -2, 0], look: YOURS, tilt: -4, lids: 0.24, ...limbs(side, book, hand([-0.205, 0.675, 0.295], 0.25, [-0.8, -1, 0])) },
  ];
})();

const PEOPLE: Person[] = [
  /* ── eating and drinking ── */
  {
    id: "eating", what: "eating from a bowl", body: { sex: 1, age: 34, tall: 1.71, from: [0.3, 0.35, 0.4], weight: 0.5 }, hair: "crop", tint: { wear: "plain" },
    pose: { pelvis: { at: [0, 0.075, 0], pitch: -10 }, spine: [18, 0, 0], chest: [6, 0, -4], look: ["handL", 0, 0, 0.06], neckShare: 0.5, ...limbs(crossed(), { hand: ["chest", 0.05, -0.1, 0.17], palm: [0.1, 1, 0], fingers: [-0.85, 0, 0.4], elbow: [0.35, -1, -0.1], grip: "cup" }, { hand: ["mouth!", -0.03, -0.06, 0.065], palm: [0.55, 0.4, -0.7], fingers: [0.55, 0.7, 0.0], elbow: [-0.55, -1, 0.35], grip: "pinch" }) },
    wear: shirt(0.82), things: (k) => { const o = add(k.hand.L.c, [0, 0.012, 0]); return [stand(T.bowl(0.068), o), stand(T.food(0.068), o)]; },
    light: { at: [0.27, 0.34, 0.34], kind: "lamp", size: 0.03, power: 1, thing: (p) => T.shade(p, 0.13) }, move: { hand: "R", from: "elbow", axis: [1, 0, 0.3], amp: 5, every: 3.4, head: 2 },
  },
  {
    id: "noodles", what: "noodles, on a low stool", body: { sex: 0, age: 46, tall: 1.57, from: [0, 1, 0.05], weight: 0.58 }, hair: "bob", tint: { hair: "dark", wear: "plain" }, feet: "slipper",
    pose: { pelvis: { at: [0, 0.235, 0], pitch: 8 }, spine: [22, 0, 0], chest: [8, 0, 0], look: ["handL", 0, 0, 0.05], neckShare: 0.5, ...limbs(seated(0.17, 0.1), { hand: ["chest!", 0.045, -0.1, 0.15], palm: [0, 1, 0.1], fingers: [-0.9, 0, 0.35], elbow: [0.8, -1, 0.2], grip: "cup" }, { hand: ["mouth!", -0.06, -0.035, 0.085], palm: [0.7, -0.5, -0.3], fingers: [0.6, 0.2, 0.3], elbow: [-1, -0.5, 0.1], grip: "write" }) },
    wear: shirt(0.8), 
    things: (k) => { const o = add(k.hand.L.c, [0, 0.014, 0]), h = k.hand.R, a = inHand(h, 0.02, 0.0, 0.02), m = add(o, [0, 0.05, 0]); return [stand(T.bowl(0.075), o), stand(T.food(0.075), o), T.stick(mad(a, norm(sub(a, m)), 0.07), m, 0.003, SLOT.metal), stand(ball(SLOT.metal, [0.019, 0.007, 0.024], 6, 9), m)]; },
    light: { at: [0.33, 0.52, 0.36], kind: "lantern", size: 0.06, power: 1.1, thing: (p) => T.paperLantern(p, 0.115) }, move: { hand: "R", from: "elbow", axis: [1, 0, 0], amp: 4, every: 2.6 },
  },
  {
    id: "tea", what: "tea, both hands round the cup", body: { sex: 0, age: 74, tall: 1.52, from: [0.05, 0.3, 0.7], weight: 0.6 }, hair: "bun", tint: { hair: "white", wear: "night" }, feet: "slipper", smile: 0.5,
    pose: { pelvis: { at: [0, 0.285, 0], pitch: -4 }, spine: [16, 0, 0], chest: [12, 0, 0], look: [0.06, 0.3, 0.62], tilt: 5, lids: 0.76, ...limbs(seated(0.215, 0.055), { hand: ["chest!", 0.024, -0.035, 0.165], palm: [-1, 0, 0.05], fingers: [-0.25, 0.35, 0.9], elbow: [0.7, -1, 0], grip: "cup" }, { hand: ["chest!", -0.026, -0.037, 0.165], palm: [1, 0, 0.05], fingers: [0.25, 0.35, 0.9], elbow: [-0.7, -1, 0], grip: "cup" }) },
    wear: (b) => [...robe(0.4, 1.85)(b), shawl(b)], 
    things: (k) => { const c = add(lerp3(k.hand.L.c, k.hand.R.c, 0.5), [0, -0.035, 0.018]); return [stand(T.cup(0.034, 0.075), c, 0.4)]; },
    light: { at: [0.27, 0.43, 0.36], kind: "candle", size: 0.012, power: 0.75, thing: (p) => T.candleAt(p) }, move: { hand: "both", from: "elbow", axis: [1, 0, 0], amp: 2.5, every: 7, head: 2 },
  },
  {
    id: "tea-glass", what: "a glass of tea after work", body: { sex: 1, age: 49, tall: 1.74, from: [0.1, 0.3, 0.6], weight: 0.66 }, hair: "bald", beard: "moustache", tint: { hair: "grey", wear: "work" }, feet: "shoe",
    pose: { pelvis: { at: [0, 0.26, 0], pitch: 6 }, spine: [16, -4, 4], chest: [6, 0, 6], look: [0.5, 0.45, 0.8], ...limbs(seated(0.24, 0.12), rest(["kneeL!", 0.01, 0.045, 0.02], [-0.2, -0.45, 1], [-0.1, -1, -0.3], [1, 0, -0.4]), { hand: ["kneeR!", 0.03, 0.13, -0.02], palm: [0.9, 0.1, 0.1], fingers: [0.3, 0.25, 0.8], elbow: [-1, -0.7, -0.1], grip: "hold" }) },
    wear: shirt(1.05), things: (k) => { return [stand(T.glassOfTea(), inHand(k.hand.R, 0.02, 0.035, 0.034))]; },
    light: { at: [-0.31, 0.44, 0.32], kind: "candle", size: 0.025, power: 1, thing: (p) => T.storm(p, 1.1) }, move: { hand: "R", from: "elbow", amp: 4, every: 6, head: 4 },
  },
  /* ── the last one you meet ── */
  {
    id: "hello", what: "one more page. Then somebody comes down out of the sky", worn: ["wrap"], body: { sex: 0, age: 41, tall: 1.62, from: [0.78, 0.17, 0.05], weight: 0.54 }, hair: "crop", hat: "wrap", tint: { hair: "dark", wear: "indigo" }, feet: "slipper", smile: 0.22,
    pose: { pelvis: { at: [0, 0.24, 0], pitch: 2 }, spine: [17, 0, 0], chest: [11, 0, 0], look: ["handL", -0.02, 0.03, 0.0], neckShare: 0.55, lids: 0.76, ...limbs(seated(0.2, 0.062), { hand: [0.03, 0.335, 0.215], palm: [-0.25, 0.75, -0.6], fingers: [-0.7, 0.35, 0.6], elbow: [1, -0.8, -0.2], grip: "soft" }, { hand: [-0.095, 0.352, 0.2], palm: [0.35, -0.9, 0.1], fingers: [0.35, -0.25, 0.9], elbow: [-1, -0.6, -0.2], grip: "soft" }) },
    later: HELLO, wear: kurta(0.15, 1.02),
    things: (k) => { const c = add(k.hand.L.c, [0, 0.035, 0.012]), e = k.at(["head", 0, 0, 0]), n = norm(sub(e, c)); return T.book(c, [-1, 0, 0], perp([0, 0.5, 0.8], n), 0.115, 0.17, 0.3, SLOT.wood); },
    light: { at: (k) => (k.hand.R.c[1] - k.floor < 0.62 ? add([-0.4, 0.62, 0.36], [0, k.floor, 0]) : mad(inHand(k.hand.R, 0, 0.035, 0.02), [0, 1, 0], -0.1725)), kind: "candle", size: 0.025, power: 1.25, thing: (p) => T.storm(p, 1.15) }, move: { head: 1.2 },
  },
  /* ── on the phone ── */
  {
    id: "phone-call", what: "on the phone, making the point with the other hand", body: { sex: 0, age: 27, tall: 1.63, from: [0.95, 0.03, 0.05], weight: 0.56 }, hair: "rows", tint: { wear: "plain" }, feet: "slipper", smile: 0.4,
    pose: { pelvis: { at: [0.02, 0.525, 0], roll: 5, yaw: -6 }, spine: [-3, -7, 6], chest: [2, 4, 6], look: [0.6, 0.85, 1.2], tilt: -9, lids: 0.35, ...limbs(easy("L"), { hand: ["head", 0.062, -0.035, -0.008], palm: [-0.95, 0.1, 0.15], fingers: [0.12, 0.8, -0.45], elbow: [0.5, -1, 0.5], grip: "phone" }, { hand: ["chest", -0.2, -0.05, 0.19], palm: [0.35, 0.85, 0.3], fingers: [-0.35, 0.1, 1], elbow: [-0.45, -1, -0.2], grip: "soft" }) },
    wear: blouseSkirt(0.55, 1.72), things: (k) => T.phone(k.hand.L, 0.01, 0.03, 0.016), light: { at: [0.36, 0.66, 0.27], kind: "lamp", size: 0.03, power: 1.1, thing: (p) => T.shade(p, 0.2) }, move: { hand: "R", from: "elbow", amp: 9, every: 2.2, head: 3 },
  },
  {
    id: "texting", what: "knees up, texting", body: { sex: 0, age: 17, tall: 1.6, from: [0.25, 0.5, 0.35] }, hair: "tail", tint: { wear: "school" }, feet: "sock", smile: 0.35,
    pose: { pelvis: { at: [0, 0.075, 0], pitch: -14 }, spine: [24, 0, 0], chest: [12, 0, 0], look: ["handR", 0, 0.02, 0.02], ...limbs(kneesUp(0.24, 0.05), { hand: ["kneeL!", -0.055, 0.02, -0.005], palm: [-0.7, -0.5, -0.4], fingers: [-0.75, -0.1, 0.5], elbow: [1, -0.6, 0.3], grip: "relaxed" }, { hand: ["chest!", -0.005, -0.03, 0.18], palm: [0.15, 0.45, -0.9], fingers: [0.1, 0.9, 0.35], elbow: [-0.8, -1, 0.3], grip: "phone" }) },
    wear: (b) => [trousers(b, { to: 1.9, ease: 0.06, flare: 0.02 }), top(b, { sleeve: 0.8, length: -0.015, ease: 0.03, sleeveEase: 0.08, off: 0.008 })], things: (k) => T.phone(k.hand.R, 0.0, 0.035, 0.018), light: { at: ["handR", 0, 0.035, 0.05], kind: "phone", size: 0.045, power: 0.75 }, move: { hand: "R", from: "wrist", amp: 1.2, every: 0.9, head: 1.6 },
  },
  {
    id: "phone-back", what: "flat on their back, phone over the face", body: { sex: 1, age: 22, tall: 1.76, from: [0.4, 0.15, 0.45], weight: 0.42 }, hair: "short", tint: { wear: "plain" }, feet: "sock",
    pose: { pelvis: { at: [0, 0.075, 0], pitch: -90 }, spine: [6, 0, 0], chest: [6, 0, 0], neck: [18, 0, 0], head: [12, 0, 0], lids: 0.5, L: { arm: { hand: ["head!", 0.03, 0.2, 0.035], palm: [-0.3, -0.75, -0.5], fingers: [-0.3, 0.5, -0.8], elbow: [1, 0.1, 0.4], grip: "phone" }, leg: { foot: [0.09, 0, 0.36], knee: [0.15, 1, 0], toes: [0.15, 0, 1] } }, R: { arm: { hand: ["head!", -0.03, 0.2, 0.035], palm: [0.3, -0.75, -0.5], fingers: [0.3, 0.5, -0.8], elbow: [-1, 0.1, 0.4], grip: "phone" }, leg: { thigh: [-0.32, 0.75, 0.62], shin: [0.9, -0.05, 0.42], sole: [0.45, -0.2, 0.8], toes: [0.5, 0.85, 0.1] } } },
    wear: (b) => [trousers(b, { ease: 0.14 }), top(b, { sleeve: 0.75, length: -0.015, ease: 0.03, sleeveEase: 0.07 })], things: (k) => { const c = lerp3(k.hand.L.c, k.hand.R.c, 0.5), f = k.at(["head", 0, 0, 0.03]), n = norm(sub(f, c)), y = perp([0, 0.2, -1], n), x = cross(y, n); return [place(box(SLOT.metal, 0.15, 0.072, 0.008, 0.003), c, cross(y, n), y), place(box(SLOT.glow, 0.138, 0.064, 0.001, 0.0004), mad(c, n, 0.005), x, y), stand(T.pillow(0.48, 0.1, 0.32, SLOT.pale, [0, 0.05, 0]), [0, k.floor + 0.03, k.at(["head!", 0, 0, 0])[2]])]; },
    light: { at: ["head!", 0, 0.185, 0.035], kind: "phone", size: 0.045, power: 0.75 }, move: { hand: "both", from: "wrist", amp: 1, every: 1.3, head: 1 },
  },
  {
    id: "laptop", what: "still working", body: { sex: 0, age: 36, tall: 1.67, from: [0.1, 0.1, 0.8] }, hair: "topbun", glasses: true, tint: { hair: "brown", wear: "plain" },
    pose: { pelvis: { at: [0, 0.075, 0], pitch: -8 }, spine: [16, 0, 0], chest: [10, 0, 0], look: [0, 0.2, 0.3], ...limbs(crossed(), { hand: [0.055, 0.155, 0.185], palm: [0, -1, 0.1], fingers: [-0.25, -0.2, 1], elbow: [1, -0.8, -0.1], grip: "soft" }, { hand: [-0.055, 0.155, 0.185], palm: [0, -1, 0.1], fingers: [0.25, -0.2, 1], elbow: [-1, -0.8, -0.1], grip: "soft" }) },
    wear: shirt(1.85, { ease: 0.07, sleeveEase: 0.14, length: 0.01 }), things: (k) => { const S = k.S, b: V3 = [0, 0.135 * S, 0.2 * S]; return [place(box(SLOT.metal, 0.32, 0.014, 0.22, 0.005), b), place(box(SLOT.metal, 0.32, 0.21, 0.007, 0.003), add(b, [0, 0.105, 0.135]), [1, 0, 0], [0, 1, 0.28]), place(box(SLOT.glow, 0.3, 0.19, 0.002, 0.0006), add(b, [0, 0.107, 0.13]), [-1, 0, 0], [0, 1, 0.28])]; },
    light: { at: [0, 0.2, 0.26], kind: "phone", size: 0.08, power: 1.1 }, move: { hand: "both", from: "wrist", axis: [1, 0, 0], amp: 3, every: 0.7, head: 1.5 },
  },
  {
    id: "wheelchair", what: "in the chair, reading something out", body: { sex: 1, age: 31, tall: 1.75, from: [0.7, 0.1, 0.25], muscle: 0.62 }, hair: "short", beard: "stubble", tint: { wear: "bright" }, feet: "shoe",
    pose: { pelvis: { at: [0, 0.315, 0], pitch: -4 }, spine: [6, -6, 0], chest: [8, -4, 0], look: ["handR", 0, 0, 0.03], ...limbs({ L: { foot: [0.055, 0.075, 0.255], knee: [0.1, 1, 1], toes: [0.1, 0, 1] }, R: { foot: [-0.055, 0.075, 0.255], knee: [-0.1, 1, 1], toes: [-0.1, 0, 1] } }, rest([0.15, 0.425, 0.05], [-0.1, -0.15, 1], [0, -1, 0], [0.6, -0.3, -1]), { hand: ["chest!", -0.05, -0.05, 0.19], palm: [0.25, 0.5, -0.85], fingers: [0.2, 0.85, 0.4], elbow: [-0.8, -1, 0], grip: "phone" }) },
    wear: shirt(0.8), boxes: (S) => [{ c: [0, 0.255 * S, 0], h: [0.21, 0.03, 0.22] }], things: (k) => { const l = T.wheelchair(0.272 * k.S, 0.44); for (const q of l) place(q, [0, 0, 0]); return [...T.phone(k.hand.R, 0, 0.035, 0.018), ...l]; },
    light: { at: ["handR", 0, 0.035, 0.05], kind: "phone", size: 0.045, power: 0.8 }, ground: 0, move: { hand: "R", from: "wrist", amp: 1.5, every: 1.7, head: 2.5 },
  },
  /* ── asleep ── */
  {
    id: "asleep", what: "asleep on their side", body: { sex: 0, age: 61, tall: 1.58, from: [0.1, 0.8, 0.3], weight: 0.6 }, hair: "bun", tint: { hair: "grey", wear: "night" }, feet: "tucked",
    pose: { pelvis: { at: [0, 0.105, 0], roll: -90 }, spine: [16, 2, 0], chest: [10, 3, 0], neck: [12, 6, 0], head: [8, 4, 0], lids: 1, L: { arm: { hand: ["chest!", -0.05, -0.02, 0.17], palm: [0, -1, 0.1], fingers: [-0.7, -0.1, 0.6], elbow: [0.5, 0.2, 1], grip: "relaxed" }, leg: { thigh: [0.5, -0.24, 0.85], shin: [0.72, -0.15, -0.7] } }, R: { arm: { hand: ["head!", 0.02, -0.055, 0.05], palm: [0, 1, 0], fingers: [-0.7, 0, -0.5], elbow: [0.3, 0, 1], grip: "flat" }, leg: { thigh: [0.8, 0, 0.55], shin: [0.9, 0, -0.42] } } },
    wear: (b) => [trousers(b, { ease: 0.16 }), top(b, { sleeve: 1.7, length: 0.02, ease: 0.08 })], over: (k) => [blanket(k, [0.21, 0, 0.09], 0.58, 0.68, 0.31)],
    things: (k) => { const h = k.at(["head", 0, 0, -0.05]); return [stand(T.pillow(0.36, 0.13, 0.52, SLOT.pale, [0, 0.03, 0]), [h[0] - 0.01, k.floor + 0.045, h[2]])]; },
    light: { at: [-0.5, 0.26, 0.28], kind: "lamp", size: 0.03, power: 0.7, thing: (p) => T.shade(p, 0.13, 0.85) }, move: { head: 0.3 },
  },
  {
    id: "asleep-child", what: "asleep, curled round a pillow", body: { sex: 1, age: 6, tall: 1.13, from: [0.5, 0.4, 0.2] }, hair: "buzz", tint: { wear: "night" }, feet: "tucked",
    pose: { pelvis: { at: [0, 0.1, 0], roll: 90 }, spine: [28, 0, 0], chest: [16, 0, 0], neck: [14, -4, 0], head: [10, -4, 0], lids: 1, R: { arm: { hand: ["chest!", 0.02, 0.0, 0.2], palm: [0, -1, 0], fingers: [0.5, -0.1, 0.9], elbow: [-0.6, 0.3, 1], grip: "relaxed" }, leg: { thigh: [-0.25, -0.12, 1], shin: [-0.7, -0.1, -0.75] } }, L: { arm: { hand: ["head!", -0.05, -0.055, 0.12], palm: [0, 1, 0], fingers: [0.8, 0, 0.3], elbow: [-0.2, 0, 1], grip: "relaxed" }, leg: { thigh: [-0.45, 0, 0.9], shin: [-0.75, 0, -0.65] } } },
    wear: (b) => [trousers(b, { ease: 0.16 }), top(b, { sleeve: 1.75, length: 0.04, ease: 0.1 })], over: (k) => [blanket(k, [-0.23, 0, 0.12], 0.62, 0.6, 0.3)],
    things: (k) => { const h = k.at(["head", 0, 0, -0.04]); return [stand(T.pillow(0.34, 0.11, 0.46, SLOT.pale, [0, 0.03, 0]), [h[0] + 0.02, k.floor + 0.035, h[2]])]; },
    light: { at: [0.52, 0.3, 0.42], kind: "lantern", size: 0.05, power: 0.7, thing: (p) => T.paperLantern(p, 0.085) }, move: { head: 0.3 },
  },
  /* ── with a small one ── */
  {
    id: "baby", what: "walking a baby to sleep", souls: 2, body: { sex: 0, age: 29, tall: 1.6, from: [0.25, 0.35, 0.4] }, hair: "braid", tint: { hair: "dark", wear: "plain" }, smile: 0.4,
    pose: { pelvis: { at: [0.02, 0.525, 0], roll: 4 }, spine: [-5, -5, 0], chest: [-2, 2, 0], look: ["chest!", 0.12, 0.0, 0.13], tilt: 6, lids: 0.75, ...limbs(easy("L"), { hand: ["chest!", -0.045, -0.115, 0.15], palm: [-0.1, 0.45, -0.9], fingers: [-1, 0.05, 0.05], elbow: [0.9, -1, 0.3], grip: "cup" }, { hand: ["chest!", 0.03, -0.045, 0.165], palm: [0.1, 0.1, -1], fingers: [0.9, 0.35, 0], elbow: [-1, -0.8, 0.3], grip: "soft" }) },
    wear: (b) => [skirt(b, { to: 1.62, flare: 0.18, pleats: 13, from: 0.95 }), top(b, { sleeve: 0.62, length: 0.075, ease: 0.03, sleeveEase: 0.08, off: 0.012 })], also: [], things: (k) => swaddled(k, ["chest!", 0.025, -0.035, 0.108], [0.88, 0.46, 0.05], [-0.1, 0.35, 1]),
    light: { at: [0.36, 0.74, 0.3], kind: "lantern", size: 0.06, power: 1, thing: (p) => T.paperLantern(p, 0.12) }, move: { hand: "both", from: "elbow", axis: [0, 1, 0], amp: 1.6, every: 3.4, head: 1.5, sway: 1.6 },
  },
  {
    id: "father", what: "a baby asleep on his shoulder", souls: 2, body: { sex: 1, age: 33, tall: 1.78, from: [0.3, 0.3, 0.4], weight: 0.6 }, hair: "short", beard: "stubble", tint: { hair: "brown", wear: "plain" },
    pose: { pelvis: { at: [0, 0.27, 0], pitch: -12 }, spine: [4, 0, 0], chest: [0, 4, 0], look: [-0.35, 0.36, 0.8], tilt: 6, lids: 0.7, ...limbs(seated(0.255, 0.09), { hand: ["chest!", 0.035, -0.005, 0.165], palm: [-0.15, 0, -1], fingers: [-0.55, 0.85, 0], elbow: [1, -0.9, 0.2], grip: "soft" }, { hand: ["chest!", 0.045, -0.125, 0.135], palm: [0.2, 0.7, -0.7], fingers: [1, 0.05, 0.15], elbow: [-0.9, -1, 0.2], grip: "cup" }) },
    wear: shirt(0.85), things: (k) => { return swaddled(k, ["chest!", 0.058, -0.035, 0.1], [0.12, 1, -0.12], [0.1, 0.1, -1], SLOT.over); },
    light: { at: [-0.34, 0.5, 0.3], kind: "lamp", size: 0.03, power: 1, thing: (p) => T.shade(p, 0.85) }, move: { hand: "L", from: "wrist", axis: [1, 0, 0], amp: 5, every: 1.4, head: 1.5 },
  },
  {
    id: "shoulders", what: "home, the long way, on somebody's shoulders", souls: 2, body: { sex: 1, age: 38, tall: 1.77, from: [0.4, 0.3, 0.3], muscle: 0.6 }, hair: "buzz", tint: { wear: "bright" }, feet: "shoe", smile: 0.5,
    pose: { pelvis: { at: [0, 0.52, 0], yaw: 6 }, spine: [3, 0, -6], chest: [4, 0, -4], neck: [10, 0, 0], head: [-4, 0, 6], lids: 0.4, ...limbs({ L: { foot: [0.045, 0, 0.13], toes: [0.1, 0.12, 1], sole: [0, -1, 0.12] }, R: { foot: [-0.045, 0.02, -0.13], toes: [-0.1, -0.42, 1], sole: [0, -1, -0.42], knee: [-0.1, 0, 1], toeBend: 22 } }, { hand: ["chest", 0.075, -0.015, 0.105], palm: [-0.2, -0.1, -1], fingers: [-0.9, 0.35, 0.1], elbow: [1, -0.8, 0], grip: "hold" }, { hand: ["chest", -0.075, -0.015, 0.105], palm: [0.2, -0.1, -1], fingers: [0.9, 0.35, 0.1], elbow: [-1, -0.8, 0], grip: "hold" }) },
    wear: shirt(0.7), also: [{
      id: "rider", what: "", body: { sex: 0, age: 4, tall: 1.01, from: [0.4, 0.3, 0.3] }, hair: "pigtails", feet: "sock", smile: 0.7, sink: 0, legs: "dangle",
      pose: { pelvis: { at: [0, 1.535, -0.062], pitch: 8 }, spine: [12, 0, 0], chest: [4, 0, 0], look: [0.5, 1.75, 1.6], lids: 0.2, ...limbs({ L: { thigh: [0.5, 0.0, 0.85], shin: [-0.18, -1, 0.12], toes: [0.1, -0.35, 1] }, R: { thigh: [-0.5, 0.0, 0.85], shin: [0.18, -1, 0.12], toes: [-0.1, -0.35, 1] } }, { hand: [0.075, 1.665, 0.125], palm: [-0.7, -0.7, 0], fingers: [-0.4, -0.2, 0.9], elbow: [1, -0.3, 0], grip: "soft" }, { hand: [-0.075, 1.665, 0.125], palm: [0.7, -0.7, 0], fingers: [0.4, -0.2, 0.9], elbow: [-1, -0.3, 0], grip: "soft" }) },
      wear: (b) => [trousers(b, { ease: 0.12, slot: SLOT.over }), top(b, { sleeve: 0.7, length: 0.05, ease: 0.08, slot: SLOT.over })], light: { at: [0, 1, 1], kind: "lamp" },
    }],
    light: { at: [0.32, 0.78, 0.42], kind: "lantern", size: 0.06, power: 1.3, thing: (p) => T.paperLantern(p, 0.12) }, move: { head: 2, sway: 1 },
  },
  {
    id: "toddler", what: "one more block on top", body: { sex: 0, age: 2.2, tall: 0.86, from: [0.3, 0.5, 0.3] }, hair: "wisps", tint: { wear: "bright", hair: "dark" }, smile: 0.6,
    pose: { pelvis: { at: [0, 0.085, 0], pitch: 4 }, spine: [16, 0, 0], chest: [6, 0, 0], look: [0.03, 0.2, 0.42], lids: 0.15, ...limbs({ L: { thigh: [0.62, 0.02, 0.8], shin: [0.1, -0.12, 1], toes: [0.3, 1, 0.3], sole: [0, -0.1, 1] }, R: { thigh: [-0.62, 0.02, 0.8], shin: [-0.1, -0.12, 1], toes: [-0.3, 1, 0.3], sole: [0, -0.1, 1] } }, rest(["kneeL!", -0.05, 0.07, -0.02], [0.2, -0.4, 1], [0, -1, 0], [1, -0.4, 0]), { hand: [-0.01, 0.31, 0.33], palm: [0.2, -1, 0.2], fingers: [0.2, -0.15, 1], elbow: [-1, -0.5, 0], grip: "hold" }) },
    wear: (b) => [trousers(b, { ease: 0.2, to: 1.85, off: 0.006 }), top(b, { sleeve: 1.6, length: 0.015, ease: 0.05, sleeveEase: 0.12 })],
    things: (k) => { const f = k.floor, w = 0.05, at: V3 = [k.hand.R.c[0] + 0.004, f, k.hand.R.c[2] + 0.02], n = 4, h = k.hand.R.c[1] - f; void h; return [...Array.from({ length: n }, (_, i) => place(box([SLOT.prop, SLOT.wood, SLOT.pale, SLOT.prop][i], w, w, w, 0.004), add(at, [0.004 * (i % 2), w * (i + 0.5), 0]), [Math.cos(i * 0.5), 0, Math.sin(i * 0.5)])), place(box(SLOT.wood, w, w, w, 0.004), add(at, [0.11, w / 2, -0.03]), [0.8, 0, 0.6])]; },
    light: { at: [0.5, 0.4, 0.42], kind: "lamp", size: 0.03, power: 0.7, thing: (p) => T.shade(p, 0.12, 0.9) }, move: { hand: "R", from: "elbow", amp: 4, every: 2.4, head: 4 },
  },
  /* ── the washing up, the supper ── */
  {
    id: "washing-up", what: "washing up", body: { sex: 1, age: 41, tall: 1.72, from: [0.2, 0.6, 0.3] }, hair: "short", tint: { wear: "plain" },
    pose: { pelvis: { at: [0, 0.15, -0.06], pitch: 16 }, spine: [26, 0, 0], chest: [8, 0, 0], look: [0.0, 0.08, 0.3], neckShare: 0.5, ...limbs(squat(0.07, 0.12), { hand: [0.055, 0.115, 0.29], palm: [-0.85, -0.1, -0.4], fingers: [-0.45, -0.35, 0.9], elbow: [1, -0.2, 0.2], grip: "hold" }, { hand: [-0.03, 0.135, 0.27], palm: [0.7, -0.3, 0.5], fingers: [0.6, -0.4, 0.6], elbow: [-1, -0.1, 0.2], grip: "soft" }) },
    wear: (b) => [trousers(b, { to: 1.55, ease: 0.18 }), top(b, { sleeve: 0.9, length: -0.015, ease: 0.02, sleeveEase: 0.08 })],
    things: (k) => { const c = floorAt(k, 0.01, 0.31), S = k.S; return [stand(T.basin(0.21, 0.115), c), stand(T.suds(0.17, 0.082), c), place(T.plate(0.115), add([0.012 * S, 0.128 * S, 0.29 * S], [0, 0, 0]), [0.45, 0.5, -0.6], [0.85, 0.1, 0.45]), ...[0, 1, 2, 3].map((i) => stand(T.plate(0.115 - i * 0.004), add(c, [0.35, 0.012 * i, -0.04]))), stand(T.cup(0.036, 0.08), add(c, [0.36, 0.048, -0.05]), 1)]; },
    light: { at: [-0.2, 0.62, 0.36], kind: "bulb", size: 0.03, power: 1.1, thing: (p) => T.bulb(p) }, move: { hand: "R", from: "elbow", axis: [0, 0, 1], amp: 5, every: 1.3, head: 1.5 },
  },
  {
    id: "cooking", what: "cooking, tasting it with her nose", body: { sex: 0, age: 52, tall: 1.59, from: [0.35, 0.3, 0.35], weight: 0.68 }, hair: "bun", tint: { hair: "dark", wear: "plain" },
    pose: { pelvis: { at: [0, 0.13, -0.05], pitch: 10 }, spine: [22, 0, 6], chest: [6, 0, 4], look: [0.0, 0.17, 0.36], neckShare: 0.5, ...limbs(squat(0.05, 0.13), rest(["kneeL!", -0.01, 0.045, 0.02], [-0.35, -0.55, 0.9], [-0.1, -1, -0.3], [0.7, -0.6, -0.5]), { hand: [-0.055, 0.29, 0.25], palm: [0.75, -0.35, 0.2], fingers: [0.55, -0.25, 0.7], elbow: [-1, -0.2, 0], grip: "write" }) },
    wear: (b) => [trousers(b, { ease: 0.18, to: 1.8 }), top(b, { sleeve: 0.8, length: 0.09, ease: 0.04, sleeveEase: 0.08, off: 0.009 })],
    things: (k) => { const c = floorAt(k, 0, 0.37), h = inHand(k.hand.R, 0.01, 0.0, 0.02), w = add(c, [0.02, 0.135, 0.0]); return [...T.stove(0.125, 0.1).map((q) => stand(q, c)), stand(T.wok(0.17), add(c, [0, 0.112, 0])), stand(lathe(SLOT.wood, [[0.125, 0.05], [0.09, 0.056], [0, 0.06]], 16), add(c, [0, 0.108, 0])), T.ladle(mad(h, norm(sub(h, w)), 0.09), w)]; },
    light: { at: [0, 0.12, 0.37], kind: "flame", size: 0.07, power: 1.3 }, move: { hand: "R", from: "elbow", axis: [0, 1, 0], amp: 7, every: 2.0, head: 1.6 },
  },
  {
    id: "brushing", what: "brushing teeth", body: { sex: 1, age: 9, tall: 1.33, from: [0.1, 0.75, 0.25] }, hair: "short", tint: { wear: "night" },
    pose: { pelvis: { at: [0.02, 0.51, 0], roll: 5 }, spine: [-2, -6, 0], chest: [4, 2, 0], look: [-0.1, 0.72, 1], tilt: 4, lids: 0.7, ...limbs(easy("L", 0.055), { hand: ["chest!", 0.09, -0.12, 0.1], palm: [-0.9, 0.05, 0.1], fingers: [-0.3, 0.1, 0.9], elbow: [0.8, -0.8, -0.6], grip: "hold" }, { hand: ["mouth!", -0.075, -0.012, 0.045], palm: [0.4, -0.1, -0.9], fingers: [0.85, 0.35, 0.3], elbow: [-1, -0.25, 0.3], grip: "fist" }) },
    wear: (b) => [trousers(b, { ease: 0.2, flare: 0.05 }), top(b, { sleeve: 1.78, length: 0.06, ease: 0.12, sleeveEase: 0.24 })],
    things: (k) => { const m = k.at(["mouth", -0.004, 0, 0.0]), h = inHand(k.hand.R, 0.0, 0.0, 0.02); return [T.stick(mad(h, norm(sub(h, m)), 0.05), m, 0.004, SLOT.prop), stand(lathe(SLOT.pale, [[0, 0], [0.026, 0], [0.031, 0.08], [0.028, 0.08], [0.024, 0.01], [0, 0.01]], 12), inHand(k.hand.L, 0, -0.02, 0.03))]; },
    light: { at: [0.28, 0.98, 0.4], kind: "bulb", size: 0.03, power: 0.8, thing: (p) => T.bulb(p) }, move: { hand: "R", from: "elbow", axis: [0, 1, 0], amp: 4, every: 0.42, head: 2, sway: 1 },
  },
  /* ── school, books, prayers ── */
  {
    id: "homework", what: "homework, on her stomach", body: { sex: 0, age: 9, tall: 1.32, from: [0.4, 0.4, 0.3] }, hair: "pigtails", tint: { wear: "school" }, feet: "sock", slid: true,
    pose: { pelvis: { at: [0, 0.085, 0], pitch: 90 }, spine: [-22, 0, 0], chest: [-26, 0, 0], look: [-0.02, 0.0, 0.62], neckShare: 0.6, lids: 0.7, L: { arm: { hand: ["mouth!", 0.05, -0.028, 0.0], palm: [-0.7, 0.5, -0.4], fingers: [-0.2, 0.9, -0.35], elbow: [0.6, -1, 0.5], grip: "fist" }, leg: { thigh: [0.1, -0.02, -1], shin: [0.06, 0.92, -0.35], toes: [0, 0.5, -0.9], sole: [0, 0.75, 0.6] } }, R: { arm: { hand: [-0.055, 0.02, 0.57], palm: [0.5, -0.85, 0], fingers: [0.45, -0.25, 0.85], elbow: [-1, 0, -0.3], grip: "write" }, leg: { thigh: [-0.1, -0.02, -1], shin: [0.16, 0.7, -0.7], toes: [0.1, 0.1, -1], sole: [0, 1, 0.2] } } },
    wear: (b) => [trousers(b, { ease: 0.1 }), top(b, { sleeve: 0.8, length: -0.012, ease: 0.03, sleeveEase: 0.07 })],
    things: (k) => { const S = k.S, c = floorAt(k, 0.02, 0.63), h = inHand(k.hand.R, 0.025, 0.055, 0.014), l = floorAt(k, 0.3, 0.5); return [...T.book(add(c, [0, 0.004, 0]), [-1, 0, -0.1], [0.1, 0, 1], 0.15, 0.21, 0.02, SLOT.prop), T.stick(add(c, [-0.03, 0.02, -0.02]), add(h, [-0.02, 0.07, -0.03]), 0.0035, SLOT.prop), stand(box(SLOT.over, 0.15, 0.03, 0.2, 0.004), add(l, [0.02 * S, 0.016, 0]), 0.4)]; },
    light: { at: [0.34, 0.26, 0.66], kind: "lamp", size: 0.03, power: 0.8, thing: (p) => T.shade(p, 0.17) }, move: { hand: "R", from: "wrist", axis: [0, 1, 0], amp: 3, every: 0.8, head: 2.5 },
  },
  {
    id: "reading", what: "one more chapter", body: { sex: 0, age: 33, tall: 1.68, from: [0.95, 0, 0.05], weight: 0.54 }, hair: "afro", tint: { wear: "plain" },
    pose: { pelvis: { at: [0, 0.075, 0], pitch: -6, roll: 4 }, spine: [10, 8, 8], chest: [10, 4, 6], look: ["handL", -0.03, 0.02, 0.0], lids: 0.75, ...limbs(aside, { hand: [0.035, 0.205, 0.2], palm: [-0.3, 0.5, -0.85], fingers: [-0.65, 0.6, 0.5], elbow: [1, -1, 0], grip: "soft" }, { hand: [-0.1, 0.205, 0.2], palm: [0.3, 0.5, -0.85], fingers: [0.65, 0.6, 0.5], elbow: [-1, -1, 0], grip: "soft" }) },
    wear: (b) => [skirt(b, { to: 1.7, flare: 0.2, pleats: 12, from: 0.95 }), top(b, { sleeve: 0.75, length: 0, ease: 0.02, sleeveEase: 0.06, off: 0.011 })],
    things: (k) => { const c = add(lerp3(k.hand.L.c, k.hand.R.c, 0.5), [0, 0.035, 0.012]), e = k.at(["head", 0, 0, 0]), n = norm(sub(e, c)); return T.book(c, [-1, 0, 0], perp([0, 1, 0.3], n), 0.115, 0.175, 0.42, SLOT.over); },
    light: { at: [-0.33, 0.52, 0.2], kind: "lamp", size: 0.03, power: 1, thing: (p) => T.shade(p, 0.62) }, move: { hand: "R", from: "wrist", amp: 1.5, every: 5, head: 2 },
  },
  {
    id: "newspaper", what: "the paper, all of it", worn: ["tunic"], body: { sex: 1, age: 77, tall: 1.68, from: [0.1, 0.35, 0.55], weight: 0.48, muscle: 0.4 }, hair: "bald", glasses: true, beard: "moustache", tint: { hair: "white", wear: "kurta" }, feet: "slipper",
    pose: { pelvis: { at: [0, 0.31, 0], pitch: -10 }, spine: [16, 0, 0], chest: [14, 0, 0], look: [0, 0.46, 0.4], neckShare: 0.5, ...limbs({ L: { thigh: [0.12, 0.06, 1], shin: [-0.32, -0.92, 0.35], toes: [-0.2, -0.45, 1], sole: [0, -1, -0.45] }, R: { foot: [-0.05, 0, 0.25], knee: [-0.05, 1, 1], toes: [-0.1, 0, 1] } }, { hand: [0.14, 0.5, 0.26], palm: [-0.8, 0.1, -0.5], fingers: [-0.3, 0.6, 0.7], elbow: [0.8, -1, -0.1], grip: "write" }, { hand: [-0.14, 0.5, 0.26], palm: [0.8, 0.1, -0.5], fingers: [0.3, 0.6, 0.7], elbow: [-0.8, -1, -0.1], grip: "write" }) },
    wear: kurta(0.17),
    things: (k) => { const m = lerp3(k.hand.L.c, k.hand.R.c, 0.5); return [T.paper(add(m, [0, 0.03, 0.03]), [1, 0, 0], [0, 1, 0.35], 0.25, 0.36, 0.3)]; },
    light: { at: [0.36, 0.66, 0.16], kind: "lamp", size: 0.03, power: 1.2, thing: (p) => T.shade(p, 0.95, 1.1) }, move: { hand: "both", from: "wrist", amp: 1, every: 6, head: 2.5 },
  },
  {
    id: "praying", what: "hands open", worn: ["scarf", "sujud"], body: { sex: 0, age: 39, tall: 1.62, from: [0.2, 0.5, 0.4] }, hair: "none", tint: { wear: "plain" },
    pose: { pelvis: { at: [0, 0.165, -0.02], pitch: 4 }, spine: [6, 0, 0], chest: [6, 0, 0], look: ["handL", 0.0, 0.03, 0.02], neckShare: 0.5, lids: 0.85, ...limbs(heels(0.16), { hand: ["chest!", 0.055, 0.015, 0.165], palm: [-0.15, 0.75, -0.6], fingers: [-0.12, 0.6, 0.8], elbow: [0.5, -1, 0], grip: "soft" }, { hand: ["chest!", -0.055, 0.015, 0.165], palm: [0.15, 0.75, -0.6], fingers: [0.12, 0.6, 0.8], elbow: [-0.5, -1, 0], grip: "soft" }) },
    wear: (b) => [...robe(0.42, 1.88)(b), headscarf(b, { long: 0.13, bun: 0.016 })], light: { at: [0.2, 0.3, 0.42], kind: "candle", size: 0.012, power: 0.8, thing: (p) => T.candleAt(p) }, move: { hand: "both", from: "elbow", amp: 1, every: 6, head: 1.5 },
  },
  {
    id: "lamp-prayer", what: "lighting the evening lamp", worn: ["sari", "diya"], body: { sex: 0, age: 71, tall: 1.5, from: [0.35, 0.35, 0.3], weight: 0.55 }, hair: "bun", tint: { hair: "white", wear: "sari" },
    pose: { pelvis: { at: [0, 0.075, 0], pitch: -6 }, spine: [20, 0, 0], chest: [14, 0, 0], look: [0, 0.12, 0.5], neckShare: 0.5, lids: 0.9, ...limbs(crossed(), { hand: ["chest!", 0.011, -0.035, 0.15], palm: [-1, 0, 0], fingers: [-0.05, 0.9, 0.42], elbow: [0.9, -0.7, 0], grip: "flat" }, { hand: ["chest!", -0.011, -0.035, 0.15], palm: [1, 0, 0], fingers: [0.05, 0.9, 0.42], elbow: [-0.9, -0.7, 0], grip: "flat" }) },
    wear: sari(0.7, false, 1.7), things: (k) => { const c = floorAt(k, 0.0, 0.42); return [stand(lathe(SLOT.metal, [[0, 0], [0.05, 0], [0.052, 0.008], [0.014, 0.02], [0.012, 0.05], [0.046, 0.068], [0.05, 0.078], [0.042, 0.078], [0, 0.068]], 16), c), ...[0, 1, 2, 3, 4].map((i) => stand(ball(SLOT.prop, [0.014, 0.01, 0.014], 4, 7), add(c, [Math.sin(i * 1.3 - 2.6) * 0.1, 0.008, Math.cos(i * 1.3 - 2.6) * 0.1])))]; },
    light: { at: [0, 0.085, 0.402], kind: "candle", size: 0.015, power: 0.9, thing: (p) => [stand(lathe(SLOT.glow, [[0, -0.024], [0.009, -0.016], [0.007, 0.002], [0, 0.027]], 7), p)] }, move: { head: 1.2 },
  },
  {
    id: "prostrate", what: "forehead to the floor", worn: ["tunic", "cap", "sujud"], body: { sex: 1, age: 46, tall: 1.73, from: [0.45, 0.25, 0.35] }, hair: "crop", hat: "kufi", beard: "full", tint: { wear: "kurta", hair: "dark" },
    pose: { pelvis: { at: [0, 0.265, -0.14], pitch: 100 }, spine: [20, 0, 0], chest: [8, 0, 0], neck: [-8, 0, 0], head: [6, 0, 0], lids: 1, ...limbs({ L: { thigh: [0.12, -0.96, 0.3], shin: [-0.03, 0.0, -1], toes: [0, -0.2, -1], sole: [0, 1, -0.2] }, R: { thigh: [-0.12, -0.96, 0.3], shin: [0.03, 0.0, -1], toes: [0, -0.2, -1], sole: [0, 1, -0.2] } }, { hand: [0.12, 0.028, 0.2], palm: [0, -1, 0], fingers: [-0.12, 0, 1], elbow: [1, 0.6, -0.4], grip: "flat" }, { hand: [-0.12, 0.028, 0.2], palm: [0, -1, 0], fingers: [0.12, 0, 1], elbow: [-1, 0.6, -0.4], grip: "flat" }) },
    wear: kurta(0.2), light: { at: [0.36, 0.16, 0.3], kind: "candle", size: 0.025, power: 0.9, thing: (p) => T.storm(p, 1.1) }, move: { head: 0 },
  },
  /* ── two of them ── */
  {
    id: "talking-a", what: "no, listen", body: { sex: 0, age: 25, tall: 1.65, from: [0.3, 0.4, 0.4] }, hair: "tail", tint: { wear: "bright" }, smile: 0.6,
    pose: { pelvis: { at: [0, 0.075, 0], pitch: -2 }, spine: [10, -4, 0], chest: [6, -4, 4], look: [0.03, 0.44, 1], tilt: -5, lids: 0.25, ...limbs(crossed(), rest(["ankleR!", 0.03, 0.045, 0.02], [-0.9, -0.2, 0.3], [0, -1, 0.1], [1, -0.4, 0.2]), { hand: ["chest!", -0.115, 0.005, 0.21], palm: [0.45, 0.75, -0.25], fingers: [0.1, 0.35, 1], elbow: [-0.8, -1, 0], grip: "soft" }) },
    wear: (b) => [trousers(b, { ease: 0.13 }), top(b, { sleeve: 0.85, length: 0.0, ease: 0.04, sleeveEase: 0.08, off: 0.009 })], light: { at: [0.3, 0.13, 0.36], kind: "candle", size: 0.012, power: 1, thing: (p) => T.candleAt(p, 0.09) }, move: { hand: "R", from: "elbow", amp: 9, every: 1.7, head: 4 },
  },
  {
    id: "talking-b", what: "I am listening", group: { with: "talking-a", at: [0.05, 0, 1.12], yaw: 186 }, body: { sex: 1, age: 28, tall: 1.79, from: [0.3, 0.3, 0.4], weight: 0.45 }, hair: "crop", tint: { hair: "any", wear: "plain" }, smile: 0.4,
    pose: { pelvis: { at: [0, 0.075, -0.02], pitch: -26 }, spine: [8, 6, -4], chest: [8, 0, 0], look: [0.0, 0.42, 1], tilt: 8, lids: 0.35, ...limbs({ L: { foot: [0.05, 0, 0.33], knee: [0.25, 1, 0], toes: [0.1, 0, 1] }, R: { thigh: [-0.55, -0.02, 0.85], shin: [0.86, -0.1, 0.45], sole: [-0.5, -0.6, -0.2], toes: [0.6, -0.1, 0.8] } }, { hand: ["kneeL!", 0.0, 0.03, 0.035], palm: [-0.1, -0.7, -0.6], fingers: [-0.7, -0.6, 0.4], elbow: [1, -0.4, 0], grip: "relaxed" }, { hand: [-0.17, 0.022, -0.19], palm: [0, -1, 0], fingers: [-0.7, 0, -0.7], elbow: [-0.6, 0, -1], grip: "flat" }) },
    wear: shirt(0.8), light: { at: [-0.24, 0.3, 0.34], kind: "lantern", size: 0.05, power: 0.9, thing: (p) => T.paperLantern(p, 0.1) }, move: { head: 3.5 },
  },
  {
    id: "combing", what: "getting the knots out", worn: ["wrap"], body: { sex: 0, age: 37, tall: 1.63, from: [0.55, 0.25, 0.25], weight: 0.6 }, hair: "none", hat: "wrap", tint: { wear: "plain" }, ground: 0,
    pose: { pelvis: { at: [0, 0.215, 0], pitch: 10 }, spine: [12, 0, 0], chest: [6, 0, 0], look: [0.02, 0.35, 0.37], neckShare: 0.5, ...limbs(crossed(), { hand: [0.055, 0.39, 0.245], palm: [-0.8, -0.2, 0.35], fingers: [-0.4, 0.15, 0.9], elbow: [1, -0.5, -0.2], grip: "soft" }, { hand: [-0.06, 0.42, 0.225], palm: [0.65, -0.35, 0.5], fingers: [0.55, -0.1, 0.8], elbow: [-1, -0.2, 0], grip: "write" }) },
    wear: (b) => [trousers(b, { ease: 0.2, flare: 0.05 }), top(b, { sleeve: 0.65, length: 0.12, ease: 0.05, sleeveEase: 0.08, off: 0.009 })], 
    things: (k) => { const h = inHand(k.hand.R, 0.02, 0.05, 0.02); return [T.comb(add(h, [0.01, -0.01, 0.015]), [0.35, 0.1, -0.9], [0.4, -0.75, 0.3])]; },
    light: { at: [0.36, 0.5, 0.34], kind: "lamp", size: 0.03, power: 1, thing: (p) => T.shade(p, 0.16) }, move: { hand: "R", from: "elbow", axis: [1, 0, 0], amp: 8, every: 2.6, head: 1.5 },
  },
  {
    id: "combed", what: "ow", group: { with: "combing", at: [0, 0, 0.5], yaw: 0 }, body: { sex: 0, age: 7, tall: 1.2, from: [0.55, 0.25, 0.25] }, hair: "curls", tint: { hair: "dark", wear: "bright" },
    pose: { pelvis: { at: [0, 0.08, 0], pitch: -4 }, spine: [8, 0, 0], chest: [4, 0, 0], neck: [-6, 5, 0], head: [-8, 8, -4], lids: 0.95, ...limbs(crossed(), rest(["kneeL!", -0.03, 0.05, 0], [-0.2, -0.3, 1], [0, -1, 0], [1, -0.4, -0.2], "fist"), rest(["kneeR!", 0.03, 0.05, 0], [0.2, -0.3, 1], [0, -1, 0], [-1, -0.4, -0.2], "soft")) },
    wear: shirt(0.6), light: { at: [-0.42, 0.42, 0.38], kind: "candle", size: 0.025, power: 0.8, thing: (p) => T.storm(p, 1) }, move: { head: 3 },
  },
  {
    id: "cards-a", what: "cards, winning", body: { sex: 1, age: 64, tall: 1.69, from: [0.1, 0.85, 0.1], weight: 0.62 }, hair: "crop", tint: { hair: "grey", wear: "plain" }, smile: 0.7,
    pose: { pelvis: { at: [0, 0.075, 0], pitch: 0 }, spine: [18, 0, 0], chest: [8, 0, 6], look: ["handL", 0.01, 0.06, 0.03], ...limbs(crossed(), { hand: ["chest!", 0.045, -0.06, 0.18], palm: [-0.2, 0.25, -0.95], fingers: [-0.35, 0.9, 0.25], elbow: [0.9, -1, 0], grip: "hold" }, { hand: [-0.07, 0.17, 0.32], palm: [0.15, -1, -0.1], fingers: [0.2, -0.3, 1], elbow: [-1, -0.2, 0], grip: "pinch" }) },
    wear: shirt(0.72), things: (k) => [T.cards(k.hand.L, 6), place(box(SLOT.pale, 0.058, 0.0014, 0.088, 0.0004), inHand(k.hand.R, 0.03, 0.075, 0.02), [1, 0, 0.3]), ...[0, 1, 2, 3].map((i) => place(box(SLOT.pale, 0.058, 0.0014, 0.088, 0.0004), add(floorAt(k, -0.02, 0.44), [Math.sin(i * 2.1) * 0.06, 0.002 + i * 0.0016, Math.cos(i * 2.1) * 0.05]), [Math.cos(i * 1.3), 0, Math.sin(i * 1.3)]))],
    light: { at: [0.3, 0.1, 0.4], kind: "candle", size: 0.025, power: 1.1, thing: (p) => T.storm(p, 1.1) }, move: { hand: "R", from: "elbow", amp: 6, every: 3.2, head: 2.5 },
  },
  {
    id: "cards-b", what: "cards, losing", worn: ["gele"], group: { with: "cards-a", at: [0.0, 0, 1.5], yaw: 180 }, body: { sex: 0, age: 58, tall: 1.6, from: [0.75, 0.15, 0.15], weight: 0.66 }, hair: "none", hat: "gele", tint: { wear: "work" },
    pose: { pelvis: { at: [0, 0.075, 0], pitch: -4, roll: -3 }, spine: [16, -6, 0], chest: [8, -4, 0], look: ["handR", -0.01, 0.06, 0.03], tilt: -8, ...limbs(crossed(), { hand: ["mouth!", 0.045, -0.05, 0.0], palm: [-0.7, 0.3, -0.6], fingers: [-0.45, 0.8, -0.1], elbow: [0.5, -1, 0.7], grip: "relaxed" }, { hand: ["chest!", -0.05, -0.085, 0.18], palm: [0.2, 0.25, -0.95], fingers: [0.35, 0.9, 0.25], elbow: [-0.9, -1, 0], grip: "hold" }) },
    wear: (b) => [trousers(b, { ease: 0.2, flare: 0.05 }), top(b, { sleeve: 0.9, length: 0.1, ease: 0.04, sleeveEase: 0.18, off: 0.012 })], things: (k) => [T.cards(k.hand.R, 7)], light: { at: [0.0, 0.72, 0.47], kind: "lamp", size: 0.03, power: 1.2, thing: (p) => T.pendant(p) }, move: { hand: "L", from: "wrist", amp: 3, every: 2.8, head: 2.5 },
  },
  /* ── hands busy ── */
  {
    id: "fixing", what: "it was only the wire", body: { sex: 1, age: 57, tall: 1.7, from: [0.6, 0.2, 0.25] }, hair: "crop", glasses: true, tint: { hair: "grey", wear: "work" },
    pose: { pelvis: { at: [0, 0.075, 0], pitch: 0 }, spine: [26, 0, 0], chest: [12, 0, 0], look: [0.0, 0.14, 0.25], neckShare: 0.45, ...limbs(crossed(), { hand: [0.078, 0.155, 0.23], palm: [-1, 0, 0.05], fingers: [-0.1, 0.1, 1], elbow: [1, -0.7, 0], grip: "cup" }, { hand: [-0.06, 0.215, 0.2], palm: [0.7, -0.5, 0.35], fingers: [0.5, -0.45, 0.7], elbow: [-1, -0.1, 0], grip: "write" }) },
    wear: shirt(1.1, { length: 0.0 }), things: (k) => { const S = k.S, c: V3 = [0.0, 0.135 * S, 0.24 * S], h = inHand(k.hand.R, 0.02, 0.04, 0.015), t: V3 = add(c, [-0.02, 0.05, -0.02]); return [...T.radio().map((q) => place(q, c, [1, 0, -0.08], [0, 0.35, 0.95])), T.stick(h, t, 0.0022, SLOT.metal), T.stick(mad(h, norm(sub(h, t)), 0.07), h, 0.009, SLOT.prop)]; },
    light: { at: [-0.3, 0.3, 0.32], kind: "lamp", size: 0.03, power: 1, thing: (p) => T.shade(p, 0.2) }, move: { hand: "R", from: "wrist", axis: [0, 1, 0.5], amp: 5, every: 1.6, head: 1.5 },
  },
  {
    id: "knitting", what: "a sleeve, probably", body: { sex: 0, age: 82, tall: 1.5, from: [0.1, 0.1, 0.8], weight: 0.62 }, hair: "bun", glasses: true, tint: { hair: "white", wear: "plain" }, feet: "slipper", smile: 0.3,
    pose: { pelvis: { at: [0, 0.31, 0], pitch: -10 }, spine: [20, 0, 0], chest: [18, 0, 0], look: ["handL", 0.02, 0.03, 0.02], neckShare: 0.5, lids: 0.7, ...limbs(seated(0.235, 0.05), { hand: ["belly!", 0.065, 0.055, 0.17], palm: [-0.6, -0.6, -0.4], fingers: [-0.75, 0.1, 0.65], elbow: [1, -0.7, 0], grip: "write" }, { hand: ["belly!", -0.065, 0.055, 0.17], palm: [0.6, -0.6, -0.4], fingers: [0.75, 0.1, 0.65], elbow: [-1, -0.7, 0], grip: "write" }) },
    wear: (b) => [skirt(b, { to: 1.8, flare: 0.1, pleats: 10, from: 0.95 }), top(b, { sleeve: 1.85, length: 0.05, ease: 0.09, off: 0.012 })], 
    over: (k) => { const m = lerp3(k.hand.L.c, k.hand.R.c, 0.5), S = k.S, u = (p: V3): V3 => mul(p, 1 / S); return [strip(k.b, { slot: SLOT.over, world: true, off: 0.012, name: "knit", path: [u(add(m, [0, 0.035, 0.03])), u(add(m, [0, 0.03, 0.1])), u(add(m, [0, 0.0, 0.2])), u(add(m, [0, -0.02, 0.32]))], across: [[1, 0, 0], [1, 0, 0], [1, 0, 0], [1, 0, 0]], width: [0.12, 0.13, 0.13, 0.13], pins: [[0, 1]], cell: 0.014 })]; },
    things: (k) => { return [...T.needles(k.hand.L, k.hand.R), T.yarn(k.at([0.17, 0.25, 0.3]), 0.045)]; },
    light: { at: [0.34, 0.6, 0.18], kind: "lamp", size: 0.03, power: 1.1, thing: (p) => T.shade(p, 0.8, 1.1) }, move: { hand: "both", from: "wrist", axis: [0, 0, 1], amp: 4, every: 1.1, head: 1.2 },
  },
  {
    id: "shopping", what: "the shopping, both hands", worn: ["scarf"], body: { sex: 0, age: 51, tall: 1.63, from: [0.25, 0.35, 0.4], weight: 0.6 }, hair: "none", tint: { wear: "plain" }, feet: "shoe",
    pose: { pelvis: { at: [0, 0.518, 0], yaw: -6, pitch: 2 }, spine: [5, 0, 8], chest: [6, 0, 4], look: [0.1, 0.72, 1.2], lids: 0.45, ...limbs({ L: { foot: [0.05, 0, -0.12], toes: [0.12, -0.4, 1], sole: [0, -1, -0.4], toeBend: 20 }, R: { foot: [-0.05, 0, 0.13], toes: [-0.12, 0.14, 1], sole: [0, -1, 0.14] } }, { hand: ["hipL!", 0.085, -0.09, 0.03], palm: [-1, 0, 0], fingers: [-0.1, -1, 0.1], elbow: [0.3, 0, -1], grip: "bag" }, { hand: ["hipR!", -0.085, -0.09, 0.0], palm: [1, 0, 0], fingers: [0.1, -1, 0.1], elbow: [-0.3, 0, -1], grip: "bag" }) },
    wear: (b) => [trousers(b, { ease: 0.08 }), top(b, { sleeve: 1.9, length: 0.24, ease: 0.1, sleeveEase: 0.2, flare: 0.12, off: 0.014 }), headscarf(b, { long: 0.1, bun: 0.02 })], things: (k) => { const a = inHand(k.hand.L, 0, 0.045, 0.02), c = inHand(k.hand.R, 0, 0.045, 0.02); return [...T.bag(a, 1.5, 0.26, 0.3, SLOT.pale), ...T.bag(c, 1.65, 0.24, 0.27, SLOT.prop), T.greens(add(a, [0.0, -0.15, 0.02]))]; },
    light: { at: [-0.27, 0.6, 0.36], kind: "lantern", size: 0.06, power: 1.1, thing: (p) => T.paperLantern(p, 0.11) }, move: { head: 2, sway: 0.7 },
  },
  /* ── music ── */
  {
    id: "guitar", what: "the one song", body: { sex: 1, age: 26, tall: 1.77, from: [0.3, 0.2, 0.5], weight: 0.45 }, hair: "short", beard: "stubble", tint: { hair: "dark", wear: "bright" }, feet: "shoe",
    pose: { pelvis: { at: [0, 0.285, 0], pitch: 4 }, spine: [14, -5, 0], chest: [8, -4, 6], look: ["handL", 0, 0, 0], tilt: -6, lids: 0.75, ...limbs({ L: { foot: [0.1, 0, 0.26], knee: [0.45, 1, 1], toes: [0.3, 0, 1] }, R: { foot: [-0.11, 0, 0.2], knee: [-0.5, 1, 1], toes: [-0.35, 0, 1] } }, { hand: [0.265, 0.565, 0.185], palm: [-0.35, 0.5, -0.65], fingers: [-0.5, 0.75, -0.25], elbow: [0.6, -1, 0.1], grip: "hold" }, { hand: [-0.055, 0.415, 0.215], palm: [0.15, -0.1, -1], fingers: [0.75, -0.6, 0.0], elbow: [-1, -0.1, 0.1], grip: "relaxed" }) },
    wear: shirt(1.0), things: (k) => { const S = k.S, c: V3 = [-0.055 * S, 0.405 * S, 0.165 * S], y = norm(sub([0.3 * S, 0.575 * S, 0.17 * S], c)); return T.guitar().map((q) => place(q, c, perp([-0.5, 1, 0.1], y).map((v) => -v) as V3, y)); },
    light: { at: [0.06, 0.13, 0.62], kind: "flame", size: 0.07, power: 2.2, thing: (p) => T.brazier(p) }, move: { hand: "R", from: "wrist", axis: [0, 0, 1], amp: 8, every: 0.62, head: 3, sway: 0.8 },
  },
  {
    id: "drum", what: "keeping time", worn: ["tunic", "turban"], body: { sex: 1, age: 44, tall: 1.73, from: [0.3, 0.3, 0.45], weight: 0.62 }, hair: "none", hat: "turban", beard: "long", tint: { hair: "dark", wear: "kurta" }, smile: 0.5,
    pose: { pelvis: { at: [0, 0.075, 0], pitch: 2 }, spine: [8, 0, 0], chest: [2, 0, -5], look: [0.4, 0.5, 1], tilt: 7, lids: 0.7, ...limbs(crossed(0.12), { hand: [0.085, 0.195, 0.3], palm: [-0.1, -1, 0.1], fingers: [-0.4, -0.1, 0.9], elbow: [1, 0, 0], grip: "flat" }, { hand: [-0.085, 0.235, 0.29], palm: [0.1, -1, 0.15], fingers: [0.4, 0.15, 0.9], elbow: [-1, 0, 0], grip: "flat" }) },
    wear: kurta(0.16), things: (k) => [...T.drum(0.1, 0.27).map((q) => stand(q, floorAt(k, 0.065, 0.345))), ...T.drum(0.08, 0.27).map((q) => stand(q, floorAt(k, -0.075, 0.345)))], light: { at: [-0.36, 0.42, 0.34], kind: "lamp", size: 0.03, power: 1, thing: (p) => T.shade(p, 0.3) }, move: { hand: "both", from: "wrist", axis: [1, 0, 0], amp: 11, every: 0.55, head: 4 },
  },
  {
    id: "flute", what: "practising on the step", body: { sex: 0, age: 13, tall: 1.52, from: [0.1, 0.7, 0.3] }, hair: "long", tint: { hair: "dark", wear: "plain" }, legs: "dangle",
    pose: { pelvis: { at: [0, 0.075, 0], pitch: -2 }, spine: [4, 0, 6], chest: [2, 0, 4], look: [-0.5, 0.44, 1], tilt: 7, lids: 0.8, ...limbs({ L: { thigh: [0.12, 0.0, 1], shin: [0.02, -0.97, 0.18], toes: [0.1, -0.35, 1] }, R: { thigh: [-0.14, 0.0, 1], shin: [0.16, -0.98, 0.0], toes: [0.0, -0.5, 1] } }, { hand: ["mouth!", -0.1, -0.03, 0.085], palm: [-0.2, 0.2, -1], fingers: [-0.7, 0.75, 0.1], elbow: [0.8, -1, 0.3], grip: "write" }, { hand: ["mouth!", -0.185, -0.04, 0.06], palm: [0.2, -0.2, 1], fingers: [0.55, 0.8, 0.1], elbow: [-1, -0.6, -0.2], grip: "write" }) },
    wear: shirt(0.8), boxes: (S) => [{ c: [0, -0.06 * S, -0.09 * S], h: [0.5, 0.085 * S, 0.2 * S] }], things: (k) => { const m = k.at(["mouth", 0, 0.002, 0.012]); return [T.flute(k.at(["mouth", 0.02, -0.004, 0.013]), add(m, [-0.42, -0.06, 0.055]))]; }, light: { at: [0.27, 0.42, 0.34], kind: "candle", size: 0.012, power: 0.9, thing: (p) => T.candleAt(p) }, move: { hand: "both", from: "wrist", amp: 1.2, every: 0.8, head: 2.5, sway: 0.8 },
  },
  /* ── dancing, stretching ── */
  {
    id: "dance-a", what: "dancing, properly", body: { sex: 0, age: 24, tall: 1.66, from: [0.4, 0.25, 0.4] }, hair: "tail", tint: { wear: "bright" }, smile: 0.8,
    pose: { pelvis: { at: [0.02, 0.5, 0], roll: 7, yaw: 14 }, spine: [-6, -10, 10], chest: [-2, 6, 10], look: ["handL", 0.1, 0, 0.2], tilt: 6, lids: 0.5, ...limbs({ L: { foot: [0.06, 0, 0], toes: [0.35, 0, 1] }, R: { foot: [-0.12, 0.02, 0.13], knee: [-0.35, 0, 1], toes: [-0.35, -0.6, 1], sole: [0, -1, -0.6], toeBend: 20 } }, { hand: ["head!", 0.13, 0.17, 0.04], palm: [-0.5, 0.1, 0.8], fingers: [0.35, 0.95, 0.1], elbow: [1, -0.1, -0.1], grip: "soft" }, { hand: ["chest!", -0.3, -0.05, 0.1], palm: [0.1, -1, 0.2], fingers: [-0.9, 0.35, 0.2], elbow: [-0.4, -1, -0.4], grip: "soft" }) },
    wear: (b) => [skirt(b, { to: 1.5, flare: 0.55, pleats: 18, deep: 0.016, from: 0.95, cap: 0.09 }), top(b, { sleeve: 0.5, length: 0, ease: 0.04, off: 0.01 })], light: { at: ["handL", 0.03, 0.12, 0.03], kind: "lantern", size: 0.06, power: 1.3, thing: (p) => T.paperLantern(p, 0.12) }, move: { hand: "both", from: "elbow", axis: [0, 0, 1], amp: 9, every: 1.8, head: 5, sway: 4 },
  },
  {
    id: "dance-b", what: "dancing, in his own way", body: { sex: 1, age: 35, tall: 1.8, from: [0.9, 0.05, 0.05], weight: 0.6 }, hair: "buzz", beard: "full", tint: { wear: "bright", hair: "dark" }, feet: "shoe", smile: 0.8,
    pose: { pelvis: { at: [-0.01, 0.485, 0], roll: -7, yaw: -12, pitch: 6 }, spine: [8, 8, -8], chest: [6, -4, -8], look: [-0.3, 0.6, 1], tilt: -9, lids: 0.8, ...limbs({ L: { foot: [0.11, 0.015, 0.06], knee: [0.4, 0, 1], toes: [0.4, -0.4, 1], sole: [0, -1, -0.4], toeBend: 18 }, R: { foot: [-0.08, 0, -0.01], knee: [-0.35, 0, 1], toes: [-0.4, 0, 1] } }, { hand: ["chest!", 0.18, -0.01, 0.16], palm: [-0.5, -0.7, 0.3], fingers: [-0.1, 0.3, 1], elbow: [1, -0.5, -0.4], grip: "fist" }, { hand: ["chest!", -0.17, -0.13, 0.13], palm: [0.5, -0.7, 0.3], fingers: [0.1, 0.1, 1], elbow: [-1, -0.3, -0.7], grip: "fist" }) },
    wear: (b) => [trousers(b, { ease: 0.14 }), top(b, { sleeve: 0.9, length: 0.14, ease: 0.14, sleeveEase: 0.55, flare: 0.12, off: 0.01 })], light: { at: [-0.36, 0.5, 0.42], kind: "lantern", size: 0.06, power: 1.3, thing: (p) => T.paperLantern(p, 0.125) }, move: { hand: "both", from: "elbow", axis: [1, 0, 0], amp: 11, every: 0.95, head: 5, sway: 3.5 },
  },
  {
    id: "dance-c", what: "and the smallest", body: { sex: 1, age: 5, tall: 1.09, from: [0.5, 0.25, 0.3] }, hair: "curls", tint: { hair: "dark", wear: "bright" }, smile: 1,
    pose: { pelvis: { at: [0, 0.485, 0], yaw: 8, roll: -5 }, spine: [-4, 6, 6], chest: [-4, 0, 0], look: [0.25, 1.1, 0.8], lids: 0.3, ...limbs({ L: { thigh: [0.35, -0.75, 0.75], shin: [0.05, -0.85, -0.6], toes: [0.2, -0.6, 0.8] }, R: { foot: [-0.045, 0, 0], toes: [-0.25, 0, 1] } }, { hand: ["head!", 0.17, 0.1, 0.03], palm: [-0.3, 0.2, 1], fingers: [0.5, 0.9, 0], elbow: [1, -0.3, 0], grip: "spread" }, { hand: ["head!", -0.18, 0.08, 0.02], palm: [0.3, 0.2, 1], fingers: [-0.55, 0.85, 0], elbow: [-1, -0.3, 0], grip: "hold" }) },
    wear: (b) => [trousers(b, { to: 1.25, ease: 0.2, flare: 0.1 }), top(b, { sleeve: 0.75, length: 0.0, ease: 0.05, sleeveEase: 0.12, slip: 0.4 })], light: { at: ["handR", 0.02, 0.26, 0.03], kind: "candle", size: 0.02, power: 0.9, thing: (p, k) => T.sparkler(inHand(k.hand.R, 0.01, -0.03, 0.02), p) }, move: { hand: "both", from: "elbow", axis: [0, 0, 1], amp: 14, every: 0.8, head: 6, sway: 5 },
  },
  {
    id: "stretching", what: "stretching, finally", body: { sex: 0, age: 42, tall: 1.7, from: [0.1, 0.45, 0.5], weight: 0.48 }, hair: "bun", tint: { hair: "dark", wear: "plain" },
    pose: { pelvis: { at: [0, 0.53, 0], pitch: -4 }, spine: [-8, 7, 0], chest: [-8, 6, 0], look: [0.3, 1.5, 0.9], tilt: 8, lids: 1, ...limbs({ L: { foot: [0.065, 0, 0], toes: [0.2, 0, 1] }, R: { foot: [-0.065, 0, 0.01], toes: [-0.2, 0, 1] } }, { hand: ["head!", 0.05, 0.215, -0.01], palm: [-0.1, 1, 0], fingers: [-1, 0.1, 0.1], elbow: [1, 0.1, 0], grip: "soft" }, { hand: ["head!", 0.025, 0.222, 0.0], palm: [0.1, 1, 0], fingers: [1, 0.1, 0.1], elbow: [-1, 0.1, 0], grip: "soft" }) },
    wear: (b) => [trousers(b, { ease: 0.1, flare: 0.12 }), top(b, { sleeve: 0.65, length: -0.015, ease: 0.03, sleeveEase: 0.06, off: 0.01, slip: 0.6 })], light: { at: [-0.3, 0.86, 0.34], kind: "bulb", size: 0.03, power: 1.1, thing: (p) => T.bulb(p) }, move: { hand: "both", from: "elbow", axis: [0, 0, 1], amp: 2.5, every: 6, head: 1.5, sway: 2 },
  },
  /* ── the telly, the view ── */
  {
    id: "telly", what: "feet up", body: { sex: 1, age: 55, tall: 1.76, from: [0.1, 0.1, 0.85], weight: 0.74 }, hair: "bald", tint: { hair: "grey", wear: "plain" }, feet: "sock", ground: 0,
    pose: { pelvis: { at: [0, 0.15, 0], pitch: -38 }, spine: [18, 0, 0], chest: [10, 0, 0], look: [0, 0.35, 1.6], lids: 0.6, ...limbs({ L: { ankle: [0.045, 0.235, 0.47], knee: [0.15, 1, 0], toes: [0.25, 1, 0.12], sole: [0, -0.12, 1] }, R: { ankle: [0.0, 0.275, 0.485], knee: [-0.35, 1, 0], toes: [-0.15, 1, 0.12], sole: [0, -0.12, 1] } }, { hand: ["belly!", 0.02, 0.05, 0.13], palm: [-0.1, -0.7, -0.7], fingers: [-0.95, -0.2, 0.2], elbow: [1, -0.4, 0], grip: "soft" }, { hand: [-0.17, 0.21, 0.13], palm: [0.4, -0.85, 0], fingers: [0.15, 0.1, 1], elbow: [-1, -0.4, -0.3], grip: "hold" }) },
    wear: (b) => [trousers(b, { ease: 0.16 }), top(b, { sleeve: 0.85, length: -0.01, ease: 0.03, sleeveEase: 0.08 })], 
    things: (k) => [place(box(SLOT.shoe, 0.045, 0.02, 0.15, 0.006), inHand(k.hand.R, 0, 0.03, 0.022), [1, 0, 0], [0, 1, 0])],
    light: { at: [0, 0.34, 0.8], kind: "tv", size: 0.13, power: 3.2, thing: (p) => T.tv(p) }, move: { head: 1.4 },
  },
  {
    id: "telly-child", what: "past bedtime", body: { sex: 0, age: 8, tall: 1.26, from: [0.05, 0.5, 0.5] }, hair: "bob", tint: { hair: "dark", wear: "night" },
    pose: { pelvis: { at: [0, 0.08, 0], pitch: -16 }, spine: [30, 0, 0], chest: [16, 0, 0], look: [0, 0.32, 1.4], lids: 0.15, ...limbs(kneesUp(0.225, 0.05), { hand: [-0.03, 0.215, 0.285], palm: [-0.3, 0, -1], fingers: [-0.95, -0.1, 0.05], elbow: [1, -0.6, 0.4], grip: "soft" }, { hand: [0.035, 0.195, 0.29], palm: [0.3, 0, -1], fingers: [0.95, -0.1, 0.05], elbow: [-1, -0.6, 0.4], grip: "soft" }) },
    wear: (b) => [trousers(b, { ease: 0.16 }), top(b, { sleeve: 1.75, length: 0.015, ease: 0.05, sleeveEase: 0.12 })], light: { at: [0.5, 0.42, 0.12], kind: "lamp", size: 0.03, power: 1, thing: (p) => T.shade(p, 0.17) }, move: { head: 1.5, sway: 0.4 },
  },
  {
    id: "looking-out", what: "looking out", body: { sex: 1, age: 68, tall: 1.71, from: [0.2, 0.7, 0.2], weight: 0.5 }, hair: "crop", tint: { hair: "white", wear: "plain" }, feet: "shoe",
    pose: { pelvis: { at: [0, 0.525, 0], pitch: -3 }, spine: [4, 0, 0], chest: [8, 0, 0], look: [0.15, 1.0, 1.6], lids: 0.4, ...limbs({ L: { foot: [0.06, 0, 0], toes: [0.35, 0, 1] }, R: { foot: [-0.06, 0, 0.015], toes: [-0.35, 0, 1] } }, { hand: ["pelvis!", 0.0, 0.035, -0.09], palm: [0.2, 0.1, -1], fingers: [-0.85, -0.5, 0], elbow: [1, 0, -0.5], grip: "relaxed" }, { hand: ["pelvis!", 0.0, 0.05, -0.105], palm: [0.0, 0.1, -1], fingers: [0.9, -0.4, 0], elbow: [-1, 0, -0.5], grip: "relaxed" }) },
    wear: (b) => [trousers(b, { ease: 0.1 }), top(b, { sleeve: 1.88, length: 0.09, ease: 0.09, sleeveEase: 0.18, off: 0.012 })], light: { at: [0.3, 0.46, 0.28], kind: "candle", size: 0.025, power: 1.2, thing: (p) => T.storm(p, 1.15) }, move: { head: 3, sway: 1 },
  },
  {
    id: "dangling", what: "legs over the edge", worn: ["scarf"], body: { sex: 0, age: 19, tall: 1.67, from: [0.3, 0.35, 0.35] }, hair: "none", tint: { wear: "plain" }, legs: "dangle", feet: "shoe",
    pose: { pelvis: { at: [0, 0.075, 0], pitch: 8 }, spine: [12, 0, 0], chest: [4, 0, 0], look: [-0.25, 0.25, 1.4], lids: 0.4, ...limbs({ L: { thigh: [0.1, -0.02, 1], shin: [0.04, -0.98, 0.22], toes: [0.15, -0.25, 1] }, R: { thigh: [-0.12, -0.02, 1], shin: [0.05, -0.98, -0.06], toes: [-0.1, -0.45, 1] } }, rest([0.14, 0.02, 0.06], [0.1, -0.35, 1], [0, -1, -0.2], [0.5, 0, -1], "hold"), rest([-0.14, 0.02, 0.06], [-0.1, -0.35, 1], [0, -1, -0.2], [-0.5, 0, -1], "hold")) },
    wear: (b) => [trousers(b, { ease: 0.06, flare: 0.02, to: 1.85 }), top(b, { sleeve: 1.8, length: 0.0, ease: 0.08, sleeveEase: 0.16, off: 0.012 }), headscarf(b, { long: 0.08, bun: 0.022 })], boxes: (S) => [{ c: [0, -0.07 * S, -0.1 * S], h: [0.5, 0.085 * S, 0.2 * S] }], light: { at: [-0.26, 0.26, 0.26], kind: "lantern", size: 0.05, power: 1, thing: (p) => T.paperLantern(p, 0.1) }, move: { head: 3, sway: 0.5 },
  },
  {
    id: "elder", what: "watching everybody go home", worn: ["cap"], body: { sex: 1, age: 80, tall: 1.72, from: [0.95, 0, 0.05], weight: 0.46, muscle: 0.4 }, hair: "crop", hat: "kufi", beard: "full", tint: { hair: "white", wear: "night" }, feet: "slipper", smile: 0.3,
    pose: { pelvis: { at: [0, 0.29, 0], pitch: 4 }, spine: [14, 0, 0], chest: [10, 0, 0], look: [-0.4, 0.5, 1], lids: 0.5, ...limbs(seated(0.24, 0.1), { hand: [0.012, 0.395, 0.27], palm: [-0.1, -1, 0], fingers: [-0.75, -0.25, 0.6], elbow: [1, -0.5, 0], grip: "hold" }, { hand: [-0.008, 0.415, 0.272], palm: [0.1, -1, 0], fingers: [0.75, -0.25, 0.6], elbow: [-1, -0.5, 0], grip: "hold" }) },
    wear: robe(0.41, 1.75), things: (k) => { const S = k.S, h: V3 = [0, 0.385 * S, 0.27 * S]; return [T.stick([0.01, k.floor, 0.31 * S], h, 0.009, SLOT.wood, 0.012), place(ball(SLOT.wood, 0.02, 6, 9), h)]; },
    light: { at: [-0.33, 0.45, 0.32], kind: "candle", size: 0.025, power: 1.1, thing: (p) => T.storm(p, 1.15) }, move: { head: 4 },
  },
  {
    id: "waiting", what: "arms folded, waiting", body: { sex: 0, age: 45, tall: 1.69, from: [0.3, 0.3, 0.4], weight: 0.55 }, hair: "crop", tint: { hair: "any", wear: "work" }, feet: "shoe",
    pose: { pelvis: { at: [-0.02, 0.525, 0], roll: -5 }, spine: [-4, 6, 0], chest: [4, -2, 0], look: [-0.7, 0.75, 1], lids: 0.45, ...limbs(easy("R"), { hand: ["chest", -0.062, -0.052, 0.115], palm: [0.1, 0, -1], fingers: [-0.95, 0.22, -0.2], elbow: [0.9, -1, 0.3], grip: "soft" }, { hand: ["chest", 0.07, -0.074, 0.132], palm: [-0.1, 0, -1], fingers: [0.95, 0.18, -0.25], elbow: [-0.9, -1, 0.3], grip: "soft" }) },
    wear: (b) => [trousers(b, { ease: 0.07, flare: 0.02 }), top(b, { sleeve: 1.8, length: 0.0, ease: 0.04, sleeveEase: 0.09, off: 0.011 })], light: { at: [-0.33, 0.78, 0.26], kind: "lamp", size: 0.03, power: 1.2, thing: (p) => T.shade(p, 1.05, 1.1) }, move: { head: 4, sway: 1.2 },
  },
];
/** the same evening as somebody above, for somebody else */
const like = (id: string): Omit<Person, "id" | "what"> => { const { id: _, what: __, ...o } = PEOPLE.find((p) => p.id === id)!; return o; };
/* What people only wear in some places is on somebody doing what anybody does, and there is always somebody in other clothes doing the same */
const ALSO: Person[] = [
  {
    id: "phone-sari", what: "on the phone, in a sari", worn: ["sari"], ...like("phone-call"), body: { sex: 0, age: 36, tall: 1.58, from: [0.25, 0.35, 0.4], weight: 0.58 }, hair: "braid", tint: { wear: "sari" }, wear: sari(0.6),
  },
];
export const CAST: Person[] = [...PEOPLE, ...ALSO, ...ALONE_UP_THERE];

/** a baby in a cloth, one bundle from toes to crown: all that shows is a round face asleep, and nobody's */
function swaddled(k: Kit, at: At, along: V3, out: V3, slot: number = SLOT.pale): Part[] {
  const c = k.at(at), q = (v: V3): V3 => { const o = k.at(["chest", 0, 0, 0]), p = k.at(["chest", v[0], v[1], v[2]]); return norm(sub(p, o)); }, y = q(along), z = perp(q(out), y), x = cross(y, z), N = 30, R = 26, L = 0.43, body: Part = { p: [], tris: [], uv: [], slot, share: 1.2, solid: true, name: "thing" };
  // half width along the bundle, toes to crown
  const W: [number, number][] = [[0, 0.018], [0.04, 0.04], [0.16, 0.055], [0.35, 0.068], [0.55, 0.077], [0.68, 0.072], [0.76, 0.063], [0.86, 0.066], [0.94, 0.054], [0.985, 0.03], [1, 0.006]], w = (t: number) => { let i = 0; while (i < W.length - 2 && W[i + 1][0] < t) i++; const u = (t - W[i][0]) / (W[i + 1][0] - W[i][0]), e = u * u * (3 - 2 * u); return W[i][1] + (W[i + 1][1] - W[i][1]) * (i === 0 || i > W.length - 3 ? u : e); };
  for (let r = 0; r <= R; r++) { const t = r / R; for (let a = 0; a < N; a++) { const th = (a / N) * Math.PI * 2, f = Math.cos(th), open = Math.max(0, f) ** 1.5 * Math.exp(-(((t - 0.855) / 0.1) ** 2)), fold = t < 0.76 ? 0.0045 * Math.sin(th * 2 + t * 21) + 0.003 * Math.sin(th * 5 - t * 13) : 0.002 * Math.sin(th * 7), wr = w(t) + fold * Math.min(1, t * 8) * (1 - Math.max(0, t - 0.9) * 10), d = wr * (1 - 0.5 * open), p = add(c, add(mul(x, Math.sin(th) * wr), add(mul(y, (t - 0.5) * L), mul(z, f * d * 0.9)))); body.p.push(...p); body.uv.push(Math.abs(th - Math.PI) * 0.08, t * L); } }
  for (let r = 0; r < R; r++) for (let a = 0; a < N; a++) { const A = r * N + a, B = r * N + ((a + 1) % N); body.tris.push(A, B, B + N, A, B + N, A + N); }
  const h = add(c, add(mul(y, 0.353 * L), mul(z, 0.012))), head = place(ball(SLOT.skin, [0.05, 0.055, 0.049], 14, 18, 1, (d) => 0.05 * Math.exp(-((d[0] / 0.16) ** 2 + ((d[1] + 0.18) / 0.14) ** 2)) * (d[2] > 0 ? 1.7 : 0) + 0.035 * Math.exp(-(((Math.abs(d[0]) - 0.42) / 0.25) ** 2 + ((d[1] + 0.32) / 0.25) ** 2)) * (d[2] > 0 ? 1.3 : 0)), h, x, y);
  const lash = (s: number) => { const e = (u: number): V3 => { const X = s * 0.019 + u * 0.009, Y = -0.001 - 0.0025 * (1 - u * u), Z = 0.049 * Math.sqrt(Math.max(0, 1 - (X / 0.05) ** 2 - (Y / 0.055) ** 2)) + 0.0006; return add(h, add(mul(x, X), add(mul(y, Y), mul(z, Z)))); }; return tube(SLOT.hair, [e(-1), e(-0.4), e(0.4), e(1)], 0.0009, 4, 0.05); }, hr = place(ball(SLOT.hair, [0.0512, 0.0555, 0.049], 10, 16, 0.4), add(h, add(mul(z, -0.004), mul(y, 0.006))), x, y);
  return [body, head, hr, join(lash(1), lash(-1))].map((p) => ({ ...p, name: "thing" }));
}
