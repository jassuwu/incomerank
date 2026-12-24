/**
 * build-stills.ts: draws public/evening/*.jpg out of the real scene, wide and tall.
 *
 * They're for a browser that can't draw it live, for the shared pages and for the link
 * cards. The pictures are committed, because the build machine has no GPU: run this
 * (`bun run stills`, on a Mac) whenever src/ride looks different, then `bun run og`.
 */
import sharp from "sharp";
import { mkdtemp, mkdir, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { HEIGHTS, viewSrc } from "../src/lib/views";

const ROOT = new URL("..", import.meta.url).pathname, SIZES = { wide: "1600x900", tall: "900x1600" };
const only = process.argv[2];
const jobs: [name: string, how: string[]][] = [
  ["grass", ["shot=grass", "0"]],
  ["ball", ["shot=ball", "0"]],
  ["car", ["19.6:top3"]],
  ...HEIGHTS.map((h): [string, string[]] => [`down-${h}`, ["shot=down", `daily=${h}`, "0"]]),
];

await mkdir(`${ROOT}public/evening`, { recursive: true });
for (const [name, how] of jobs) {
  if (only && !name.startsWith(only)) continue;
  const tmp = await mkdtemp(`${tmpdir()}/still-`);
  const run = Bun.spawnSync(["bun", `${ROOT}src/ride/bake/native.ts`, tmp, Object.values(SIZES).join(), ...how], { stderr: "pipe" });
  const made = (await readdir(tmp)).filter((f) => f.endsWith(".png"));
  for (const shape of Object.keys(SIZES)) {
    const png = made.find((f) => f.endsWith("-tall.png") === (shape === "tall"));
    if (!png) throw new Error(`${name} ${shape}: ${run.stderr.toString().slice(0, 800)}`);
    const out = `${ROOT}public${viewSrc(name, shape === "tall")}`, info = await sharp(`${tmp}/${png}`).jpeg({ quality: 80, mozjpeg: true }).toFile(out);
    console.log(name, shape, `${Math.round(info.size / 1000)} KB`);
  }
  await rm(tmp, { recursive: true });
}
