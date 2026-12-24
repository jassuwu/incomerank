/**
 * crowd-facts.ts: who is in the crowd, for somebody with a typical income in twelve countries. And what they looked like in
 * round one, next to now, so that "were they already included" has an answer that was counted.
 *
 *   bun scripts/crowd-facts.ts            in words
 *   bun scripts/crowd-facts.ts --json     for the page with the pictures
 *
 * Round one is built again from its tag (git archive round-one, into a folder of its own that is thrown away after).
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { $ } from "bun";
import type { CountryData } from "../src/lib/types";
import { below } from "../src/lib/crowd";
import { PEOPLE, CHILD } from "../src/ride/cast";
import { PLACES, familiesOf, regionOf, suits, type Style, type Worn } from "../src/ride/origins";
import { HERE, R, build, who, world, type Crowd } from "../src/ride/world";

/** on every continent, big ones and small ones. Three of them have fewer than a million people: Cabo Verde, Fiji and Iceland */
export const TWELVE = ["IN", "NG", "US", "BR", "CN", "EG", "FR", "ID", "BO", "CV", "FJ", "IS"];
const pct = (x: number) => (x >= 0.095 || x === 0 ? `${Math.round(x * 100)}%` : x >= 0.0095 ? `${(x * 100).toFixed(0)}%` : "under 1%");

/** what somebody in the middle of a country makes, in US dollars a day at the bank's rate, which is how high they hang */
export function typical(iso2: string): number {
  const { iso } = who.countries.find((c) => c.iso2 === iso2)!, c = JSON.parse(readFileSync(new URL(`../public/data/countries/${iso}.json`, import.meta.url), "utf8")) as CountryData; return c.dist[49] * c.priceLevel!;
}

