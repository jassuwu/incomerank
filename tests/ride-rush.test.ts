import { beforeAll, describe, expect, test } from "bun:test";
import { below } from "../src/lib/crowd";
import { Director } from "../src/ride/director";
import { LINE, MEET, MOON, NAMES, stopsFrom } from "../src/ride/path";
import { KNOWN, LASTS, over, tail, type Tail } from "../src/ride/tail";
import { N, R, world } from "../src/ride/world";

const LAST = { daily: 51_468, id: 5, tone: 4 };
const run = (d: Director, seconds: number, each?: (d: Director) => void) => { for (let i = 0; i < Math.round(seconds * 60); i++) { d.step(1 / 60); each?.(d); } };
const leaving = (daily: number, tall = false, calm = false) => { const d = new Director(LAST, calm); d.tall = tall; d.begin(daily); if (calm) { d.letGo(); d.letGo(); d.keepGoing(); d.keepGoing(); } else { run(d, 8); d.letGo(); run(d, 14); } d.happened.length = 0; d.keepGoing(); return d; };

describe("the last ten thousand", () => {
  let t: Tail; beforeAll(() => { t = tail(); });
  const above = (h: number) => t.high.reduce((n, q) => n + (q > h ? 1 : 0), 0);

  test("are ten thousand people, and at any height as many hang over it as the curve says", () => {
    expect(t.high).toHaveLength(LASTS); for (const h of [34_100, 40_000, 51_000, 80_000, 110_100, 200_000, 500_000, 753_100, 1_100_100, 2e6, 3e6]) expect(Math.abs(above(h) - world.worldPopulation * (1 - below(world.cdfNom, h)))).toBeLessThan(1.6);
    expect(above(LINE * 0.98)).toBe(LASTS); expect(Math.abs(over(LINE) - LASTS)).toBeLessThan(1);
    expect(above(3e6)).toBeLessThan(8); expect(above(1.3e7)).toBe(2); // and those two are in the lists, not on the curve
  });
  test("hang straight out from the planet, each exactly as high as they are", () => { for (let i = 0; i < LASTS; i++) { const h = Math.hypot(t.at[i * 4], t.at[i * 4 + 1], t.at[i * 4 + 2]) - R; if (Math.abs(h / t.high[i] - 1) > 1e-5) throw new Error(`${i}: ${h} for ${t.high[i]}`); } });
  test("whoever has a name is one of them, and nobody is there twice", () => {
    expect(KNOWN).toBe(NAMES.length + MEET.length); for (const [i, s] of [...NAMES, ...MEET].entries()) expect(t.high[i]).toBe(s.daily);
    expect(new Set(t.high).size).toBe(LASTS); expect(new Set(Array.from({ length: LASTS }, (_, i) => `${t.at[i * 4 + 3]} ${t.high[i]}`)).size).toBe(LASTS);
  });
  test("are who the last figure stands for: nobody who is in another one", () => { const next = (N - 1.5) / N; expect(world.worldPopulation * (1 - next)).toBeGreaterThan(LASTS); let lowest = Infinity; for (const h of t.high) lowest = Math.min(lowest, h); expect(below(world.cdfNom, lowest)).toBeGreaterThan((N - 1) / N - 1e-9); });
  test("are over the planet, not on a string: thinner the further out, on every side of the way up", () => { const side = [0, 0, 0, 0]; for (let i = KNOWN; i < LASTS; i++) side[(t.at[i * 4] > 0 ? 1 : 0) + (t.at[i * 4 + 2] > 0 ? 2 : 0)]++; for (const n of side) expect(n / LASTS).toBeGreaterThan(0.2); });
});

