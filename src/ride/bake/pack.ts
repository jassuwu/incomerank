/** The writer of people.bin; ../unpack.ts reads it and says how it works. It knows nothing about people: give it surfaces and how a corner is laid out. */
import { BITS, BOTH, LEFT, LOW, NEW, NONE, OLD, OPS, RIGHT, WAY, type Field, type Head } from "../unpack";

export interface Shape { who: number; corners: Uint8Array; levels: { level: number; index: Uint32Array }[] }

/** numbers under 256 into as few bytes as how often each turns up allows */
export function squeeze(d: Uint8Array): Uint8Array {
  if (!d.length) return new Uint8Array(0);
  const M = 1 << BITS, n = new Float64Array(256); for (const x of d) n[x]++; const often = new Uint32Array(256), used = [...n.keys()].filter((s) => n[s]);
  for (const s of used) often[s] = Math.max(1, Math.round((n[s] / d.length) * M)); let sum = used.reduce((a, s) => a + often[s], 0);
  // whatever rounding left over goes where it costs least
  while (sum !== M) { const way = sum < M ? 1 : -1; let best = -1, cost = Infinity; for (const s of used) { if (often[s] + way < 1) continue; const c = n[s] * (Math.log2(often[s]) - Math.log2(often[s] + way)); if (c < cost) { cost = c; best = s; } } often[best] += way; sum += way; }
  const start = new Uint32Array(256); let at = 0; for (const s of used) { start[s] = at; at += often[s]; }
  const head = [used.length - 1]; let was = -1; for (const s of used) { head.push(s - was - 1); was = s; const f = often[s] - 1; if (f < 128) head.push(f); else head.push(128 | (f & 127), f >> 7); }
  const out: number[] = []; let x = LOW; for (let i = d.length - 1; i >= 0; i--) { const s = d[i], f = often[s], most = (LOW / M) * 256 * f; while (x >= most) { out.push(x & 255); x = Math.floor(x / 256); } x = Math.floor(x / f) * M + (x % f) + start[s]; }
  const all = new Uint8Array(head.length + 4 + out.length); all.set(head); for (let k = 0; k < 4; k++) all[head.length + k] = Math.floor(x / 256 ** k) & 255; out.reverse(); all.set(out, head.length + 4); return all;
}

