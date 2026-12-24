<h1 align="center">income rank</h1>

<p align="center">
  <strong>Find out how rich you actually are.</strong>
</p>

<p align="center">
  type what you make, guess where that puts you among everyone alive, and go up past
  the ones you didn't think were under you.
</p>

<p align="center">
  <a href="https://incomerank.jass.gg"><img alt="Live at incomerank.jass.gg" src="https://img.shields.io/badge/live-incomerank.jass.gg-df2f1b?style=flat-square"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue?style=flat-square"></a>
  <img alt="Built with Astro 6" src="https://img.shields.io/badge/built%20with-Astro%206-BC52EE?style=flat-square&logo=astro&logoColor=white">
  <img alt="Data: World Bank PIP (CC0)" src="https://img.shields.io/badge/data-World%20Bank%20PIP%20(CC0)-555?style=flat-square">
</p>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/assets/readme/incomerank-header-poster.jpg">
    <img alt="Somebody types what they make and the page turns into dusk, with everyone alive hanging in the air, each with a lamp. They put a red lantern where they think they are. Then every lamp goes out at once and they are pulled up to where they really are: 6.8 billion people make less than you. They drag themselves further up, until all of them are one light and there is one car left." src="docs/assets/readme/incomerank-header.webp" width="900">
  </picture>
</p>

<p align="center">
  <em>₹50,000 a month is the top 17% of everyone alive, 19.6 metres up. Elon Musk is 1.36 million kilometres up.</em>
</p>

Your income never touches a server. Every ranking runs **client-side** in your
browser against a static, pre-baked World Bank distribution.

## How It Works

1. You enter a gross income in your local currency + period.
2. It's converted to US dollars at market exchange rates (`income ÷ 365 ÷ FX`).
3. That value is looked up in a population-weighted **world** income distribution
   (your global rank) and in your **country's** distribution (your local rank).
4. You **guess** where you think you land, then you get pulled to where you really do. The
   **gap** ("you were 2.7 billion people off") is the point. The card and the link you
   can share carry your rank, never your income.

Every result is a deliberately-labelled **estimate**, and every known bias points
upward (individual-vs-household, gross-vs-net, whole-population denominator). The
methodology and its limits are disclosed in-product behind "how this works" and in
full in [`SOURCES.md`](./SOURCES.md), [`CONTEXT.md`](./CONTEXT.md) and
[`docs/adr/`](./docs/adr).

## The ride

you type a number and the sun goes down behind the page. it's evening, and everyone alive is in it.

- **a dollar a day is a metre.** everybody hangs in the air as many metres up as the dollars they make in a day.
  no log axis. half the world is within four metres of the grass.
- **one figure is 10,000 people**, so 814,181 of them are everyone. none are left out. far away a figure is only its
  light, and it's the same light they were holding up close.
- **there are no stars.** every light is somebody. after the last 10,000 people, one light is one person, and there's
  a lot of dark in between. it goes past the moon.
- **red is you.** the lantern you hang for your guess, and your shoes.

you say where you think you are, everything stops, the lights go out, and you're where you really are. from there you can
drag yourself up as far as you like and watch how many people are under you, touch somebody to see where they live and
what they make, or let it take you all the way to the richest person there is.

where somebody is over the ground, and what they're doing, is made up. how high they hang never is, and neither is which country they're from. what
somebody is doing has nothing to do with what they make, and nobody has a real face, the famous ones included.

it's all drawn and played by code: no video, no recordings, no 3d library. the figures are modelled in code too and
baked to one file. with less motion turned on it's stills that wait for you, and with no webgl2 it's pictures. the plan
and the rules are in [`docs/the-ride.md`](./docs/the-ride.md).

## The Data

The displayed rank is **market exchange rate** US dollars per day — the simple
"your salary in dollars vs everyone else's" comparison, with no cost-of-living
adjustment. It covers **165 countries / ~7.8 billion people** (every country with a
current exchange rate). The world curve is a population-weighted mixture of per-country
distributions built from the **World Bank Poverty & Inequality Platform (PIP)** —
household surveys that count everyone, not just the people who file tax —
with a Pareto-fitted upper tail whose *shape* above the top 1% is recalibrated to
the **World Inequality Database (WID.world)**.

Full provenance, licences, vintages and the independent verification table are in
**[`SOURCES.md`](./SOURCES.md)**.

## Stack

- **Astro 6** (`output: 'static'`) + **Tailwind v4** (`@tailwindcss/vite`), TypeScript, Bun.
- The page is a plain `<script>`, no framework. The scene is WebGL2 by hand (`src/ride/`), loaded once you touch the form.
- Data baked to static JSON from World Bank PIP; sound is procedural Web Audio (`src/lib/evening.ts`, no assets).
- Share/OG cards pre-rendered at build with **satori + resvg + sharp** (path-based `/r/N`), on views out of the scene.
- Deploys to **Cloudflare Workers Static Assets** (no adapter — [ADR-0002](./docs/adr/0002-static-cloudflare-path-based-og.md)).

## Commands

```bash
bun install
bun run dev      # local dev server
bun run data     # rebuild data JSON from World Bank sources (network; cached)
bun run og       # pre-render OG share cards → public/og/
bun run stills   # redraw public/evening/ out of the scene (macOS, after changing how it looks)
bun run build    # bun run og && astro build  →  dist/
bun run preview  # serve the production build
bun test         # unit tests for the ranking / parse / copy logic
```

## Data Pipeline

`scripts/build-data.ts` fetches and bakes (downloads cached under `scripts/.cache/`):

- **World Bank PIP** percentiles (dataset 0063646, 2021 PPP) — income distributions.
- **PIP** 2021 PPP factors; **World Bank** population (`SP.POP.TOTL`), current FX (`PA.NUS.FCRF`, latest annual) and CPI (`FP.CPI.TOTL`).
- **REST Countries** — currency codes; **World Bank** — country names.
- **WID.world** (World pre-tax thresholds, 2021 PPP) — top-tail *shape* above the top 1%.

Each country's CDF is built from its percentile thresholds with a Pareto tail
(α ≈ 2) fit on its well-measured upper-middle, then re-expressed in current US$ (inflated
by the country's CPI since 2021 and divided by its latest exchange rate); the world CDF is
the population-weighted mixture. Output is
validated against published global anchors for the body (Giving What We Can / Our
World in Data, same PIP base) and against WID for the tail shape — see `verify()`.
Generated data (`src/data/`, `public/data/`) is committed so the site builds offline.

## The Demo

The picture at the top is the ride itself, filmed. [`remotion/`](./remotion) still renders the older demo, from
before there was a ride: a silent GIF and a social MP4 of a log-scale column of everyone on Earth. It needs
`tower.ts` and `sound.ts`. The site only takes the famous names out of the first one now, and nothing out of the second.

## Attribution

Income distributions from the **World Bank Poverty & Inequality Platform (PIP)** —
the *Percentiles* dataset ([0063646](https://datacatalog.worldbank.org/search/dataset/0063646)),
released under **CC0** (public domain). Population, exchange-rate, PPP-factor and
country data are World Bank Open Data (**CC BY 4.0**); currency codes from REST
Countries. Calibration is cross-checked against Giving What We Can and Our World in
Data; the extreme top tail's shape is calibrated to the World Inequality Database
(**WID.world**). Famous-income figures are rough, cited Forbes/Bloomberg estimates —
see [`SOURCES.md`](./SOURCES.md).

## License

[MIT](LICENSE)
