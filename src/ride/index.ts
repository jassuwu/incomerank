/**
 * The ride. Everyone alive on one small planet, each hanging as many metres up as the
 * dollars they make in a day, and a way up past nearly all of them.
 *
 *   const ride = await openRide(canvas, { onFrame, onMoment });
 *   ride.begin(19.6); ride.lantern(3.8); ride.letGo();
 *
 * This is the only file to import. It knows no words and touches nothing but the canvas.
 * `daily` everywhere is US dollars a day, and so also metres. See docs/the-ride.md.
 *
 * Opening it never holds the page up: the long work is done in a worker, the graphics driver
 * compiles by itself, and what has to happen here happens a few milliseconds a frame.
 */
import { FACTS, peopled, type Crowd } from "./world";
import { Renderer } from "./render";
import { Scene, type Options, type Ride } from "./scene";
import { gather, type Errand, type News } from "./gather";
import { breath, gently } from "./gently";
import type { Unpacked } from "./unpack";
import peopleUrl from "./people.bin?url";
import finerUrl from "./people-fine.bin?url";

export type { Moment, Now, Options, Person, Phase, Ride, Spot } from "./scene";

/** the crowd and what they look like, from a worker; and if there can't be one, from here. Whatever comes after that, finer, goes to `later` */
function gathered(along: (done: number) => void, later: (finer: Unpacked) => void): Promise<{ crowd: Crowd; people: Unpacked }> {
  const errand: Errand = { facts: FACTS, people: [peopleUrl, finerUrl].map((u) => new URL(u, location.href).href) };
  return new Promise((yes, no) => {
    let crowd: Crowd | null = null, people: Unpacked | null = null, there = false, w: Worker | null = null, late: ReturnType<typeof setTimeout> | undefined;
    const end = () => { clearTimeout(late); w?.terminate(); w = null; };
    const hear = (n: News) => {
      if (n.kind === "along") along(n.done); else if (n.kind === "seats") crowd = peopled(n.seats); else if (n.kind === "people" && people) later(n.people); else if (n.kind === "people") people = n.people;
      if (n.kind === "failed") { end(); no(new Error(n.why)); return; } if (crowd && people) yes({ crowd, people }); if (n.kind === "enough" || (n.kind === "people" && n.last)) end();
    };
    const here = () => { if (there) return; there = true; end(); void gather(errand, hear); };
    try {
      w = new Worker(new URL("./crowd.worker.ts", import.meta.url), { type: "module" }); w.onmessage = (e: MessageEvent<News | { kind: "here" }>) => { if (e.data.kind === "here") { there = true; clearTimeout(late); } else hear(e.data); };
      w.onerror = (e) => { e.preventDefault(); if (there) { end(); no(new Error(`the crowd got lost: ${e.message}`)); } else here(); }; late = setTimeout(here, 8000); w.postMessage(errand);
    } catch { here(); }
  });
}

/** rejects if there is no webgl2, or not enough of it */
export async function openRide(canvas: HTMLCanvasElement, o: Options = {}): Promise<Ride> {
  const done = (x: number) => o.onProgress?.(x); done(0);
  let scene: Scene | null = null; const early: Unpacked[] = [], rd = new Renderer(canvas), { crowd, people } = await gathered((x) => done(x * 0.8), (u) => { if (scene) scene.finer(u); else early.push(u); }); // the shaders are being compiled meanwhile
  await breath(); await gently(rd.fill(crowd, people)); done(0.88);
  scene = new Scene(canvas, rd, crowd, o, people); for (const u of early) scene.finer(u); while (!rd.compiled()) await breath(); await gently(rd.check(), 0); done(0.92);
  // once through every kind of brush stroke where nobody sees it, so the first time isn't in the middle of the evening
  for (const _ of scene.practice()) { const wet = rd.mark(); do await breath(); while (!rd.dry(wet)); } done(1); scene.resume(); return scene;
}
