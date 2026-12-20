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

/** Gaps between lines up to this long (0.5 s) keep the footage ducked; a real pause still opens up. */
export const FOOTAGE_HOLD_FRAMES = 15;

/**
 * Merges lines separated by at most `maxGap` frames, so a ducked bed doesn't swell back up in the
 * breath between two lines (the scene padding) and land louder than the voice tail beside it.
 */
export function holdShortGaps(
  windows: readonly SpeechWindow[],
  maxGap: number,
): SpeechWindow[] {
  const out: SpeechWindow[] = [];
  for (const w of [...windows].sort((a, b) => a.startFrame - b.startFrame)) {
    const last = out[out.length - 1];
    if (last && w.startFrame - last.endFrame <= maxGap)
      last.endFrame = Math.max(last.endFrame, w.endFrame);
    else out.push({ ...w });
  }
  return out;
}

/** The footage ducks this much earlier than the SFX (0.2 s before a line): no game roar on the first word. */
const FOOTAGE_PRE_FRAMES = 3;
/** ...and holds ~0.27 s after a line, so it doesn't swell over the last syllable's decay. */
const FOOTAGE_TAIL_FRAMES = 8;

/** Duck windows for the footage's own sound: short gaps held, each window widened as above. */
export function footageWindows(
  windows: readonly SpeechWindow[],
): SpeechWindow[] {
  return holdShortGaps(windows, FOOTAGE_HOLD_FRAMES).map((w) => ({
    startFrame: w.startFrame - FOOTAGE_PRE_FRAMES,
    endFrame: w.endFrame + FOOTAGE_TAIL_FRAMES,
  }));
}
