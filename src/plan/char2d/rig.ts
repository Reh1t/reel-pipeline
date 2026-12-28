/**
 * The 2D character rig: poses as joint angles, tweens between them, and the skeleton they give.
 * No React or Remotion imports, so `node --test` runs it (scripts/plan/char2d.test.mjs).
 *
 * Units: a standing figure is about 200 tall, feet on y = 0, y down, facing right (+x); the block mirrors for left.
 * Angles in degrees: 0 points straight down, positive turns toward the facing side.
 */

export const POSES = [
  "stand",
  "walk",
  "point",
  "think",
  "wave",
  "sit",
  "shrug",
  "celebrate",
  "sad",
  "talk",
  "yawn",
] as const;
export type PoseName = (typeof POSES)[number];

export const EXPRESSIONS = [
  "neutral",
  "happy",
  "sad",
  "surprised",
  "angry",
  "yawn",
] as const;
export type Expression = (typeof EXPRESSIONS)[number];

/** lean, head, front arm (shoulder, elbow), back arm, front leg (hip, knee), back leg, lift (jump height). */
export type Angles = readonly number[];
const N = 11;

// prettier-ignore
const BASE: Record<PoseName, Angles> = {
  //        lean head  aFs  aFe  aBs  aBe  lFh  lFk  lBh  lBk lift
  stand:     [0,   0,   14,   4, -14,  -4,   7,   0,  -7,   0,  0],
  walk:      [3,   0,    0,   8,   0,   8,   0,  -6,   0,  -6,  0],
  point:     [4,   6,   92,  -4, -12,  -4,   9,   0,  -6,   0,  0],
  think:     [0,  10,   50, 149, -14,  -4,   6,   0,  -6,   0,  0],
  wave:      [0,  -4,  115,  55, -14,  -4,   7,   0,  -7,   0,  0],
  sit:       [0,   0,   38,  14, -38, -14,  78,-140, -78, 140,  0],
  shrug:     [0,  10,   48,  72, -48, -72,   7,   0,  -7,   0,  0],
  celebrate: [0,  -8,  125,  10,-125, -10,  14,   0, -14,   0,  0],
  sad:       [6,  14,    5,   2,  -5,  -2,   5,   0,  -5,   0,  0],
  talk:      [2,   4,   34,  48, -14,  -4,   7,   0,  -7,   0,  0],
  yawn:      [-3,-14,  150,  40,-150, -40,   7,   0,  -7,   0,  0],
};

const TAU = Math.PI * 2;
/** Moves that never stop while the pose holds (walk cycle, waving hand), added to the pose's angles. */
const CYCLE: Partial<Record<PoseName, (t: number) => Angles>> = {
  walk: (t) => {
    const s = Math.sin(TAU * t * 0.9);
    const bend = -14 * Math.max(0, -s); // the trailing knee folds
    // prettier-ignore
    return [0, 0, -20 * s, 0, 20 * s, 0, 24 * s, bend, -24 * s, -14 * Math.max(0, s), 0];
  },
  wave: (t) => [0, 0, 0, 28 * Math.sin(TAU * t * 1.6), 0, 0, 0, 0, 0, 0, 0],
  talk: (t) => {
    const a = Math.sin(TAU * t * 0.7);
    return [0, 0, 6 * a, 12 * Math.sin(TAU * t * 1.1), 0, 0, 0, 0, 0, 0, 0];
  },
  celebrate: (t) => {
    const s = Math.sin(TAU * t * 1.2);
    return [0, 0, 8 * s, 0, -8 * s, 0, 0, 0, 0, 0, 12 * Math.abs(s)];
  },
};

/** Per-look replacements for a pose's base angles (think and yawn fitted to the look's head and arms). */
export type PoseFix = Partial<Record<PoseName, Angles>>;

const anglesOf = (pose: PoseName, t: number, fix: PoseFix = {}): number[] => {
  const base = fix[pose] ?? BASE[pose];
  const cyc = CYCLE[pose]?.(t);
  return base.map((v, i) => v + (cyc ? cyc[i] : 0));
};

/** Ease out with a small overshoot, so a limb settles instead of stopping dead. */
export const easeOutBack = (x: number): number => {
  if (x <= 0) return 0;
  const c = 1.2;
  return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2;
};

export const TWEEN_SEC = 0.4;
export type PoseKey = { at: number; pose: PoseName };

