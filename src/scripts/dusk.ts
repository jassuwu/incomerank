/**
 * dusk.ts: the sun going down behind the page.
 *
 * The button you pressed is the sun. It comes up off the page and sinks past the grass, the paper
 * and its words turn into the sky, and lamps come on one at a time while the evening loads. If the
 * evening was ready already, it's two seconds; if it wasn't, more lamps come on, so nobody ever
 * looks at a spinner.
 */
const HORIZON = 0.64, LAMPS = 260;

export interface Dusk {
  /** Resolves when it's dark enough to go in. `button` is what was pressed, `page` is what it was printed on. */
  fall(button: HTMLElement, page: HTMLElement, calm: boolean): Promise<void>;
  /** The real evening is there: get out of its way. */
  lift(): void;
  reset(): void;
}

export function openDusk(root: HTMLElement, done: () => number): Dusk {
  const sun = root.querySelector("b")!, canvas = root.querySelector("canvas")!, x = canvas.getContext("2d")!;
  // thickest just over the grass, the way everybody is
  let seed = 7;
  const any = () => ((seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x9e3779b9 | 0), ((seed ^ (seed >>> 13)) >>> 0) / 2 ** 32);
  const lamps = Array.from({ length: LAMPS }, (_, i) => {
    const u = any(), v = any(), r = any();
    return { x: u, y: HORIZON + 0.012 - Math.pow(v, 2.6) * 0.6, r: 0.7 + 2.1 * r * r, at: (i + 0.5) / LAMPS, cool: i % 9 === 0, lit: 0 };
  });
  let raf = 0, began = 0, slow = false, words: HTMLElement | null = null;

  /** The page as it was when the button went down, so the sky has something to come up over. */
  function print(page: HTMLElement, button: HTMLElement) {
    const box = page.getBoundingClientRect(), copy = page.cloneNode(true) as HTMLElement, of = "input, select, textarea";
    const was = page.querySelectorAll<HTMLInputElement>(of);
    copy.querySelectorAll<HTMLInputElement>(of).forEach((e, i) => { e.value = was[i]!.value; });
    const pressed = copy.querySelector<HTMLElement>(`#${button.id}`); if (pressed) pressed.style.visibility = "hidden";
    for (const e of [copy, ...copy.querySelectorAll("[id]")]) e.removeAttribute("id");
    copy.inert = true; copy.classList.remove("sheet"); copy.classList.add("print");
    Object.assign(copy.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
    words?.remove(); words = copy; root.prepend(copy);
  }

  function draw(t: number) {
    raf = requestAnimationFrame(draw);
    const k = Math.min(2, devicePixelRatio || 1), W = Math.round(canvas.clientWidth * k), H = Math.round(canvas.clientHeight * k);
    if (!W || !H) return;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    x.clearRect(0, 0, W, H); x.globalCompositeOperation = "lighter";
    const s = (t - began) / 1000, most = Math.max(0, (s - 0.9) / 1.6) * 0.45 + done() * 0.55;
    for (const l of lamps) {
      if (s > 0.9 && l.at < most) l.lit = Math.min(1, l.lit + 0.05); if (l.lit <= 0) continue;
      const r = l.r * k * 7, a = l.lit * (0.75 + 0.25 * Math.sin(t / 700 + l.at * 40)), g = x.createRadialGradient(l.x * W, l.y * H, 0, l.x * W, l.y * H, r);
      const c = l.cool ? "190,215,255" : "255,206,130";
      g.addColorStop(0, `rgba(${c},${a})`); g.addColorStop(0.16, `rgba(${c},${a * 0.55})`); g.addColorStop(1, `rgba(${c},0)`);
      x.fillStyle = g; x.fillRect(l.x * W - r, l.y * H - r, r * 2, r * 2);
    }
  }

  return {
    fall(button, page, calm) {
      const from = button.getBoundingClientRect();
      print(page, button);
      root.classList.remove("gone"); root.hidden = false; began = performance.now(); slow = false; lamps.forEach((l) => { l.lit = 0; });
      if (!raf) raf = requestAnimationFrame(draw);
      const W = root.clientWidth, H = root.clientHeight, D = Math.min(W, H) * 0.3;
      sun.getAnimations().forEach((a) => a.cancel());
      Object.assign(sun.style, { width: `${D}px`, height: `${D}px` });
      const x0 = from.left + from.width / 2 - D / 2, y0 = from.top + from.height / 2 - D / 2, kx = from.width / D, ky = from.height / D;
      const x1 = W * 0.5 - D / 2, y1 = H * (HORIZON - 0.2) - D / 2, at = (px: number, py: number, sx: number, sy: number) => `translate(${px}px,${py}px) scale(${sx},${sy})`;
      requestAnimationFrame(() => root.classList.add("on"));
      if (calm) { sun.style.opacity = "0"; return new Promise((r) => setTimeout(r, 300)); }
      sun.style.opacity = "1";
      sun.animate([
        { transform: at(x0, y0, kx, ky) },
        { transform: at(x0, y0, kx, ky), offset: 0.045, easing: "cubic-bezier(.3,.6,.3,1)" },
        { transform: at(x1, y1, 1, 1), offset: 0.36, easing: "cubic-bezier(.45,0,.8,.7)" },
        { transform: at(x1, H * HORIZON + D * 0.12, 1.12, 1.12), offset: 1 },
      ], { duration: 2300, fill: "forwards" });
      // a pill of ink, then the sun. the corners are worked out in the stretched box, so they look round in the real one
      // it goes red where it is and then comes away, or it's a brown lump going over the number somebody just typed
      const round = `${from.height / 2 / kx}px / ${D / 2}px`, whole = `${D / 2}px / ${D / 2}px`, ink = getComputedStyle(button).backgroundColor;
      sun.animate([{ borderRadius: round, boxShadow: "none" }, { borderRadius: whole }], { duration: 720, easing: "ease-out" });
      sun.animate([{ backgroundColor: ink }, { backgroundColor: getComputedStyle(sun).backgroundColor }], { duration: 120 });
      return new Promise((r) => setTimeout(r, 2150));
    },
    lift() { if (slow) return; slow = true; root.classList.add("gone"); setTimeout(() => { if (raf) cancelAnimationFrame(raf); raf = 0; words?.remove(); words = null; }, 1300); },
    reset() { root.classList.remove("on", "gone"); words?.remove(); words = null; if (raf) cancelAnimationFrame(raf); raf = 0; sun.getAnimations().forEach((a) => a.cancel()); sun.style.opacity = "0"; },
  };
}
