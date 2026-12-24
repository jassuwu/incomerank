import { describe, expect, test } from "bun:test";
import { pack, squeeze, type Shape } from "../src/ride/bake/pack";
import { headOf, read, unpack, type Field } from "../src/ride/unpack";
import people from "../src/ride/people.json";

const rnd = (() => { let s = 7; return () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0), ((s ^ (s >>> 13)) >>> 0) / 2 ** 32); })();
const PLACE: Field[] = [[0, "i16", 1, "on"], [2, "i16", 1, "mid"], [4, "i16", 1, "same"], [6, "u8", 1, "same"], [7, "i8", 1, "mid"]];
/** any surface at all: a sheet with holes in it, a tube, and some triangles that belong to nobody, over random corners */
function thing(who: number, w: number, h: number, round: boolean): Shape {
  const corners = new Uint8Array(w * h * 8 + 24), dv = new DataView(corners.buffer), index: number[] = [], id = (i: number, j: number) => (round ? i % w : i) + j * w;
  for (let i = 0; i < w * h + 3; i++) { for (let k = 0; k < 3; k++) dv.setInt16(i * 8 + k * 2, Math.round((rnd() - 0.5) * 65534), true); dv.setUint8(i * 8 + 6, Math.floor(rnd() * 256)); dv.setInt8(i * 8 + 7, Math.round((rnd() - 0.5) * 254)); }
  for (let j = 0; j + 1 < h; j++) for (let i = 0; i + (round ? 0 : 1) < w; i++) { if (rnd() < 0.08) continue; index.push(id(i, j), id(i + 1, j), id(i, j + 1)); if (rnd() < 0.95) index.push(id(i + 1, j), id(i + 1, j + 1), id(i, j + 1)); }
  index.push(w * h, w * h + 1, w * h + 2, 0, 1, 2, 0, 1, 2); const half = index.filter((_, i) => Math.floor(i / 3) % 2 === 0); return { who, corners, levels: [{ level: 0, index: new Uint32Array(index) }, { level: 3, index: new Uint32Array(half) }] };
}
/** a triangle by what its corners say, whichever comes first */
const told = (corners: Uint8Array, index: Uint32Array, stride: number, at = 0, n = index.length) => { const out: string[] = []; for (let t = at; t < at + n; t += 3) { const c = [0, 1, 2].map((k) => Buffer.from(corners.subarray(index[t + k] * stride, (index[t + k] + 1) * stride)).toString("hex")), least = c.indexOf([...c].sort()[0]); out.push(c[least] + c[(least + 1) % 3] + c[(least + 2) % 3]); } return out.sort(); };

describe("the packed people", () => {
  test("numbers come back as they went in", () => {
    const lists = [[], [5], Array(9000).fill(0), Array.from({ length: 5000 }, () => Math.floor(rnd() * 256)), Array.from({ length: 20000 }, () => Math.min(255, Math.floor(-Math.log(rnd() + 1e-9) * 6))), Array.from({ length: 70000 }, (_, i) => (i === 33333 ? 255 : 1))].map((l) => new Uint8Array(l));
    for (const l of lists) { const s = squeeze(l); expect(Bun.hash(read(s, l.length))).toBe(Bun.hash(l)); } expect(squeeze(lists[2]).length).toBeLessThan(20); expect(squeeze(lists[5]).length).toBeLessThan(120);
  });

  test("any surface comes back with every triangle it had, facing the same way, whoever it is", () => {
    const shapes = [thing(3, 14, 9, false), thing(0, 11, 7, true), thing(9, 3, 3, false)], u = unpack(pack(shapes, 8, PLACE).buffer); expect(u.stride).toBe(8); expect(u.levels.map((l) => [l.who, l.level])).toEqual([[3, 0], [3, 3], [0, 0], [0, 3], [9, 0], [9, 3]]);
    let k = 0; for (const s of shapes) for (const l of s.levels) { const m = u.levels[k++]; expect(told(u.corners, u.index, 8, m.at, m.count)).toEqual(told(s.corners, l.index, 8)); }
  });

  test("numbers that are kept coarsely are never further off than half a step", () => {
    const s = thing(1, 12, 12, false), coarse: Field[] = [[0, "i16", 16, "on"], [2, "i16", 16, "on"], [4, "i16", 16, "on"], [6, "u8", 17, "mid"], [7, "i8", 3, "mid"]], u = unpack(pack([s], 8, coarse).buffer), all = (c: Uint8Array, at: number, wide: boolean) => { const d = new DataView(c.buffer, c.byteOffset, c.byteLength), o: number[] = []; for (let i = 0; i < c.length / 8; i++) o.push(wide ? d.getInt16(i * 8 + at, true) : d.getUint8(i * 8 + at)); return o.sort((a, b) => a - b); };
    const used = new Set(s.levels[0].index), kept = new Uint8Array([...used].flatMap((i) => [...s.corners.subarray(i * 8, i * 8 + 8)])); for (const [at, wide, most] of [[0, true, 15], [6, false, 9]] as const) { const a = all(kept, at, wide), b = all(u.corners, at, wide); expect(a.length).toBe(b.length); expect(Math.max(...a.map((x, i) => Math.abs(x - b[i])))).toBeLessThanOrEqual(most); }
  });

  test("a file from before the way it is written changed is refused, not drawn", () => {
    const p = pack([thing(1, 5, 5, false)], 8, PLACE), n = new DataView(p.buffer).getUint32(0, true), head = new TextDecoder().decode(p.subarray(4, 4 + n)), old = new Uint8Array(p.length); old.set(p); old.set(new TextEncoder().encode(head.replace(/"way":\d/, '"way":1')), 4); expect(() => unpack(old.buffer)).toThrow("another way");
  });

  test("everybody is in the three files, at every level", async () => {
    const files = await Promise.all(["people", "people-fine", "people-last"].map((n) => Bun.file(new URL(`../src/ride/${n}.bin`, import.meta.url).pathname).arrayBuffer())), all = files.flatMap((f) => headOf(f).head.shapes), has = (who: number) => all.filter((s) => s.who === who).flatMap((s) => s.levels.map((l) => l.level)).sort();
    people.people.forEach((p, who) => expect(has(who)).toEqual(p.name === "me" ? [0, 1] : p.light && "face" in p ? [...Array(people.levels).keys()] : [0, 1, 2, 3]));
    for (const f of [...files, await Bun.file(new URL("../src/ride/hand.bin", import.meta.url).pathname).arrayBuffer()]) { const u = unpack(f); expect(u.index.every((i) => i < u.corners.length / u.stride)).toBe(true); }
  });
});
