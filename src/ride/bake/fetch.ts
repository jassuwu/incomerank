/**
 * fetch.ts: get the raw material, once.   bun fetch.ts          bun fetch.ts --check   only read the licences again
 * A shallow, sparse clone of MakeHuman's data folder into ~/.cache/people-real/src (about 150 MB), pinned to one
 * commit. Nothing from it is copied into this repo: only the finished figures are. Then every file the
 * pipeline has read is opened and must say CC0 in its own header, or this stops.
 */
import { $ } from "bun";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
const HOME = `${homedir()}/.cache/people-real`, SRC = `${HOME}/src/makehuman`, DATA = `${SRC}/makehuman/data`, AT = "a8bc2d54ff0ac92e78ff71431b1023eda42bf482";
if (!process.argv.includes("--check") && !existsSync(DATA)) {
  mkdirSync(`${HOME}/src`, { recursive: true });
  await $`git clone --filter=blob:none --no-checkout https://github.com/makehumancommunity/makehuman.git ${SRC}`;
  await $`git -C ${SRC} sparse-checkout set --no-cone /LICENSE.md /LICENSE.ASSETS.md /LICENSE.CODE.md /makehuman/data/3dobjs /makehuman/data/targets /makehuman/data/rigs`;
  await $`git -C ${SRC} checkout ${AT}`;
}
const used = existsSync(`${HOME}/bin`) ? readdirSync(`${HOME}/bin`).filter((f) => f.endsWith(".bin")).map((f) => f.slice(0, -4)) : [], all = new Map((readdirSync(`${DATA}/targets`, { recursive: true }) as string[]).filter((f) => f.endsWith(".target")).map((f) => [f.slice(0, -7).replaceAll("/", "_"), f]));
let bad = 0, n = 0; for (const f of ["3dobjs/base.obj", "rigs/default.mhskel", "rigs/default_weights.mhw", ...used.flatMap((u) => (all.has(u) ? [`targets/${all.get(u)}`] : []))]) { n++; const t = readFileSync(`${DATA}/${f}`, "utf8"); if (!/CC0/.test(t.slice(0, 1200)) && !/"licen[sc]e"\s*:\s*"CC0/i.test(t)) { bad++; console.log(`no CC0 in ${f}`); } }
console.log(`${n} files read, ${n - bad} say CC0 themselves`); if (bad) process.exit(1);
