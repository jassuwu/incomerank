/**
 * build-data.ts — Income Rank data pipeline (ADR-0001).
 *
 * Fetches World Bank PIP percentiles (100 bins/country, 2021 PPP), PIP 2021 PPP
 * factors, current population, country names, and currencies; emits static JSON:
 *
 *   src/data/world.json            pooled population-weighted world CDF
 *   src/data/countries/<ISO3>.json per-country inverse-CDF + Pareto tail + meta
 *   src/data/countries.index.json  selectable country list for the picker
 *
 * Method: each country's CDF is built from its percentile THRESHOLDS (the PIP
 * `quantile` column) with a Pareto tail fit on its well-measured upper-middle
 * (survey data top-codes the rich, so the extreme tail must be extrapolated,
 * not read off). The world CDF is the population-weighted MIXTURE of country
 * CDFs: F(x) = Σ wᵢ·Fᵢ(x). Validated against published global anchors (GWWC /
 * Our World in Data, same PIP 2021 base) in verify().
 *
 * Run: `bun run data`. Downloads cached under scripts/.cache (gitignored).
 */
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";

const ROOT = new URL("..", import.meta.url).pathname;
const CACHE = `${ROOT}scripts/.cache`;
const OUT = `${ROOT}src/data`; //         world.json + index: build-time imports
const PUB = `${ROOT}public/data/countries`; // per-country: fetched client-side

const SRC = {
  csv: "https://datacatalogfiles.worldbank.org/ddh-published/0063646/DR0090357/world_100bin_revised.csv",
  ppp: "https://api.worldbank.org/pip/v1/aux?table=ppp&format=json",
  pop: "https://api.worldbank.org/v2/country/all/indicator/SP.POP.TOTL?mrv=1&per_page=400&format=json",
  // official exchange rate (LCU per US$), 2021..latest → the market-FX basis.
  fx: "https://api.worldbank.org/v2/country/all/indicator/PA.NUS.FCRF?date=2021:2025&per_page=20000&format=json",
  // consumer price index — re-projects each 2021-PPP curve to current nominal terms.
  cpi: "https://api.worldbank.org/v2/country/all/indicator/FP.CPI.TOTL?date=2021:2025&per_page=20000&format=json",
  meta: "https://api.worldbank.org/v2/country?per_page=400&format=json",
  currency: "https://restcountries.com/v3.1/all?fields=cca3,currencies",
};

// Core 5 get hand-tuned native defaults (currency + period). (CONTEXT.md.)
const CORE5: Record<string, { currency: string; period: "annual" | "monthly" }> = {
  USA: { currency: "USD", period: "annual" },
  IND: { currency: "INR", period: "monthly" },
  GBR: { currency: "GBP", period: "annual" },
  DEU: { currency: "EUR", period: "monthly" },
  BRA: { currency: "BRL", period: "monthly" },
};

// ── Currencies that changed under the data (ADR-0006) ────────────────────────
// PIP's ppp2021 is in whatever money the country used when PIP last converted its
// surveys. FX and CPI are in the money it uses now. Where those differ, the price
// level is wrong by the redenomination, and so is everyone's rank there. WDI
// publishes the same ICP factor (PA.NUS.PRVT.PP, 2021) in today's money, which is
// what settles each of these. All World Bank figures read on 2026-12-24.
export type CurrencyFix = {
  /** Old units in one new unit. PIP's ppp2021 is divided by it. */
  per?: number;
  /** PIP's ppp2021 is already in US dollars, so the country is priced and asked in them. */
  usd?: true;
  /** Exchange rate to use in place of PA.NUS.FCRF, by year. */
  rate?: [year: number, lcuPerUsd: number];
  /** No public series prices it. Treated as a country with no exchange rate. */
  unpriced?: true;
  why: string;
};
export const CURRENCY_FIXES: Record<string, CurrencyFix> = {
  BLR: { per: 10_000, why: "1 new rouble = 10,000 old, 1 July 2016. PIP 7395.86, WDI PA.NUS.PRVT.PP 0.739586." },
  SLE: { per: 1_000, why: "1 new leone = 1,000 old, 1 July 2022. PIP 3170.73, WDI 3.17073." },
  MRT: { per: 10, why: "1 new ouguiya = 10 old, 1 January 2018. PIP 121.16, WDI 12.1160." },
  HRV: { per: 7.5345, why: "1 euro = 7.53450 kuna, 1 January 2023 (Council Regulation (EU) 2022/1208). PIP 3.6361 / 7.5345 = 0.4826, WDI 0.4806." },
  ZWE: { usd: true, why: "PIP's 0.6442 is US dollars: WDI's PPP (0.0289888) over WDI's own dollar rate (PA.NUS.ATLS, 0.044997) is 0.6442. FCRF reads 3,509, 3,266 and 26.6 for 2023 to 2025, across a change of currency." },
  IRN: { rate: [2023, 353_510.13], why: "FCRF is the 42,000 official rate. At it the median person makes 1.7x GDP per head. The World Bank's own dollar figures for Iran use PA.NUS.ATLS, 353,510 in 2023." },
  VEN: { unpriced: true, why: "PIP's 15,517,700,000 is not a price in any bolivar, WDI has no PPP for Venezuela, and the survey is from 2006." },
};

