/**
 * Timing logic of the game overlays (GameOverlays.tsx, FreezeClip.tsx), kept free of imports so
 * `node --test` can run it directly (scripts/motion/overlay-math.test.mjs).
 */

/** The number a countdown shows at `frame` (from `from` down to 0, one step per `per` frames) and the progress inside that step. */
export const countdownAt = (
  frame: number,
  start: number,
  from: number,
  per: number,
): { value: number; p: number } => {
  if (frame < start) return { value: from, p: 0 };
  const step = Math.floor((frame - start) / per);
  return {
    value: Math.max(0, from - step),
    p: ((frame - start) % per) / per,
  };
};

export type DotState = "empty" | "hit" | "miss";

/** The state of each of `count` dots at `frame`: the n-th result fills the n-th dot from its `at`. */
export const dotStatesAt = (
  results: readonly { at: number; state: "hit" | "miss" }[],
  frame: number,
  count: number,
): DotState[] =>
  Array.from({ length: count }, (_, i) => {
    const r = results[i];
    return r && frame >= r.at ? r.state : "empty";
  });

export type FreezePlan = {
  play: { from: number; durationInFrames: number; startFrom: number };
  hold: { from: number; durationInFrames: number; frame: number };
  resume: { from: number; durationInFrames: number; startFrom: number };
  total: number;
};

/**
 * One clip played from `inFrame`, held on source frame `freezeAt` for `hold` frames, then played on to `outFrame`.
 * All frames are source-clip frames; the returned `from`s are frames of the overlay's own Sequence.
 */
export const freezeSegments = ({
  inFrame,
  freezeAt,
  hold,
  outFrame,
}: {
  inFrame: number;
  freezeAt: number;
  hold: number;
  outFrame: number;
}): FreezePlan => {
  if (freezeAt <= inFrame || freezeAt >= outFrame)
    throw new Error(
      `freezeAt ${freezeAt} must be inside the clip range (${inFrame}, ${outFrame})`,
    );
  if (hold < 0) throw new Error(`hold must be 0 or more, got ${hold}`);
  const playDur = freezeAt - inFrame;
  const resumeDur = outFrame - freezeAt;
  return {
    play: { from: 0, durationInFrames: playDur, startFrom: inFrame },
    hold: { from: playDur, durationInFrames: hold, frame: freezeAt },
    resume: {
      from: playDur + hold,
      durationInFrames: resumeDur,
      startFrom: freezeAt,
    },
    total: playDur + hold + resumeDur,
  };
};

/**
 * The transition a scene enters with (its own, else the script's, else "pop"). A dissolve between two
 * phone-screens fades the incoming headline in over the outgoing one, so both show at once: cut instead.
 */
export const sceneTransition = <T extends string>(
  scene: { type: string; transition?: T },
  prev: { type: string } | undefined,
  fallback?: T,
): T | "none" | "pop" => {
  const t = scene.transition ?? fallback ?? "pop";
  return t === "dissolve" &&
    scene.type === "phone-screen" &&
    prev?.type === "phone-screen"
    ? "none"
    : t;
};

/** The numbered PNG a <Shot3D> shows at `frame`: follows time at the shot's own fps, then holds the last one. */
export const shotFrame = (o: {
  frame: number;
  fps: number;
  first: number;
  last: number;
  shotFps: number;
}): number =>
  Math.min(
    o.last,
    o.first + Math.floor((Math.max(0, o.frame) * o.shotFps) / o.fps + 1e-6),
  );
