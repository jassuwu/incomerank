/**
 * person.ts: from "a woman of sixty, drinking tea" to a mesh.
 * body → posture → each garment draped over the last → hair and things → drop what can't be seen →
 * fewer triangles, eight times over → how open each point is and how much of their own light it gets.
 */
import { MeshoptSimplifier } from "meshoptimizer";
import { base, makeBody, type Body, type BodySpec } from "./mh";
import { solve, deform, type Pose, type Posed, type At } from "./pose";
import { bodyTris, marks, where, rims, tightTris, type Garment, Skin } from "./dress";
import { simulate, calm, vertexNormals, type Box } from "./cloth";
import { faceTargets, faceUV, soften } from "./head";
import { hair, beard, hat, glasses, type HairStyle } from "./hair";
import { SLOT, crease, weld, part, slab, type Part } from "./geom";
import { Bvh, openness, seen, lamp } from "./rays";
import { blob, proxy, type Bit } from "./far";
import type { Worn } from "../origins";
import { type V3, add, sub, mul, norm, qrot, clamp, smooth, mix } from "./vec";

export type LightKind = "lamp" | "candle" | "bulb" | "phone" | "tv" | "flame" | "lantern";
export interface Kit { b: Body; to: Posed; S: number; floor: number; at: (a: At) => V3; hand: Posed["hand"]; head: (p: V3) => V3 }
export interface Person {
  id: string; what: string;
  body: BodySpec; pose: Pose; smile?: number; soft?: number;
  wear: (b: Body) => Garment[];
  hair: HairStyle; beard?: "full" | "long" | "moustache" | "stubble"; hat?: Parameters<typeof hat>[1]; hatSlot?: number; glasses?: boolean;
  feet?: "bare" | "sock" | "shoe" | "slipper" | "tucked";
  things?: (k: Kit) => Part[];
  /** drapes made once they're in place: blankets, a cloth over a shoulder */
  over?: (k: Kit) => Garment[];
  boxes?: (S: number) => Box[];
  /** the one place their light comes from. `power` 1 is an ordinary bulb behind a shade */
  light: { at: At | ((k: Kit) => V3); kind: LightKind; size?: number; power?: number; /** what it looks like, made round the point it shines from */ thing?: (p: V3, k: Kit) => Part[] };
  /** how much of the download they are worth: the ones you wake up among get more */
  rich?: number;
  /** what moves: a hand from the elbow or wrist, and how far, in degrees */
  move?: { hand?: "L" | "R" | "both"; from?: "elbow" | "wrist"; axis?: V3; amp?: number; every?: number; head?: number; sway?: number };
  /** what they have on, or are doing, that belongs to some places and not to others. ../origins.ts has which */
  worn?: Worn[];
  /** how the colours lean when nobody says: */
  tint?: { hair?: "dark" | "grey" | "white" | "brown" | "any"; wear?: string };
  /** where the ground is relative to the lowest of them, as part of stature. null: hanging in the air */
  sink?: number; ground?: number; legs?: "dangle"; slid?: boolean;
  also?: Person[]; souls?: number;
  /** the same person a moment later, and later again: what changes about how they sit. They can be moved from one to the next */
  later?: Partial<Pose>[];
  /** not a person at all: a thing, about as big as one */
  make?: () => Part[];
  /** what goes round on it, and never stops: two wheels, and seconds for one turn. And if all of it does, slowly: seconds again */
  turns?: { at: [V3, V3]; axis: V3; every: number }; round?: number;
  /** light with an edge to it: from where, which way, how wide it begins and ends, and how far that is */
  beams?: { at: V3; to: V3; from: number; wide: number; long: number; power: number }[];
  group?: { with: string; at: V3; yaw: number };
  sim?: { frames?: number; settle?: number };
}
/** corners, and the levels of detail that are made of them, each a list of triangles */
export interface Mesh { p: Float32Array; n: Float32Array; uv: Float32Array; slot: Uint8Array; paint: Uint8Array; ao: Float32Array; glow: Float32Array; life: Float32Array; levels: { level: number; tris: Uint32Array }[]; /** where every corner is, and how it is lit, in each of the moments after */ later?: Moved[] }
export interface Moved { p: Float32Array; n: Float32Array; ao: Float32Array; glow: Float32Array }
export interface Built { id: string; meshes: Mesh[]; light: V3; head: V3; pivot: [V3, V3]; axis: V3; chest: V3; height: number; stats: string; vTop: number[]; later?: V3[] }


