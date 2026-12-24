import { describe, expect, test } from "bun:test";
import { PROGRAMS } from "../src/ride/render";

/**
 * A browser refuses a shader that says the same name twice, and the Mac's own OpenGL doesn't mind,
 * so a still can look right while the site shows nothing. These read the shaders the way the
 * browser's compiler does, as far as names go.
 */
interface Name { kind: string; type: string; name: string }
/** everything a shader declares outside its functions */
function declared(source: string): Name[] {
  const s = source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/.*$/gm, " ").replace(/^\s*#.*$/gm, " "), found: Name[] = [];
  let depth = 0, from = 0; const add = (text: string, body: boolean) => {
    const t = text.replace(/layout\s*\([^)]*\)/g, " ").replace(/\s+/g, " ").trim(); if (!t || t.startsWith("precision")) return;
    if (body) {
      const f = /^(?:highp |mediump |lowp )?(\w+) (\w+)\s*\((.*)\)$/.exec(t); if (f) return void found.push({ kind: "function", type: f[1], name: `${f[2]}(${f[3].split(",").map((a) => a.trim().split(" ").filter((w) => !["in", "out", "inout", "const", "highp", "mediump", "lowp"].includes(w))[0] ?? "").join(",")})` });
      const g = /^struct (\w+)$/.exec(t); if (g) return void found.push({ kind: "struct", type: "", name: g[1] }); throw new Error(`can't read "${t.slice(0, 80)}"`);
    }
    const m = /^((?:(?:flat|smooth|centroid|uniform|in|out|const|highp|mediump|lowp) )*)(\w+) (.+)$/.exec(t); if (!m) return;
    const kind = ["uniform", "in", "out", "const"].find((k) => m[1].split(" ").includes(k)) ?? "global"; let level = 0, part = ""; const parts: string[] = [];
    for (const c of m[3]) { if ("([{".includes(c)) level++; if (")]}".includes(c)) level--; if (c === "," && !level) { parts.push(part); part = ""; } else part += c; } parts.push(part);
    for (const q of parts) found.push({ kind, type: m[2] + (/^\s*\w+\s*(\[[^\]]*\])/.exec(q)?.[1] ?? ""), name: /\w+/.exec(q)![0] });
  };
  for (let i = 0; i < s.length; i++) {
    if (s[i] === "{") { if (!depth++) { const head = s.slice(from, i); if (!head.includes("=")) add(head, true); else { depth--; while (s[i] !== ";") i++; add(s.slice(from, i), false); } from = i + 1; } }
    else if (s[i] === "}") { if (!--depth) from = i + 1; }
    else if (s[i] === ";" && !depth) { add(s.slice(from, i), false); from = i + 1; }
  }
  if (depth) throw new Error("a bracket is left open"); return found;
}

describe("every shader program", () => {
  test("the reader of shaders notices a name used twice", () => {
    expect(declared("uniform vec4 uFrom, uTo; in vec2 aP; void main(){ float uFrom = 1.; }").map((n) => n.name)).toEqual(["uFrom", "uTo", "aP", "main()"]);
    expect(declared("uniform float uFrom;\nuniform vec4 uHold[8], uFrom;").filter((n) => n.name === "uFrom").length).toBe(2);
  });

  for (const [name, [vertex, fragment, attributes]] of Object.entries(PROGRAMS)) test(name, () => {
    const [v, f] = [vertex, fragment].map((s) => { expect(s.startsWith("#version 300 es")).toBe(true); return declared(s); });
    for (const [stage, all] of [["vertex", v], ["fragment", f]] as const) {
      const seen = new Set<string>(); for (const n of all) { if (seen.has(n.name)) throw new Error(`${stage}: ${n.name} is declared twice`); seen.add(n.name); }
      expect(seen.has("main()")).toBe(true);
    }
    // both halves share their uniforms, and one hands over what the other takes
    for (const a of v.filter((n) => n.kind === "uniform")) { const b = f.find((n) => n.name === a.name); if (b) expect(`${b.kind} ${b.type} ${b.name}`).toBe(`uniform ${a.type} ${a.name}`); }
    for (const b of f.filter((n) => n.kind === "in")) expect(v.some((a) => a.kind === "out" && a.name === b.name && a.type === b.type) ? b.name : `nothing hands over ${b.name}`).toBe(b.name);
    for (const a of attributes ?? []) expect(v.some((n) => n.kind === "in" && n.name === a)).toBe(true);
  });

  /* and really compiled and linked, where there is a GPU to ask */
  test.skipIf(process.platform !== "darwin" || !!process.env.CI)("all of them compile and link on this machine", async () => {
    const { context } = await import("../src/ride/bake/native"); let gl: WebGL2RenderingContext; try { gl = context().gl as unknown as WebGL2RenderingContext; } catch { return; }
    for (const [name, [vertex, fragment, attributes]] of Object.entries(PROGRAMS)) {
      const p = gl.createProgram()!, made = ([[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const).map(([t, s]) => { const o = gl.createShader(t)!; gl.shaderSource(o, s); gl.compileShader(o); gl.attachShader(p, o); return o; });
      attributes?.forEach((a, i) => gl.bindAttribLocation(p, i, a)); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${name}: ${gl.getProgramInfoLog(p)}\n${made.map((o) => gl.getShaderInfoLog(o)).join("\n")}`);
    }
  }, 60_000);
});
