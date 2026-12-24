/**
 * views.ts: the pictures of the evening in public/evening, drawn out of the real
 * scene by scripts/build-stills.ts. They stand in for it where it can't run: no
 * WebGL2, a shared page, a link preview. No DOM in here, so scripts can use it too.
 */

/** Heights somebody has looked down from, in dollars a day, which is metres. */
export const HEIGHTS = [0.5, 2, 4, 8, 16, 32, 64, 125, 250, 1000];
export const VIEWS = ["grass", "ball", "car", ...HEIGHTS.map((h) => `down-${h}`)];

/** The nearest one to this income. */
export const downFrom = (daily: number) =>
  `down-${HEIGHTS.reduce((a, h) => (Math.abs(Math.log(h / daily)) < Math.abs(Math.log(a / daily)) ? h : a))}`;

/** Every view comes wide, and tall for a phone. */
export const viewSrc = (name: string, tall = false) => `/evening/${name}${tall ? "-tall" : ""}.jpg`;