/** a body in its posture, and everything needed to put things in its hands */
export function posed(o: Person) {
  const b = makeBody({ ...o.body, more: { ...faceTargets(o.body, o.smile ?? 0.15), ...o.body.more } }); soften(b, o.soft ?? (o.body.age < 14 ? 0.85 : 0.6));
  const S = b.stature, to = solve(b, o.pose), W = where(b), M = marks(b), v = deform(b, to.R, to.P); let lo = 1e9; for (let i = 0; i < 13380; i++) lo = Math.min(lo, v[i * 3 + 1]);
  const floor = o.ground !== undefined ? o.ground * S : lo + (o.sink ?? 0.006) * S, flat = (p: { [k: number]: number }, i: number) => { if (p[i + 1] < floor + 0.012) p[i + 1] = floor + 0.012 * Math.exp((p[i + 1] - floor - 0.012) / 0.03) - 0.0; }; if (o.legs !== "dangle") for (let i = 0; i < 13380 * 3; i += 3) flat(v, i);
  const head = b.index.get("head")!, hd = (p: V3) => add(to.P[head], qrot(to.R[head], sub(p, b.bones[head].head))), kit: Kit = { b, to, S, floor, at: to.at, hand: to.hand, head: hd };
  return { b, S, to, W, M, v, floor, hd, kit };
}
/** everything a person is made of, in place, at full detail */
export function assemble(o: Person): { parts: Part[]; kit: Kit; b: Body; vTop: number[] } {
  const { b, S, to, W, M, v, floor, hd, kit } = posed(o), head = b.index.get("head")!;
  const parts: Part[] = [], vTop = new Array(12).fill(0), cloth: Garment[] = o.wear(b), bt = bodyTris();
  const isHead = new Set(b.bones.map((x, i) => (/head|jaw|eye|oculi|orbic|levator|temporal|risorius|special0|tongue|neck/.test(x.name) ? i : -1))), hands = o.move?.hand;
  const headW = (wi: ArrayLike<number>, ww: ArrayLike<number>, i: number) => { let w = 0; for (let k = 0; k < 4; k++) if (isHead.has(wi[i * 4 + k])) w += ww[i * 4 + k] * (b.bones[wi[i * 4 + k]].name === "neck01" ? 0.25 : b.bones[wi[i * 4 + k]].name === "neck02" ? 0.55 : 1); return w; };
  const armId = ["L", "R"].map((s) => new Map(b.bones.map((x, i) => [i, x.name.endsWith("." + s) ? (/wrist|finger|meta/.test(x.name) ? 1 : /lowerarm02/.test(x.name) ? (o.move?.from === "elbow" ? 0.8 : 0.35) : /lowerarm01/.test(x.name) ? (o.move?.from === "elbow" ? 0.4 : 0) : 0) : 0] as [number, number])));
  const handW = (wi: ArrayLike<number>, ww: ArrayLike<number>, i: number) => { if (!hands) return 0; let w = 0; for (const [k, s] of [[0, "L"], [1, "R"]] as [number, string][]) if (hands === "both" || hands === s) for (let j = 0; j < 4; j++) w += ww[i * 4 + j] * (armId[k].get(wi[i * 4 + j]) ?? 0); return w; };
  const leftArm = (wi: ArrayLike<number>, ww: ArrayLike<number>, i: number) => { let l = 0; for (let j = 0; j < 4; j++) l += ww[i * 4 + j] * (armId[0].has(wi[i * 4 + j]) && /\.L$/.test(b.bones[wi[i * 4 + j]].name) ? 1 : 0); return l > 0.01; };
  const life = (wi: ArrayLike<number>, ww: ArrayLike<number>, i: number) => { const h = headW(wi, ww, i), a = handW(wi, ww, i); return h > a ? h : a > 0 ? -a - (leftArm(wi, ww, i) ? 1 : 0) : 0; };

  // cloth, from the skin out
  const under: Float64Array[][] = [], underT: number[][] = [];
  /** cloth has to know which side is out: away from whoever is nearest inside it */
  const outward = (g: Garment, body: ArrayLike<number>) => { const p = g.g.p, T = g.g.tris, n = vertexNormals(p, T); let s = 0; for (let i = 0; i < p.length / 3; i += 5) { let best = 1e9, bx = 0, by = 0, bz = 0; for (let j = (i * 7) % 11; j < 13380; j += 11) { const x = p[i * 3] - body[j * 3], y = p[i * 3 + 1] - body[j * 3 + 1], z = p[i * 3 + 2] - body[j * 3 + 2], d = x * x + y * y + z * z; if (d < best) { best = d; bx = x; by = y; bz = z; } } const l = Math.sqrt(best); if (l > 0.3) continue; s += (n[i * 3] * bx + n[i * 3 + 1] * by + n[i * 3 + 2] * bz) / (l + 0.01); } if (s < 0) for (let t = 0; t < T.length; t += 3) { const q = T[t + 1]; T[t + 1] = T[t + 2]; T[t + 2] = q; } };
  const shellP: number[] = [], shellT: number[] = [];
  const run = (g: Garment, world: boolean) => {
    outward(g, world ? v : b.v);
    const out = simulate(b, to, g.g, bt, { thick: g.thick, floor: o.legs === "dangle" && !o.boxes ? null : floor, boxes: o.boxes?.(S), under, underTris: underT, underThick: g.name === "shawl" || g.name === "pallu" || g.name === "blanket" ? 0.011 : 0.008, bendy: g.bendy, stretch: g.stretch, friction: g.friction, self: g.self, lead: g.lead, world, frames: world ? 1 : o.sim?.frames, settle: g.settle ?? (world ? 80 : o.sim?.settle), damp: g.damp, ease: g.ease, tailor: g.tailor });
    calm(out.p, g.g.tris, 3); if (g.name !== "hair") { under.push(out.path); underT.push(g.g.tris); const b0 = shellP.length / 3; for (const x of out.p) shellP.push(x); for (const i of g.g.tris) shellT.push(i + b0); }
    const T = g.g.tris, n = out.p.length / 3, q: Part = { p: [], tris: [], uv: [], slot: g.slot, share: 1, life: [], two: true, name: g.name }, id = new Map<number, number>();
    vTop[g.slot] = Math.max(vTop[g.slot], g.vTop); const V = (i: number, pn: number) => { const k = i * 3 + pn; let j = id.get(k); if (j === undefined) { j = q.p.length / 3; id.set(k, j); q.p.push(out.p[i * 3], out.p[i * 3 + 1], out.p[i * 3 + 2]); const u = pn ? g.uv2 : g.g.uv; q.uv.push(u[i * 2] + (pn === 2 && u[i * 2] < 0 ? g.wrap! : 0), u[i * 2 + 1]); q.life!.push(world ? 0 : g.name === "hair" ? smooth(0.12, 0, g.g.uv[i * 2 + 1] - 0.1) : life(g.g.wi, g.g.ww, i)); } return j; };
    for (let t = 0; t < T.length; t += 3) { let pn = g.panel[t / 3]; if (pn && g.wrap) { const u = [0, 1, 2].map((e) => g.uv2[T[t + e] * 2]); if (Math.max(...u) - Math.min(...u) > g.wrap / 2) pn = 2; } q.tris.push(V(T[t], pn), V(T[t + 1], pn), V(T[t + 2], pn)); }
    const nn = vertexNormals(out.p, T), N = new Float32Array(q.p.length); for (const [k, j] of id) for (let c = 0; c < 3; c++) N[j * 3 + c] = nn[Math.floor(k / 3) * 3 + c]; q.n = N;
    // edges turn in, so cloth has a thickness where it stops
    const nb = new Map<number, number[]>(); for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = T[t + k], c = T[t + ((k + 1) % 3)]; (nb.get(a) ?? nb.set(a, []).get(a)!).push(c); (nb.get(c) ?? nb.set(c, []).get(c)!).push(a); }
    const lip = part(g.slot, 0.1); lip.two = true; lip.life = []; lip.n = undefined; const LN: number[] = [], th = g.name === "hair" ? g.double ?? 0.006 : Math.min(0.006, 0.0035 * (S / 1.6) + 0.001), at = (i: number): V3 => [out.p[i * 3], out.p[i * 3 + 1], out.p[i * 3 + 2]];
    const loops = rims(T); for (const L of loops) { const b0 = lip.p.length / 3; L.forEach((i, k) => { const p = at(i), nv: V3 = [nn[i * 3], nn[i * 3 + 1], nn[i * 3 + 2]], inn = norm((nb.get(i) ?? []).reduce((a, j) => add(a, sub(at(j), p)), [0, 0, 0] as V3)), e = norm(sub(p, add(p, inn))), a = p, c = sub(p, mul(nv, th)); lip.p.push(...a, ...c); LN.push(...norm(add(nv, mul(e, 0.8))), ...norm(sub(e, mul(nv, 0.5)))); const u = g.panel.length ? g.g.uv : g.g.uv; for (let z = 0; z < 2; z++) { lip.uv.push(u[i * 2], 0.01); lip.life!.push(world ? 0 : g.name === "hair" ? 0.2 : life(g.g.wi, g.g.ww, i)); } void k; }); const m = L.length; for (let k = 0; k < m; k++) { const k2 = (k + 1) % m; { const A = b0 + k * 2, B = b0 + k2 * 2; lip.tris.push(B, A, A + 1, B, A + 1, B + 1); } } }
    { const b0 = q.p.length / 3; q.p.push(...lip.p); q.uv.push(...lip.uv); q.life!.push(...lip.life!); for (const i of lip.tris) q.tris.push(i + b0); q.n = new Float32Array([...q.n!, ...LN]); } parts.push(q); // one piece, so the edge and the cloth lose the same corners
    // and what hangs open is closed a little way up, dark
    if (g.hem && g.cap) { const up = (i: number) => { let c = i; for (let k = 0; k < 9 && g.g.uv[c * 2 + 1] - g.g.uv[i * 2 + 1] < g.cap!; k++) { let best = c; for (const j of nb.get(c) ?? []) if (g.g.uv[j * 2 + 1] > g.g.uv[best * 2 + 1] + 1e-6) best = j; if (best === c) break; c = best; } return at(c); }; const q2 = part(g.slot, 0.1), R = g.hem.filter((_, k) => k % 2 === 0).map(up); let c: V3 = [0, 0, 0]; for (const r of R) c = add(c, mul(r, 1 / R.length)); q2.p.push(...c); for (const f of [0.55, 1]) for (const r of R) q2.p.push(...add(c, mul(sub(r, c), f))); const m = R.length; for (let k = 0; k < m; k++) { const a = 1 + k, d = 1 + ((k + 1) % m); q2.tris.push(0, a, d, a, a + m, d + m, a, d + m, d); } q2.uv = new Array((q2.p.length / 3) * 2).fill(0); q2.two = true; q2.dim = true; q2.name = "lining"; q2.n = vertexNormals(q2.p, q2.tris); parts.push(q2); }
    void n;
  };
  for (const g of cloth) run(g, !!g.world);

  // skin: only what the clothes leave
  const cov = (i: number) => cloth.some((g) => g.covers(i)), covered = new Uint8Array(13380);
  const { uv, on } = faceUV(), bb = base(), n0 = vertexNormals(v, bt), reg = new Uint8Array(13380), wearsFeet = (o.feet ?? "bare") === "shoe" || o.feet === "sock";
  // what the cut covers stays covered, unless the feet are in the air and the trouser legs have slid to the knee
  const shell = new Bvh(shellP, shellT); for (let i = 0; i < 13380; i++) { const a = n0[i * 3], c = n0[i * 3 + 1], e = n0[i * 3 + 2]; covered[i] = cov(i) && (!o.slid || shell.hit(v[i * 3] - a * 0.01, v[i * 3 + 1] - c * 0.01, v[i * 3 + 2] - e * 0.01, a, c, e, 0.3) || shell.hit(v[i * 3], v[i * 3 + 1], v[i * 3 + 2], -a, -c, -e, 0.06)) ? 1 : 0; }
  gentle(n0, bt, uv, on);
  for (let i = 0; i < 13380; i++) { const a = W.arm[0][i] > 0.5 ? 2 : W.arm[1][i] > 0.5 ? 3 : W.leg[0][i] > 0.5 ? 4 : W.leg[1][i] > 0.5 ? 5 : b.v[i * 3 + 1] > M.neck[1] - 0.045 * S ? 1 : 0; reg[i] = a; }
  const skins = [0, 1, 2, 3, 4, 5].map((r) => ({ q: { p: [], tris: [], uv: [], slot: r === 1 ? SLOT.face : SLOT.skin, share: 1, life: [], name: ["trunk", "head", "handL", "handR", "footL", "footR"][r], solid: true } as Part, m: new Map<number, number>(), n: [] as number[] }));
  for (let t = 0; t < bt.length; t += 3) { const f = [bt[t], bt[t + 1], bt[t + 2]]; if (f.every((i) => covered[i])) continue; const r = Math.max(...f.map((i) => reg[i])), k = r === 1 && f.some((i) => reg[i] > 1) ? 0 : r; if (k === 0 || (k > 3 && o.feet === "tucked")) continue; if (k > 3 && wearsFeet && f.some((i) => W.legS[k - 4][i] > 1.9)) continue; const s = skins[k]; for (const i of f) { let j = s.m.get(i); if (j === undefined) { j = s.q.p.length / 3; s.m.set(i, j); s.q.p.push(v[i * 3], v[i * 3 + 1], v[i * 3 + 2]); s.n.push(n0[i * 3], n0[i * 3 + 1], n0[i * 3 + 2]); const x = bb.v[i * 3]; if (k !== 1) s.q.uv.push(0, 0); else if (on[i]) s.q.uv.push(clamp(uv[i * 2]), clamp(uv[i * 2 + 1])); else if (bb.v[i * 3 + 1] < 5.95) s.q.uv.push(clamp(uv[i * 2]), 0); else if (Math.abs(x) > 0.3) s.q.uv.push(x > 0 ? 1 : 0, clamp(uv[i * 2 + 1])); else s.q.uv.push(clamp(uv[i * 2]), 1); s.q.life!.push(life(b.wi, b.ww, i)); } s.q.tris.push(j); } }
  for (const s of skins) if (s.q.tris.length) { s.q.n = new Float32Array(s.n); parts.push(s.q); }
  if (wearsFeet || o.feet === "slipper") parts.push(...footwear(b, to, o.feet!, W, floor, o.legs !== "dangle"));

  // hair and hats ride on the head
  const HP = (q: Part, two = q.two): Part => { const r: Part = { ...q, p: [], life: new Array(q.p.length / 3).fill(1), two }; for (let i = 0; i < q.p.length; i += 3) r.p.push(...hd([q.p[i], q.p[i + 1], q.p[i + 2]])); return r; };
  const covers = o.hat === "turban" || o.hat === "wrap" || o.hat === "gele" || o.hat === "beanie", H = hair(b, covers ? "none" : o.hat === "kufi" && o.hair !== "bald" ? "buzz" : o.hair, (o.id.length * 7) % 11 + 1); const smoothN = (q: Part) => { q.n = vertexNormals(q.p, q.tris); return q; };
  for (const q of H.rest) { q.name = "hair"; parts.push(smoothN(HP(q))); } if (H.fall && !covers) run({ ...H.fall }, false);
  if (H.late) { const sk = new Skin(v, bt, 0.07), others = under.map((l, k) => new Skin(l[l.length - 1], underT[k], 0.05)); for (const q of H.late({ head: hd, turn: (d) => qrot(to.R[head], d), out: (p, r) => { let q2 = p; for (const s of [sk, ...others]) { const h = s.at(...q2); if (h && h.d < r + 0.004 && h.d > -0.05) q2 = add(q2, mul(h.n, r + 0.004 - h.d)); } return q2; }, floor })) { q.name = "hair"; q.life = q.p.length ? new Array(q.p.length / 3).fill(0).map((_, i) => smooth(0.12, 0, q.uv[i * 2 + 1])) : []; parts.push(smoothN(q)); } }
  if (o.beard) { const q = beard(b, o.beard, 3); q.two = true; parts.push(smoothN(HP(q, true))); } if (o.hat) for (const q of hat(b, o.hat, o.hatSlot ?? SLOT.over)) { q.name = "hat"; parts.push(smoothN(HP(q))); vTop[q.slot] ||= 9; } if (o.glasses) parts.push(crease(HP(glasses(b)), 60));
  if (o.over) for (const g of o.over(kit)) run(g, g.world ?? true);
  if (o.things) for (const q of o.things(kit)) { q.name ??= "thing"; parts.push(q.n ? q : crease(weld(q), 38)); }
  // stand it on y = 0
  if (o.legs !== "dangle") for (const q of parts) for (let i = 1; i < q.p.length; i += 3) q.p[i] -= floor;
  return { parts, kit, b, vTop };
}

