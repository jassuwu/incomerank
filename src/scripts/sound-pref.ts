/** Sound on or off, remembered on this device, shown on every button that asks for it. */
const KEY = "ir.sound";
const heard = new Set<(on: boolean) => void>();
let on = true;
try { on = localStorage.getItem(KEY) !== "0"; } catch { /* private mode */ }

const show = () => document.querySelectorAll(".snd-btn").forEach((b) => b.setAttribute("aria-checked", String(on)));

export const sound = {
  get on() { return on; },
  set(v: boolean) {
    on = v;
    try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* private mode */ }
    show();
    heard.forEach((f) => f(v));
  },
  watch(f: (on: boolean) => void) { heard.add(f); },
  show,
};
