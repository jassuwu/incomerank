import { expect, test } from "bun:test";
import world from "../src/data/world.json";
import whoData from "../src/data/who.json";
import type { WorldData } from "../src/lib/types";
import { figureCount, lastFigureIncome, type WhoData } from "../src/lib/crowd";
import { PARTS, chordOf, engineSource, figuresWithin, noteOf, rawEngine, renderEvening, toWav, type Moment } from "../src/lib/evening";
import { ride } from "../scripts/sound/ride";
import { HOLD, MOON } from "../src/ride/path";

const W = world as unknown as WorldData, WHO = whoData as unknown as WhoData;
const lg = Math.log10, dB = (x: number) => 20 * lg(x + 1e-12);
const rms = (x: Float32Array, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
const peak = (x: Float32Array) => x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
/** A few seconds standing at one height. */
const stand = (daily: number, seconds: number, moments: Moment[] = [], only?: (typeof PARTS)[number], seed = 7) =>
  renderEvening({ world: W, who: WHO, seconds, at: () => ({ daily }), moments, seed, mix: only && PARTS.map((p) => (p === only ? 1 : 0)) });

/* ── the data is the music ── */

test("everyone alive is in the chord once", () => {
  expect(chordOf(W).reduce((a, n) => a + n.figures, 0)).toBeCloseTo(figureCount(W), 3);
});

test("ten times the money is one octave, and the ends are where the story says", () => {
  expect(noteOf(1)).toBe(110);
  expect(noteOf(500) / noteOf(50)).toBeCloseTo(2, 9);
  const at = (daily: number) => chordOf(W).reduce((a, n) => (Math.abs(n.z - lg(daily)) < Math.abs(a.z - lg(daily)) ? n : a)).hz;
  expect(at(3.8)).toBe(165); //                       the median person: E
  expect(at(lastFigureIncome(W))).toBe(165 * 16); //  the last figure: E, four octaves up
  expect(noteOf(120e6)).toBeGreaterThan(20_000); //   Bezos: past people
  expect(noteOf(120e6)).toBeLessThan(45_000); //      but not past dogs
  expect(noteOf(1360e6)).toBeGreaterThan(45_000); //  Musk: past dogs
});

test("the crowd thins the way the figures do", () => {
  const n = [3.8, 197, 1000, 8000, 51_000].map((d) => figuresWithin(W, d));
  for (let i = 1; i < n.length; i++) expect(n[i]).toBeLessThan(n[i - 1]);
  expect(n[4]).toBeLessThan(1);
});

/* ── safe to put on headphones ── */

test("a whole ride never clips, clicks or breaks", () => {
  const R = ride(W, 19.6, 3.8), s = renderEvening({ ...R, world: W, who: WHO, sampleRate: 48000 });
  for (const c of [s.left, s.right]) {
    let jump = 0; for (let i = 1; i < c.length; i++) { if (!Number.isFinite(c[i])) throw new Error(`not a number at ${i}`); jump = Math.max(jump, Math.abs(c[i] - c[i - 1])); }
    expect(dB(peak(c))).toBeLessThan(-2);
    expect(jump).toBeLessThan(0.45);
  }
  expect(rms(s.left, 0, 480)).toBeLessThan(0.01); // comes up from nothing
}, 120_000);

test("muting fades to nothing without a step", () => {
  const e = rawEngine(W, WHO), a = new Float32Array(24000), b = new Float32Array(24000);
  e.send(["at", 0.5, 0, 0, 9000, 0.4]); e.process(a, b); e.process(a, b);
  const before = rms(a); e.send(["mute", 1]); e.process(a, b);
  expect(rms(a, 0, 480)).toBeGreaterThan(before * 0.2);
  expect(rms(a, 20_000)).toBeLessThan(before * 0.001);
}, 120_000);

test("nonsense from a caller changes nothing", () => {
  const e = rawEngine(W), a = new Float32Array(4800), b = new Float32Array(4800);
  e.send(["at", 0.5, 0, 0, 9000, 0.4]);
  for (const k of ["toString", "constructor", "nope"]) e.send([k, 1]);
  e.send(["at", 9.1, 99, 0, 0, 1]); e.send(["at", -2, -99, 0, 0, 0]);
  e.process(a, b); expect(a.every(Number.isFinite)).toBe(true);
}, 120_000);

test("same seed, same evening", () => {
  const a = stand(3.8, 0.6), b = stand(3.8, 0.6), c = stand(3.8, 0.6, [], undefined, 8);
  const same = (x: Float32Array, y: Float32Array) => x.every((v, i) => v === y[i]);
  expect(same(a.left, b.left)).toBe(true); expect(same(a.left, c.left)).toBe(false);
}, 120_000);

test("the text the audio thread gets stands on its own", () => {
  const make = new Function(`return (${engineSource()})`)(), notes = chordOf(W);
  const e = make(44100, { notes, tongues: [[1, 0, 0, 0]] }, 3), a = new Float32Array(512), b = new Float32Array(512);
  e.send(["at", 0.5, 0, 0, 9000, 0.4]); for (let i = 0; i < 40; i++) e.process(a, b);
  expect(rms(a)).toBeGreaterThan(0.001);
}, 120_000);

/* ── the voices are voices ── */

/** Formants by linear prediction: what a phonetician's software does to a recording. */
function formants(x: Float32Array, fs: number, order = 12): number[] {
  const n = 4096, s = new Float64Array(n), from = x.length - n - 500;
  for (let i = 0; i < n; i++) s[i] = (x[from + i] - 0.97 * x[from + i - 1]) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
  const r = Array.from({ length: order + 1 }, (_, k) => { let t = 0; for (let i = k; i < n; i++) t += s[i] * s[i - k]; return t; });
  let a = [1], err = r[0] * 1.000001;
  for (let i = 1; i <= order; i++) { let k = 0; for (let j = 0; j < i; j++) k -= a[j] * r[i - j]; k /= err; const b = a.concat(0); a = b.map((v, j) => v + k * (b[i - j] ?? 0)); err *= 1 - k * k; }
  const env = (f: number) => { let re = 0, im = 0; const w = (2 * Math.PI * f) / fs; a.forEach((c, k) => { re += c * Math.cos(w * k); im -= c * Math.sin(w * k); }); return -Math.log(re * re + im * im); };
  const out: number[] = []; for (let f = 150; f < 4200; f += 5) if (env(f) > env(f - 5) && env(f) >= env(f + 5)) out.push(f);
  return out;
}

const lab = rawEngine(W, undefined, 48000, 11); // one throat for all of it, they take a moment to warm up

test("vowels sit where Peterson & Barney measured them", () => {
  const e = lab, off: number[] = [];
  for (const v of ["i", "I", "E", "A", "a", "O", "U", "u", "V"]) {
    const { out, fs, chart } = e.vowel(v, 1, 110, 0.5), got = formants(out, fs);
    for (let k = 0; k < 2; k++) { const near = got.reduce((a, f) => (Math.abs(f - chart[k]) < Math.abs(a - chart[k]) ? f : a), 0); off.push(Math.abs(near / chart[k] - 1)); if (process.env.SHOW) console.log(v, "F" + (k + 1), "chart", chart[k], "measured", near); }
  }
  expect(off.reduce((a, b) => a + b) / off.length).toBeLessThan(0.06);
}, 120_000);

/** How deep a voice's loudness moves between two speeds, in Hz. 1 is all the way. */
function depth(x: Float32Array, fs: number, from: number, to: number): number {
  const hop = Math.round(fs / 100), env: number[] = []; for (let i = 0; i + hop < x.length; i += hop) env.push(rms(x, i, i + hop));
  const n = env.length, m = env.reduce((a, b) => a + b) / n; let p = 0;
  for (let g = from; g < to; g += 100 / n) { let re = 0, im = 0; for (let i = 0; i < n; i++) { const w = (2 * Math.PI * g * i) / 100; re += (env[i] / m - 1) * Math.cos(w); im += (env[i] / m - 1) * Math.sin(w); } p += ((re * re + im * im) * 2) / n / n; }
  return Math.sqrt(p);
}

test("all four rhythms move at the speed of speech, three to six syllables a second", () => {
  for (let k = 0; k < 4; k++) {
    const { out, fs } = lab.talk(k, 14), [phrase, syllable, buzz] = [depth(out, fs, 0.7, 1.4), depth(out, fs, 3, 6), depth(out, fs, 10, 20)];
    if (process.env.SHOW) console.log("rhythm", k, phrase.toFixed(2), syllable.toFixed(2), buzz.toFixed(2));
    expect(syllable).toBeGreaterThan(0.25); expect(syllable).toBeGreaterThan(buzz * 1.2); expect(phrase).toBeLessThan(0.6); // people do also stop for breath
  }
}, 120_000);

/* ── the story ── */

test("it gets quieter as people run out", () => {
  const l = [3.8, 1000, 51_000].map((d) => { const s = stand(d, 2.5, [], "crowd").left; return rms(s, 60_000); });
  expect(l[0]).toBeGreaterThan(l[1] * 3); expect(l[2]).toBeLessThan(l[1] * 0.1 + 1e-6);
}, 120_000);

test("one tick is one percent of everyone, and past the 99th there are none", () => {
  // a tick is there every evening. Somebody's fork on a plate, which is as loud, isn't
  const count = (a: number, b: number) => Math.min(...[1, 2, 3, 4].map((seed) => once(a, b, seed))), once = (a: number, b: number, seed: number) => {
    const { left } = renderEvening({ world: W, seconds: 3, seed, at: (t) => ({ daily: 10 ** (a + ((b - a) * Math.min(t, 2.5)) / 2.5) }), moments: [], mix: PARTS.map((p) => (p === "moments" ? 1 : 0)) });
    let n = 0, quiet = 9999; for (let i = 0; i < left.length; i++) { if (Math.abs(left[i]) > 0.012) { if (quiet > 1200) n++; quiet = 0; } else quiet++; } return n;
  };
  expect(count(lg(300), lg(30_000))).toBe(0);
  const n = count(lg(20), lg(60)); expect(n).toBeGreaterThan(6); expect(n).toBeLessThan(14); // 82nd to 92nd
}, 120_000);

test("the dog hears Bezos. nobody hears Musk", () => {
  const heard = (d: number) => dB(rms(stand(1e6, 2, [[0.3, "name", d]], "moments").left, 24_000));
  expect(heard(120e6)).toBeGreaterThan(heard(1360e6) + 6);
}, 120_000);

test("a WAV is a WAV", () => {
  const b = toWav(new Float32Array([0, 1]), new Float32Array([0, -1]), 48000);
  expect(b.length).toBe(44 + 12); expect(String.fromCharCode(...b.slice(0, 4))).toBe("RIFF"); expect([b[50], b[51], b[52]]).toEqual([255, 255, 127]);
});

/* ── the snap ── */

const only = (...parts: (typeof PARTS)[number][]) => PARTS.map((p) => (parts.includes(p) ? 1 : 0));
/** The two ears, from `from` seconds on, never broken, never loud, never a step. */
function sound(R: Parameters<typeof renderEvening>[0], from = 0) {
  const s = renderEvening(R), a = Math.round(from * s.sampleRate);
  for (const c of [s.left, s.right]) {
    let jump = 0; for (let i = a + 1; i < c.length; i++) { if (!Number.isFinite(c[i])) throw new Error(`not a number at ${i}`); jump = Math.max(jump, Math.abs(c[i] - c[i - 1])); }
    expect(dB(peak(c.subarray(a)))).toBeLessThan(-2); expect(jump).toBeLessThan(0.45);
  }
  return { ...s, level: (t: number, u: number) => dB(rms(s.left, Math.round(t * s.sampleRate), Math.round(u * s.sampleRate))) };
}

const mark = (R: { marks: { t: number; label: string }[] }, l: string) => R.marks.find((k) => k.label === l)!.t;

test("everybody stops talking at once, for as long as nothing moves. Then it hits you, and what is left is far off and thin", () => {
  for (const [daily, guess] of [[19.6, 3.8], [0.6, 6]]) {
    const R = ride(W, daily, guess), G = mark(R, "letGo"), C = mark(R, "cold"), s = sound({ ...R, world: W, who: WHO });
    const l = { before: s.level(G - 2, G), hold: s.level(G + 0.12, C - 0.02), hit: s.level(C, C + 0.35), after: s.level(C + 4, R.seconds) }; if (process.env.SHOW) console.log(daily, l);
    expect(C - G).toBeCloseTo(HOLD, 1); expect(l.hold).toBeLessThan(l.before - 30); expect(l.hit).toBeGreaterThan(l.before + 1); expect(l.hit).toBeLessThan(-8); expect(l.after).toBeLessThan(l.before - 6);
  }
}, 120_000);

/** Put several things one after another, each from its own second nought. */
const inTurn = (...R: { seconds: number; at: (t: number) => { daily: number }; moments: Moment[] }[]) => {
  const from = R.map((_, i) => R.slice(0, i).reduce((a, r) => a + r.seconds, 0)), which = (t: number) => { let i = R.length - 1; while (i > 0 && t < from[i]) i--; return i; };
  return { from, seconds: R.reduce((a, r) => a + r.seconds, 0), at: (t: number) => R[which(t)].at(t - from[which(t)]), moments: R.flatMap((r, i) => r.moments.filter((m) => m[0] < r.seconds).map(([t, ...m]) => [t + from[i], ...m] as Moment)) };
};

test("whoever goes next has a warm evening again", () => {
  const one = ride(W, 19.6, 3.8, { tail: 1 }), R = inTurn(one, one), s = sound({ ...R, world: W, who: WHO }), b = R.from[1];
  for (const [t, u] of [[1.5, 3], [4, 7]]) { if (process.env.SHOW) console.log(t, s.level(t, u), s.level(b + t, b + u)); expect(Math.abs(s.level(t, u) - s.level(b + t, b + u))).toBeLessThan(4); }
}, 120_000);

test("home from the top, and up again: people come back, and your heart stops being all there is", () => {
  const z = (t: number) => (t < 3 ? 1.29 + (7.8 * t) / 3 : t < 11 ? 9.09 : t < 15 ? 9.09 - (7.8 * (t - 11)) / 4 : t < 20 ? 1.29 : 1.29 + (t - 20) * 0.6), moments: Moment[] = [[0, "goOn"], [3, "end"], [20, "goOn"]];
  const go = (mix?: number[]) => renderEvening({ world: W, who: WHO, seconds: 23, at: (t) => ({ daily: 10 ** z(t) }), moments, mix }).left, at = (x: Float32Array, a: number, b: number) => dB(rms(x, a * 48000, b * 48000));
  const blood = go(only("blood")), all = go();
  expect(at(blood, 5, 8)).toBeGreaterThan(-60); expect(at(blood, 16, 20)).toBeLessThan(-75);
  expect(at(all, 21, 23)).toBeGreaterThan(-35); expect(at(all, 16, 20)).toBeGreaterThan(at(all, 5, 8) + 6);
}, 120_000);

/* ── the way out ── */

test("ten thousand people come apart into a few, then one, then nobody. Then the moon, and it's the note from home", () => {
  const R = ride(W, 19.6, 3.8, { away: true }), T = mark(R, "last"), B = mark(R, "$120,000,000"), K = mark(R, "moon"), s = sound({ ...R, world: W, who: WHO });
  const l = { thousands: s.level(T + 0.2, T + 1.2), hundreds: s.level(T + 1.3, T + 2.8), dozens: s.level(T + 3.3, T + 4.6), few: s.level(T + 5, T + 5.8), nobody: s.level(B + 0.75, K - 0.55), moon: s.level(K - 0.2, K + 0.3), car: s.level(K + 2, R.marks.at(-1)!.t) }; if (process.env.SHOW) console.log(l);
  expect(l.thousands).toBeGreaterThan(l.dozens + 2); expect(l.hundreds).toBeGreaterThan(l.few + 3); expect(l.dozens).toBeGreaterThan(l.few + 1.5); expect(l.nobody).toBeLessThan(-65); expect(l.moon).toBeGreaterThan(-26); expect(l.car).toBeLessThan(-55);
  expect(Math.abs(1200 * Math.log2(noteOf(MOON) / (165 * 256)))).toBeLessThan(1); // under one hundredth of a semitone from the note half the world is under
}, 120_000);

test("nobody goes by where nobody is going by: below the last figure, or standing still above it", () => {
  for (const at of [(t: number) => 10 ** (1 + t * 0.5), () => 90_000]) expect(peak(renderEvening({ world: W, who: WHO, seconds: 6, at: (t) => ({ daily: at(t) }), moments: [], mix: only("rush") }).left)).toBeLessThan(1e-5);
});

test("a famous name is heard over the people round it", () => {
  const R = ride(W, 19.6, 3.8, { away: true }), s = renderEvening({ ...R, world: W, who: WHO }).left, one = (f: number, t: number) => { let a = 0, b = 0; const c = 2 * Math.cos((2 * Math.PI * f) / 48000); for (let i = 0; i < 9600; i++) { const y = s[Math.round(t * 48000) + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / 9600)) + c * a - b; b = a; a = y; } return 10 * lg((a * a + b * b - c * a * b) / 9600 ** 2 + 1e-20); };
  const names = R.moments.filter((m) => m[1] === "name" && m[2]! > 5e4 && m[2]! < 5e6); expect(names.length).toBe(3);
  for (const [t, , d] of names) { const f = noteOf(d!), near = Math.max(...[1, 1.01, 0.99, 1.02].map((k) => one(f * k, t + 0.12))), before = Math.max(...[1, 1.01, 0.99, 1.02].map((k) => one(f * k, t - 0.25))); if (process.env.SHOW) console.log(d, near, before); expect(near).toBeGreaterThan(before + 5); }
}, 120_000);