function footwear(b: Body, to: Posed, kind: string, W: ReturnType<typeof where>, floor: number, grounded: boolean): Part[] {
  const out: Part[] = [], T = tightTris(), S = b.stature, n = vertexNormals(b.v, T);
  for (let s = 0; s < 2; s++) {
    const shoe = kind === "shoe", q: Part = { p: [], tris: [], uv: [], slot: kind === "sock" ? SLOT.pale : SLOT.shoe, share: 1, name: s ? "footR" : "footL", life: undefined, two: true }, m = new Map<number, number>(), rest: number[] = [], wi: number[] = [], ww: number[] = [], topS = shoe ? 1.9 : 1.72; const ft = b.bones[b.index.get(s ? "foot.R" : "foot.L")!], toe = b.bones[b.index.get(s ? "toe3-1.R" : "toe3-1.L")!].head;
    if (kind === "slipper") { const pts: [number, number][] = []; for (let i = 15328; i < 18002; i++) if (W.leg[s][i] > 0.5 && b.v[i * 3 + 1] < 0.03 * S) pts.push([b.v[i * 3], b.v[i * 3 + 2]]); const c = [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length], N = 22, ol: [number, number][] = []; for (let a = 0; a < N; a++) { const t = (a / N) * Math.PI * 2, d = [Math.sin(t), Math.cos(t)]; let r = 0; for (const p of pts) { const x = p[0] - c[0], z = p[1] - c[1], k = x * d[0] + z * d[1], off = Math.abs(x * d[1] - z * d[0]); if (off < 0.012 * S) r = Math.max(r, k); } ol.push([c[0] + d[0] * (r + 0.004), c[1] + d[1] * (r + 0.004)]); }
      const sl = slab(SLOT.shoe, ol, 0.014, 0.003); for (let i = 0; i < sl.p.length; i += 3) { const [x, z, y] = [sl.p[i], sl.p[i + 1], sl.p[i + 2]]; sl.p[i] = x; sl.p[i + 1] = y - 0.0065; sl.p[i + 2] = z; } for (let t = 0; t < sl.tris.length; t += 3) { const x = sl.tris[t]; sl.tris[t] = sl.tris[t + 1]; sl.tris[t + 1] = x; } const k = b.index.get(s ? "foot.R" : "foot.L")!, put = (i: number[]) => { for (let j = 0; j < i.length; j += 3) { const v = add(to.P[k], qrot(to.R[k], sub([i[j], i[j + 1], i[j + 2]], b.bones[k].head))); i[j] = v[0]; i[j + 1] = v[1]; i[j + 2] = v[2]; } }; put(sl.p); sl.name = "slipper"; out.push(crease(sl, 40)); }
    for (let t = 0; t < T.length; t += 3) { const f = [T[t], T[t + 1], T[t + 2]]; if (!f.every((i) => W.leg[s][i] > 0.5 && W.legS[s][i] > topS)) continue; if (kind === "slipper") { const z = f.reduce((a, i) => a + b.v[i * 3 + 2], 0) / 3, y = f.reduce((a, i) => a + b.v[i * 3 + 1], 0) / 3; if (z < toe[2] - 0.045 * S || z > toe[2] + 0.004 * S || y < 0.012 * S) continue; }
      for (const i of f) { let j = m.get(i); if (j === undefined) { j = m.size; m.set(i, j); const off = shoe ? 0.007 : kind === "sock" ? 0.0025 : 0.004; let p: V3 = [b.v[i * 3] + n[i * 3] * off, b.v[i * 3 + 1] + n[i * 3 + 1] * off, b.v[i * 3 + 2] + n[i * 3 + 2] * off]; if (shoe) { const l = smooth(0.03 * S, 0.008 * S, b.v[i * 3 + 1]); p = [p[0] + n[i * 3] * 0.004 * l, mix(p[1], -0.006, l), p[2] + n[i * 3 + 2] * 0.005 * l]; } rest.push(...p); for (let k = 0; k < 4; k++) { wi.push(b.wi[i * 4 + k]); ww.push(b.ww[i * 4 + k]); } } q.tris.push(j); } }
    if (!q.tris.length) continue; const r = new Float64Array(rest); calm(r, q.tris, shoe ? 5 : 2); if (shoe) for (let i = 1; i < r.length; i += 3) if (r[i] < 0.004) r[i] = -0.006; const p = deform(b, to.R, to.P, r, new Int32Array(wi), new Float32Array(ww)); if (grounded) for (let i = 1; i < p.length; i += 3) if (p[i] < floor) p[i] = floor; q.p = [...p]; q.uv = new Array((q.p.length / 3) * 2).fill(0); q.n = vertexNormals(q.p, q.tris); out.push(q); void ft;
  } return out;
}

