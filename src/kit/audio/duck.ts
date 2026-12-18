/** Ducking under the voice, shared by scene SFX and the footage's own sound (see mix.tsx). */
export type SpeechWindow = { startFrame: number; endFrame: number };

const DUCK_PRE_FRAMES = 3; // start ducking this many frames before speech
const DUCK_RAMP_FRAMES = 3;

/** 1 = full level, `duck` = under speech, with short ramps around each line. */
export function duckFactor(
  absFrame: number,
  windows: readonly SpeechWindow[],
  duck: number,
): number {
  let factor = 1;
  for (const w of windows) {
    const duckStart = w.startFrame - DUCK_PRE_FRAMES;
    if (absFrame >= duckStart && absFrame <= w.endFrame) {
      const t = Math.min(1, (absFrame - duckStart + 1) / DUCK_RAMP_FRAMES);
      factor = Math.min(factor, 1 - t * (1 - duck));
    } else if (
      absFrame > w.endFrame &&
      absFrame <= w.endFrame + DUCK_RAMP_FRAMES
    ) {
      const t = (absFrame - w.endFrame) / DUCK_RAMP_FRAMES;
      factor = Math.min(factor, duck + t * (1 - duck));
    }
  }
  return factor;
}
