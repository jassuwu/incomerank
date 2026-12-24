/**
 * One whole visit on one clock, the way the page really runs it: the director's own heights and moments, sixty times a
 * second. So the WAVs, the tests and somebody with headphones on all get the same one.
 */
import { lastFigureIncome } from "../../src/lib/crowd";
import type { Moment, Script } from "../../src/lib/evening";
import type { WorldData } from "../../src/lib/types";
import { Director } from "../../src/ride/director";
import { GRASS, REST } from "../../src/ride/path";

export interface Ride extends Script { marks: { t: number; label: string }[] }
const HEARD: Record<string, Moment[1][]> = { lit: ["begin"], letGo: ["still"], cold: ["snap"], goOn: ["goOn"], name: ["name"], top: ["name", "end"] };

/** `away`: on up, past everybody. `skip`: seconds after setting off that somebody presses skip. `tail`: seconds to stay once there's nothing more to come */
export function ride(world: WorldData, daily: number, guess: number, o: { away?: boolean; skip?: number; tail?: number; asking?: number } = {}): Ride {
  const d = new Director({ daily: lastFigureIncome(world), id: 5, tone: 4 }), f: { h: number; speed: number; look: number; near: number }[] = [], moments: Moment[] = [], marks: Ride["marks"] = [], { away = false, tail = 6, asking = 3 } = o;
  d.begin(daily); let t = 0, stop = Infinity, off = Infinity;
  for (; t < stop && t < 120; t += 1 / 60) {
    d.step(1 / 60); if (t > GRASS + 1 && d.phase === "guess") d.hang(guess); if (d.phase === "guess" && d.phaseT > asking) d.letGo();
    if (away && off === Infinity && d.phase === "here" && d.phaseT > REST + 1) { d.keepGoing(); off = t; } if (t > off + (o.skip ?? Infinity) && d.phase === "away") d.skip();
    for (const m of d.happened.splice(0)) { marks.push({ t, label: m.what === "name" ? `$${m.daily.toLocaleString("en-US")}` : m.what }); for (const k of HEARD[m.what] ?? []) moments.push([t, k, m.daily]); if (m.what === (away ? "top" : "rest")) stop = t + tail; }
    f.push({ h: Math.max(0.05, d.h), speed: d.speed, look: 0, near: d.near });
  }
  return { seconds: f.length / 60, moments, marks, at: (q) => { const x = Math.min(f.length - 1, Math.max(0, q * 60)), i = Math.floor(x), a = f[i], b = f[Math.min(f.length - 1, i + 1)], k = x - i; return { daily: a.h * (1 - k) + b.h * k, speed: a.speed * (1 - k) + b.speed * k, look: 0, near: a.near }; } };
}
