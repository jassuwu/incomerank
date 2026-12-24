/**
 * calculator.ts: the page. A number and a country go in; the evening (evening.ts) takes it from
 * there; and the paper that comes back up over it has the rank, the gap, the card and the method.
 */
import world from "../data/world.json";
import type { CountryData, Mode, WorldData } from "../lib/types";
import { parseAmount, currencySymbol } from "../lib/format";
import { computeReveal, formatTopPercent, formatPeople, SURVEYED, type RevealData } from "../lib/rank-copy";
import { below, type Cdf } from "../lib/crowd";
import { buildPerspectives, tidy } from "../lib/perspectives";
import { whereYoudRank } from "../lib/where";
import { cardData } from "../lib/share";
import { drawCard } from "./card";
import { createEveningPage } from "./evening";
import { sound } from "./sound-pref";

const W = world as unknown as WorldData;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const paperEl = $<HTMLElement>("paper");
const sheetEl = paperEl.querySelector<HTMLElement>(".sheet")!;
const edgeEl = $<HTMLButtonElement>("edge");
const form = $<HTMLFormElement>("calc");
const reveal = $<HTMLElement>("reveal");
const amountEl = $<HTMLInputElement>("amount");
const periodEl = $<HTMLSelectElement>("period");
const countryEl = $<HTMLSelectElement>("country");
const curEl = $<HTMLSpanElement>("cur");
const errEl = $<HTMLParagraphElement>("err");
const goEl = $<HTMLButtonElement>("go");
const rankEl = $<HTMLElement>("rank");
const heroSubEl = $<HTMLElement>("hero-sub");
const localTopEl = $<HTMLElement>("local-top");
const localCountryEl = $<HTMLElement>("local-country");
const gapEl = $<HTMLElement>("gap");
const perspEl = $<HTMLElement>("persp");
const perspListEl = $<HTMLUListElement>("persp-list");
const whereListEl = $<HTMLUListElement>("where-list");
const whereNoteEl = $<HTMLParagraphElement>("where-note");
const whereModeNoteEl = $<HTMLParagraphElement>("where-mode-note");

sound.show();
$("sound").addEventListener("click", () => sound.set(!sound.on));

const cache = new Map<string, CountryData>();
let current: CountryData | null = null;
let last: RevealData | null = null;
let curAmount = 0; // the income currently displayed (entered or explored)

// ── persisted preferences ────────────────────────────────────────────────────
const LS = { country: "ir.country", period: "ir.period" };
const lsGet = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

// market exchange rates everywhere — your income converted to US$ as-is.
const effMode = (): Mode => "nominal";

// ── country loading + locale detection ──────────────────────────────────────
async function loadCountry(iso: string): Promise<CountryData | null> {
  if (cache.has(iso)) return cache.get(iso)!;
  try {
    const c: CountryData = await (await fetch(`/data/countries/${iso}.json`)).json();
    cache.set(iso, c);
    return c;
  } catch {
    return null;
  }
}

function applyCountry(c: CountryData) {
  current = c;
  curEl.textContent = currencySymbol(c.currency);
  periodEl.value = c.period;
}

function detectIso(): string {
  let region = "";
  try {
    region = new Intl.Locale(navigator.language).region ?? "";
  } catch {
    region = (navigator.language.split("-")[1] ?? "").toUpperCase();
  }
  const opt = region ? countryEl.querySelector<HTMLOptionElement>(`option[data-iso2="${region}"]`) : null;
  return opt?.value ?? "USA";
}

async function selectCountry(iso: string) {
  countryEl.value = iso;
  const c = await loadCountry(iso);
  // the menu may be on another country by now, and a slow answer for the last one must not win
  if (c && countryEl.value === iso) applyCountry(c);
}

countryEl.addEventListener("change", () => {
  lsSet(LS.country, countryEl.value);
  void selectCountry(countryEl.value);
});
periodEl.addEventListener("change", () => {
  lsSet(LS.period, periodEl.value);
  // sync the active country's period + recompute — otherwise the toggle is dead
  // and a yearly income is still scored as monthly (×12). (bugfix)
  if (current) current.period = periodEl.value as "annual" | "monthly";
});

// ── perspectives + where-you'd-be-rich ──────────────────────────────────────
function renderPerspectives(lines: string[]) {
  perspEl.textContent = lines[0] ?? ""; perspEl.hidden = !lines.length;
  $("deeper").hidden = perspListEl.hidden = lines.length < 2;
  perspListEl.replaceChildren(
    ...lines.slice(1, 6).map((l) => {
      const li = document.createElement("li");
      li.textContent = l;
      return li;
    }),
  );
}

