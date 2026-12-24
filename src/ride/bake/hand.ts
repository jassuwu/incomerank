/** bun hand.ts: the hand out of me.ts → ../hand.bin. On its own, so that nobody else has to be made again for it. About ten seconds. */
import { writeFileSync } from "node:fs";
import { HAND } from "./me"; import { sculpt } from "./sculpt"; import { pack } from "./pack"; import { CORNER, SPAN } from "../hand"; import type { Field } from "../unpack";

const t0 = performance.now(), c = await sculpt(HAND(), [Number(process.argv[2]) || 6400]), n = c.zone.length, b = new Uint8Array(n * CORNER), dv = new DataView(b.buffer), byte = (x: number) => Math.round(Math.min(1, Math.max(0, x)) * 255);
for (let i = 0; i < n; i++) {
  const o = i * CORNER, N = c.n.subarray(i * 3, i * 3 + 3), l = Math.abs(N[0]) + Math.abs(N[1]) + Math.abs(N[2]) || 1; let x = N[0] / l, z = N[2] / l; if (N[1] < 0) { const w = x; x = (1 - Math.abs(z)) * (w < 0 ? -1 : 1); z = (1 - Math.abs(w)) * (z < 0 ? -1 : 1); }
  for (let k = 0; k < 3; k++) { const q = c.p[i * 3 + k] / SPAN; if (Math.abs(q) > 1) throw new Error("it is bigger than SPAN"); dv.setInt16(o + k * 2, Math.round(q * 32767), true); }
  b[o + 6] = c.zone[i]; b[o + 7] = byte(c.ao[i]); dv.setInt8(o + 8, Math.round(x * 127)); dv.setInt8(o + 9, Math.round(z * 127)); b[o + 10] = byte(Math.sqrt(c.lamp[i] / 40));
}
const FIELDS: Field[] = [[0, "i16", 6, "on"], [2, "i16", 6, "on"], [4, "i16", 6, "on"], [6, "u8", 1, "same"], [7, "u8", 5, "mid"], [8, "i8", 3, "mid"], [9, "i8", 3, "mid"], [10, "u8", 4, "mid"]];
const out = pack([{ who: 0, corners: b, levels: c.levels.map((index, level) => ({ level, index })) }], CORNER, FIELDS); writeFileSync(`${import.meta.dir}/../hand.bin`, out);
console.log(`${n} corners, ${c.levels[0].length / 3} triangles, ${(out.length / 1000).toFixed(1)} kB, ${((performance.now() - t0) / 1000).toFixed(0)} s`);
