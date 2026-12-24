/**
 * build-og.ts: the picture a link turns into (ADR-0002, ADR-0004).
 *
 * Every global-rank bucket has a page (/r/N) and a card (public/og/top-N.jpg): the view
 * down from that height, out of public/evening, with the rank on it. satori sets the
 * words in the site's own type and turns them into shapes, so it comes out the same
 * on any machine. Run by `bun run og`, which `bun run build` does first.
 */
import { Resvg } from "@resvg/resvg-js";
import satori from "satori";
import sharp from "sharp";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import world from "../src/data/world.json";
import { incomeAt, type Cdf } from "../src/lib/crowd";
import { globalPerspectives } from "../src/lib/perspectives";
import type { WorldData } from "../src/lib/types";
import { downFrom, viewSrc } from "../src/lib/views";

const ROOT = new URL("..", import.meta.url).pathname, OUT = `${ROOT}public/og`, W = 1200, H = 630;
const data = world as unknown as WorldData;
const file = (pkg: string, name: string) => readFile(`${ROOT}node_modules/@fontsource/${pkg}/files/${pkg}-latin-${name}-normal.woff`);
const fonts = [
  { name: "display", data: await file("bricolage-grotesque", "800"), weight: 800 as const },
  { name: "body", data: await file("inter", "500"), weight: 500 as const },
  { name: "body", data: await file("inter", "700"), weight: 700 as const },
];

type Style = Record<string, string | number>;
type Node = { type: string; props: { style: Style; children?: unknown } };
const box = (style: Style, ...children: (Node | string)[]): Node =>
  ({ type: "div", props: { style: { display: "flex", ...style }, children: children.length === 1 ? children[0] : children } });

function card(lead: string, big: string, size: number, small: string, wide = 640): Node {
  return box(
    { width: W, height: H, flexDirection: "column", justifyContent: "space-between", padding: "50px 64px 46px", color: "#fff4e3", fontFamily: "body", fontWeight: 500,
      backgroundImage: "linear-gradient(90deg, rgba(9,11,16,0.93) 0%, rgba(9,11,16,0.8) 38%, rgba(9,11,16,0.12) 72%, rgba(9,11,16,0) 100%)" },
    box({ flexDirection: "column" },
      box({ fontSize: 38 }, lead),
      box({ fontFamily: "display", fontWeight: 800, fontSize: size, lineHeight: 0.92, letterSpacing: "-0.045em", marginTop: 14, marginLeft: -size * 0.03, maxWidth: size < 200 ? 680 : W }, big),
      box({ fontSize: 35, lineHeight: 1.35, marginTop: 34, width: wide }, small)),
    box({ alignItems: "center", justifyContent: "space-between" },
      box({ fontSize: 32, fontWeight: 700 }, "can you guess yours?"),
      box({ fontSize: 27, fontWeight: 700, color: "#f4f0e7", backgroundColor: "#df2f1b", borderRadius: 99, padding: "11px 26px 13px" }, "incomerank.jass.gg")),
  );
}

async function draw(name: string, view: string, words: Node) {
  const svg = await satori(words as never, { width: W, height: H, fonts });
  const over = new Resvg(svg, { fitTo: { mode: "width", value: W } }).render().asPng();
  const under = sharp(`${ROOT}public${viewSrc(view)}`).resize(W, H, { fit: "cover", position: "bottom" });
  await writeFile(`${OUT}/${name}.jpg`, await under.composite([{ input: over }]).jpeg({ quality: 82, mozjpeg: true }).toBuffer());
}

await mkdir(OUT, { recursive: true });
await draw("default", "grass", card("8.1 billion people.", "where do you think you land?", 104, "everyone alive. one figure is 10,000 of them.", 770));
if (process.argv[2] !== "default") for (let b = 1; b <= 99; b++) {
  // lead with the line that hits hardest: whole countries if there are any, or the world as 100 people
  const lines = globalPerspectives(data, b), many = lines.find((l) => l.startsWith("thats more people than live in"));
  const hit = many ? many.replace("thats more", "above more") : lines[0]!;
  await draw(`top-${b}`, downFrom(incomeAt(data.cdfNom as Cdf, 1 - b / 100)), card("someone's in the global", `top ${b}%.`, 208, hit));
}
console.log("build-og: public/og, default and top-1 to top-99");
