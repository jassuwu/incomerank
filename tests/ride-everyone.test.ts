import { beforeAll, describe, expect, test } from "bun:test";
import { below, whoIsAt } from "../src/lib/crowd";
import { CHILD, PEOPLE, armsOf, type Figure } from "../src/ride/cast";
import { KIN, PLACES, REGIONS, familiesOf, regionOf, suits, wears } from "../src/ride/origins";
import { HERE, R, build, looksOf, who, world, type Crowd } from "../src/ride/world";

/* Who is in the crowd, and what they look like, comes from where people at that income live. Nothing else does. */
const ARMS = armsOf(PEOPLE), BANDS = [["the bottom tenth", 0, 0.1], ["10 to 50%", 0.1, 0.5], ["50 to 83%", 0.5, 0.83], ["83 to 99%", 0.83, 0.99], ["the top 1%", 0.99, 1]] as const;
let c: Crowd, near: number[]; const land = (o: number) => who.countries[c.country(o)], rankOf = (o: number) => (c.rank[o] + 0.5) / c.count, tone = (o: number) => (c.b[o * 4 + 1] & 255) / 28, hair = (o: number) => (c.b[o * 4 + 2] & 255) / 255;
const is = (o: number): Figure => PEOPLE[c.ch[o] < CHILD ? c.ch[o] : ARMS[c.ch[o] - CHILD]], grown = (o: number) => c.ch[o] < CHILD;
/** everybody who is ever more than a light: within sixty metres over the ground, and whoever hangs clear of the rest */
beforeAll(() => { c = build(); near = []; for (let o = 0; o < c.count; o++) if (o < c.tall || c.theta[o] * R < 60) near.push(o); }, 60_000);
const shares = <T>(l: T[], of: (x: T) => string) => { const m = new Map<string, number>(); for (const x of l) { const k = of(x); m.set(k, (m.get(k) ?? 0) + 1 / l.length); } return m; };

describe("where they are from", () => {
  test("all 165 countries say who lives there, and none that isn't one of them", () => {
    expect(who.countries.length).toBe(165); expect(Object.keys(PLACES).sort()).toEqual(who.countries.map((k) => k.iso2).sort());
    for (const { iso2 } of who.countries) { const f = familiesOf(iso2); expect(f.reduce((a, q) => a + q.share, 0)).toBeCloseTo(1, 9); for (const q of f) { expect(KIN).toContain(q.kin); expect(q.skin[0]).toBeGreaterThan(0.4); expect(q.skin[0]).toBeLessThan(8.9); expect(q.skin[1]).toBeLessThan(1.3); } expect(REGIONS).toContain(regionOf(iso2)); }
  });
  for (const [name, from, to] of BANDS) test(`${name}: the parts of the world are there as who.json has them`, () => {
    const l = near.filter((o) => rankOf(o) >= from && rankOf(o) < to), have = shares(l, (o) => regionOf(land(o).iso2)), want = new Map<string, number>(); let n = 0;
    for (let k = 0; k < c.count; k += 37) if (rankOf(k) >= from && rankOf(k) < to) { n++; for (const w of whoIsAt(who, c.income[k], 200)) want.set(regionOf(w.iso2), (want.get(regionOf(w.iso2)) ?? 0) + w.share); }
    if (process.env.SAY) console.log(name, l.length, REGIONS.map((r) => `${r} ${((have.get(r) ?? 0) * 100).toFixed(0)}/${(((want.get(r) ?? 0) / n) * 100).toFixed(0)}`).join(", "));
    expect(l.length).toBeGreaterThan(400); for (const r of REGIONS) expect(`${r} ${Math.abs((have.get(r) ?? 0) - (want.get(r) ?? 0) / n) < 0.045}`).toBe(`${r} true`);
  });
});