export function pack(shapes: Shape[], stride: number, fields: Field[]): Uint8Array<ArrayBuffer> {
  const F = fields.length, ops: number[][] = Array.from({ length: OPS + 1 }, () => []), back: number[] = [], off: number[][] = Array.from({ length: F }, () => []), heads: Head["shapes"] = []; let v = 0, from = 0;
  for (const s of shapes) {
    const dv = new DataView(s.corners.buffer, s.corners.byteOffset, s.corners.byteLength), count = s.corners.byteLength / stride, val = new Int32Array(count * F), num = new Int32Array(count).fill(-1), was = new Int32Array(count), first = v;
    fields.forEach(([at, kind, step], k) => { const most = kind === "i16" ? 32767 : kind === "i8" ? 127 : 255; for (let i = 0; i < count; i++) { const p = i * stride + at, x = kind === "i16" ? dv.getInt16(p, true) : kind === "i8" ? dv.getInt8(p) : dv.getUint8(p); let q = Math.round(x / step); if (Math.abs(q * step) > most) q -= Math.sign(q); val[i * F + k] = q; } });
    /** a corner that hasn't been told yet: told as how far off the reader's guess will be */
    const fresh = (c: number, a: number, b: number, d: number) => {
      fields.forEach(([, , , how], k) => { const V = (i: number) => val[i * F + k], g = a < 0 ? (v > first ? V(was[v - first - 1]) : 0) : how === "same" ? V(a) : how === "on" && d >= 0 ? V(a) + V(b) - V(d) : (V(a) + V(b)) >> 1, x = ((V(c) - g) << 16) >> 16; off[k].push(x < 0 ? -2 * x - 1 : 2 * x); });
      was[v - first] = c; num[c] = v++;
    };
    const old = (c: number) => { const d = num[c] - from; back.push(d < 0 ? -2 * d - 1 : 2 * d); from = num[c]; };
    for (const l of s.levels) {
      const T = l.index, n = T.length / 3, half = new Map<number, number[]>(), done = new Uint8Array(n); for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const key = T[t * 3 + k] * 1048576 + T[t * 3 + ((k + 1) % 3)], h = half.get(key); if (h) h.push(t); else half.set(key, [t]); }
      const A: number[] = [], B: number[] = [], C: number[] = [], P: number[] = [], N: number[] = [], gone: boolean[] = [], todo: number[] = [], leaves = new Int32Array(count).fill(-1); let left = n, cursor = 0, last = OPS;
      const say = (o: number) => { ops[last].push(o); last = o; }, edge = (a: number, b: number, c: number) => { A.push(a); B.push(b); C.push(c); P.push(-1); N.push(-1); gone.push(false); leaves[a] = A.length - 1; return A.length - 1; }, link = (p: number, q: number) => { if (p >= 0) N[p] = q; if (q >= 0) P[q] = p; };
      while (left) {
        const g = todo.length ? todo.pop()! : -1; if (g >= 0 && gone[g]) continue;
        if (g < 0) {
          while (done[cursor]) cursor++; const q = [T[cursor * 3], T[cursor * 3 + 1], T[cursor * 3 + 2]]; done[cursor] = 1; left--;
          for (let k = 0; k < 3; k++) { last = OPS; if (num[q[k]] < 0) { say(NEW); fresh(q[k], k ? q[k - 1] : -1, k ? q[k - 1] : -1, -1); } else { say(OLD); old(q[k]); } }
          const x = edge(q[0], q[1], q[2]), y = edge(q[1], q[2], q[0]), z = edge(q[2], q[0], q[1]); link(x, y); link(y, z); link(z, x); todo.push(z, y, x); last = OPS; continue;
        }
        const a = A[g], b = B[g], p = P[g], m = N[g], t = half.get(b * 1048576 + a)?.find((q) => !done[q]); gone[g] = true;
        if (t === undefined) { say(NONE); link(p, m); continue; }
        done[t] = 1; left--; const k = [0, 1, 2].find((q) => T[t * 3 + q] === b && T[t * 3 + ((q + 1) % 3)] === a)!, c = T[t * 3 + ((k + 2) % 3)];
        const right = m >= 0 && m !== g && !gone[m] && A[m] === b && B[m] === c, wayLeft = p >= 0 && p !== g && !gone[p] && B[p] === a && A[p] === c;
        if (right && wayLeft && p !== m) { say(BOTH); gone[m] = gone[p] = true; link(P[p], N[m]); continue; }
        if (right) { say(RIGHT); gone[m] = true; const h = edge(a, c, b), q = N[m]; link(p, h); link(h, q); todo.push(h); continue; }
        if (wayLeft) { say(LEFT); gone[p] = true; const h = edge(c, b, a), q = P[p]; link(q, h); link(h, m); todo.push(h); continue; }
        const isNew = num[c] < 0; if (isNew) { say(NEW); fresh(c, a, b, C[g]); } else { say(OLD); old(c); }
        const h = edge(a, c, b), was = leaves[c], q = !isNew && was >= 0 && was !== h && !gone[was] && P[was] >= 0 ? was : -1, i = edge(c, b, a); link(p, h); link(i, m); if (q >= 0) { link(P[q], i); link(h, q); } else link(h, i); todo.push(h, i);
      }
    }
    heads.push({ who: s.who, corners: v - first, levels: s.levels.map((l) => ({ level: l.level, tris: l.index.length / 3 })) });
  }
  const halves = (l: number[]) => { if (l.some((x) => x > 65535)) throw new Error("further off than two bytes can say"); return [new Uint8Array(l.map((x) => x & 255)), new Uint8Array(l.map((x) => x >> 8))]; };
  const streams = [...ops.map((l) => new Uint8Array(l)), ...halves(back), ...off.flatMap(halves)], small = streams.map(squeeze);
  const head: Head = { way: WAY, stride, fields, shapes: heads, streams: streams.map((s, i) => [s.length, small[i].length]) }, text = new TextEncoder().encode(JSON.stringify(head)), all = new Uint8Array(4 + text.length + small.reduce((a, s) => a + s.length, 0));
  new DataView(all.buffer).setUint32(0, text.length, true); all.set(text, 4); let o = 4 + text.length; for (const s of small) { all.set(s, o); o += s.length; } return all;
}
