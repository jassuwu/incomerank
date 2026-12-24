/**
 * What goes on the card and in the text somebody sends. All of it is worked out from the rounded rank they can already
 * see, never from what they typed. Off by 2,705,030,488 people sounds better than off by 2.7 billion, but there is only
 * one income it can be true for.
 */
import type { WorldData } from "./types";
import { incomeAt, type Cdf } from "./crowd";
import { formatPeople, formatTopPercent } from "./rank-copy";

export interface CardData {
  guessLabel: string; rankLabel: string; diff: string; nailed: boolean;
  /** how high up the picture is taken from */
  daily: number;
}

const shown = (top: number) => parseFloat(formatTopPercent(top));

/** `said` and `actual` are "top" percentages */
export function cardData(w: WorldData, said: number, actual: number): CardData {
  const s = shown(said), a = shown(actual), daily = incomeAt(w.cdfNom as Cdf, 1 - a / 100);
  return {
    guessLabel: formatTopPercent(said), rankLabel: formatTopPercent(actual), nailed: Math.abs(s - a) < 1.5, daily,
    diff: `${formatPeople((w.worldPopulation * Math.abs(s - a)) / 100)} people`,
  };
}