/** light goes round a mouth and an eye without catching on the folds: normals there are averaged with what's around them */
function gentle(n: Float32Array | Float64Array, T: number[], uv: Float32Array, on: Uint8Array): void {
  const w = new Float32Array(13380), nb = new Map<number, Set<number>>(); for (let i = 0; i < 13380; i++) { if (!on[i]) continue; const x = Math.abs(uv[i * 2] - 0.5) * 2.2, y = (uv[i * 2 + 1] - 0.5) * 2.6, m = smooth(0.52, 0.3, x) * smooth(0.36, 0.2, Math.abs(y + 0.66)), e = smooth(0.24, 0.16, Math.abs(x - 0.325)) * smooth(0.17, 0.08, Math.abs(y + 0.018)); w[i] = Math.max(m, e * 0.8); if (w[i] > 0) nb.set(i, new Set()); }
  for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const s = nb.get(T[t + k]); if (s) { s.add(T[t + ((k + 1) % 3)]); s.add(T[t + ((k + 2) % 3)]); } }
  for (let pass = 0; pass < 9; pass++) { const o: [number, V3][] = []; for (const [i, s] of nb) { let a: V3 = [0, 0, 0]; for (const j of s) a = add(a, [n[j * 3], n[j * 3 + 1], n[j * 3 + 2]]); a = norm(a); const k = w[i] * 0.7; o.push([i, norm([mix(n[i * 3], a[0], k), mix(n[i * 3 + 1], a[1], k), mix(n[i * 3 + 2], a[2], k)])]); } for (const [i, a] of o) { n[i * 3] = a[0]; n[i * 3 + 1] = a[1]; n[i * 3 + 2] = a[2]; } }
}