describe("what they look like", () => {
  test("goes with the country, and skin, hair, beard and clothes with each other: there is a family there they could all belong to", () => {
    const odd = new Map<string, number>(); for (let o = 0; o < c.count; o++) { if (!grown(o)) continue; const { iso2 } = land(o), p = is(o), t = tone(o), ok = familiesOf(iso2).some((f) => Math.abs(t - f.skin[0]) <= f.skin[1] * 2.2 + 0.05 && suits(p, f.kin, iso2) > 0); if (!ok) odd.set(`${p.name} from ${iso2}`, (odd.get(`${p.name} from ${iso2}`) ?? 0) + 1); }
    expect([...odd]).toEqual([]);
  });
  test("in the shares that country has", () => {
    // far more people than are ever near you, so that small shares can be told from nothing
    for (const [iso2, dark, light] of [["NG", 1, 0], ["IN", 0.12, 0.01], ["CN", 0, 0.9], ["US", 0.12, 0.72], ["BR", 0.12, 0.42], ["ZA", 0.84, 0.07], ["FR", 0.05, 0.88], ["AU", 0.03, 0.88], ["EG", 0.03, 0.12]] as const) {
      const k = who.countries.findIndex((q) => q.iso2 === iso2); let n = 0, d = 0, l = 0; for (let i = 0; i < 60_000; i++) { const s = looksOf(i, iso2); n++; if (s.tone > 6.1) d++; if (s.tone < 3.1) l++; } expect(k).toBeGreaterThanOrEqual(0);
      if (process.env.SAY) console.log(iso2, "dark", (d / n).toFixed(3), "light", (l / n).toFixed(3)); expect(`${iso2} ${Math.abs(d / n - dark) < 0.06} ${Math.abs(l / n - light) < 0.08}`).toBe(`${iso2} true true`);
    }
  });
  test("somebody's family has nothing to do with where they come in the queue", () => { // crowd.ts steps through the countries by the golden ratio, and a bad draw would step along with it
    const of = new Map<string, number[]>(); for (let o = 0; o < c.count; o++) { const { iso2 } = land(o); if (iso2 === "US" || iso2 === "BR" || iso2 === "ZA") (of.get(iso2) ?? of.set(iso2, []).get(iso2)!).push(tone(o)); }
    for (const [iso2, share] of [["US", 0.12], ["BR", 0.12], ["ZA", 0.84]] as const) { const l = of.get(iso2)!; expect(Math.abs(l.filter((t) => t > 6.1).length / l.length - share)).toBeLessThan(0.05); }
  });
  test("fair hair is on fair heads", () => { for (let o = 0; o < c.count; o++) if (hair(o) > 0.56 && tone(o) > 3.6) throw new Error(`${land(o).name} ${tone(o).toFixed(1)} ${hair(o).toFixed(2)}`); });
});

describe("what people only wear in some places", () => {
  const dressed = () => near.filter(grown);
  test("is on nobody from anywhere else", () => {
    const ONLY: Record<string, string> = { sari: "IN BD LK NP MU FJ TT GY SR", diya: "IN NP MU LK FJ TT GY SR BD AE MY GB US CA", gele: "NG BJ TG GH SN GM CI CM SL LR ML BF NE", turban: "IN PK GB CA NE ML TD SD MR" };
    for (let o = 0; o < c.count; o++) { if (!grown(o)) continue; const { iso2 } = land(o); for (const w of is(o).worn ?? []) { if (ONLY[w] && !ONLY[w].split(" ").includes(iso2)) throw new Error(`a ${w} from ${iso2}`); if (!KIN.some((k) => wears(w, k, iso2) > 0)) throw new Error(`a ${w} from ${iso2}`); } }
  });
  test("and in those places most people have something else on", () => {
    const by = new Map<string, number[]>(); for (let o = 0; o < c.count; o++) { if (!grown(o)) continue; const { iso2 } = land(o); (by.get(iso2) ?? by.set(iso2, []).get(iso2)!).push(is(o).worn ? 1 : 0); }
    const most = [...by].filter(([, l]) => l.length > 100).map(([k, l]) => [k, l.reduce((a, b) => a + b, 0) / l.length] as const).sort((a, b) => b[1] - a[1]); if (process.env.SAY) console.log(most.slice(0, 12).map(([k, s]) => `${k} ${s.toFixed(2)}`).join(" "), "| IN", by.get("IN")!.reduce((a, b) => a + b, 0) / by.get("IN")!.length, "| everybody", dressed().filter((o) => is(o).worn).length / dressed().length);
    expect(most[0][1]).toBeLessThan(0.4); expect(dressed().filter((o) => is(o).worn).length / dressed().length).toBeLessThan(0.2);
  });
});

