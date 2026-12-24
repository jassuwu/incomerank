# Seven countries priced in the wrong money, and what we did about each

Corrects data, not method: [ADR-0005](./0005-current-nominal-fx-cpi-reprojection.md) still
stands. See [`SOURCES.md`](../../SOURCES.md) for provenance.

## Context

A country's price level is `ppp2021 · CPI ÷ FX`. That only means something if the PPP and
the exchange rate are in the same money. PIP keeps some countries' `ppp2021` in a currency
that has since lost its zeros or been replaced, while `PA.NUS.FCRF` is in the new one. The
build multiplied them anyway.

| | price level shipped | median shipped, US$ a day | people |
|---|---|---|---|
| Venezuela | 8,536 | 80,100 | 28.4M |
| Belarus | 2,916 | 53,600 | 9.1M |
| Sierra Leone | 279.5 | 939 | 8.6M |
| Croatia | 4.846 | 178 | 3.9M |
| Mauritania | 3.817 | 23.1 | 5.2M |
| Iran | 2.372 | 24.2 | 91.6M |
| Zimbabwe | 0.0004 | 0.001 | 16.6M |

The first three put 46 million people above everyone else, 0.59% of the market-rate curve.
So "the top 1%" was more than half people who aren't in it, and it seemed to start at $261 a
day. The WID tail (ADR-0003) hangs from that point, so every rank above it was off too. In
all but Iran the same factor broke the local rank.

## Decision

A table in `scripts/build-data.ts`, `CURRENCY_FIXES`, one line per country with its source.
A factor went in only where a public World Bank series settles it. WDI publishes the same 2021
household PPP as PIP (`PA.NUS.PRVT.PP`) in today's money, and for most of these that is the proof.
All figures were read on 2026-12-24.

| | fix | what settles it | price level now | median now |
|---|---|---|---|---|
| Belarus | ÷ 10,000 (1 July 2016) | PIP 7395.86, WDI 0.739586 | 0.2916 | $5.36 |
| Sierra Leone | ÷ 1,000 (1 July 2022) | PIP 3170.73, WDI 3.17073 | 0.2795 | $0.94 |
| Mauritania | ÷ 10 (1 January 2018) | PIP 121.16, WDI 12.1160 | 0.3817 | $2.31 |
| Croatia | ÷ 7.5345 kuna per euro (1 January 2023) | PIP gives 0.4826, WDI 0.4806 | 0.6432 | $23.6 |
| Zimbabwe | PIP's figure is US dollars, so price and ask in dollars | WDI's PPP 0.0289888 ÷ WDI's dollar rate 0.044997 = 0.6442, PIP's number to all four decimals | 0.7460 | $2.27 |
| Iran | 353,510 rials per dollar for 2023, not 42,000 | `PA.NUS.ATLS`, the rate behind the World Bank's own dollar figures | 0.2818 | $2.87 |
| Venezuela | no price | nothing does | none | none |

- **Iran is a different fault.** The PPP is in the right money. The rate isn't: 42,000 is
  the official one, fixed since 2018, and at it the median Iranian spends 1.7 times GDP per head, which
  can't be. `PA.NUS.ATLS` is the official rate except where World Bank staff refine it, and for
  Iran they do.
- **Venezuela can't be priced.** PIP's 15,517,700,000 fits no bolívar of any year, WDI has no PPP
  for it, and the survey is from 2006. It is now treated as the build already treats Myanmar and
  Guinea: on the PPP curve, not on the market-rate one, and not in the picker.
- **Zimbabwe's inflation** is US inflation, by ADR-0005's rule for a missing CPI. Its picker label
  goes from ZWL, which no longer exists, to USD.

**A price that can't be right now stops the build.** `implausible()` wants every price level
between 0.2 and 1.6 and every median under $200 a day. Anything outside needs a written reason in
`ODD_PRICE_LEVELS`. One country has one: South Sudan, at 0.13. `tests/price-levels.test.ts` runs
the same check on the committed files.

### How it was applied

`scripts/reprice.ts` changes the committed files without downloading, so no other country moves to
a newer vintage. PIP's percentile file hasn't changed since the build, so the old curves could be
rebuilt from it with the old prices first:

