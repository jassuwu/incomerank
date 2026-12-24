/** The facts, and the evening made out of them. How everybody is seated is in seating.ts, which knows no data of its own. */
import worldData from "../data/world.json";
import whoData from "../data/who.json";
import { figureCount, countryOf, below, incomeAt, type WhoData } from "../lib/crowd";
import type { WorldData } from "../lib/types";
import { PEOPLE } from "./cast";
import { seat, type Crowd, type Facts, type Seats } from "./seating";
export { R, TEX_W, SUN, FACE, BEYOND, ASIDE, LAST_AT, SHAFT_BACK, HERE, TALL, hash32, looksOf, type Crowd, type Facts, type Seats } from "./seating";

export const world = worldData as unknown as WorldData, who = whoData as unknown as WhoData;
export const N = figureCount(world);
/** everything the seating wants to know */
export const FACTS: Facts = { world, who, cast: PEOPLE };
/** the same seats, and somebody to ask where each of them lives */
export const peopled = (s: Seats): Crowd => ({ ...s, country: (o) => countryOf(who, s.rank[o], s.income[o]) });
export const build = (seed?: number) => peopled(seat(FACTS, seed));