// The check that would have caught all seven. A price level outside the band needs
// a written reason, and nobody's typical person makes $200 a day.
export const PRICE_LEVEL_BAND: [number, number] = [0.2, 1.6];
export const MEDIAN_CEILING = 200; // US$ a day. Luxembourg and Switzerland are the highest, near $105.
export const ODD_PRICE_LEVELS: Record<string, string> = {
  SSD: "South Sudan, 0.13. The pound fell sevenfold from 2021 to 2024 and reported CPI rose 1.8x. Same currency on both sides, and nothing public says which series is wrong, so it stands.",
};
/** Why a country's price can't be right, or null if it can. `median` is 2021 intl$ a day. */
export function implausible(iso: string, priceLevel: number | null, median: number): string | null {
  if (priceLevel == null) return null;
  const [lo, hi] = PRICE_LEVEL_BAND;
  if ((priceLevel < lo || priceLevel > hi) && !ODD_PRICE_LEVELS[iso]) return `${iso}: price level ${priceLevel} is outside ${lo} to ${hi}`;
  if (median * priceLevel > MEDIAN_CEILING) return `${iso}: a median of $${Math.round(median * priceLevel)} a day`;
  return null;
}

// Tail handling. Survey data is reliable through the upper-middle but top-codes
// the rich, so we fit a Pareto on [FIT_LO, TAIL_START] and extrapolate above it.
export const TAIL_START = 0.9; // CDF fraction where the Pareto tail takes over
export const LOWER = [0.01, 0.05, 0.1, 0.25]; // where.json's points under the median. src/lib/where.ts has the same four
const FIT_LO = 0.7; //     fit α on the well-measured [0.70, 0.90] band
// Global top-tail Pareto-Lorenz α ≈ 2 (WID / GWWC). Floor the per-country fit
// so a few fat-tailed surveys don't dominate the pooled extreme tail.
const ALPHA_CLAMP: [number, number] = [1.8, 3.2];

export const round = (n: number, sig = 4) => (n === 0 || !isFinite(n) ? 0 : Number(n.toPrecision(sig)));

// ── WID-calibrated extreme tail ──────────────────────────────────────────────
// Above ~p99, household surveys top-code the rich, so the pooled mixture's tail is
// an unanchored extrapolation (it ran +11%/+34% hot at p99.5/p99.9 vs anchors). We
// replace the WORLD tail above p99 with the top-tail SHAPE measured by the World
// Inequality Database (WID.world) for World pre-tax income, 2021 PPP — importing
// only its scale-free curvature, NOT its dollar levels (WID is per-ADULT pre-tax
// NATIONAL income, a structurally higher, different basis than PIP per-capita
// survey welfare), anchored at the survey's own p99 level. The result is a fatter,
// steepening tail (α drops toward the very top) — less flattering for the ultra-rich.
// Source: WID_data_WO.csv, variable tptincj992 (per-adult pre-tax threshold), 2021
// PPP$ — https://wid.world/bulk_download/WID_data_WO.csv (verified 2026-06-05).
const WID_WO_2021 = { p90: 61491, p99: 215662, p999: 781563, p9999: 3078473 };
// Per-segment Pareto α over each 10×-rarer slice: α = ln10 / ln(thresholdRatio).
const WID_A2 = Math.log(10) / Math.log(WID_WO_2021.p999 / WID_WO_2021.p99); //  p99→p99.9  ≈ 1.79
const WID_A3 = Math.log(10) / Math.log(WID_WO_2021.p9999 / WID_WO_2021.p999); // p99.9→     ≈ 1.68