describe("nobody is drawn twice", () => {
  test("the figure that stands for them goes when they come, and comes back when they go", () => {
    const d = leaving(19.6); let on = 0, off = 0; run(d, 26, () => { const v = d.view(1.6); if (v.tail) { on++; expect(v.h).toBeGreaterThan(790); } else { off++; expect(v.h).toBeLessThan(4000); } }); expect(on).toBeGreaterThan(600); expect(off).toBeGreaterThan(200);
  });
  test("somebody you meet is a light, or themselves, or some of each, and it comes to one", () => {
    const known = [...NAMES, ...MEET];
    for (const tall of [false, true]) { const d = leaving(19.6, tall), met = new Set<number>(); run(d, 24, () => { const v = d.view(tall ? 0.46 : 1.6); if (!v.tail) return; v.tail.known.forEach((k, i) => { const own = d.passing().find((b) => b.by.stop.daily === known[i].daily); const near = v.solos.find((s) => s.id === known[i].id); if (own) { met.add(i); expect(k + (own.fade ?? 1)).toBeCloseTo(1, 6); } else expect(k).toBe(near ? 0 : 1); }); }); expect(met.size).toBe(KNOWN - 1); }
  });
  test("nor beside any of them, when you pull yourself there", () => { for (const s of stopsFrom(LAST)) { if (s.kind === "moon") continue; const d = new Director(LAST); d.begin(19.6); run(d, 8); d.letGo(); run(d, 14); d.pull(s.daily); run(d, 14); expect(d.stop?.daily).toBe(s.daily); const v = d.view(1.6), i = [...NAMES, ...MEET].findIndex((q) => Math.abs(q.daily / s.daily - 1) < 1e-3); expect(v.solos.map((q) => q.id)).toEqual([s.id]); expect(v.tail!.known[i]).toBe(0); expect(v.tail!.known.filter((k) => k === 1)).toHaveLength(KNOWN - 1); } });
});