function renderWhere(amount: number) {
  if (!current) return;
  const all = whereYoudRank(current, amount, effMode()), { top1Count, total } = all, past = !!last && last.globalTop > 50;
  // home has been said already, and this is about everywhere else. Past the middle, a whole column of coming last tells nobody anything
  const rows = all.rows.filter((r) => r.iso2 !== current!.iso2 && !(past && r.top > 95));
  $("where").hidden = rows.length < 3;
  whereListEl.replaceChildren(
    ...rows.map((r) => {
      const li = document.createElement("li");
      li.className = "flex items-center justify-between py-1.5";
      const name = document.createElement("span");
      name.textContent = `${r.flag}  ${r.name}`;
      const top = document.createElement("span");
      top.className = "text-ink";
      top.textContent = r.top > 50 ? `${formatTopPercent(r.top)} make more` : `top ${formatTopPercent(Math.max(SURVEYED, r.top))}`;
      li.append(name, top);
      return li;
    }),
  );
  whereModeNoteEl.textContent = "at market exchange rates. your income converted to US$ as-is.";
  whereNoteEl.textContent = top1Count ? `you're top 1% in ${top1Count} of ${total} countries.` : "";
}

// ── the evening, and the paper that goes over it ─────────────────────────────
const topAt = (income: number) => (1 - below(W.cdfNom as Cdf, income)) * 100;

/** The user's income as market-FX US$ per day. */
function dailyOf(amount: number): number {
  if (!current) return 0;
  const annual = current.period === "monthly" ? amount * 12 : amount;
  return annual / 365 / (current.fx ?? current.ppp2021);
}

/** what everybody makes in a day put together, in dollars, and then some */
const EVERYTHING = 3e11;

/** "page" is the form. "ride" is the evening with nothing settled yet. "here" is once they've arrived. */
type At = "page" | "ride" | "here";
let at: At = "page";
const guessTop = () => topAt(evening.guess);
const setAt = (a: At) => { at = a; document.documentElement.dataset.at = a; };

const evening = createEveningPage(W, { onHere: settle, onNumbers: toNumbers });
for (const e of ["focusin", "pointerdown", "keydown"]) form.addEventListener(e, () => evening.warm(), { once: true });

/** They've arrived, or they've had enough: fill in the paper and let it scroll. */
function settle() {
  if (at !== "ride") return;
  setAt("here");
  edgeEl.textContent = "the numbers ↓";
  renderNumbers();
}

function toNumbers() {
  if (at === "page") return;
  settle();
  paperEl.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
}
edgeEl.addEventListener("click", toNumbers);
$("back-up").addEventListener("click", () => scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" }));

/** Once the paper is all there is to see, the evening can rest. */
function covered() {
  if (at === "page") return;
  const over = paperEl.getBoundingClientRect().top < 40;
  evening.cover(over);
  edgeEl.classList.toggle("there", over); edgeEl.tabIndex = over ? -1 : 0; // it says where the numbers are, and they're here
  if (over) void shareCard();
}
addEventListener("scroll", covered, { passive: true });
addEventListener("resize", covered);

/** Everything on the paper that depends on the income. */
function renderNumbers() {
  if (!last || !current) return;
  rankEl.textContent = last.globalTopLabel;
  // "top 99.8%" is a joke at somebody's expense, so past the middle it says what the number is
  const most = last.globalTop > 50; $("rank-is").textContent = most ? "of everyone alive, this many make more than you" : "you're in the global"; $("rank-top").hidden = most;
  heroSubEl.hidden = !(last.localTop > 0);
  localTopEl.textContent = formatTopPercent(last.localTop);
  localCountryEl.textContent = tidy(current.name);
  const under = last.localTop > 50; $("home-lead").textContent = !under ? "and top" : most ? "and" : "but"; $("home-tail").textContent = under && !most ? " make more than you" : "";
  const past = last.localTop < SURVEYED;
  $("home-in").hidden = past; $("home-past").hidden = !past;
  $("home-past").textContent = `and past the top 1% in ${tidy(current.name)}, where the surveys stop.`;
  renderPerspectives(buildPerspectives(W, current, curAmount, last, effMode()));
  renderWhere(curAmount);
  const actual = last.globalTop, said = guessTop(), diff = Math.abs(W.worldPopulation * (said - actual)) / 100;
  if (Math.abs(said - actual) < 1.5 || diff < 6e6) {
    gapEl.innerHTML = `you guessed <b class="text-ink">top ${formatTopPercent(said)}</b>. that's right.`;
  } else {
    gapEl.innerHTML = `you guessed <b class="text-ink">top ${formatTopPercent(said)}</b>. you were <b class="text-ink">${formatPeople(diff)}</b> people off.`;
  }
}

function resetToForm() {
  setAt("page");
  scrollTo({ top: 0, behavior: "auto" });
  evening.leave();
  reveal.hidden = true;
  form.hidden = false;
  sharePanelEl.classList.add("hidden");
  curAmount = 0;
  amountEl.focus();
}

// ── submit / share / again ──────────────────────────────────────────────────
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  errEl.textContent = "";
  const amount = parseAmount(amountEl.value);
  if (amount === null) {
    errEl.textContent = "type a number first.";
    amountEl.focus();
    return;
  }
  // what's in the menu is what counts, even when it's still on its way. It's read the way it was typed: per year or per month as shown
  const iso = countryEl.value, shown = periodEl.value as "annual" | "monthly";
  if (current !== cache.get(iso)) { current = null; const c = await loadCountry(iso); if (c && countryEl.value === iso) { applyCountry(c); periodEl.value = c.period = shown; } }
  if (!current) {
    errEl.textContent = "couldn't load that country, try another one.";
    return;
  }
  if (dailyOf(amount) > EVERYTHING) {
    errEl.textContent = "that's more than everyone alive makes, put together.";
    amountEl.focus();
    return;
  }
  last = computeReveal(W, current, amount, effMode());
  curAmount = amount;
  making = null;
  amountEl.blur();
  evening.go(dailyOf(amount), goEl, sheetEl); // before anything on the page moves
  setAt("ride");
  edgeEl.textContent = "skip to the numbers ↓";
  form.hidden = true;
  reveal.hidden = false;
});

