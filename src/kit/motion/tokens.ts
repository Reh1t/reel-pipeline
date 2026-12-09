import { Easing } from "remotion";

/**
 * The motion system's constants. Every animation in a motion-director video uses these, so the
 * whole video moves with one hand. Durations are in frames at 30 fps; convert with `at30()`.
 */

/** Easing curves, and when to use them. Never animate with linear easing except constant drift. */
export const EASE = {
  /** Entrances: fast start, long soft settle (expo-out feel). The default. */
  out: Easing.bezier(0.16, 1, 0.3, 1),
  /** Moving between two states: camera moves, morphs, a card sliding across. */
  inOut: Easing.bezier(0.65, 0, 0.35, 1),
  /** Exits: start slow, leave fast. Exits are shorter than entrances. */
  in: Easing.bezier(0.7, 0, 0.84, 0),
  /** UI that snaps: toggles, taps, a chip being selected. Quick and decisive. */
  snap: Easing.bezier(0.2, 0.9, 0.1, 1),
  /** Gentle text and drifts. */
  soft: Easing.bezier(0.33, 1, 0.68, 1),
} as const;

/** Spring presets for spring(). */
export const SPRING = {
  /** Lands with a tiny overshoot: cards, objects arriving. */
  settle: { damping: 18, stiffness: 120, mass: 1 },
  /** Playful pop: badges, chips, stamps. */
  pop: { damping: 12, stiffness: 200, mass: 0.8 },
  /** No overshoot at all: text, large surfaces. */
  gentle: { damping: 200 },
  /** Heavy and slow: big hero objects, the logo. */
  heavy: { damping: 20, stiffness: 80, mass: 1.4 },
} as const;

/** Durations in frames at 30 fps. */
export const DUR = {
  micro: 6, // press, tick, caret
  quick: 10, // chip select, toggle, small exit
  base: 16, // most entrances
  slow: 24, // big surfaces, camera settles
  scene: 18, // scene-to-scene transitions (TransitionSeries)
} as const;

/** Stagger between siblings, in frames at 30 fps. */
export const STAGGER = { letter: 1.5, word: 3, item: 4, card: 6 } as const;

/** Scale a 30 fps frame count to the composition's fps. */
export const at30 = (fps: number, frames: number): number =>
  Math.round((frames * fps) / 30);

export type Format = "9:16" | "16:9" | "1:1" | "4:5";

/** Type scale in px at the reference canvas (1080 wide for 9:16 / 1:1 / 4:5, 1920 wide for 16:9). */
export const TYPE: Record<
  Format,
  {
    hero: number;
    display: number;
    title: number;
    body: number;
    caption: number;
    micro: number;
  }
> = {
  "9:16": {
    hero: 132,
    display: 96,
    title: 68,
    body: 44,
    caption: 36,
    micro: 28,
  },
  "4:5": {
    hero: 120,
    display: 88,
    title: 64,
    body: 42,
    caption: 34,
    micro: 26,
  },
  "1:1": {
    hero: 112,
    display: 84,
    title: 60,
    body: 40,
    caption: 32,
    micro: 26,
  },
  "16:9": {
    hero: 150,
    display: 112,
    title: 80,
    body: 46,
    caption: 36,
    micro: 26,
  },
};

/**
 * Safe areas in px at the reference canvas. 9:16 keeps clear of the platforms' own UI: the top bar,
 * the caption, username and buttons at the bottom, and the like/share rail on the right.
 */
export const SAFE: Record<
  Format,
  { top: number; bottom: number; left: number; right: number }
> = {
  "9:16": { top: 220, bottom: 420, left: 72, right: 132 },
  "4:5": { top: 96, bottom: 160, left: 72, right: 72 },
  "1:1": { top: 80, bottom: 80, left: 80, right: 80 },
  "16:9": { top: 72, bottom: 72, left: 110, right: 110 },
};

/** Letter-spacing per type size: large type is tightened, small type opened. */
export const TRACKING = {
  hero: "-0.04em",
  display: "-0.035em",
  title: "-0.025em",
  body: "-0.01em",
  caption: "0em",
  micro: "0.02em",
} as const;
