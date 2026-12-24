/**
 * Whoever is baked, one at a time against the evening sky, drawn by the ride's own shaders without a browser.
 *   bun look.ts out.png [name …] [size=420] [cols=6] [turn=0.5] [up=0.12] [near=1] [head=1 for their face] [level=2] [who=0 for the first of them, 1 for the next …]
 */
import { writeFileSync } from "node:fs";
import { PEOPLE } from "../cast";
import { rehearse } from "../director"; import { lastOf } from "../scene";
import { evening, png } from "./native";

const args = process.argv.slice(3), opt = (k: string, d: number) => { const a = args.find((q) => q.startsWith(k + "=")); return a ? parseFloat(a.split("=")[1]) : d; }, names = args.filter((a) => !a.includes("="));
const who = PEOPLE.flatMap((p, i) => (names.length ? names.includes(p.name) : p.name !== "me") ? [i] : []), { g, rd, crowd } = await evening(), S = opt("size", names.length ? 620 : 420), cols = opt("cols", Math.min(who.length, names.length ? 3 : 8)), rows = Math.ceil(who.length / cols), turn = opt("turn", 0.5), up = opt("up", 0.12), head = opt("head", 0), level = opt("level", -1);
if (level >= 0) rd.tris.forEach((l, k) => { if (k !== level) l.fill(0); });
const base = rehearse({ last: lastOf(crowd), daily: 19.6, guess: 3.8, t: 14, tall: false }).d.view(1), sheet = new Uint8Array(S * cols * S * rows * 4), fov = 0.5; g.screen(S, S); rd.size(S, S);
who.forEach((c, n) => {
  const p = PEOPLE[c], y = head ? p.pivots.head[1] + 0.12 : p.round.y, r = head ? 0.2 : Math.min(p.round.r, Math.max(p.foot[2], (p.tall[1] - p.tall[0]) / 2) * 1.08), d = r / Math.sin(fov / 2) / opt("near", 1), a = Math.PI + turn, z = head ? p.pivots.head : [p.foot[0], 0, p.foot[1]], hx = z[0] * Math.cos(a) + z[2] * Math.sin(a), hz = z[2] * Math.cos(a) - z[0] * Math.sin(a);
  // somebody in the crowd who is doing this, for their clothes and their skin
  let id = 0, skip = opt("who", 0); for (let i = crowd.tall; i < crowd.count; i++) if (crowd.ch[i] === c && skip-- === 0) { id = i; break; }
  rd.draw({ ...base, time: 3 + n, h: 3e4, x: 0, z: 0, yaw: 0, roll: 0, pitch: -up, fov, spark: 1, me: 0, guess: null, you: null, moon: null, met: null, hold: [], fade: 0, dark: 0, lit: 1, solos: [{ rel: [-hx, -Math.sin(up) * d - y, Math.cos(up) * d - hz], char: c, tone: (crowd.b[id * 4 + 1] & 255) / 28, seed: ((crowd.b[id * 4] >>> 23) & 127) / 127, id, yaw: a }] });
  const px = g.pixels(), X = (n % cols) * S, Y = (rows - 1 - Math.floor(n / cols)) * S; for (let v = 0; v < S; v++) sheet.set(px.subarray(v * S * 4, (v + 1) * S * 4), ((Y + v) * S * cols + X) * 4);
});
writeFileSync(process.argv[2], png(sheet, S * cols, S * rows)); console.log(who.map((c) => PEOPLE[c].name).join(", "), "gl error", g.error());