test("skip in the thick of it, and it's over", () => {
  for (const skip of [5, 10.2, 11.5, 14.6]) {
    const R = ride(W, 19.6, 3.8, { away: true, skip }), E = mark(R, "top"), s = sound({ ...R, world: W, who: WHO }); if (process.env.SHOW) console.log(skip, s.level(E + 1, E + 1.6), s.level(E + 2, E + 4.5));
    expect(s.level(E + 2, E + 4.5)).toBeLessThan(-36); expect(peak(renderEvening({ ...R, world: W, who: WHO, mix: only("rush") }).left.subarray(Math.round((E + 2) * 48000)))).toBeLessThan(1e-3);
  }
}, 120_000);

test("a cut into the middle of them is not a thousand notes", () => {
  const go = (jump: boolean) => rms(renderEvening({ world: W, who: WHO, seconds: 4, at: (t) => ({ daily: jump && t > 2 ? 75_000 : 40_000, speed: 0 }), moments: [], mix: only("rush") }).left, 96_000); expect(go(true)).toBeLessThan(2e-4); expect(go(false)).toBeLessThan(1e-5);
});

test("up and down through them as fast as you can drag it", () => {
  const z = (t: number) => 4.4 + 1.6 * Math.abs(((t * 1.7) % 2) - 1), s = sound({ world: W, who: WHO, seconds: 9, at: (t) => ({ daily: 10 ** (t < 7 ? z(t) : 5.2) }), moments: [[0.5, "goOn"], ...Array.from({ length: 9 }, (_, i) => [1 + i * 0.6, "name", 753_000] as Moment)] });
  expect(s.level(1, 7)).toBeGreaterThan(-45); expect(s.level(1, 7)).toBeLessThan(-18); expect(s.level(8.2, 9)).toBeLessThan(-45);
}, 120_000);