$("again").addEventListener("click", resetToForm);

// ── share: a personalized guess-gap card (postable image + a dare) ───────────
const sharePanelEl = $<HTMLElement>("share-panel");
const shareImgEl = $<HTMLImageElement>("share-img");
let shareBlob: Blob | null = null;
let shareUrl = "";
let shareText = "";
let making: Promise<void> | null = null; // the card for this number, once somebody asked for one

const flash = (btn: HTMLElement, msg: string) => { const old = btn.textContent; btn.textContent = msg; setTimeout(() => (btn.textContent = old), 1600); };

/** The card, its link and its words, once for every number. It takes a whole extra picture of the evening, so it waits
 *  until the paper is in front of it and nobody can see it stutter. */
function shareCard(): Promise<void> {
  if (making) return making;
  const number = last, job = async () => {
    if (!last || !current) return;
    try { await document.fonts?.ready; } catch { /* no FontFaceSet */ }
    const d = cardData(W, guessTop(), last.globalTop);
    shareUrl = `${location.origin}/r/${last.globalBucket}?c=${current.iso}${last.localTop < SURVEYED ? "" : `&l=${last.localPercentile}`}&g=${Math.round(guessTop())}`;
    shareText = d.nailed
      ? `i guessed i was global top ${d.rankLabel} by income, and i was right. can you guess yours?`
      : `i guessed i was global top ${d.guessLabel}. turns out top ${d.rankLabel}, off by ${d.diff}. can you guess yours?`;
    // the view from up there, if the evening can still draw one
    const view = await evening.still({ daily: d.daily, w: 1080, h: 1080, shot: "down" }).catch(() => null);
    const blob = await new Promise<Blob | null>((res) => drawCard(d, view).toBlob(res, "image/png"));
    if (last !== number || !blob) return; // they've tried another number since
    if (shareImgEl.src) URL.revokeObjectURL(shareImgEl.src);
    shareBlob = blob;
    shareImgEl.src = URL.createObjectURL(blob);
  };
  return (making = job());
}

$("share").addEventListener("click", async () => {
  if (!last || !current) return;
  await shareCard();
  sharePanelEl.classList.remove("hidden");
  sharePanelEl.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "nearest" });
});

$("share-send").addEventListener("click", async () => {
  const file = shareBlob ? new File([shareBlob], "income-rank.png", { type: "image/png" }) : null;
  try {
    if (file && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], text: shareText, url: shareUrl });
    else if (navigator.share) await navigator.share({ text: shareText, url: shareUrl });
    else { await navigator.clipboard.writeText(`${shareText} ${shareUrl}`); flash($("share-send"), "copied ✓"); }
  } catch { /* dismissed */ }
});

$("share-save").addEventListener("click", () => {
  if (!shareImgEl.src) return;
  const a = document.createElement("a");
  a.href = shareImgEl.src; a.download = "income-rank.png"; a.click();
});

$("share-copy").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText(`${shareText} ${shareUrl}`); flash($("share-copy"), "copied ✓"); } catch { /* blocked */ }
});

// ── init: restore saved country + period, else detect ───────────────────────
(async () => {
  const saved = lsGet(LS.country);
  const startIso = saved && countryEl.querySelector(`option[value="${saved}"]`) ? saved : detectIso();
  await selectCountry(startIso); // applyCountry sets the period to the country default
  const sp = lsGet(LS.period);
  if (countryEl.value === startIso && (sp === "annual" || sp === "monthly")) {
    periodEl.value = sp; // honour the saved period, then let the handler sync current.period
    periodEl.dispatchEvent(new Event("change"));
  }
})();
