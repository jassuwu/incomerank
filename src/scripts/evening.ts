/**
 * evening.ts: the page's side of the ride. The scene (src/ride) knows where everybody is and
 * nothing else; this puts words on it, listens to hands, plays the sound, and says when it's over.
 */
import type { Moment, Now, Ride, Spot } from "../ride";
import whoData from "../data/who.json";
import { incomeAt, type Cdf, type WhoData } from "../lib/crowd";
import { createEvening, type Evening as Sound } from "../lib/evening";
import { FAMOUS } from "../lib/tower";
import { height, rideWords, type Line } from "../lib/ride-words";
import type { WorldData } from "../lib/types";
import { openDusk } from "./dusk";
import { layout, railAt, railTo } from "./scale";
import { sound } from "./sound-pref";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The guess can be anywhere from nearly nothing to the top 0.05%. */
const LOW = 0.3, HIGH = 1500;
const TOP = FAMOUS[FAMOUS.length - 1].daily;
/** From here up everyone is one light, 5 km. */
const FAR = 5000;

export interface EveningPage {
  /** Start loading. Call it as soon as somebody touches the form; calling it twice is fine. */
  warm(): void;
  /** Turn the page into the evening and put them in it. `button` is what they pressed and `page` is what it's on,
      both still where they were pressed. Must come from a tap or a key press. */
  go(daily: number, button: HTMLElement, page: HTMLElement): void;
  /** The paper is over it (true) or off it again. */
  cover(on: boolean): void;
  /** Away with it, back to the page. */
  leave(): void;
  /** What they said, in dollars a day. */
  readonly guess: number;
  still: Ride["still"];
}