/** F(x) for the WID-shaped tail above x99 (the basis's own 99th-percentile level). */
function widTailF(x: number, x99: number): number {
  const x999 = x99 * Math.pow(10, 1 / WID_A2);
  const x9999 = x999 * Math.pow(10, 1 / WID_A3);
  if (x <= x999) return 1 - 0.01 * Math.pow(x99 / x, WID_A2);
  if (x <= x9999) return 1 - 0.001 * Math.pow(x999 / x, WID_A3);
  return 1 - 0.0001 * Math.pow(x9999 / x, WID_A3);
}

/** Splice the WID tail onto a mixture CDF above its 99th percentile. */
export function spliceWidTail(cdf: [number, number][]): [number, number][] {
  let x99 = cdf[cdf.length - 1][0];
  for (let i = 1; i < cdf.length; i++) {
    if (cdf[i][1] >= 0.99) {
      const [x0, f0] = cdf[i - 1], [x1, f1] = cdf[i];
      x99 = x0 + ((0.99 - f0) / (f1 - f0)) * (x1 - x0);
      break;
    }
  }
  return cdf.map(([x, f]): [number, number] => (x >= x99 ? [round(x, 4), round(Math.min(widTailF(x, x99), 1), 6)] : [x, f]));
}

async function fetchCached(url: string, name: string): Promise<string> {
  const path = `${CACHE}/${name}`;
  if (existsSync(path)) return readFile(path, "utf8");
  // The World Bank API intermittently 400s; retry a few times with backoff.
  let lastErr: unknown;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`fetch ${url} -> ${res.status}`);
      const text = await res.text();
      await writeFile(path, text);
      console.log(`  ↓ ${name} (${(text.length / 1e6).toFixed(1)} MB)`);
      return text;
    } catch (e) {
      lastErr = e;
      if (attempt < 4) await new Promise((r) => setTimeout(r, 800 * attempt));
    }
  }
  throw lastErr;
}

// ── A country's distribution: ascending support points (welfare, F) up to
//    TAIL_START, plus a Pareto tail {xmin, alpha} governing above it. ────────
export type Dist = { supW: number[]; supF: number[]; xmin: number; alpha: number };

/** Fit Pareto α via OLS of ln(1−F) on ln(w) over the fit band; α = −slope. */
function fitAlpha(pts: { w: number; F: number }[]): number {
  const band = pts.filter((p) => p.F >= FIT_LO && p.F <= TAIL_START && p.w > 0 && p.F < 1);
  if (band.length < 3) return 2.0;
  const xs = band.map((p) => Math.log(p.w));
  const ys = band.map((p) => Math.log(1 - p.F));
  const n = xs.length;
  const mx = xs.reduce((s, v) => s + v, 0) / n;
  const my = ys.reduce((s, v) => s + v, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  const a = -(num / den);
  return Math.min(ALPHA_CLAMP[1], Math.max(ALPHA_CLAMP[0], a));
}

/** Build a Dist from ascending (welfare, F) support points. */
function buildDist(pts: { w: number; F: number }[]): Dist {
  pts = pts.filter((p) => p.w > 0).sort((a, b) => a.F - b.F);
  const xmin = interp(pts.map((p) => p.F), pts.map((p) => p.w), TAIL_START);
  const alpha = fitAlpha(pts);
  const body = pts.filter((p) => p.F <= TAIL_START);
  return { supW: body.map((p) => p.w), supF: body.map((p) => p.F), xmin, alpha };
}

/** F(x) for a Dist: empirical below xmin, Pareto above. */
export function distAt(d: Dist, x: number): number {
  if (x >= d.xmin) return 1 - (1 - TAIL_START) * Math.pow(d.xmin / x, d.alpha);
  if (x <= d.supW[0]) return d.supF[0] * (x / d.supW[0]); // toward 0 at x→0
  return interp(d.supW, d.supF, x);
}

/** Linear interpolation of ys at query q over ascending xs. */
function interp(xs: number[], ys: number[], q: number): number {
  if (q <= xs[0]) return ys[0];
  if (q >= xs[xs.length - 1]) return ys[ys.length - 1];
  let lo = 0, hi = xs.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] < q) lo = m; else hi = m; }
  const t = (q - xs[lo]) / (xs[hi] - xs[lo]);
  return ys[lo] + t * (ys[hi] - ys[lo]);
}