/**
 * The joint angles at time t: the base pose, then each key's pose from its `at`, tweened over TWEEN_SEC from
 * wherever the limbs were (a key that lands mid-tween blends from the in-between state, so nothing jumps).
 */
export function poseAt(
  base: PoseName,
  keys: readonly PoseKey[],
  t: number,
  fix: PoseFix = {},
): { angles: number[]; pose: PoseName; weight: number } {
  let j = -1;
  while (j + 1 < keys.length && keys[j + 1].at <= t) j++;
  if (j < 0) return { angles: anglesOf(base, t, fix), pose: base, weight: 1 };
  const to = keys[j].pose;
  const since = t - keys[j].at;
  const b = anglesOf(to, t, fix);
  if (since >= TWEEN_SEC) return { angles: b, pose: to, weight: 1 };
  const w = easeOutBack(since / TWEEN_SEC);
  const a = poseAt(base, keys.slice(0, j), t, fix).angles; // the state before this key, still moving
  return { angles: a.map((v, i) => v + (b[i] - v) * w), pose: to, weight: w };
}

export type Pt = { x: number; y: number };
export type Skeleton = {
  hip: Pt;
  neck: Pt;
  shoulder: Pt;
  head: Pt;
  headTilt: number; // degrees, for the face
  elbowF: Pt;
  handF: Pt;
  elbowB: Pt;
  handB: Pt;
  kneeF: Pt;
  footF: Pt;
  kneeB: Pt;
  footB: Pt;
};

export const LIMB = {
  torso: 58,
  upperArm: 36,
  foreArm: 34,
  thigh: 46,
  shin: 46,
};

const step = (p: Pt, deg: number, len: number): Pt => {
  const r = (deg * Math.PI) / 180;
  return { x: p.x + Math.sin(r) * len, y: p.y + Math.cos(r) * len };
};

/** Limb length multipliers per look (the doodle is short and big-headed); 1 = LIMB as is. */
export type Body = { torso: number; arm: number; leg: number };
export const NEUTRAL_BODY: Body = { torso: 1, arm: 1, leg: 1 };
/** The doodle look: a big round head (about a third of the figure), short torso, arms and legs. */
export const DOODLE = {
  headR: 33,
  body: { torso: 0.85, arm: 0.75, leg: 0.66 } as Body,
};

/** Joint positions for the angles, the lowest knee or foot on y = 0; `breath` (−1..1) stretches the torso a little. */
export function skeleton(
  angles: Angles,
  headR: number,
  breath = 0,
  body: Body = NEUTRAL_BODY,
): Skeleton {
  if (angles.length !== N) throw new Error(`a pose has ${N} angles`);
  const [lean, head, aFs, aFe, aBs, aBe, lFh, lFk, lBh, lBk, lift] = angles;
  const hip0 = { x: 0, y: 0 };
  const torso = LIMB.torso * body.torso * (1 + 0.015 * breath);
  const neck0 = step(hip0, 180 - lean, torso);
  const kneeF = step(hip0, lFh, LIMB.thigh * body.leg);
  const kneeB = step(hip0, lBh, LIMB.thigh * body.leg);
  const footF = step(kneeF, lFh + lFk, LIMB.shin * body.leg);
  const footB = step(kneeB, lBh + lBk, LIMB.shin * body.leg);
  const ground = Math.max(kneeF.y, kneeB.y, footF.y, footB.y) + lift;
  const up = (p: Pt): Pt => ({ x: p.x, y: p.y - ground });
  const neck = up(neck0);
  const shoulder = up({
    x: neck0.x * 0.88,
    y: neck0.y * 0.88,
  });
  const upper = LIMB.upperArm * body.arm;
  const fore = LIMB.foreArm * body.arm;
  const elbowF = step(shoulder, lean + aFs, upper);
  const elbowB = step(shoulder, lean + aBs, upper);
  return {
    hip: up(hip0),
    neck,
    shoulder,
    head: step(neck, 180 - lean - head, headR + 3),
    headTilt: lean + head,
    elbowF,
    handF: step(elbowF, lean + aFs + aFe, fore),
    elbowB,
    handB: step(elbowB, lean + aBs + aBe, fore),
    kneeF: up(kneeF),
    footF: up(footF),
    kneeB: up(kneeB),
    footB: up(footB),
  };
}

/**
 * How far an arm's root sits out from the spine (`off`, the body's half-width): all of it for a hanging, pointing or
 * waving arm, none once the elbow folds past 110 degrees (a hand on the chin starts from the chest, not the side).
 */