export function createEveningPage(w: WorldData, o: { onHere: () => void; onNumbers: () => void }): EveningPage {
  const who = whoData as unknown as WhoData, cdf = w.cdfNom as Cdf, say = rideWords(w);
  const root = $("evening"), sky = $<HTMLCanvasElement>("sky"), sayEl = $("say"), big = $("say-big"), small = $("say-small"), aloud = $("say-aloud");
  const lantern = $<HTMLInputElement>("lantern"), hint = $("hint"), act = $<HTMLButtonElement>("do"), alt = $<HTMLButtonElement>("or"), hush = $("hush");
  const tags = { lantern: $("tag-lantern"), you: $("tag-you"), everyone: $("tag-everyone"), moon: $("tag-moon"), met: $("tag-met"), by0: $("tag-by-0"), by1: $("tag-by-1") }, ring = $("met-ring");
  const scale = $("scale"), line = { bar: $("s-bar"), mine: $("s-mine"), gap: $("s-gap"), rich: $("s-rich"), over: $("s-over"), now: $("s-now"), you: $("s-you"), under: $("s-under"), poor: $("s-poor") };

  line.rich.lastElementChild!.textContent = say.scale.rich1; line.poor.lastElementChild!.textContent = say.scale.poor1; line.rich.firstElementChild!.textContent = say.scale.rich; line.poor.firstElementChild!.textContent = say.scale.poor;

  let ride: Ride | null = null, opening: Promise<Ride> | null = null, noise: Sound | null = null, pictures = false;
  let daily = 1, guess = incomeAt(cdf, 0.5), running = false, covered = false, arrived = false, done = 0, metText = "";
  /** which of the two numbers is on, right after the snap; and then nothing, and it's theirs */
  let stage: "" | "here" | "other" = "";
  /** they've been all the way up, so that isn't the next thing any more; and they've pulled themselves somewhere, so nobody has to tell them they can */
  let been = false, pulled = false;

  /* ── getting ready ─────────────────────────────────────────────────────── */

  /** the live scene, holding still until it's asked for the next picture */
  const still = () => !pictures && calm();
  const open = () => (opening ??= (async () => {
    const hooks = { onFrame, onMoment, onProgress: (p: number) => { done = p; } };
    try {
      if (new URLSearchParams(location.search).has("pictures")) throw new Error("asked for pictures");
      ride = await (await import("../ride")).openRide(sky, { calm: calm(), ...hooks });
    } catch (e) {
      console.info("the ride is pictures here:", (e as Error).message);
      pictures = true;
      ride = await (await import("./stills")).openStills(root, w, hooks);
    }
    done = 1;
    return ride;
  })());

  /* ── what it says ──────────────────────────────────────────────────────── */

  let sayKey = "", spokenKey = "";
  /** `key` is which line this is; the same key can change its numbers without fading. `hard`: there and gone in one picture */
  function write(key: string, line: Line | null, how: { huge?: boolean; live?: boolean; hard?: boolean } = {}) {
    sayEl.classList.toggle("hard", !!how.hard && key !== sayKey);
    if (!line) { sayEl.classList.remove("on"); sayKey = ""; return; }
    const put = () => { if (big.textContent !== line[0]) big.textContent = line[0]; const s = line[1] ?? ""; if (small.textContent !== s) small.textContent = s; };
    if (key !== sayKey) {
      const first = sayKey === ""; sayKey = key; sayEl.classList.remove("on");
      const show = () => { if (sayKey !== key) return; put(); sayEl.classList.toggle("huge", !!how.huge); big.style.setProperty("--n", String(line[0].length)); if (how.huge) fit(line[0].length); sayEl.classList.add("on"); };
      // let the old line go before the new one is there
      if (how.hard) show(); else setTimeout(show, first ? 0 : 260);
      if (!how.live && spokenKey !== key) { spokenKey = key; aloud.textContent = line.filter(Boolean).join(" "); }
    } else if (sayEl.classList.contains("on")) put();
  }

  /** letters aren't all as wide as each other, and "99.8%" is four wide ones */
  function fit(n: number) { const room = root.clientWidth - 2 * sayEl.offsetLeft; for (let i = 0; i < 3 && big.scrollWidth > room; i++) big.style.setProperty("--n", (n *= big.scrollWidth / room + 0.01).toFixed(2)); }

  function words(n: Now) {
    if (n.phase === "grass") write("grass", n.t < 0.3 && !n.waiting ? null : say.grass);
    else if (n.phase === "guess") write("ask", say.ask);
    else if (n.phase === "up") write("", null, { hard: true });
    else if (n.phase === "here") {
      if (stage === "here") write("here", say.here(daily, guess), { huge: true, hard: true });
      else if (stage === "other") write("other", say.other(daily), { huge: true });
      else write("rest", say.rest(daily), { huge: true });
    } else if (n.phase === "top" || (n.stop && n.stop.daily >= TOP * 0.98)) write("top", say.top1());
    else if (n.stop) write(`stop${n.stop.daily}`, n.stop.kind === "moon" ? say.moon : n.stop.kind === "last" ? say.at(n.stop.daily, daily) : say.name(n.stop.name ?? "", n.stop.daily));
    else write("at", say.at(n.h, daily), { live: true });
  }

  /* ── the line at the side: the poorest, you, the richest, and nothing on it that isn't to scale ── */

  const text = (el: HTMLElement, t: string) => { if (el.textContent !== t) el.textContent = t; };
  function measureLine(n: Now) {
    const on = arrived && stage !== "here" && n.phase !== "up"; scale.classList.toggle("on", on); if (scale.tabIndex !== (on ? 0 : -1)) scale.tabIndex = on ? 0 : -1;
    if (!on) return;
    const H = scale.clientHeight, l = layout(n.phase === "here" ? daily : n.h, daily, TOP, H), at = (el: HTMLElement, y: number | null) => { el.classList.toggle("off", y === null); if (y !== null) el.style.transform = `translateY(${(-y).toFixed(1)}px)`; };
    line.bar.style.height = `${l.bar.toFixed(1)}px`; line.mine.style.height = `${l.you.toFixed(1)}px`; line.gap.classList.toggle("off", l.whole); line.gap.style.transform = `translateY(${(-l.bar).toFixed(1)}px)`;
    at(line.rich, l.rich); at(line.now, l.now); at(line.you, l.you); at(line.poor, l.both ? null : 0); at(line.over, l.over); at(line.under, l.under);
    const [a, b] = line.you.children as unknown as HTMLElement[]; text(a!, l.both ? say.scale.both : say.scale.you); text(b!, l.both ? say.scale.apart(daily) : say.yours(daily));
    const h = n.phase === "here" ? daily : n.h; text(line.now, say.near(n.h, daily) ? "" : height(n.h)); text(line.over, say.scale.people(say.left(h))); text(line.under, say.scale.people(say.under(h)));
    scale.setAttribute("aria-valuenow", String(Math.round(railAt(h, TOP) * 100))); scale.setAttribute("aria-valuetext", n.phase === "here" ? say.other(daily).join(" ") : say.at(n.h, daily).join(" "));
  }

  /* ── labels that follow things ─────────────────────────────────────────── */

  /** as low as a label can go in the middle: the top of the button, or the hint over it */
  let floor = 1e9, lowKey = "";
  const hands = act.parentElement!, measure = () => { floor = hands.offsetTop + (hint.classList.contains("on") ? hint.offsetTop : act.offsetTop) - 12; };

  function tag(el: HTMLElement, at: Spot, text: string, side: "right" | "left" = "right", big = 0) {
    const W = root.clientWidth, H = root.clientHeight, show = !!at && !!text && at.x > 8 && at.x < W - 8 && at.y > 8 && at.y < H - 40;
    el.classList.toggle("on", show); if (!show) return;
    if (el.textContent !== text) el.textContent = text;
    const bw = el.offsetWidth, bh = el.offsetHeight, gap = big ? Math.min(W * 0.2, Math.max(26, (big * H) / Math.max(1, at!.d))) : Math.min(90, Math.max(16, 190 / Math.max(1, at!.d)));
    let x = side === "left" ? at!.x - gap - bw : at!.x + gap, y = at!.y - bh / 2;
    if (side === "right" && x + bw > W - 12) x = at!.x - gap - bw;
    x = Math.max(12, Math.min(W - 12 - bw, x)); y = Math.max(12, Math.min(H - 60 - bh, y));
    // nor beside a thing going by, so its name goes under it, and goes when it would be under the button
    if (big && W < 700) { x = Math.max(12, Math.min(W - 12 - bw, at!.x - bw / 2)); y = at!.y + Math.min(H * 0.2, Math.max(26, (big * H) / Math.max(1, at!.d))); el.classList.toggle("on", y + bh < floor); }
    // a phone has no room beside them, and what somebody touched is the last thing to cover up
    if (el === tags.met && x < at!.x + 26 && x + bw > at!.x - 26) y = at!.y - bh - 34 > H * 0.2 ? at!.y - bh - 34 : at!.y + 34;
    // the button's in the middle at the bottom, and a label can't sit on it or behind it
    if (floor < H && x < W / 2 + 130 && x + bw > W / 2 - 130) y = Math.min(y, floor - bh);
    el.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  }

  /* ── every picture, every moment ───────────────────────────────────────── */

  /** whose name each of the two labels for things going by has on it */
  const byWhom = ["", ""];
  function onFrame(n: Now) {
    if (!running) return;
    words(n); measureLine(n);
    const { lantern: li, you } = n.at, same = !!li && !!you && Math.hypot(li.x - you.x, li.y - you.y) < 46, far = n.h > FAR, W0 = root.clientWidth;
    // from far enough up they're all the same light, so only one of these can have a label
    tag(tags.lantern, li, n.phase === "guess" ? say.top(guess) : n.phase === "up" || same || far ? "" : say.guess);
    tag(tags.you, you, !far && (n.phase === "visit" || n.phase === "away") ? say.you : "");
    tag(tags.everyone, n.at.everyone, !far || (W0 < 700 && n.phase !== "here") ? "" : n.phase === "here" ? say.guess : say.you, W0 < 700 ? "left" : "right"); // the red in it is your guess while you're up there yourself, and you when you aren't. on a phone the line at the side says it, and there's no room for both
    // from the very top the moon is nearly in front of everybody, so its name goes on the other side
    const e = n.at.everyone, mo = n.at.moon, close = !!e && !!mo && Math.abs(e.y - mo.y) < 34 && Math.abs(e.x - mo.x) < 210;
    tag(tags.moon, mo, n.phase === "top" ? say.themoon : "", close ? "left" : "right");
    // a label keeps to whoever it was for, or it's on two of them while it changes over
    const by = n.at.by.slice(0, 2), free = [0, 1].filter((i) => !by.some((b) => b.name === byWhom[i]));
    for (const b of by) if (!byWhom.includes(b.name)) byWhom[free.shift()!] = b.name;
    for (const [i, el] of [tags.by0, tags.by1].entries()) { const b = by.find((b) => b.name === byWhom[i]); tag(el, b?.at ?? null, b ? say.passing(b.name, b.daily) : "", "right", 0.46); } // clear of the thing itself, however near it is
    if (metText && n.phase !== "here" && n.phase !== "visit") metText = ""; // they stayed where they were
    tag(tags.met, n.at.met, metText);
    const met = metText ? n.at.met : null; ring.classList.toggle("on", !!met); if (met) ring.style.transform = `translate(${met.x.toFixed(1)}px,${met.y.toFixed(1)}px) scale(${Math.min(2.4, Math.max(0.5, 9 / Math.max(1, met.d))).toFixed(2)})`;

    // one button, which is always the next thing
    const quiet = still() ? say.do.next : say.do.skip, resting = n.phase === "here" && !stage, pulling = !!down?.pull;
    const b = pulling ? "" : n.phase === "grass" ? (n.waiting ? say.do.next : "") : n.phase === "guess" ? say.do.guess : n.phase === "up" ? ""
      : n.phase === "here" ? (stage ? (calm() || pictures ? say.do.next : "") : been ? say.do.numbers : say.do.away)
      : n.phase === "visit" || n.phase === "top" ? (n.waiting ? say.do.home : "") : n.waiting ? say.do.next : quiet;
    if (b) text(act, b);
    root.classList.toggle("space", n.h > FAR); // nothing bright behind the words any more
    const more = resting && been && !!b; if (more) text(alt, say.do.again); alt.classList.toggle("on", more);
    act.classList.toggle("on", !!b); act.classList.toggle("quiet", b === say.do.skip);
    const hinting = pictures ? n.phase === "guess" : resting && !pulled && !still(); text(hint, pictures ? say.pictures : say.hint);
    hint.classList.toggle("on", hinting);
    const low = `${innerHeight} ${innerWidth} ${hinting} ${b === say.do.skip}`; if (low !== lowKey) { lowKey = low; measure(); }
    root.classList.toggle("busy", !!metText);

    if (lantern.disabled !== (n.phase !== "guess")) { if (document.activeElement === lantern) sky.focus({ preventScroll: true }); lantern.disabled = n.phase !== "guess"; }
    noise?.frame({ daily: Math.max(0.05, n.phase === "guess" ? guess : n.h), speed: n.speed, look: n.look, near: n.near });
  }

  function onMoment(m: Moment, d: number) {
    if (!running) return;
    if (m === "lit") { stage = ""; noise?.begin(); }
    else if (m === "letGo") noise?.still();
    else if (m === "cold") { root.classList.add("cold"); noise?.snap(); try { navigator.vibrate?.(40); } catch { /* no haptics */ } }
    else if (m === "arrive") { stage = "here"; arrived = true; o.onHere(); }
    else if (m === "other") stage = "other";
    else if (m === "rest") stage = "";
    else if (m === "goOn") { stage = ""; noise?.goOn(); }
    else if (m === "name") noise?.name(d);
    else if (m === "top") { been = true; noise?.name(d); noise?.end(); }
    if (ride) onFrame(ride.now);
  }

  /* ── hands ─────────────────────────────────────────────────────────────── */

  const aim = (d: number) => {
    guess = Math.min(HIGH, Math.max(LOW, d)); ride?.lantern(guess);
    lantern.value = String(Math.round((Math.log(guess / LOW) / Math.log(HIGH / LOW)) * 1000)); lantern.setAttribute("aria-valuetext", say.top(guess));
  };
  lantern.addEventListener("input", () => aim(LOW * Math.exp((Number(lantern.value) / 1000) * Math.log(HIGH / LOW))));
  lantern.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); next(); } });

  /** `from`: how far up the line they had hold of when they started pulling */
  interface Hand { x: number; y: number; px: number; moved: number; g: number; from: number; pull: boolean; look: boolean }
  let down: Hand | null = null;
  const reach = () => Math.min(620, innerHeight * 0.72), theirs = () => !!ride && arrived && ride.now.phase !== "up" && ride.now.phase !== "away";
  root.addEventListener("pointerdown", (e) => {
    if (!ride || !running || !(e.target instanceof Element) || e.target.closest("button")) return;
    (e.target.closest("#scale") ?? sky).setPointerCapture?.(e.pointerId);
    down = { x: e.clientX, y: e.clientY, px: e.clientX, moved: 0, g: guess, from: railAt(ride.now.h, TOP), pull: false, look: false };
  });
  root.addEventListener("pointermove", (e) => {
    if (!down || !ride) return;
    const dx = e.clientX - down.x, dy = down.y - e.clientY; down.moved = Math.max(down.moved, Math.hypot(dx, dy));
    if (ride.now.phase === "guess") { if (down.moved > 3) aim((down.g + 0.6) * Math.exp((dy / innerHeight) * 5.2) - 0.6); return; }
    // up and down is how high you are. sideways is which way you look
    if (!down.pull && !down.look && down.moved > 8) { if (theirs() && Math.abs(dy) > Math.abs(dx)) { down.pull = pulled = true; stage = ""; metText = ""; down.y = e.clientY; root.classList.add("pulling"); } else down.look = true; }
    if (down.pull) ride.pull(railTo(Math.min(1, Math.max(0, down.from + (down.y - e.clientY) / reach())), TOP)); else if (down.look) ride.turn(e.clientX - down.px, 0);
    down.px = e.clientX;
  });
  const drop = () => { const d = down; down = null; root.classList.remove("pulling"); if (d?.pull) ride?.home(); return d; };
  root.addEventListener("pointerup", (e) => {
    const d = drop(); if (!d || !ride || d.pull || d.moved > 8) return;
    if (ride.now.phase === "guess") { const r = root.getBoundingClientRect(), at = ride.now.at.lantern; if (at) aim((guess + 0.6) * Math.exp(((at.y - (e.clientY - r.top)) / r.height) * 2.6) - 0.6); return; }
    if (ride.now.phase !== "here" && ride.now.phase !== "visit" && ride.now.phase !== "top") return;
    const p = ride.meet(e.clientX, e.clientY); metText = p ? say.met(p.daily, p.country) : "";
  });
  root.addEventListener("pointercancel", drop);
  root.addEventListener("wheel", (e) => { if (ride && running && ride.now.phase === "guess") aim((guess + 0.6) * Math.exp(-e.deltaY * 0.0016) - 0.6); }, { passive: true });

  function next() {
    if (!ride) return; const n = ride.now; metText = "";
    if (n.phase === "guess") ride.letGo();
    else if (n.phase === "visit" || n.phase === "top") ride.home();
    else if (n.phase === "here" && !stage) { if (been) o.onNumbers(); else ride.keepGoing(); }
    else ride.skip();
  }
  act.addEventListener("click", next); alt.addEventListener("click", () => { metText = ""; ride?.keepGoing(); });
  /** a step up or down the line, for a keyboard. It stays there until they say they want to go back */
  const climb = (by: number) => { if (!ride || !theirs()) return; pulled = true; stage = ""; metText = ""; const u = railAt(ride.now.h, TOP); ride.pull(railTo(Math.min(1, Math.max(0, u + by)), TOP)); };
  const STEPS: Record<string, number> = { ArrowUp: 0.03, ArrowDown: -0.03, PageUp: 0.12, PageDown: -0.12, Home: -1, End: 1 };
  scale.addEventListener("keydown", (e) => { const by = STEPS[e.key]; if (by) { e.preventDefault(); e.stopPropagation(); climb(by); } });
  window.addEventListener("keydown", (e) => {
    if (!ride || !running || covered || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target instanceof HTMLElement && e.target.closest("button, a, input, select")) return;
    const side = { ArrowLeft: 40, ArrowRight: -40 }[e.key], up = e.key === "ArrowUp" ? 1 : e.key === "ArrowDown" ? -1 : 0;
    if (up && ride.now.phase === "guess") { e.preventDefault(); aim((guess + 0.6) * (up > 0 ? 1.12 : 1 / 1.12) - 0.6); }
    else if (up) { e.preventDefault(); climb(up * 0.03); }
    else if (side) { e.preventDefault(); ride.turn(side, 0); }
    else if (e.key === "Enter") { e.preventDefault(); next(); }
    else if (e.key === "Escape") o.onNumbers();
  });

  /* ── sound ─────────────────────────────────────────────────────────────── */

  sound.watch((on) => { noise?.mute(!on || covered || !running); });
  hush.addEventListener("click", () => sound.set(!sound.on));
  const hear = () => { try { if (noise) noise.mute(!sound.on); else if (sound.on) noise = createEvening({ world: w, who }); } catch (e) { console.info("no sound:", (e as Error).message); } };
  sound.watch((on) => { if (on && running && !noise) hear(); });

  /* ── in and out ────────────────────────────────────────────────────────── */

  const dusk = openDusk($("dusk"), () => done);
  return {
    warm() {
      void open();
      // the engine takes a tenth of a second to make, and pressing go is a bad moment for it. It stays shut until then
      setTimeout(() => { if (sound.on && !noise) try { noise = createEvening({ world: w, who, muted: true }); } catch { /* go will say so */ } }, 400);
    },
    async go(d, button, page) {
      daily = d; guess = incomeAt(cdf, 0.5); stage = ""; arrived = been = pulled = false; metText = ""; covered = false; running = true; down = null;
      root.hidden = false; root.classList.remove("lit", "cold", "space", "pulling"); act.classList.remove("on"); scale.classList.remove("on"); write("", null); hear();
      const [r] = await Promise.all([open(), dusk.fall(button, page, calm())]);
      if (!running) return;
      r.resume(); r.begin(d); aim(guess); root.classList.add("lit"); sky.classList.add("on"); dusk.lift(); sky.focus({ preventScroll: true });
    },
    cover(on) { if (!running || covered === on) return; covered = on; noise?.mute(on || !sound.on); if (on) ride?.pause(); else ride?.resume(); },
    leave() { running = false; noise?.mute(true); ride?.pause(); root.hidden = true; sky.classList.remove("on"); dusk.reset(); for (const t of Object.values(tags)) t.classList.remove("on"); },
    get guess() { return guess; },
    async still(q) { return (await open()).still(q); },
  };
}