/** a crowd, and what its cast looks like */
interface Seen { crowd: Crowd; style: Style[]; name: string[] }
const now = (): Seen => ({ crowd: build(), style: PEOPLE, name: PEOPLE.map((p) => p.name) });
async function then(): Promise<Seen & { close: () => void }> {
  const dir = mkdtempSync(`${tmpdir()}/round-one-`), root = new URL("..", import.meta.url).pathname; await $`git -C ${root} archive round-one src | tar -x -C ${dir}`.quiet();
  const w = await import(`${dir}/src/ride/world.ts`), { PEOPLE: P } = await import(`${dir}/src/ride/cast.ts`) as { PEOPLE: { name: string }[] }, text = readFileSync(`${dir}/src/ride/bake/cast.ts`, "utf8");
  // what they had on then that people only wear in some places. Hair, beards and hats are read out of the file
  const WORN: Record<string, Worn[]> = { eating: ["tunic"], hello: ["wrap"], baby: ["sari"], cooking: ["sari"], praying: ["scarf"], "lamp-prayer": ["sari"], prostrate: ["tunic", "cap"], "talking-a": ["scarf"], combing: ["wrap"], "cards-b": ["gele"], drum: ["tunic", "turban"], elder: ["cap"] };
  const style = P.map((p): Style => { const at = text.indexOf(`\n    id: "${p.name}"`); if (at < 0) return {}; const t = text.slice(at, text.indexOf("\n  },", at)), one = (k: string) => t.match(new RegExp(`\\b${k}: "(\\w+)"`))?.[1], hat = one("hat"), hairs = [...t.matchAll(/(?<!tint: \{ )\bhair: "(\w+)"/g)].map((m) => m[1]); return { hairdo: hat ? (hat === "kufi" ? "buzz" : "none") : hairs[0], ...(p.name === "shoulders" ? { second: "puffs" } : {}), beard: one("beard"), worn: WORN[p.name] }; });
  return { crowd: w.build() as Crowd, style, name: P.map((p) => p.name), close: () => rmSync(dir, { recursive: true, force: true }) };
}

const iso = (c: Crowd, o: number) => who.countries[c.country(o)].iso2, tone = (c: Crowd, o: number) => (c.b[o * 4 + 1] & 255) / 28, grown = (c: Crowd, o: number) => c.ch[o] < CHILD;
/** near enough to be seen as somebody: sixty metres over the ground, however high they hang */
const near = (c: Crowd) => { const l: number[] = []; for (let o = 0; o < c.count; o++) if (grown(c, o) && c.pos[o * 3 + 1] > 0 && Math.hypot(c.pos[o * 3], c.pos[o * 3 + 2]) < 60) l.push(o); return l; };
const top = (l: string[], n = 6) => { const m = new Map<string, number>(); for (const k of l) m.set(k, (m.get(k) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => ({ name: k, share: v / l.length })); };
/** could the skin be somebody's from there; and could the hair, the beard and the clothes. Any of the families there will do */
const skinFits = (t: number, k: string) => familiesOf(k).some((f) => Math.abs(t - f.skin[0]) <= f.skin[1] * 2.2 + 0.05), looksFit = (s: Style, k: string) => familiesOf(k).some((f) => suits(s, f.kin, k) > 0), allFits = (s: Style, t: number, k: string) => familiesOf(k).some((f) => Math.abs(t - f.skin[0]) <= f.skin[1] * 2.2 + 0.05 && suits(s, f.kin, k) > 0);
const wearing = (s: Style) => (s.worn ?? []).filter((w) => w !== "sujud" && w !== "diya");

function counted({ crowd: c, style, name }: Seen) {
  const l = near(c), of = (q: number[], ok: (o: number) => boolean) => (q.length ? q.filter(ok).length / q.length : 0), local = l.filter((o) => wearing(style[c.ch[o]]).length), south = l.filter((o) => (style[c.ch[o]].worn ?? []).includes("sari"));
  const row = HERE.map(([right, ahead, h, who_]) => who_.split("+").map((n) => { let best = -1, least = 9; for (const o of l) if (name[c.ch[o]] === n && Math.abs(c.income[o] - h) < h * 0.12 + 0.05) { const d = Math.abs(Math.hypot(c.pos[o * 3], c.pos[o * 3 + 2]) - Math.hypot(right, ahead)); if (d < least) { least = d; best = o; } } return best; })).flat().filter((o) => o >= 0);
  const high = l.filter((o) => c.income[o] >= 300);
  return { near: l.length, skin: of(l, (o) => skinFits(tone(c, o), iso(c, o))), looks: of(l, (o) => looksFit(style[c.ch[o]], iso(c, o))), all: of(l, (o) => allFits(style[c.ch[o]], tone(c, o), iso(c, o))), high: of(high, (o) => skinFits(tone(c, o), iso(c, o))),
    place: local.length / l.length, elsewhere: of(local, (o) => !looksFit({ worn: wearing(style[c.ch[o]]) }, iso(c, o))), saris: of(south, (o) => !looksFit({ worn: ["sari"] }, iso(c, o))),
    row: row.map((o) => ({ doing: name[c.ch[o]], country: who.countries[c.country(o)].name, tone: +tone(c, o).toFixed(1), fits: allFits(style[c.ch[o]], tone(c, o), iso(c, o)), worn: wearing(style[c.ch[o]]) })) };
}

export async function facts() {
  const a = now(), b = await then(), c = a.crowd; try {
    const order = new Uint32Array(c.count); for (let o = 0; o < c.count; o++) order[c.rank[o]] = o; const named = (r: number) => who.countries[c.country(order[r])].name, between = (x: number, y: number) => { const f = Math.max(0, Math.floor(below(world.cdfNom, x) * c.count)), t = Math.min(c.count, Math.ceil(below(world.cdfNom, y) * c.count)), step = Math.max(1, Math.floor((t - f) / 40_000)), l: string[] = []; for (let r = f; r < t; r += step) l.push(named(r)); return l; };
    const had = "IN PK BD LK NP CN JP KR VN TH ID PH MM NG ET CD TZ KE UG GH ZA SD MZ BR MX CO US EG IR TR IQ GB FR DE IT ES RU UA PL CA AU".split(" "), covered = who.countries.filter((q) => had.includes(q.iso2)), people = who.countries.reduce((s, q) => s + q.pop, 0);
    return {
      figures: c.count, bottom: { to: +(c.income[order[Math.floor(c.count / 10)]]).toFixed(2), countries: top(Array.from({ length: Math.floor(c.count / 10) }, (_, r) => named(r)), 8), regions: top(Array.from({ length: Math.floor(c.count / 10) }, (_, r) => regionOf(iso(c, order[r]))), 4) },
      twelve: TWELVE.map((k) => { const h = typical(k), q = who.countries.find((x) => x.iso2 === k)!, r = below(world.cdfNom, h); return { iso2: k, name: q.name, figures: Math.round(q.pop / 1e4), daily: +h.toFixed(2), below: r, under: top(between(0, h * 0.9)), around: top(between(h * 0.9, h * 1.1)), above: top(between(h * 1.1, 1e9)), families: PLACES[k] }; }),
      before: counted(b), after: counted(a), table: { before: covered.length, after: Object.keys(PLACES).length, all: who.countries.length, people: covered.reduce((s, q) => s + q.pop, 0) / people },
    };
  } finally { b.close(); }
}

if (import.meta.main) {
  const f = await facts(); if (process.argv.includes("--json")) { console.log(JSON.stringify(f)); process.exit(0); }
  const list = (l: { name: string; share: number }[]) => l.map((q) => `${q.name} ${pct(q.share)}`).join(", ");
  console.log(`The crowd is the same ${f.figures.toLocaleString("en")} figures whatever country you pick. The country only says how high you hang.\n\nThe bottom tenth, under $${f.bottom.to} a day: ${list(f.bottom.countries)}.\n  By part of the world: ${list(f.bottom.regions)}.\n`);
  for (const t of f.twelve) console.log(`${t.name}: in the middle there, $${t.daily} a day. ${pct(t.below)} of everybody is below. ${t.figures.toLocaleString("en")} figures live there.\n  below you:  ${list(t.under)}\n  around you: ${list(t.around)}\n  above you:  ${list(t.above)}`);
  console.log(`\nWere they already included? The countries, yes: that was right in round one, and hasn't changed. But of the people near you, ${pct(1 - f.before.all)} had skin, hair or clothes that don't go with where they live.\n`);
  const line = (what: string, k: "skin" | "looks" | "all" | "high" | "place" | "elsewhere" | "saris") => console.log(`  ${what.padEnd(74)} ${pct(f.before[k]).padStart(8)}  ${pct(f.after[k]).padStart(8)}`);
  console.log(`  ${`of the people near enough to see (${f.before.near.toLocaleString("en")} then, ${f.after.near.toLocaleString("en")} now)`.padEnd(74)}     then       now`);
  line("have skin somebody from their country could have", "skin"); line("  the same, over $300 a day", "high"); line("have hair, a beard and clothes somebody from there could have", "looks"); line("have all of it, and it goes together", "all"); line("wear something people only wear in some places", "place"); line("  of those, live somewhere it isn't worn", "elsewhere"); line("  of the ones in a sari, the same", "saris");
  console.log(`  countries that said what people there look like: ${f.table.before} of ${f.table.all} then, ${f.table.after} now`);
  for (const [n, r] of [["then", f.before.row], ["now", f.after.row]] as const) console.log(`\nThe ones you wake up among, ${n}: ${r.map((q) => `${q.doing} ${q.country}${q.fits ? "" : " (doesn't look it)"}${q.worn.length ? ` [${q.worn.join(", ")}]` : ""}`).join("; ")}.`);
}
