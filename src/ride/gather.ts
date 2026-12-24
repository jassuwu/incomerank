/**
 * Everything that has to be there before the first picture and takes a while: seating 814,181 people
 * and fetching what they look like. It runs in a worker, or right here if there can't be one, and
 * tells what it has as it gets it. What they look like comes in files, and only the first has to be
 * there to begin; the ones after it are the same people more finely.
 */
import { seat, type Facts, type Seats } from "./seating";
import { unpack, type Unpacked } from "./unpack";

export interface Errand { facts: Facts; people: string[] }
export type News = { kind: "along"; done: number } | { kind: "seats"; seats: Seats } | { kind: "people"; people: Unpacked; last: boolean } | { kind: "enough" } | { kind: "failed"; why: string };
export type Tell = (news: News, give?: Transferable[]) => void;

/** the file, saying how much of it has come */
async function fetched(url: string, onDone: (done: number) => void): Promise<ArrayBuffer> {
  const r = await fetch(url); if (!r.ok) throw new Error(`the people didn't come: ${r.status}`);
  const all = Number(r.headers.get("content-length")) || 0; if (!r.body || !all) return r.arrayBuffer();
  const got: Uint8Array[] = []; let n = 0; const from = r.body.getReader();
  for (;;) { const { done, value } = await from.read(); if (done) break; got.push(value); n += value.length; onDone(Math.min(1, n / all)); }
  const out = new Uint8Array(n); let o = 0; for (const g of got) { out.set(g, o); o += g.length; } return out.buffer;
}

export async function gather({ facts, people }: Errand, tell: Tell): Promise<void> {
  let seated = 0, came = 0; const along = () => tell({ kind: "along", done: seated * 0.5 + came * 0.5 });
  try {
    const [first, ...finer] = people, file = fetched(first, (x) => { came = x; along(); }); file.catch(() => {}); // it is on its way while they sit down
    const seats = seat(facts, undefined, (x) => { seated = x; along(); }); seated = 1; along();
    tell({ kind: "seats", seats }, [seats.a, seats.b, seats.pos, seats.ch, seats.rank, seats.income, seats.theta].map((v) => v.buffer as ArrayBuffer));
    const show = (bytes: ArrayBuffer, last: boolean) => { const p = unpack(bytes); tell({ kind: "people", people: p, last }, [p.corners.buffer as ArrayBuffer, p.index.buffer as ArrayBuffer]); };
    show(await file, !finer.length);
    // they look fine without these, so if one doesn't come, nobody hears about it
    for (const [i, url] of finer.entries()) try { show(await fetched(url, () => {}), i === finer.length - 1); } catch { tell({ kind: "enough" }); return; }
  } catch (e) { tell({ kind: "failed", why: e instanceof Error ? e.message : String(e) }); }
}