/* ── from everything to a little ── */

/** somebody dressed and in place, before anything is thrown away. This is the slow part, so build.ts keeps it */
export interface Draped { parts: { p: Float32Array; n: Float32Array; uv: Float32Array; life: Float32Array; tris: Uint32Array; slot: number; paint?: number; name?: string; two?: boolean; solid?: boolean; keep?: boolean; dim?: boolean }[]; light?: V3; head: V3; pivot: [V3, V3]; chest: V3; vTop: number[]; cpu: number; /** the same pieces a moment later, where they are and which way they face */ later?: { p: Float32Array; n: Float32Array }[][] }
export function drape(o: Person): Draped {
  if (o.make) return made(o);
  const t0 = cpu(), { parts, kit, vTop } = assemble(o), lift = o.legs === "dangle" ? 0 : -kit.floor; for (const a of o.also ?? []) parts.push(...assemble(a).parts);
  const L = (a: At) => add(kit.at(a), [0, lift, 0]), w = o.move?.from === "elbow" ? "elbow" : "wrist";
  return { parts: parts.filter((q) => q.tris.length).map((q) => ({ p: new Float32Array(q.p), n: new Float32Array(q.n!), uv: new Float32Array(q.uv), life: new Float32Array(q.life ?? new Array(q.p.length / 3).fill(0)), tris: new Uint32Array(q.tris), slot: q.slot, name: q.name, two: q.two, solid: q.solid, keep: q.keep, dim: q.dim })), head: L(["chest", 0, 0.075, 0]), pivot: [L([(w + "R") as "wristR", 0, 0, 0]), L([(w + "L") as "wristL", 0, 0, 0])], chest: L(["chest", 0, -0.02, 0.05]), vTop, cpu: cpu() - t0, later: o.later?.map((q) => after(o, q, kit.floor / kit.S, parts)) };
}
/** what is worn and what is under it, a moment later. What lies in their lap stays there */
function after(o: Person, then: Partial<Pose>, ground: number, first: Part[]) {
  const { parts } = assemble({ ...moment(o, then, ground), things: undefined }); let k = 0;
  return first.filter((q) => q.tris.length).map((q) => { if (q.name === "thing") return { p: new Float32Array(q.p), n: new Float32Array(q.n!) }; while (!parts[k].tris.length) k++; const b = parts[k++]; if (b.p.length !== q.p.length || b.name !== q.name) throw new Error(`${o.id}: ${q.name} came out differently (${q.p.length} ${b.p.length} ${b.name})`); return { p: new Float32Array(b.p), n: new Float32Array(b.n!) }; });
}
const moment = (o: Person, then: Partial<Pose>, ground: number): Person => ({ ...o, pose: { ...o.pose, ...then }, ground });
const lampAt = (k: Kit, a: Person["light"]["at"]) => (typeof a === "function" ? a(k) : k.at(a));
/** a thing: no body, nothing to wear */
function made(o: Person): Draped {
  const parts = o.make!().map((q) => (q.n ? q : crease(weld(q), 34)));
  return { parts: parts.map((q) => ({ p: new Float32Array(q.p), n: new Float32Array(q.n!), uv: new Float32Array(q.uv), life: new Float32Array(q.life ?? new Array(q.p.length / 3).fill(0)), tris: new Uint32Array(q.tris), slot: q.slot, paint: q.paint, name: q.name ?? "thing", two: q.two, solid: q.solid, keep: q.keep, dim: q.dim })), head: [0, 9, 0], pivot: o.turns?.at ?? [[0, 9, 0], [0, 9, 0]], chest: [0, 9, 0], vTop: new Array(12).fill(9), cpu: 0 };
}