export const armOffset = (off: number, fold: number): number =>
  off * Math.min(1, Math.max(0, (110 - Math.abs(fold)) / 20));

/** Where a hand on the chin rests: the lower front of the head (facing +x). */
export const chinOf = (head: Pt, headR: number): Pt => ({
  x: head.x + headR * 0.57,
  y: head.y + headR * 0.82,
});

const deg = (rad: number) => (rad * 180) / Math.PI;

/**
 * Two-bone reach: sets arm j's angles (2 front, 4 back) so its hand lands on `target`, or points straight at it when
 * the arm is too short; `side` -1 bends the elbow toward the front-low side, +1 the other way.
 */
function reach(
  a: number[],
  j: 2 | 4,
  shoulder: Pt,
  target: Pt,
  body: Body,
  side: -1 | 1,
): void {
  const up = LIMB.upperArm * body.arm;
  const fore = LIMB.foreArm * body.arm;
  const [dx, dy] = [target.x - shoulder.x, target.y - shoulder.y];
  const d = Math.min(Math.hypot(dx, dy), up + fore - 1e-6);
  const cos = (up * up + d * d - fore * fore) / (2 * up * d);
  const bend = deg(Math.acos(Math.min(1, Math.max(-1, cos))));
  a[j] = deg(Math.atan2(dx, dy)) + side * bend - a[0]; // rig angles: 0 down, + toward the front
  const elbow = step(shoulder, a[0] + a[j], up);
  const foreDir = deg(Math.atan2(target.x - elbow.x, target.y - elbow.y));
  a[j + 1] = ((foreDir - a[0] - a[j] + 540) % 360) - 180;
}

/**
 * The think pose fitted to a look: the front arm solved (elbow low and forward) so the hand lands on the lower front
 * of the head, whatever the head size and arm length.
 */
export function thinkPose(headR: number, body: Body = NEUTRAL_BODY): number[] {
  const a = [...BASE.think];
  const s = skeleton(a, headR, 0, body);
  reach(a, 2, s.shoulder, chinOf(s.head, headR), body, -1);
  return a;
}

/**
 * The yawn pose fitted to a look: a stretch, elbows out. Arms long enough to reach well above the head (the
 * silhouette) go up over it; shorter ones (the stickmen, the doodle, whose big heads would swallow raised hands) end
 * in fists beside the ears.
 */
export function yawnPose(headR: number, body: Body = NEUTRAL_BODY): number[] {
  const a = [...BASE.yawn];
  const s = skeleton(a, headR, 0, body);
  // at most 90% of the arm's length away, so the elbow stays bent out
  const most = 0.9 * (LIMB.upperArm + LIMB.foreArm) * body.arm;
  const over = (k: number) => ({
    x: s.head.x + k * headR * 0.9 - s.shoulder.x,
    y: s.head.y - headR * 2 - s.shoulder.y,
  });
  const high = Math.hypot(over(1).x, over(1).y) <= most;
  for (const [j, k] of [
    [2, 1],
    [4, -1],
  ] as const) {
    const d = high
      ? over(k)
      : {
          x: s.head.x + k * headR * 1.35 - s.shoulder.x,
          y: s.head.y - headR * 0.4 - s.shoulder.y,
        };
    const m = Math.min(1, most / Math.hypot(d.x, d.y));
    const target = { x: s.shoulder.x + d.x * m, y: s.shoulder.y + d.y * m };
    reach(a, j, s.shoulder, target, body, k === 1 ? -1 : 1);
  }
  return a;
}

/**
 * How far a yawning mouth is open (0..1, smooth over 0.6 s, then held) since the figure went into the yawn pose (the
 * shot start for a base yawn, or the expression alone with no yawn pose anywhere); -1 while it is in another pose.
 */
export function yawnOpen(c: CharParams, t: number): number {
  const posed = c.pose === "yawn" || c.poses.some((k) => k.pose === "yawn");
  let start: number | null = posed && c.pose !== "yawn" ? null : 0;
  let cur = c.pose;
  for (const k of posed ? c.poses : []) {
    if (k.at > t) break;
    if (k.pose !== "yawn") start = null;
    else if (cur !== "yawn") start = k.at;
    cur = k.pose;
  }
  if (start === null) return -1;
  const x = Math.min(1, (t - start) / 0.6);
  return x * x * (3 - 2 * x);
}