describe("what somebody does and has on says nothing about what they make", () => {
  test("lying, sitting and standing", () => {
    const POSES = ["lie", "sit", "stand"], all = [...Array(c.count).keys()].filter(grown), mean = shares(all, (o) => is(o).posture);
    for (const [name, from, to] of BANDS) { const s = shares(all.filter((o) => rankOf(o) >= from && rankOf(o) < to), (o) => is(o).posture); if (process.env.SAY) console.log(name, POSES.map((p) => `${p} ${(s.get(p)! * 100).toFixed(1)}`).join(", ")); for (const p of POSES) expect(`${name} ${p} ${Math.abs(s.get(p)! - mean.get(p)!) < 0.03}`).toBe(`${name} ${p} true`); }
  });
  test("clothes: within one country the poorest third and the richest have the same on", () => {
    const by = new Map<string, number[]>(); for (let o = 0; o < c.count; o++) if (grown(o)) { const { iso2 } = land(o); (by.get(iso2) ?? by.set(iso2, []).get(iso2)!).push(o); } let some = 0;
    for (const [iso2, l] of by) { if (l.length < 12_000) continue; some++; l.sort((a, b) => c.income[a] - c.income[b]); const n = Math.floor(l.length / 3), of = (q: number[], ok: (p: Figure) => boolean) => q.filter((o) => ok(is(o))).length / q.length;
      for (const [what, ok] of [["of the place", (p: Figure) => !!p.worn], ["prints", (p: Figure) => p.wear === "bright"], ["for the night", (p: Figure) => p.wear === "night"], ["for school", (p: Figure) => p.wear === "school"]] as const) expect(`${iso2} ${what} ${Math.abs(of(l.slice(0, n), ok) - of(l.slice(-n), ok)) < 0.03}`).toBe(`${iso2} ${what} true`); } expect(some).toBeGreaterThan(8);
  });
  test("no palette belongs to a part of the world or to an income", () => { // a kurta and a sari are clothes of a place, and are looked at above
    const l = [...Array(c.count).keys()].filter((o) => grown(o) && !["kurta", "sari"].includes(is(o).wear)), mean = shares(l, (o) => is(o).wear), HIGH = [0, 1, 2.5, 6, 12, 25, 80, Infinity];
    const groups: [string, number[]][] = [...REGIONS.map((r): [string, number[]] => [r, l.filter((o) => regionOf(land(o).iso2) === r)]), ...HIGH.slice(1).map((to, k): [string, number[]] => [`from $${HIGH[k]}`, l.filter((o) => c.income[o] >= HIGH[k] && c.income[o] < to)])];
    for (const [name, q] of groups) { const s = shares(q, (o) => is(o).wear); for (const [w, m] of mean) expect(`${name} ${w} ${Math.abs((s.get(w) ?? 0) - m) < 0.04}`).toBe(`${name} ${w} true`); }
  });
});

describe("the ones you wake up among", () => {
  test("are from all over, and no country is there more than anybody would notice", () => {
    const row = HERE.map(([right, ahead, h, name]) => name.split("+").map((n) => { let best = -1, least = 9; for (const o of near) if (PEOPLE[c.ch[o]]?.name === n && c.income[o] > h * 0.9 - 0.02 && c.income[o] < h * 1.12 + 0.05) { const d = Math.abs(Math.hypot(c.pos[o * 3], c.pos[o * 3 + 2]) - Math.hypot(right, ahead)); if (d < least) { least = d; best = o; } } return best; })).flat();
    expect(row.every((o) => o >= 0)).toBe(true); expect(row.length).toBe(HERE.reduce((a, q) => a + q[3].split("+").length, 0)); const from = shares(row, (o) => land(o).iso2), parts = shares(row, (o) => regionOf(land(o).iso2));
    if (process.env.SAY) console.log(row.map((o) => `${PEOPLE[c.ch[o]].name} ${land(o).iso2} ${tone(o).toFixed(1)}`).join(", ")); expect(parts.size).toBeGreaterThanOrEqual(5); expect(Math.max(...from.values()) * row.length).toBeLessThanOrEqual(3.01);
    // and each at their own height, like everybody
    for (const o of row) expect(Math.abs(below(world.cdfNom, c.income[o]) - rankOf(o))).toBeLessThan(1e-4);
  });
});
