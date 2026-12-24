/**
 * The whole visit as WAVs, with no browser.
 *   bun scripts/sound/render.ts <out dir> [daily:guess …]     default 2.4:20 19.6:3.8 197:25
 *   … away:19.6     and then all the way up, past everybody and the moon (away:19.6:8 is skipped 8 s after setting off)
 *   ONLY=chord bun scripts/sound/render.ts …                  one part alone (see PARTS)
 */
import { writeFileSync, mkdirSync } from "node:fs";
import world from "../../src/data/world.json";
import who from "../../src/data/who.json";
import { PARTS, renderEvening, toWav } from "../../src/lib/evening";
import { ride } from "./ride";

const [out = "/tmp/evening", ...rides] = process.argv.slice(2), only = process.env.ONLY;
mkdirSync(out, { recursive: true });
for (const r of rides.length ? rides : ["2.4:20", "19.6:3.8", "197:25"]) {
  const [kind, ...nums] = /^[a-z]/.test(r) ? r.split(":") : ["evening", ...r.split(":")], [daily, guess] = nums.map(Number);
  const R = kind === "away" ? ride(world as any, daily, 3.8, { away: true, skip: guess }) : ride(world as any, daily, guess);
  const cpu = process.cpuUsage(), log: any[] = [];
  let next = 0;
  const s = renderEvening({ ...R, world: world as any, who: who as any, mix: only ? PARTS.map((p) => (p === only ? 1 : 0)) : undefined,
    onMeter: (t, m) => { if (process.env.LOUD && t >= next && Math.round(next * 10) % 50 === 0) console.error(`${t.toFixed(0)}s  cpu ${(process.cpuUsage(cpu).user / 1e6).toFixed(1)}s`); if (t >= next) { next += 0.1; log.push({ t: +t.toFixed(2), daily: R.at(t).daily, talking: m.talking, voices: m.voices.length, what: [...new Set(m.voices.filter((v) => v.level > 0.003).map((v) => v.what))].join(" "), parts: m.parts.map((x) => +(20 * Math.log10(x + 1e-9)).toFixed(1)) }); } } });
  const u = process.cpuUsage(cpu), ms = (u.user + u.system) / 1000, name = `${out}/${kind}-${daily}${kind === "away" && guess ? "-skipped" : ""}${only ? "-" + only : ""}`;
  writeFileSync(name + ".wav", toWav(s.left, s.right, s.sampleRate));
  writeFileSync(name + ".json", JSON.stringify({ kind, daily, guess, seconds: R.seconds, marks: R.marks, parts: PARTS, log }));
  let pk = 0, bad = 0; for (const c of [s.left, s.right]) for (const x of c) { if (!(Math.abs(x) < 2)) bad++; pk = Math.max(pk, Math.abs(x)); }
  console.log(`${name}.wav  ${(R.seconds).toFixed(1)}s  peak ${(20 * Math.log10(pk)).toFixed(2)} dBFS  bad ${bad}  cpu ${(ms / R.seconds / 10).toFixed(2)}% of this core`);
}