/**
 * Where a robe's hem falls (the robe hides the legs): between the feet, leaning toward the front foot so it sways
 * with the stride, widening a little with it, never more than 34 each side so a stride is not a tent.
 */
export function robeHem(s: Skeleton): { x: number; w: number; y: number } {
  const lo = Math.min(s.footF.x, s.footB.x);
  const hi = Math.max(s.footF.x, s.footB.x);
  return {
    x: (lo + hi) / 2 + (s.footF.x - s.footB.x) * 0.08,
    w: Math.min(34, (hi - lo) / 4 + 18),
    y: Math.max(s.footF.y, s.footB.y),
  };
}

export type CharParams = {
  pose: PoseName;
  poses: PoseKey[];
  expression: Expression;
  facing: "left" | "right";
  x: number;
  y: number;
  scale: number;
  color: string;
  fill: string;
  talking: boolean;
  outfit: "plain" | "robe";
  headwear: "none" | "scarf" | "cap";
  look: "plain" | "bold";
};

const oneOf = <T extends string>(list: readonly T[], v: unknown, d: T): T =>
  list.includes(v as T) ? (v as T) : d;
const clamp = (v: unknown, lo: number, hi: number, d: number) =>
  typeof v === "number" && Number.isFinite(v)
    ? Math.min(hi, Math.max(lo, v))
    : d;

/** A layer's params made safe: unknown poses, expressions and keys fall back, numbers clamp, keys sort by time. */
export function charParams(p: Record<string, unknown>): CharParams {
  const keys = Array.isArray(p.poses) ? p.poses : [];
  return {
    pose: oneOf(POSES, p.pose, "stand"),
    poses: keys
      .filter(
        (k): k is PoseKey =>
          typeof k === "object" &&
          k !== null &&
          typeof k.at === "number" &&
          Number.isFinite(k.at) &&
          POSES.includes(k.pose),
      )
      .map((k) => ({ at: Math.max(0, k.at), pose: k.pose }))
      .sort((a, b) => a.at - b.at),
    expression: oneOf(EXPRESSIONS, p.expression, "neutral"),
    facing: p.facing === "left" ? "left" : "right",
    x: clamp(p.x, -0.5, 1.5, 0.5),
    y: clamp(p.y, -0.5, 1.5, 0.82),
    scale: clamp(p.scale, 0.05, 5, 1),
    color: typeof p.color === "string" ? p.color : "#1C1C1E",
    fill: typeof p.fill === "string" ? p.fill : "#FFFFFF",
    talking: p.talking === true,
    outfit: p.outfit === "robe" ? "robe" : "plain",
    headwear: oneOf(["none", "scarf", "cap"] as const, p.headwear, "none"),
    look:
      typeof p.look === "string" && p.look.trim().toLowerCase() === "bold"
        ? "bold"
        : "plain",
  };
}

/** How tall a figure stands (feet to the top of the head) for a head size and body proportions. */
export const standHeight = (headR: number, body: Body): number =>
  -skeleton(BASE.stand, headR, 0, body).head.y + headR;

export type CharStyle = "stickman" | "doodle" | "silhouette" | "bold";

/**
 * One rig, four looks: head size, line weight, torso stroke, wobble, proportions, and `arm`, how far the arms start
 * out from the spine (the doodle's bean, the silhouette's shoulders).
 */
export const LOOK: Record<
  CharStyle,
  {
    headR: number;
    line: number;
    torso: number;
    wobble: number;
    body: Body;
    arm: number;
  }
> = {
  stickman: {
    headR: 25,
    line: 9,
    torso: 9,
    wobble: 0,
    body: NEUTRAL_BODY,
    arm: 0,
  },
  // the doodle: a big round head (about a third of the figure), a filled bean body, short legs
  doodle: { ...DOODLE, line: 6, torso: 6, wobble: 1, arm: 13 },
  silhouette: {
    headR: 16,
    line: 14,
    torso: 0,
    wobble: 0,
    body: NEUTRAL_BODY,
    arm: 11,
  },
  // the bold stickman (char.stickman look "bold"): thick limbs in the fill colour, outlined in the ink, a bigger head
  bold: {
    headR: 31,
    line: 14,
    torso: 14,
    wobble: 0,
    body: NEUTRAL_BODY,
    arm: 0,
  },
};