/** Inverse: welfare at fraction F, for a Dist (used to resample/serialize). */
function quantile(d: Dist, F: number): number {
  if (F >= TAIL_START) return d.xmin * Math.pow((1 - TAIL_START) / (1 - F), 1 / d.alpha);
  return interp(d.supF, d.supW, F);
}

async function main() {
  await mkdir(CACHE, { recursive: true });
  await mkdir(PUB, { recursive: true });
  console.log("Income Rank — data pipeline\n");

  const [csvText, pppJson, popJson, fxJson, cpiJson, metaJson, curJson] = await Promise.all([
    fetchCached(SRC.csv, "world_100bin_revised.csv"),
    fetchCached(SRC.ppp, "pip_ppp_2021.json"),
    fetchCached(SRC.pop, "wb_population.json"),
    fetchCached(SRC.fx, "wb_fx_range.json"),
    fetchCached(SRC.cpi, "wb_cpi.json"),
    fetchCached(SRC.meta, "wb_country_meta.json"),
    fetchCached(SRC.currency, "restcountries_currencies.json"),
  ]);

  const ppp = new Map<string, number>();
  for (const r of JSON.parse(pppJson) as any[])
    if (r.year === "2021" && r.data_level === "national" && r.value != null) ppp.set(r.country_code, r.value);
  // into the money `fx` is in (ADR-0006)
  for (const [cc, fix] of Object.entries(CURRENCY_FIXES)) if (fix.per && ppp.has(cc)) ppp.set(cc, ppp.get(cc)! / fix.per);

  const pop = new Map<string, number>();
  for (const r of (JSON.parse(popJson)[1] ?? []) as any[]) if (r.value != null) pop.set(r.countryiso3code, r.value);

  // official exchange rate (LCU per US$) and CPI, indexed by country → year.
  const fxBy = new Map<string, Map<number, number>>();
  for (const r of (JSON.parse(fxJson)[1] ?? []) as any[]) {
    if (r.value == null) continue;
    let m = fxBy.get(r.countryiso3code); if (!m) fxBy.set(r.countryiso3code, (m = new Map()));
    m.set(+r.date, r.value);
  }
  const cpiBy = new Map<string, Map<number, number>>();
  for (const r of (JSON.parse(cpiJson)[1] ?? []) as any[]) {
    if (r.value == null) continue;
    let m = cpiBy.get(r.countryiso3code); if (!m) cpiBy.set(r.countryiso3code, (m = new Map()));
    m.set(+r.date, r.value);
  }
  const latestYear = (m: Map<number, number> | undefined, max = 2025, min = 2022): number | null => {
    if (!m) return null;
    for (let y = max; y >= min; y--) if (m.get(y) != null) return y;
    return null;
  };
  // US CPI inflation 2021→latest — the relative-PPP fallback when a country's own CPI is missing.
  const usCpi = cpiBy.get("USA");
  const usY = latestYear(usCpi, 2025, 2021) ?? 2021;
  const usCpiRatio = usCpi?.get(2021) ? usCpi.get(usY)! / usCpi.get(2021)! : 1;

  // ── Re-project a country's 2021-PPP welfare into CURRENT nominal market-FX US$.
  //    price level pl = ppp2021 · CPI(2021→T) / FX(T): a 2021-real intl$ value ×pl
  //    is today's US$. The user enters current nominal income, converted at FX(T)
  //    too, so both sit on one basis. Missing CPI (e.g. Argentina) → infer the
  //    inflation from the currency's own depreciation via relative PPP. ──────────
  type Basis = { fx: number; fxYear: number; cpiRatio: number; cpiSrc: string; pl: number };
  const basisFor = (cc: string): Basis | null => {
    const factor = ppp.get(cc); if (!factor) return null;
    const fix = CURRENCY_FIXES[cc];
    if (fix?.unpriced) return null;
    // priced in dollars: no exchange rate to apply, and the missing-CPI rule below gives US inflation
    if (fix?.usd) return { fx: 1, fxYear: usY, cpiRatio: usCpiRatio, cpiSrc: "implied", pl: factor * usCpiRatio };
    const fm = fix?.rate ? new Map([fix.rate]) : fxBy.get(cc), cm = cpiBy.get(cc);
    const fx2021 = fm?.get(2021) ?? null;
    const fyr = latestYear(fm);
    if (fyr != null) {
      const fxNow = fm!.get(fyr)!;
      const c2021 = cm?.get(2021) ?? null;
      const cyr = latestYear(cm, fyr, 2021);
      const cNow = cyr != null ? cm!.get(cyr)! : null;
      let cpiRatio: number, cpiSrc: string;
      if (c2021 != null && cNow != null) { cpiRatio = cNow / c2021; cpiSrc = "reported"; }
      else if (fx2021 != null && fx2021 > 0) { cpiRatio = (fxNow / fx2021) * usCpiRatio; cpiSrc = "implied"; }
      else { cpiRatio = usCpiRatio; cpiSrc = "us-only"; }
      return { fx: fxNow, fxYear: fyr, cpiRatio, cpiSrc, pl: (factor * cpiRatio) / fxNow };
    }
    if (fx2021 != null && fx2021 > 0) {
      const c2021 = cm?.get(2021) ?? null;
      const cyr = latestYear(cm, 2025, 2022);
      const cpiRatio = c2021 != null && cyr != null ? cm!.get(cyr)! / c2021 : 1;
      return { fx: fx2021, fxYear: 2021, cpiRatio, cpiSrc: c2021 != null ? "reported" : "flat", pl: (factor * cpiRatio) / fx2021 };
    }
    return null;
  };
  const basisStats = new Map<string, number>();

  const names = new Map<string, { name: string; iso2: string }>();
  for (const r of (JSON.parse(metaJson)[1] ?? []) as any[])
    if (r.region?.value && r.region.value !== "Aggregates") names.set(r.id, { name: r.name, iso2: r.iso2Code });

  const currency = new Map<string, string>();
  for (const c of JSON.parse(curJson) as any[]) {
    const codes = c.currencies ? Object.keys(c.currencies) : [];
    if (c.cca3 && codes.length) currency.set(c.cca3, codes.sort()[0]);
  }

  // ── parse CSV: choose latest national survey (else pool urban+rural) ─────
  console.log("\nParsing percentiles CSV…");
  const lines = csvText.split("\n");
  const head = lines[0].split(",");
  const iCC = head.indexOf("country_code"), iYear = head.indexOf("year"), iLvl = head.indexOf("reporting_level"),
    iWel = head.indexOf("welfare_type"), iAvg = head.indexOf("avg_welfare"), iShare = head.indexOf("pop_share"),
    iPct = head.indexOf("percentile"), iQ = head.indexOf("quantile");

  const avail = new Map<string, Map<string, number>>();
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const f = lines[i].split(",");
    let m = avail.get(f[iCC]); if (!m) avail.set(f[iCC], (m = new Map()));
    const y = +f[iYear]; if (!m.has(f[iLvl]) || y > m.get(f[iLvl])!) m.set(f[iLvl], y);
  }
  const chosen = new Map<string, { levels: Set<string>; year: number }>();
  for (const [cc, m] of avail) {
    if (m.has("national")) chosen.set(cc, { levels: new Set(["national"]), year: m.get("national")! });
    else { const year = Math.max(...m.values()); chosen.set(cc, { levels: new Set([...m].filter(([, y]) => y === year).map(([l]) => l)), year }); }
  }

  // collect rows for the chosen selection
  type Row = { pct: number; q: number; avg: number; share: number; lvl: string };
  const rows = new Map<string, Row[]>();
  const welfareType = new Map<string, string>();
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i]) continue;
    const f = lines[i].split(",");
    const sel = chosen.get(f[iCC]);
    if (!sel || +f[iYear] !== sel.year || !sel.levels.has(f[iLvl])) continue;
    let a = rows.get(f[iCC]); if (!a) rows.set(f[iCC], (a = []));
    a.push({ pct: +f[iPct], q: +f[iQ], avg: +f[iAvg], share: +f[iShare], lvl: f[iLvl] });
    welfareType.set(f[iCC], f[iWel]);
  }

  // ── build per-country Dist + write files; collect world mixture ─────────
  const countries: { cc: string; dist: Dist; w: number; pl: number | null }[] = [];
  // NOTE: this is the COVERED population — the sum of the ~171 countries with a PIP
  // distribution (~7.9B), not the true world total (~8.1B). Copy that frames it as
  // "the world" means this covered set. (Rename to coveredPopulation in a future pass.)
  let worldPop = 0;
  const index: any[] = [];
  // {name, median daily intl$, population, price level} per country — perspectives.
  const persp: { name: string; median: number; pop: number; pl: number | null }[] = [];
  // compact percentile anchors per country — powers "where you'd be rich". `a` from the median up, `b` below it.
  const whereData: any[] = [];
  let nFiles = 0;

  for (const [cc, rs] of rows) {
    const cpop = pop.get(cc), meta = names.get(cc);
    if (!cpop || !meta) continue;

    // support points (welfare, cumulative F)
    let pts: { w: number; F: number }[];
    if (rs.every((r) => r.lvl === "national")) {
      // national: use thresholds q at F = pct/100 (pct 1..99); drop open p100
      pts = rs.filter((r) => r.pct <= 99 && r.q > 0).map((r) => ({ w: r.q, F: r.pct / 100 }));
    } else {
      // pooled urban+rural: sort bins by mean welfare, cumulative pop_share
      const s = [...rs].sort((a, b) => a.avg - b.avg);
      const tot = s.reduce((acc, r) => acc + r.share, 0);
      let cum = 0; pts = s.map((r) => { cum += r.share; return { w: r.avg, F: cum / tot }; });
    }
    if (pts.length < 10) continue;
    const dist = buildDist(pts);
    // re-express this country's 2021-PPP distribution in CURRENT nominal market-FX US$.
    const basis = basisFor(cc);
    const plc = basis ? basis.pl : null;
    const wrong = implausible(cc, plc, quantile(dist, 0.5));
    if (wrong) throw new Error(`${wrong}. Is ppp2021 in the currency fx is in? See CURRENCY_FIXES.`);
    if (basis) basisStats.set(basis.cpiSrc, (basisStats.get(basis.cpiSrc) ?? 0) + 1);
    countries.push({ cc, dist, w: cpop, pl: plc });
    worldPop += cpop;
    persp.push({ name: meta.name, median: round(quantile(dist, 0.5), 3), pop: cpop, pl: plc != null ? round(plc, 3) : null });
    whereData.push({
      name: meta.name, iso2: meta.iso2, pop: cpop,
      a: [0.5, 0.75, 0.9, 0.95, 0.99].map((f) => round(quantile(dist, f), 3)),
      b: LOWER.map((f) => round(quantile(dist, f), 3)),
      xmin: round(dist.xmin, 3), alpha: round(dist.alpha, 3),
      pl: plc != null ? round(plc, 3) : null,
    });

    // serialize selectable countries (need currency + ppp to take input)
    const cur = CORE5[cc]?.currency ?? (CURRENCY_FIXES[cc]?.usd ? "USD" : currency.get(cc));
    const factor = ppp.get(cc);
    if (cur && factor) {
      const distOut = Array.from({ length: 99 }, (_, k) => round(quantile(dist, (k + 1) / 100), 4));
      await writeFile(`${PUB}/${cc}.json`, JSON.stringify({
        iso: cc, iso2: meta.iso2, name: meta.name,
        currency: cur, period: CORE5[cc]?.period ?? "annual", core5: !!CORE5[cc],
        welfareType: welfareType.get(cc), year: chosen.get(cc)!.year, ppp2021: round(factor, 6),
        priceLevel: basis ? round(basis.pl, 4) : null,
        fx: basis ? round(basis.fx, 4) : null,
        fxYear: basis?.fxYear ?? null,
        cpiRatio: basis ? round(basis.cpiRatio, 4) : null,
        dist: distOut, tail: { fromF: TAIL_START, xmin: round(dist.xmin, 4), alpha: round(dist.alpha, 4) },
      }));
      nFiles++;
      // market-FX is the only basis, so a country is only selectable if it re-projects
      if (basis) index.push({ iso: cc, iso2: meta.iso2, name: meta.name, currency: cur, period: CORE5[cc]?.period ?? "annual", core5: !!CORE5[cc] });
    }
  }

  // ── world CDF = population-weighted mixture, evaluated on a log grid ─────
  const GRID = 1600, XMINg = 0.2, XMAXg = 6000;
  const grid: number[] = [];
  for (let k = 0; k < GRID; k++) grid.push(XMINg * Math.pow(XMAXg / XMINg, k / (GRID - 1)));
  const cdfMix: [number, number][] = grid.map((x) => {
    let F = 0;
    for (const c of countries) F += c.w * distAt(c.dist, x);
    return [round(x, 4), round(Math.min(F / worldPop, 1), 6)];
  });

  // Nominal (market-FX US$) world CDF — the DEFAULT basis. Each country's
  // distribution re-expressed in US dollars (÷ price level), pooled by pop.
  const NXMIN = 0.05, NXMAX = 8000;
  let wNom = 0;
  for (const c of countries) if (c.pl != null) wNom += c.w;
  const cdfNomMix: [number, number][] = Array.from({ length: GRID }, (_, k) => {
    const x = NXMIN * Math.pow(NXMAX / NXMIN, k / (GRID - 1));
    let F = 0;
    for (const c of countries) if (c.pl != null) F += c.w * distAt(c.dist, x / c.pl);
    return [round(x, 4), round(Math.min(F / wNom, 1), 6)];
  });

  // Replace the unanchored survey tail above p99 with WID-measured top-tail shape.
  const cdf = spliceWidTail(cdfMix);
  const cdfNom = spliceWidTail(cdfNomMix);

  // worldPopulation = true global total (World Bank WLD aggregate); coveredPopulation
  // = sum of the countries with a PIP distribution (used to BUILD the CDF). People-
  // counts use worldPopulation, treating the ~3% uncovered (mostly small/poor states)
  // as following the curve at a given x — honest for high earners, where ~all are below.
  const worldTrueTotal = pop.get("WLD") ?? Math.round(worldPop);
  await writeFile(`${OUT}/world.json`, JSON.stringify({
    unit: "USD/day (nominal, current market FX)",
    worldPopulation: Math.round(worldTrueTotal),
    coveredPopulation: Math.round(worldPop),
    countries: countries.length,
    usCpiRatio: round(usCpiRatio, 4), // US CPI 2021→T; bumps real buying-power to current US$
    cdf, //    PPP (purchasing power, intl$ 2021) — [welfare, fractionBelow] ascending
    cdfNom, // nominal market-FX US$ at current rates — the default basis
    generated: {
      source: "World Bank PIP 0063646 (2021 PPP); mixture of country CDFs; tail >p99 shaped to WID.world WO 2021",
      nominalBasis: "each 2021-PPP curve re-expressed in current US$: w · ppp2021 · CPI(2021→T) ÷ FX(T), T = latest annual (WB FP.CPI.TOTL + PA.NUS.FCRF)",
      tailStart: TAIL_START,
    },
  }));

  index.sort((a, b) => (b.core5 ? 1 : 0) - (a.core5 ? 1 : 0) || a.name.localeCompare(b.name));
  await writeFile(`${OUT}/countries.index.json`, JSON.stringify(index));

  persp.sort((a, b) => b.pop - a.pop);
  await writeFile(`${OUT}/perspectives.json`, JSON.stringify(persp));

  whereData.sort((a, b) => b.pop - a.pop);
  await writeFile(`${OUT}/where.json`, JSON.stringify(whereData));

  console.log(`\n✓ world.json: ${cdf.length}-pt mixture CDF · world pop ${(worldPop / 1e9).toFixed(2)}B · ${countries.length} countries`);
  console.log(`✓ ${nFiles} selectable country files + index`);
  console.log(`✓ nominal re-projection: ${[...basisStats].map(([k, v]) => `${v} ${k}`).join(" · ")}`);

  await verify();
}