- PPP curve: identical at all 1,600 points.
- Market-rate curve: within 0.000007 everywhere. The gap is the rounding of the price levels.
- After the fix, the same rebuild with the new prices matches the new curve within 0.000007.

The PPP curve doesn't use prices and didn't change.

## Considered options

- **Re-run `bun run data`:** rejected. It moves every country to 2025 rates and hides the fix
  among the changes. As a check, a run on today's downloads puts $72,000 at top 0.82%, against 0.80%
  here.
- **Use `PA.NUS.ATLS` for everyone:** rejected here. It's a method change. See Burundi and
  Syria below.
- **Drop all seven:** rejected. Six have a price that can be shown.

## Consequences

| | global before | after | local before | after |
|---|---|---|---|---|
| ₹50,000 a month | 18.1% | 16.8% | 0.03% | same |
| ₹80,000 a month | 13.4% | 12.4% | 0.007% | same |
| US $30,000 | 4.9% | 4.3% | 50.8% | same |
| US $72,000 | 1.36% | 0.80% | 12.0% | same |
| US $200,000 | 0.26% | 0.13% | 1.5% | same |
| US $500,000 | 0.054% | 0.027% | 0.24% | same |
| UK £35,000 | 2.7% | 2.1% | 9.6% | same |
| Germany €45,000 | 2.4% | 1.8% | 7.4% | same |
| Brazil R$3,000 a month | 18.9% | 17.5% | 20.6% | same |
| Belarus Br 27,935 | 16.2% | 15.0% | 99.5% | 0.5% |
| Croatia €22,570 | 6.5% | 5.8% | 93.9% | 2.7% |
| Sierra Leone Le 16,156 | 64.9% | 64.4% | 99.5% | 11.1% |
| Mauritania UM 77,933 | 40.1% | 38.7% | 98.4% | 6.2% |
| Iran 1,784,978,446 rials | 2.9% | 21.2% | 1.7% | same |
| Zimbabwe US$2,497 | 36.6% | 35.1% | 0.00002% | 12.0% |
| Venezuela Bs 174,732 | 24.3% | not offered | 99.5% | not offered |

The incomes in the fixed countries are GDP per head for the year of the rate (World Bank), standing
in for a typical wage. Zimbabwe's "before" is the same dollars typed as ZWL.

- Everyone outside Iran ranks higher. The top 1% starts at $174 a day, not $261, and the
  median person makes $3.62, not $3.80. Iran alone is 0.7 of ₹50,000's 1.3 points.
- 165 countries in the picker, 7.81 billion people on the market-rate curve.
- The README header and the social video still say 18%. They need a re-render.

## Found and left alone

- **The Philippines, Haiti and St. Lucia are on both curves with two surveys mixed.** PIP has an
  income and a consumption survey for the same year and the build takes all 200 rows. Their
  files are the consumption curve, labelled income. Using consumption alone would move the
  curves by at most 0.23 points, all of it under about $6 a day at market rates (under $13 PPP).
  It would change the PPP curve and means choosing a survey, so it's a decision, not a correction.
- **Burundi and Syria have a milder Iran problem.** The World Bank uses 4,796 francs against an
  official 2,885 (2024), and 3,750 old pounds against 2,506 (2022). In Burundi the median is still 84% of
  GDP per head at the better rate, so the rate isn't all of it. South Sudan goes the other way.
- **Surveys run from 1992 to 2025.** The site and docs say 2021 to 2024. 64 countries with 996 million
  people have one from before 2021, 20 of them from before 2015.
- **Bulgaria is next.** It took the euro on 1 January 2026. PIP and FCRF are both still in
  leva, so today it's right. When one of them switches the error is a factor of 1.96, which fits inside the
  band and won't be caught. Compare PIP with `PA.NUS.PRVT.PP` at the next refresh.
- **Myanmar, Guinea, Turkmenistan and the West Bank and Gaza** (82 million people) have no official
  rate and aren't on the market-rate curve. `PA.NUS.ATLS` has rates for them, though the one for the
  West Bank and Gaza is for dollars and PIP's PPP there is in shekels.
- **Iraq's CPI** has been revised since the build, from 0.96x to 1.12x for 2021 to 2024.
- **`bun run data` can't finish today.** REST Countries retired the endpoint the currency labels
  come from.
