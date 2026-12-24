/**
 * Does each part behave like the thing it is meant to be? One table, a few seconds.
 *   bun scripts/sound/check.ts [voices|rooms|wind|cost]
 */
import world from "../../src/data/world.json";
import who from "../../src/data/who.json";
import { below } from "../../src/lib/crowd";
import { PARTS, figuresWithin, rawEngine, renderEvening } from "../../src/lib/evening";
import { ride } from "./ride";

const W = world as any, want = process.argv[2], on = (k: string) => !want || want === k, dB = (p: number) => 10 * Math.log10(p + 1e-20);
/** Power at one frequency, over many short windows. */
const power = (x: Float32Array, fs: number, f: number, N = 2048) => {
  const w = (2 * Math.PI * f) / fs, c = 2 * Math.cos(w); let t = 0, n = 0;
  for (let o = 0; o + N <= x.length; o += N, n++) { let a = 0, b = 0; for (let i = 0; i < N; i++) { const y = x[o + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)) + c * a - b; b = a; a = y; } t += a * a + b * b - c * a * b; }
  return t / n;
};

if (on("voices")) {
  // Byrne et al. 1994, third-octave levels of speech averaged over a dozen languages
  const FC = [160, 250, 400, 630, 1000, 1600, 2500, 4000, 6300], BY = [56.8, 60.3, 62.1, 60.5, 53.7, 52, 48.1, 45.6, 44.3], e = rawEngine(W, undefined, 48000, 5), P = FC.map(() => 0);
  console.log("how deep a voice's level moves, by speed (Hz)\n          1     1.4    2     2.8    4     5.6    8     11   | silent");
  for (let k = 0; k < 4; k++) {
    const { out, fs } = e.talk(k, 14); FC.forEach((f, j) => { for (const m of [-0.12, 0, 0.12]) P[j] += power(out, fs, f * 2 ** m) * f; });
    const hop = fs / 100, env: number[] = []; for (let i = 0; i + hop < out.length; i += hop) { let s = 0; for (let j = 0; j < hop; j++) s += out[i + j] ** 2; env.push(Math.sqrt(s / hop)); }
    const m = env.reduce((a, b) => a + b) / env.length, N = env.length;
    const row = [1, 1.41, 2, 2.83, 4, 5.66, 8, 11.3].map((f) => { let t = 0; for (let g = f / 1.19; g < f * 1.19; g += 100 / N) { let a = 0, b = 0; env.forEach((v, i) => { a += (v / m - 1) * Math.cos((2 * Math.PI * g * i) / 100); b += (v / m - 1) * Math.sin((2 * Math.PI * g * i) / 100); }); t += ((a * a + b * b) * 2) / N / N; } return Math.sqrt(t); });
    console.log(["even   ", "tones  ", "stress ", "morae  "][k], row.map((v) => v.toFixed(2).padStart(6)).join(" "), "|", ((env.filter((v) => v < m * 0.05).length / N) * 100).toFixed(0) + "%");
  }
  const d = P.map(dB), off = d.reduce((a, v, i) => a + v - BY[i], 0) / d.length;
  console.log("voice spectrum minus Byrne, dB: " + FC.map((f, i) => `${f}:${(d[i] - off - BY[i]).toFixed(1)}`).join("  "));
}
if (on("rooms")) {
  const e = rawEngine(W); // Schroeder: add the energy up backwards and see how fast it falls
  for (const [name, rt] of [["next to you", 0], ["the bottom, asked for 1.5", 1.5], ["your floor, doors open, asked for 5.7", 5.7]] as const) {
    const { out, fs } = e.clap(rt, Math.max(1, rt * 0.7)), c = new Float64Array(out.length); let s = 0; for (let i = out.length - 1; i >= 0; i--) c[i] = s += out[i] ** 2;
    const at = (d: number) => c.findIndex((v) => dB(v / c[0]) < d) / fs; console.log(`dies away in ${((at(-25) - at(-5)) * 3).toFixed(2)} s: ${name}`);
  }
}
if (on("wind")) {
  const s = renderEvening({ world: W, seconds: 4, at: (t) => ({ daily: 9000 * 1.05 ** t, speed: 0.4 }), moments: [], mix: PARTS.map((p) => (p === "wind" ? 1 : 0)) }).left.subarray(96_000);
  const p = [63, 125, 250, 500, 1000, 2000].map((f) => { let t = 0; for (const m of [-0.3, -0.15, 0, 0.15, 0.3]) t += power(s, 48000, f * 2 ** m, 4096); return dB(t); });
  console.log("wind, density by octave from 63 Hz:", p.map((v) => (v - p[0]).toFixed(1)).join("  "), ` slope ${((p[5] - p[0]) / Math.log10(2000 / 63)).toFixed(1)} dB a decade`);
}
if (on("cost")) {
  const e = rawEngine(W, who as any), a = new Float32Array(128), b = new Float32Array(128);
  for (const [d, v] of [[3.8, 0], [6, 0.3], [197, 0], [8000, 0.4]]) {
    const t: number[] = [];
    for (let i = 0; i < 3000; i++) { const z = Math.log10(d) + ((v * i * 128) / 48000) * 0.1; if (i % 6 === 0) e.send(["at", z, v, 0, figuresWithin(W, 10 ** z), below(W.cdfNom, 10 ** z)]); const t0 = performance.now(); e.process(a, b); t.push(performance.now() - t0); }
    const s = t.slice(800).sort((x, y) => x - y), q = (p: number) => ((s[Math.floor(p * s.length)] / (128 / 48)) * 100).toFixed(2) + "%";
    console.log(`$${d} a day at ${v} decades/s: ${q(0.1)} of this core at its least disturbed, ${q(0.5)} in the middle`);
  }
  // the busiest second is the one that would crackle
  for (const [what, R] of [["the snap", ride(W, 19.6, 3.8)], ["and all the way up", ride(W, 19.6, 3.8, { away: true })]] as const) {
  const F = R.marks[0].t, g = rawEngine(W, who as any), due = [...R.moments].sort((x, y) => x[0] - y[0]), sec: number[][] = [], up = (t: number) => Math.log10(1 + R.at(t).daily);
  for (let i = 0; (i * 128) / 48000 < R.seconds; i++) {
    const t = (i * 128) / 48000, f = R.at(t); if (i % 6 === 0) g.send(["at", Math.log10(f.daily), f.speed ?? (up(t + 0.01) - up(t)) * 100, 0, f.near!, below(W.cdfNom, f.daily)]);
    while (due.length && due[0][0] <= t) { const [, k, d] = due.shift()!; g.send([k === "goOn" ? "on" : k, Math.log10(d ?? 1)]); }
    const t0 = performance.now(); g.process(a, b); if (t >= F) (sec[Math.floor(t - F)] ??= []).push(performance.now() - t0);
  }
  const of = (p: number) => sec.map((x) => ((x.sort((c, d) => c - d)[Math.floor(x.length * p)] / (128 / 48)) * 100).toFixed(1)).join(" ");
  console.log(`${what}, second by second, % of this core\n  least disturbed ${of(0.1)}\n  in the middle   ${of(0.5)}`);
  }
}