// ── verification against published global anchors (GWWC / OWID, PIP 2021) ──
async function verify() {
  const world = JSON.parse(await readFile(`${OUT}/world.json`, "utf8"));
  const cdf: [number, number][] = world.cdf;
  const cdfNom: [number, number][] = world.cdfNom;
  const wAtF = (F: number) => {
    if (F <= cdf[0][1]) return cdf[0][0];
    if (F >= cdf[cdf.length - 1][1]) return cdf[cdf.length - 1][0];
    let lo = 0, hi = cdf.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cdf[m][1] < F) lo = m; else hi = m; }
    const t = (F - cdf[lo][1]) / (cdf[hi][1] - cdf[lo][1]);
    return cdf[lo][0] + t * (cdf[hi][0] - cdf[lo][0]);
  };
  // Body (≤ p99): published OWID / GWWC anchors on PIP's per-capita-welfare basis.
  const anchors: [number, number, string][] = [
    [0.5, 8.5, "median"], [0.75, 22, "top25%"], [0.9, 52.5, "top10%"], [0.95, 79.5, "top5%"],
    [0.98, 122, "top2%"], [0.99, 162, "top1%"],
  ];
  console.log("\n── world CDF body vs published anchors ($/day, 2021 PPP · OWID/GWWC) ──");
  let worst = 0;
  for (const [F, a, label] of anchors) {
    const mine = wAtF(F); const err = (mine - a) / a;
    worst = Math.max(worst, Math.abs(err));
    console.log(`  ${label.padEnd(8)} mine ${mine.toFixed(1).padStart(7)}  anchor ${String(a).padStart(6)}  (${(err * 100 >= 0 ? "+" : "") + (err * 100).toFixed(0)}%)`);
  }
  console.log(`  worst abs error (body ≤ p99): ${(worst * 100).toFixed(0)}%`);

  // Tail (> p99): shape imported from WID.world. Surveys top-code the rich, so no
  // agency publishes a global top-0.1% level on this basis; instead verify the
  // implied per-segment Pareto α matches WID's measured curvature (α = ln10/ln ratio).
  const aImplied = (lo: number, hi: number) => Math.log(10) / Math.log(wAtF(hi) / wAtF(lo));
  console.log("\n── world tail shape vs WID.world WO 2021 (Pareto α) ──");
  console.log(`  p99→p99.9    mine ${aImplied(0.99, 0.999).toFixed(2)}   WID 1.79`);
  console.log(`  p99.9→p99.99 mine ${aImplied(0.999, 0.9999).toFixed(2)}   WID 1.68`);
  console.log(`  implied top0.1% threshold: $${wAtF(0.999).toFixed(0)}/day (survey-basis level, WID-shaped)`);

  const globalTop = (daily: number) => {
    if (daily <= cdf[0][0]) return 100;
    if (daily >= cdf[cdf.length - 1][0]) return 0.001;
    let lo = 0, hi = cdf.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cdf[m][0] < daily) lo = m; else hi = m; }
    const t = (daily - cdf[lo][0]) / (cdf[hi][0] - cdf[lo][0]);
    return (1 - (cdf[lo][1] + t * (cdf[hi][1] - cdf[lo][1]))) * 100;
  };
  const localTop = (c: any, daily: number) => {
    const d: number[] = c.dist;
    if (daily >= c.tail.xmin) return (1 - TAIL_START) * Math.pow(c.tail.xmin / daily, c.tail.alpha) * 100;
    if (daily <= d[0]) return 99.5;
    let lo = 0, hi = d.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (d[m] < daily) lo = m; else hi = m; }
    const t = (daily - d[lo]) / (d[hi] - d[lo]);
    return (1 - (lo + 1 + t) / 100) * 100;
  };
  const cases: [string, number, "annual" | "monthly"][] = [
    ["USA", 30000, "annual"], ["USA", 72000, "annual"], ["USA", 200000, "annual"], ["USA", 500000, "annual"],
    ["IND", 30000, "monthly"], ["IND", 80000, "monthly"], ["IND", 300000, "monthly"],
    ["GBR", 45000, "annual"], ["DEU", 5000, "monthly"], ["BRA", 5000, "monthly"],
  ];
  const topNom = (daily: number) => {
    if (daily <= cdfNom[0][0]) return 100;
    if (daily >= cdfNom[cdfNom.length - 1][0]) return 0.001;
    let lo = 0, hi = cdfNom.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cdfNom[m][0] < daily) lo = m; else hi = m; }
    const t = (daily - cdfNom[lo][0]) / (cdfNom[hi][0] - cdfNom[lo][0]);
    return (1 - (cdfNom[lo][1] + t * (cdfNom[hi][1] - cdfNom[lo][1]))) * 100;
  };
  console.log("\n── sample reveals (nominal $/day · topFX (market) · topPPP · local) ──");
  for (const [iso, amt, period] of cases) {
    const c = JSON.parse(await readFile(`${PUB}/${iso}.json`, "utf8"));
    const annual = period === "monthly" ? amt * 12 : amt;
    const dPpp = annual / 365 / c.ppp2021 / (c.cpiRatio ?? 1);
    const dNom = c.fx ? annual / 365 / c.fx : dPpp;
    const gN = topNom(dNom), gP = globalTop(dPpp), l = localTop(c, dPpp);
    const f = (v: number) => (v < 1 ? v.toFixed(2) : v.toFixed(1));
    console.log(`  ${iso} ${(period === "monthly" ? amt + "/mo" : amt + "/yr").padEnd(9)} → $${dNom.toFixed(0).padStart(5)}/day · topFX ${f(gN)}% · topPPP ${f(gP)}% · local ${f(l)}% [fx${c.fxYear ?? "?"}]`);
  }
}

if (import.meta.main) main().catch((e) => { console.error(e); process.exit(1); });
