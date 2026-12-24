/**
 * stills.ts: the same ride, made of pictures.
 *
 * For a browser with no WebGL2, or not enough of it. It keeps the promise of
 * src/ride (same phases, same moments, same numbers) and waits to be told at
 * every step, so the page around it doesn't know the difference.
 */
import type { Moment, Now, Phase, Ride, Spot } from "../ride";
import { incomeAt, type Cdf } from "../lib/crowd";
import { FAMOUS } from "../lib/tower";
import type { WorldData } from "../lib/types";
import { downFrom, viewSrc } from "../lib/views";

const LOW = 0.3, HIGH = 900;
type Stop = NonNullable<Now["stop"]>;

export async function openStills(host: HTMLElement, w: WorldData, o: { onFrame?: (n: Now) => void; onMoment?: (m: Moment, daily: number) => void }): Promise<Ride> {
  const canvas = document.createElement("canvas"), x = canvas.getContext("2d");
  if (!x) throw new Error("no canvas at all");
  canvas.className = "sky on"; host.prepend(canvas);

  const tall = innerHeight > innerWidth, pics = new Map<string, HTMLImageElement>();
  const load = (name: string) => new Promise<HTMLImageElement | null>((done) => {
    const old = pics.get(name); if (old) return done(old);
    const i = new Image(); i.onload = () => { pics.set(name, i); done(i); }; i.onerror = () => done(null); i.src = viewSrc(name, tall);
  });
  await load("grass");

  const cdf = w.cdfNom as Cdf, top = FAMOUS[FAMOUS.length - 1];
  const away: { pic: string; h: number; stop: Stop | null; m: Moment }[] = [
    { pic: "ball", h: 3000, stop: null, m: "ball" },
    { pic: "car", h: top.daily, stop: { kind: "name", name: top.label, daily: top.daily }, m: "top" },
  ];
  let cold = false, daily = 1, guess = incomeAt(cdf, 0.5), phase: Phase = "grass", h = 0, since = 0, step = -1, stop: Stop | null = null, look = 0;
  let far = 0, pic = "grass", from = "", fade = 1, raf = 0, prev = 0, dead = false;

  const lanternY = () => 0.78 - (Math.log(guess / LOW) / Math.log(HIGH / LOW)) * 0.62;
  const now = (): Now => {
    const r = canvas.getBoundingClientRect(), lantern: Spot = phase === "guess" ? { x: r.width / 2, y: r.height * lanternY(), d: 5 } : null;
    return { phase, t: since, h, speed: 0, look, near: 1, waiting: true, stop, cold, at: { lantern, you: null, everyone: null, moon: null, stop: null, met: null, by: [] } };
  };
  const show = (name: string) => { if (name === pic) return; void load(name).then((i) => { if (!i || dead) return; from = pic; pic = name; fade = 0; kick(); }); };
  const to = (p: Phase, name: string, height: number, m?: Moment, at = height) => { phase = p; h = height; since = 0; show(name); if (m) o.onMoment?.(m, at); kick(); };

  function cover(name: string, a: number) {
    const i = pics.get(name); if (!i) return;
    const k = Math.max(canvas.width / i.width, canvas.height / i.height), iw = i.width * k, ih = i.height * k;
    x!.globalAlpha = a; x!.drawImage(i, (canvas.width - iw) / 2, (canvas.height - ih) / 2, iw, ih); x!.globalAlpha = 1;
  }
  function draw(t: number) {
    raf = 0; if (dead) return;
    const dt = prev ? Math.min(0.1, (t - prev) / 1000) : 0; prev = t; since += dt; fade = Math.min(1, fade + dt / 0.7);
    const k = Math.min(2, devicePixelRatio || 1), W = Math.round(canvas.clientWidth * k), H = Math.round(canvas.clientHeight * k);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    if (from && fade < 1) cover(from, 1); cover(pic, fade);
    if (phase === "guess") {
      const cx = W / 2, cy = H * lanternY(), r = Math.min(W, H) * 0.055, g = x!.createRadialGradient(cx, cy, 0, cx, cy, r * 4);
      g.addColorStop(0, "#ff6a4a88"); g.addColorStop(1, "#ff6a4a00"); x!.fillStyle = g; x!.fillRect(cx - r * 4, cy - r * 4, r * 8, r * 8);
      const p = x!.createLinearGradient(0, cy - r * 1.2, 0, cy + r * 1.2); p.addColorStop(0, "#df2f1b"); p.addColorStop(1, "#ffd9b0"); x!.fillStyle = p;
      x!.beginPath(); x!.moveTo(cx - r * 0.62, cy + r * 1.2); x!.quadraticCurveTo(cx - r * 1.5, cy - r * 1.2, cx, cy - r * 1.2); x!.quadraticCurveTo(cx + r * 1.5, cy - r * 1.2, cx + r * 0.62, cy + r * 1.2); x!.closePath(); x!.fill();
    }
    o.onFrame?.(now());
    if (fade < 1 || since < 0.2) kick(); else prev = 0;
  }
  function kick() { if (!raf && !dead) raf = requestAnimationFrame(draw); }
  const resize = () => kick(); addEventListener("resize", resize);

  /** the lamps go out, and there you are. Then the other number, and then it's theirs: `far` is which */
  const arrive = () => { o.onMoment?.("letGo", guess); cold = true; o.onMoment?.("cold", daily); look = -0.7; far = 0; pic = ""; to("here", downFrom(daily), daily, "arrive"); };
  const on = () => { step++; const s = away[step]!; stop = s.stop; to(step === away.length - 1 ? "top" : "away", s.pic, s.h, s.m); };
  const ride: Ride = {
    get now() { return now(); },
    begin(d) { daily = d; stop = null; step = -1; look = 0; cold = false; to("grass", "grass", 0, "lit"); void load(downFrom(d)); },
    lantern(d) { guess = Math.min(HIGH, Math.max(LOW, d)); kick(); },
    letGo() { arrive(); },
    skip() { if (phase === "grass") to("guess", "grass", 0); else if (phase === "guess") arrive(); else if (phase === "here" && far < 2) { far++; o.onMoment?.(far === 1 ? "other" : "rest", daily); kick(); } else if (phase === "away" || phase === "here") ride.keepGoing(); },
    keepGoing() { if (step < 0) o.onMoment?.("goOn", daily); if (step < away.length - 1) on(); },
    // a picture for every height somebody can pull themselves to, or the nearest there is
    pull(d) { stop = null; step = -1; if (d > top.daily * 0.97) { step = away.length - 1; stop = away[step]!.stop; to("top", "car", top.daily, "top"); } else to("visit", d > 2000 ? "ball" : downFrom(d), d); },
    home() { stop = null; step = -1; far = 2; to("here", downFrom(daily), daily); },
    turn() { /* it's a picture */ }, meet: () => null,
    async still({ daily: d, w: cw, h: ch, shot }) {
      const c = document.createElement("canvas"), i = await load(shot === "down" ? downFrom(d) : shot); c.width = cw; c.height = ch;
      if (i) { const k = Math.max(cw / i.width, ch / i.height); c.getContext("2d")!.drawImage(i, (cw - i.width * k) / 2, (ch - i.height * k) / 2, i.width * k, i.height * k); }
      return c;
    },
    pause() { if (raf) cancelAnimationFrame(raf); raf = 0; }, resume() { kick(); },
    close() { dead = true; if (raf) cancelAnimationFrame(raf); removeEventListener("resize", resize); canvas.remove(); },
  };
  return ride;
}