/** How much to scale each look so it stands as tall as the stickman (a crowd mixes no sizes by accident). */
export const LOOK_SCALE = Object.fromEntries(
  Object.entries(LOOK).map(([k, L]) => [
    k,
    standHeight(LOOK.stickman.headR, LOOK.stickman.body) /
      standHeight(L.headR, L.body),
  ]),
) as Record<CharStyle, number>;

/**
 * char.crowd's inks for its background (`on`): on light, mid-gray figures and a near-black highlight; on dark,
 * dim gray figures and a white hero. A colour the plan sets wins.
 */
const CROWD_INK = {
  light: { color: "#9A9AA0", highlight: "#1C1C1E", fill: "#FFFFFF" },
  dark: { color: "#5E5E66", highlight: "#F2F2F7", fill: "#1C1C1E" },
};
export const crowdInk = (
  on: string,
  color: string,
  highlight: string,
): { color: string; highlight: string; fill: string } => {
  const ink =
    on.trim().toLowerCase() === "dark" ? CROWD_INK.dark : CROWD_INK.light;
  return {
    color: color || ink.color,
    highlight: highlight || ink.highlight,
    fill: ink.fill, // heads and bodies match the ground, so a white face on white never happens
  };
};

/**
 * A colour's luma (0-255) from #rgb(a), #rrggbb(aa), rgb()/rgba() with commas or spaces, or black/white; null for
 * anything else (named colours beyond those two, hsl()). shortcut: no full CSS colour parser; add one if plans use
 * named or hsl colours for figures.
 */
export const luma = (colour: string): number | null => {
  const c = colour.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(c)?.[1];
  const fn = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/.exec(c);
  const rgb =
    c === "black"
      ? [0, 0, 0]
      : c === "white"
        ? [255, 255, 255]
        : hex
          ? hex.length <= 4
            ? [...hex.slice(0, 3)].map((h) => parseInt(h + h, 16))
            : [0, 2, 4].map((k) => parseInt(hex.slice(k, k + 2), 16))
          : fn
            ? fn.slice(1).map(Number)
            : null;
  return rgb ? rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 : null;
};

/** True for a dark colour (a bold figure's face then turns white); an unreadable colour counts as light. */
export const isDark = (colour: string): boolean => (luma(colour) ?? 255) < 110;

/**
 * The fill under a crowd figure's face: the background's fill, flipped when it is too close to the figure's tone
 * (a white crowd on "light", a black one on "dark"), so the face always shows.
 */
export const crowdFill = (fill: string, tone: string): string => {
  const [a, b] = [luma(fill), luma(tone)];
  if (a === null || b === null || Math.abs(a - b) >= 60) return fill;
  return a < 128 ? "#FFFFFF" : "#1C1C1E";
};

/** A stable 0..1 number for an integer seed (the doodle wobble, crowd variation). */
export const hash01 = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Eyes shut for 3 frames every 110; the seed puts figures out of step, and frame 0 (poster, thumbnail) is never shut. */
export const blinking = (frame: number, seed: number): boolean =>
  (frame + 3 + ((Math.abs(Math.round(seed)) * 37) % 100)) % 110 < 3;

export type CrowdSlot = {
  i: number;
  row: number;
  x: number;
  depth: number;
  rise: number;
};

/** How far each row stands above the one in front, in figure units: enough that its heads clear the front heads. */
const ROW_RISE = 64;

/**
 * Where each crowd figure stands: `count` figures over `rows` rows (row 0 at the front), x from -0.5 to 0.5 across
 * the crowd's width. depth: 1 at the front, smaller behind. rise: how far up the row stands, in figure units.
 * Back rows first, so the front row draws over them.
 */
export function crowdSlots(count: number, rows: number): CrowdSlot[] {
  const n = Math.max(0, Math.min(400, Math.floor(count)));
  const r = Math.max(1, Math.min(n || 1, Math.floor(rows)));
  const perRow = Math.ceil(n / r);
  const slots: CrowdSlot[] = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / perRow);
    const inRow = Math.min(perRow, n - row * perRow);
    const col = i - row * perRow;
    // a full odd row is spaced a little tighter (1/perRow) so its heads fall roughly between the row in front's; a
    // short row is centred
    const x =
      row % 2 && inRow === perRow
        ? (col + 0.5) / perRow - 0.5
        : (col - (inRow - 1) / 2) / Math.max(1, perRow - 1);
    slots.push({ i, row, x, depth: 0.85 ** row, rise: row * ROW_RISE });
  }
  return slots.sort((a, b) => b.row - a.row || a.i - b.i);
}