/** how many triangles somebody is drawn with, finest first. Two by two they share their corners, so the coarser one of each two costs next to nothing to send */
export const LEVELS = [6000, 3400, 1400, 650, 280, 140, 72, 28];
/** what each named piece gets of 4600 triangles, and of 600. Whatever is left goes to the cloth */
const BUDGET: Record<string, [number, number]> = { head: [820, 64], handL: [340, 20], handR: [340, 20], footL: [130, 14], footR: [130, 14], hair: [440, 34], hat: [300, 38], lining: [40, 0], beard: [150, 10], slipper: [60, 8] }, CLOTH: [number, number] = [700, 230], THINGS = 1500;
const share = ([a, b]: [number, number], of: number) => (b ? b * (of / 600) ** (Math.log(a / b) / Math.log(4600 / 600)) : of > 1000 ? (a * of) / 4600 : 0);
type Live = Omit<Part, "tris"> & { tris: number[]; far?: boolean; later?: { p: ArrayLike<number>; n: ArrayLike<number> }[] };
const area = (q: Live) => { let s = 0; for (let t = 0; t < q.tris.length; t += 3) { const P = (i: number): V3 => [q.p[i * 3], q.p[i * 3 + 1], q.p[i * 3 + 2]], a = P(q.tris[t]), u = sub(P(q.tris[t + 1]), a), w = sub(P(q.tris[t + 2]), a); s += Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]) / 2; } return s; };
function thin(q: Live, want: number): Live {
  if (q.tris.length / 3 <= want) return q; const n = q.p.length / 3, uvw = q.slot === SLOT.face ? 0.5 : q.slot === SLOT.hair ? 0.12 : q.slot >= SLOT.top && q.slot <= SLOT.over ? 0.12 : 0, of = q.later ?? [], A = 5 + of.length * 6, at = new Float32Array(n * A), idx = new Uint32Array(q.tris), p = new Float32Array(q.p); for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) at[i * A + k] = q.n![i * 3 + k]; at[i * A + 3] = q.uv[i * 2]; at[i * A + 4] = q.uv[i * 2 + 1]; of.forEach((m, j) => { for (let k = 0; k < 3; k++) { at[i * A + 5 + j * 6 + k] = m.p[i * 3 + k] - q.p[i * 3 + k]; at[i * A + 8 + j * 6 + k] = m.n[i * 3 + k]; } }); }
  const nw = q.slot === SLOT.hair ? 0.16 : want < 200 ? 0.12 : 0.3, [r] = MeshoptSimplifier.simplifyWithAttributes(idx, p, 3, at, A, [nw, nw, nw, uvw, uvw, ...of.flatMap(() => [0.8, 0.8, 0.8, nw * 0.6, nw * 0.6, nw * 0.6])], null, want * 3, 1, q.name === "thing" || q.name === "light" || want < 200 ? [] : ["Prune"]);
  return { ...q, tris: r.length / 3 > want * 1.4 + (want < 30 ? 0 : 4) && want < 130 ? [...MeshoptSimplifier.simplifySloppy(idx, p, 3, null, want * 3, 1)[0]] : [...r] };
}
export async function build(o: Person, d: Draped): Promise<Built> {
  await MeshoptSimplifier.ready; const t1 = cpu(), parts: Live[] = d.parts.map((q) => ({ ...q, p: q.p as unknown as number[], uv: q.uv as unknown as number[], life: q.life as unknown as number[], tris: [...q.tris], share: 1 }));
  const lamps: V3[] = [];
  if (o.make) d = { ...d, light: o.light.at as V3 };
  else {
    const { kit, floor } = posed(o), lift: V3 = [0, o.legs === "dangle" ? 0 : -floor, 0], a = add(lampAt(kit, o.light.at), lift); d = { ...d, light: a }; for (const q of o.light.thing?.(a, kit) ?? []) { const c = q.n ? q : crease(weld(q), 38); parts.push({ ...c, name: "light", life: new Array(c.p.length / 3).fill(0) }); }
    // a moment later their light is where their hand is, and it still hangs straight down
    for (const then of o.later ?? []) lamps.push(add(lampAt(posed(moment(o, then, floor / kit.S)).kit, o.light.at), lift));
    if (d.later) parts.forEach((q, i) => { q.later = lamps.map((l, k) => d.later![k][i] ?? { p: Float32Array.from(q.p, (x, j) => x + l[j % 3] - a[j % 3]), n: q.n! }); });
  }
  const moments = lamps.map((_, k) => k);
  // rays against everything, once
  const all = (l: Live[], k = -1) => { const p: number[] = [], t: number[] = []; for (const q of l) { const b0 = p.length / 3; for (const x of k < 0 ? q.p : Array.from(q.later![k].p)) p.push(x); for (const i of q.tris) t.push(i + b0); } return new Bvh(p, t); }, shines = (q: Live) => q.slot === SLOT.glow || q.slot === SLOT.shade, solid = parts.filter((q) => !shines(q)), bald = solid.filter((q) => q.name !== "hair" && q.name !== "beard" && q.name !== "hat"), full = all(solid), shorn = all(bald), fuller = moments.map((k) => all(solid, k)), shorter = moments.map((k) => all(bald, k));
  for (const q of parts) {
    if (q.keep || shines(q)) continue; const count = q.tris.length / 3, some = new Uint8Array(count), two = !!q.two || !!q.dim, mask = q.slot === SLOT.face, painted = (i: number) => { const x = Math.abs(q.uv[i * 2] - 0.5) * 2.2, y = (q.uv[i * 2 + 1] - 0.5) * 2.6; return mask && x < 0.56 && y > -0.95 && y < 0.2; };
    for (const [tree, m] of [[full, { p: q.p, n: q.n! }], ...moments.map((k) => [fuller[k], q.later![k]])] as [Bvh, { p: ArrayLike<number>; n: ArrayLike<number> }][]) {
      const s = new Int8Array(q.p.length / 3).fill(-1), at = (l: ArrayLike<number>, i: number): V3 => [l[i * 3], l[i * 3 + 1], l[i * 3 + 2]], ok = (i: number) => (s[i] < 0 ? (s[i] = seen(tree, at(m.p, i), at(m.n, i), two, mask ? 1 : 2) ? 1 : 0) : s[i]), mean = (l: ArrayLike<number>, f: number[]) => [0, 1, 2].map((j) => (l[f[0] * 3 + j] + l[f[1] * 3 + j] + l[f[2] * 3 + j]) / 3) as V3;
      for (let t = 0; t < count; t++) { if (some[t]) continue; const f = [q.tris[t * 3], q.tris[t * 3 + 1], q.tris[t * 3 + 2]]; if (f.every(painted) || f.some(ok) || (!!q.two && seen(tree, mean(m.p, f), norm(mean(m.n, f)), two, 1))) some[t] = 1; }
    }
    q.tris = q.tris.filter((_, i) => some[Math.floor(i / 3)]);
  }
  // what is worn under something goes in a little where the other lies on it, further the fewer triangles there are to keep them apart. Else the robe comes through the shawl
  const worn = parts.filter((q) => q.two && q.slot >= SLOT.top && q.slot <= SLOT.over && q.name !== "hat" && q.tris.length), over = worn.map((q) => new Bvh(q.p, q.tris));
  const tuck = (q: Live, k: number): Live => { const w = worn.indexOf(q), skin = q.slot === SLOT.skin && !!q.solid; if ((w < 0 && !skin) || w === worn.length - 1) return q; const by = (skin ? [0.005, 0.01, 0] : [0.009, 0.02, 0.035])[k], p = Array.from(q.p), later = q.later?.map((m) => ({ p: Array.from(m.p), n: m.n })); for (const i of new Set(q.tris)) { const x = i * 3, n = q.n!, l = Math.hypot(n[x], n[x + 1], n[x + 2]) || 1, a = n[x] / l, b = n[x + 1] / l, c = n[x + 2] / l; for (let j = w + 1; j < over.length; j++) if (over[j].hit(p[x] - a * 0.006, p[x + 1] - b * 0.006, p[x + 2] - c * 0.006, a, b, c, 0.006 + by)) { p[x] -= a * by; p[x + 1] -= b * by; p[x + 2] -= c * by; for (const m of later ?? []) for (let k = 0; k < 3; k++) m.p[x + k] -= m.n[x + k] * by; break; } } return { ...q, p, later }; };
  const t2 = cpu(), rich = o.rich ?? 1, isThing = (q: Live) => q.name === "thing" || q.name === "light" || (!BUDGET[q.name ?? ""] && !!q.solid);
  /** what is left of each piece when all of them together may have `total` */
  const cut = (live: Live[], total: number, more: number): Live[] => {
    if (o.make) { const n = live.map((q) => q.tris.length / 3), a = live.map((q) => area(q) ** 0.5), w = live.map(() => 0); for (let left = total, k = 0; k < 6 && left > 20; k++) { const open = live.map((_, i) => (w[i] < n[i] ? a[i] : 0)), sum = open.reduce((s, x) => s + x, 0); if (!sum) break; open.forEach((x, i) => { w[i] = Math.min(n[i], w[i] + (left * x) / sum); }); left = total - w.reduce((s, x) => s + x, 0); } return live.map((q, i) => thin(q, Math.max(8, Math.round(w[i])))); }
    const named = live.map((q) => { const c = BUDGET[q.name ?? ""]; if (!c) return null; const same = live.filter((x) => x.name === q.name), a = area(q) / same.reduce((s, x) => s + area(x), 0); return Math.min(q.tris.length / 3, Math.round(share(c, total) * more * a)); });
    const most = (THINGS * total) / 4600, small = live.map((q, i) => (named[i] === null && isThing(q) ? Math.min(q.tris.length / 3, (400 * total) / 4600) : null)), t = small.reduce((a: number, x) => a + (x ?? 0), 0); small.forEach((x, i) => { if (x !== null) small[i] = t > most ? Math.max(12, Math.round((x * most) / t)) : Math.max(12, Math.round(x)); });
    const spent = named.reduce((s: number, x) => s + (x ?? 0), 0) + small.reduce((s: number, x) => s + (x ?? 0), 0), cl = live.map((q, i) => (named[i] === null && small[i] === null ? Math.pow(area(q), 0.8) : 0)), sum = cl.reduce((a, x) => a + x, 0) || 1;
    return live.map((q, i) => { const w = Math.round(named[i] ?? small[i] ?? Math.max(share(CLOTH, total) * more, total * more - spent) * (cl[i] / sum)); return w <= 0 ? { ...q, tris: [] } : thin(q, Math.max(4, w)); });
  };
  /** corners for some levels: the ones their triangles use, once each */
  const gather = (levels: { level: number; parts: Live[] }[], moves = false): { mesh: Mesh; of: Live[] } => {
    const ids = new Map<number[], Map<number, number>>(), from: [Live, number][] = [], out = levels.map(({ level, parts: l }) => ({ level, tris: new Uint32Array(l.flatMap((q) => { let m = ids.get(q.p); if (!m) ids.set(q.p, (m = new Map())); return q.tris.map((i) => { const k = i * 16 + q.slot; let j = m.get(k); if (j === undefined) { m.set(k, (j = from.length)); from.push([q, i]); } return j; }); })) }));
    const nv = from.length, M: Mesh = { p: new Float32Array(nv * 3), n: new Float32Array(nv * 3), uv: new Float32Array(nv * 2), slot: new Uint8Array(nv), paint: new Uint8Array(nv), ao: new Float32Array(nv).fill(1), glow: new Float32Array(nv), life: new Float32Array(nv), levels: out, later: moves && moments.length ? moments.map(() => ({ p: new Float32Array(nv * 3), n: new Float32Array(nv * 3), ao: new Float32Array(nv).fill(1), glow: new Float32Array(nv) })) : undefined };
    from.forEach(([q, i], j) => { const N = norm([q.n![i * 3], q.n![i * 3 + 1], q.n![i * 3 + 2]]); for (let k = 0; k < 3; k++) { M.p[j * 3 + k] = q.p[i * 3 + k]; M.n[j * 3 + k] = N[k]; } M.uv[j * 2] = q.uv[i * 2] ?? 0; M.uv[j * 2 + 1] = q.uv[i * 2 + 1] ?? 0; M.slot[j] = q.slot; M.paint[j] = q.paint ?? 0; M.life[j] = q.life?.[i] ?? 0; M.later?.forEach((m, e) => { const l = q.later?.[e] ?? { p: q.p, n: q.n! }, u = norm([l.n[i * 3], l.n[i * 3 + 1], l.n[i * 3 + 2]]); for (let k = 0; k < 3; k++) { m.p[j * 3 + k] = l.p[i * 3 + k]; m.n[j * 3 + k] = u[k]; } }); }); return { mesh: M, of: from.map((x) => x[0]) };
  };
  /** the light at each corner, asked for with rays */
  const lit = ({ mesh: M, of }: { mesh: Mesh; of: Live[] }, rays: number): Mesh => {
    const sz = o.light.size ?? 0.03, light = (m: { p: ArrayLike<number>; n: ArrayLike<number>; ao: Float32Array; glow: Float32Array }, tree: Bvh, less: Bvh, from: V3) => of.forEach((q, i) => {
      if (shines(q)) return; const N: V3 = [m.n[i * 3], m.n[i * 3 + 1], m.n[i * 3 + 2]], p: V3 = [m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2]], open = q.slot === SLOT.face ? Math.max(0.36, 0.25 * openness(tree, p, N, rays, 0.6, null) + 0.75 * openness(less, p, N, rays, 0.6, null)) : openness(tree, p, N, rays, 0.6, null);
      m.ao[i] = q.dim ? 0.22 : open; m.glow[i] = ((q.dim ? 0.15 : 1) * lamp(tree, p, N, from, sz, open) * (o.light.power ?? 1)) / 40; });
    light(M, full, shorn, d.light!); M.later?.forEach((m, k) => light(m, fuller[k], shorter[k], lamps[k])); return M;
  };
  /** the light of a few corners that stand for many: the middle of what falls on the patch of the same cloth round each of them */
  const settled = ({ mesh: M, of }: { mesh: Mesh; of: Live[] }, fine: Mesh, reach: number): Mesh => {
    const n = of.length, sum = Array.from({ length: n }, () => [0, 0, 0]), plain = (s: number) => (s === SLOT.face ? SLOT.skin : s), off = (i: number, j: number) => { let e = 0, f = 0; for (let k = 0; k < 3; k++) { e += (M.p[i * 3 + k] - fine.p[j * 3 + k]) ** 2; f += M.n[i * 3 + k] * fine.n[j * 3 + k]; } return e * (2.2 - f) + 1e-6 * (1 - f); }, dull = (s: number) => s !== SLOT.glow && s !== SLOT.shade;
    for (let j = 0; j < fine.slot.length; j++) { if (!dull(fine.slot[j])) continue; let best = -1, bd = reach * reach; for (let i = 0; i < n; i++) if (M.slot[i] === plain(fine.slot[j])) { const e = off(i, j); if (e < bd) { bd = e; best = i; } } if (best >= 0) { const s = sum[best]; s[0]++; s[1] += fine.ao[j]; s[2] += fine.glow[j]; } }
    for (let i = 0; i < n; i++) { if (!dull(M.slot[i])) continue; const s = sum[i]; if (s[0] > 1) { M.ao[i] = s[1] / s[0]; M.glow[i] = s[2] / s[0]; continue; } let best = 0, bd = 1e9; for (let j = 0; j < fine.slot.length; j++) if (dull(fine.slot[j])) { const e = off(i, j); if (e < bd) { bd = e; best = j; } } M.ao[i] = fine.ao[best]; M.glow[i] = fine.glow[best]; } return M;
  };
  if (o.make) { // things are only ever seen from near by, so they stop at the fourth
    const l0 = cut(parts, 4400, 1), l1 = cut(l0, 2400, 1), l2 = cut(l1, 1100, 1), l3 = cut(l2, 500, 1), meshes = [lit(gather([l0, l1, l2, l3].map((q, level) => ({ level, parts: q }))), 40)];
    return { id: o.id, meshes, light: d.light!, head: d.head, pivot: d.pivot, axis: norm(o.turns?.axis ?? [1, 0, 0]), chest: d.chest, height: 1, vTop: d.vTop, stats: `${o.id}: ${meshes.flatMap((m) => m.levels.map((l) => l.tris.length / 3)).join(" ")} triangles, ${meshes.map((m) => m.slot.length).join(" ")} corners` };
  }
  /* close: every fold. A little way off: the same, with things as the plain solids they are. Further: one skin over all of it */
  const whole = parts.filter((q) => q.tris.length), near0 = whole.map((q) => tuck(q, 0)), l0 = cut(near0, LEVELS[0], rich), l1 = cut(l0, LEVELS[1], Math.sqrt(rich)), mid0 = whole.map((q) => tuck(q, 1)), l2 = cut(mid0, LEVELS[2], 1), plain = whole.filter(isThing).flatMap((q) => proxy(q as Bit, 1, (x, w) => thin(x as Live, w) as Bit)) as Live[], cost = (l: Live[]) => l.reduce((a, q) => a + q.tris.length / 3, 0), l3 = [...plain, ...cut(l2.filter((q) => !isThing(q)), Math.max(330, LEVELS[3] - cost(plain)), 1)];
  const bare = (whole.filter(isThing).flatMap((q) => proxy(q as Bit, 2, (x, w) => thin(x as Live, w) as Bit)) as Live[]).map((q) => ({ q, a: area(q) * (shines(q) ? 3 : 1) })).sort((a, b) => b.a - a.a), some = (of: number) => { let left = of; return bare.filter(({ q }) => (q.tris.length / 3 <= left ? ((left -= q.tris.length / 3), true) : false)).map((x) => x.q); };
  const far = LEVELS.slice(4).map((n) => some(n * (n > 100 ? 0.4 : 0.25))), skins = (await blob(whole.filter((q) => !isThing(q) && !q.dim) as Bit[], d.head, far.map((s, k) => LEVELS[k + 4] - cost(s)))) as Live[][], at = (k: number) => ({ level: k + 4, parts: [...far[k], ...skins[k]] });
  const A = lit(gather([{ level: 0, parts: l0 }, { level: 1, parts: l1 }], true), 40), B = lit(gather([{ level: 2, parts: l2 }, { level: 3, parts: l3 }]), 24), meshes = [A, B, settled(gather([at(0), at(1)]), B, 0.11), settled(gather([at(2), at(3)]), B, 0.2)], t3 = cpu(); let h = 0; for (let i = 1; i < A.p.length; i += 3) h = Math.max(h, A.p[i]);
  return { id: o.id, meshes, light: d.light!, head: d.head, pivot: d.pivot, axis: norm(o.move?.axis ?? [1, 0, 0]), chest: d.chest, height: h, vTop: d.vTop, later: lamps.length ? lamps : undefined, stats: `${o.id}: ${meshes.flatMap((m) => m.levels.map((l) => l.tris.length / 3)).join(" ")} triangles, ${meshes.map((m) => m.slot.length).join(" ")} corners; cpu dress ${(d.cpu / 1000).toFixed(1)}s cull ${((t2 - t1) / 1000).toFixed(1)}s light ${((t3 - t2) / 1000).toFixed(1)}s` };
}
const cpu = () => { const c = process.cpuUsage(); return (c.user + c.system) / 1000; };