describe("the rush", () => {
  for (const daily of [0.5, 19.6, 3000]) for (const tall of [false, true]) test(`$${daily} a day${tall ? ", on a phone" : ""}: from the ball to the car in twelve to fourteen seconds, without a stop`, () => {
    const d = leaving(daily, tall); while (d.phase === "away" && d.phaseT < 6.89) d.step(1 / 60); let t = 0, was = d.h, slow = 0; const cuts = d.cuts, at: [string, number, number][] = []; d.happened.length = 0;
    while (!at.some(([w]) => w === "top") && t < 30) { d.step(1 / 60); t += 1 / 60; for (const m of d.happened.splice(0)) at.push([m.what, m.daily, t]); if (d.phase === "away") { expect(d.h).toBeGreaterThanOrEqual(was); const v = Math.log(d.h / was) * 60; if (d.h > 6000 && d.h < 1e9 && v < 0.05 && Math.abs(d.h - MOON) > 3e7) slow++; was = d.h; } }
    expect(t).toBeGreaterThan(12); expect(t).toBeLessThan(14); expect(slow).toBeLessThan(6); expect(d.cuts).toBe(cuts); expect(d.stop?.name).toBe("Elon Musk");
    expect(at.map(([w, m]) => `${w} ${m}`)).toEqual([`last ${LINE}`, ...NAMES.slice(0, 4).map((n) => `name ${n.daily}`), `moon ${MOON}`, `top ${NAMES[4].daily}`]);
    for (let i = 1; i < at.length; i++) expect(at[i][2] - at[i - 1][2]).toBeGreaterThan(0.6); // one thing at a time
  });

  test("whoever starts higher up only has the rest of it", () => { for (const [daily, first] of [[60_000, "name"], [5e6, "name"], [3e8, "moon"], [6e8, "top"], [2e9, "top"]] as const) { const d = leaving(daily); run(d, 20); const got = d.happened.map((m) => m.what).filter((w) => w !== "goOn"); expect(got[0]).toBe(first); expect(got.filter((w) => w === "top")).toHaveLength(1); expect(d.phase).toBe("top"); } });

  test("each of them is big enough to see what it is for most of a second, and they take turns to go by left and right", () => {
    for (const tall of [false, true]) {
      const d = leaving(19.6, tall), aspect = tall ? 0.46 : 1.6, big = new Map<string, number>(), side = new Map<string, number>(); run(d, 24, () => {
        const v = d.view(aspect), cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch), ty = Math.tan(v.fov / 2);
        for (const { by, mid: g } of d.passing()) { if (!by.rises) continue; const x = sy * g[2] - cy * g[0], z = sy * cp * g[0] + sp * g[1] + cy * cp * g[2], y = cp * g[1] - sp * (sy * g[0] + cy * g[2]), X = -x / z / ty / aspect, Y = y / z / ty; if (z <= 0 || Math.abs(X) > 1 || Math.abs(Y) > 1) continue; const id = by.stop.name ?? by.stop.id + ""; side.set(id, Math.sign(X)); if (0.9 / z / ty / 2 > 0.09) big.set(id, (big.get(id) ?? 0) + 1 / 60); }
      });
      for (const n of NAMES.slice(0, 4)) { expect(big.get(n.name!)!).toBeGreaterThan(0.6); } expect(big.size).toBe(KNOWN - 1); const turns = NAMES.slice(0, 4).map((n) => side.get(n.name!)!); expect(new Set(turns).size).toBe(2);
    }
  });

  test("beside the last of them, everybody is one light and the moon is another", () => {
    for (const tall of [false, true]) {
      const d = leaving(19.6, tall), aspect = tall ? 390 / 844 : 1.6; run(d, 26); expect(d.phase).toBe("top"); const v = d.view(aspect), sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), sp = Math.sin(v.pitch), cp = Math.cos(v.pitch), t = Math.tan(v.fov / 2);
      const on = (g: number[]) => { const z = sy * cp * g[0] + sp * g[1] + cy * cp * g[2]; expect(z).toBeGreaterThan(0); return [(cy * g[0] - sy * g[2]) / z / t / aspect, (-sy * sp * g[0] + cp * g[1] - cy * sp * g[2]) / z / t]; };
      const m = on(v.moon!.dir), e = on([0, -1, 0]); for (const q of [...m, ...e]) expect(Math.abs(q)).toBeLessThan(0.92); // both in the picture
      expect((Math.hypot((m[0] - e[0]) * aspect, m[1] - e[1]) * (tall ? 844 : 900)) / 2).toBeGreaterThan(50); // and a finger's width apart
    }
  });
  test("the moon goes by in the middle of the picture", () => {
    for (const tall of [false, true]) { const d = leaving(19.6, tall), aspect = tall ? 0.46 : 1.6; let seen = 0, most = 0; run(d, 24, () => { const v = d.view(aspect); if (!v.moon || d.phase !== "away" || v.moon.sin < 0.05) return; seen += 1 / 60; most = Math.max(most, v.moon.sin); const g = v.moon.dir, cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch), z = sy * cp * g[0] + sp * g[1] + cy * cp * g[2]; expect(z).toBeGreaterThan(0); expect(Math.abs((sy * g[2] - cy * g[0]) / z / Math.tan(v.fov / 2) / aspect)).toBeLessThan(0.12); expect(Math.abs((cp * g[1] - sp * (sy * g[0] + cy * g[2])) / z / Math.tan(v.fov / 2))).toBeLessThan(0.75); }); expect(seen).toBeGreaterThan(1.4); expect(most).toBeGreaterThan(0.6); }
  });

  test("the eye never jumps", () => { for (const tall of [false, true]) { const d = leaving(19.6, tall), aspect = tall ? 0.46 : 1.6; let a = d.view(aspect); run(d, 30, () => { const b = d.view(aspect); for (const k of ["yaw", "pitch", "roll", "fov"] as const) if (Math.abs(b[k] - a[k]) > 0.075) throw new Error(`${k} by ${b[k] - a[k]} at ${d.h} m`); a = b; }); expect(d.phase).toBe("top"); } });

  test("and on a phone all of it is in the picture when you pull yourself there too, or with less motion", () => {
    for (const calm of [false, true]) { const d = new Director(LAST, calm), aspect = 390 / 844; d.tall = true; d.begin(19.6); run(d, 8); d.letGo(); run(d, 14); d.pull(MOON); run(d, 14); const v = d.view(aspect), g = v.moon!.dir, cy = Math.cos(v.yaw), sy = Math.sin(v.yaw), cp = Math.cos(v.pitch), sp = Math.sin(v.pitch);
      const z = sy * cp * g[0] + sp * g[1] + cy * cp * g[2], x = cy * g[0] - sy * g[2], half = Math.tan(v.fov / 2) * aspect; expect(z).toBeGreaterThan(0); expect(Math.abs(x / z) + v.moon!.sin / z).toBeLessThan(half); }
  });
  test("with less motion: the ball, the last ten thousand with their lights, everybody with a name, the moon, and the car", () => {
    const d = leaving(19.6, false, true), seen: string[] = []; for (let i = 0; i < 12; i++) { const v = d.view(1.6), p = d.pose(); run(d, 1); expect(d.pose().pitch).toBeCloseTo(p.pitch, 9); expect(v.tail?.rise ?? 0).toBe(0); seen.push(d.phase === "top" ? "top " + d.stop!.name : d.stop ? d.stop.name ?? d.stop.kind : "ball"); if (d.stop?.kind === "last") { expect(v.tail!.on).toBe(1); expect(v.pitch).toBeGreaterThan(1); } if (d.phase === "top") break; d.keepGoing(); }
    expect(seen).toEqual(["ball", "last", "Shah Rukh Khan", "Cristiano Ronaldo", "Taylor Swift", "Jeff Bezos", "moon", "top Elon Musk"]);
  });
});
