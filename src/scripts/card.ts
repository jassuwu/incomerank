/**
 * card.ts: the picture somebody sends. The view from their own height, looking down at
 * nearly everyone, with the rank on it. What they make is never on it, or in it.
 */
import type { CardData } from "../lib/share";

const S = 1080, P = 84;

/** `view` is the scene from their height, S by S. Without one it's the plain paper card. */
export function drawCard(d: CardData, view: HTMLCanvasElement | null): HTMLCanvasElement {
  const cv = document.createElement("canvas"); cv.width = S; cv.height = S;
  const x = cv.getContext("2d")!, cs = getComputedStyle(document.documentElement);
  const v = (n: string, f: string) => cs.getPropertyValue(n).trim() || f;
  const paper = v("--color-paper", "#f4f0e7"), accent = v("--color-accent", "#df2f1b"), display = v("--font-display", "Georgia, serif"), body = v("--font-body", "system-ui, sans-serif");
  const main = view ? "#fff4e3" : v("--color-ink", "#191512"), soft = view ? "#fff4e3" : v("--color-muted", "#6d655b");
  const fit = (t: string, weight: number, size: number, family: string, room = S - P * 2) => {
    let s = size;
    for (;;) { x.font = `${weight} ${s}px ${family}`; if (x.measureText(t).width <= room || s <= 18) return s; s -= 2; }
  };

  x.fillStyle = paper; x.fillRect(0, 0, S, S);
  if (view) {
    x.drawImage(view, 0, 0, S, S);
    // dark behind the words, and nowhere else
    const top = x.createLinearGradient(0, 0, 0, S * 0.62); top.addColorStop(0, "#090b10e6"); top.addColorStop(0.62, "#090b108c"); top.addColorStop(1, "#090b1000");
    x.fillStyle = top; x.fillRect(0, 0, S, S * 0.62);
    const foot = x.createLinearGradient(0, S * 0.8, 0, S); foot.addColorStop(0, "#090b1000"); foot.addColorStop(1, "#090b10e0");
    x.fillStyle = foot; x.fillRect(0, S * 0.8, S, S * 0.2);
  }
  x.textBaseline = "alphabetic";

  x.fillStyle = soft; x.font = `500 44px ${body}`;
  x.fillText(d.nailed ? "i guessed right. i'm global" : `i guessed top ${d.guessLabel}. turns out i'm`, P, 150);

  const line = `top ${d.rankLabel}`, big = fit(line, 800, 250, display);
  x.font = `800 ${big}px ${display}`; x.fillStyle = main; x.fillText(line, P - big * 0.03, 150 + big * 0.92);
  const y = 150 + big * 0.92 + 84;
  if (!d.nailed) { const t = `off by ${d.diff}.`; x.font = `600 ${fit(t, 600, 46, body)}px ${body}`; x.fillText(t, P, y); }

  x.fillStyle = main; x.font = `700 44px ${body}`; x.fillText("can you guess yours?", P, S - 66);
  const site = "incomerank.jass.gg"; x.font = `700 32px ${body}`; const w = x.measureText(site).width;
  x.fillStyle = accent; x.beginPath(); x.roundRect(S - P - w - 26, S - 108, w + 52, 58, 29); x.fill();
  x.fillStyle = paper; x.fillText(site, S - P - w, S - 68);
  return cv;
}
