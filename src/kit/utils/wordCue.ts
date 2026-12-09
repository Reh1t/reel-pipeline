import type { WordTimingEntry } from "../../types";

/**
 * Returns the frame at which a keyword begins, with an optional early lead.
 * Falls back to `fallbackFrame` when the keyword is absent from `wordTimings`.
 *
 * @param wordTimings  - Per-word timestamps from voice.py wav2vec2 alignment.
 * @param keyword      - Word to search for (case-insensitive, punctuation stripped).
 * @param fps          - Frames per second of the composition.
 * @param leadFrames   - Frames to subtract from the match start (positive = earlier trigger;
 *                       negative = trigger N frames *after* the word starts).
 * @param fallbackFrame - Frame to return when no match is found.
 * @param startOffset  - Constant offset added to the result (e.g., orbLeadFrames).
 */
export function getCueFrame(
  wordTimings: WordTimingEntry[] | undefined,
  keyword: string,
  fps: number,
  leadFrames = 0,
  fallbackFrame = 0,
  startOffset = 0,
): number {
  if (!wordTimings?.length) return fallbackFrame;
  const needle = keyword.toLowerCase().replace(/[^a-z0-9]/g, "");
  const match = wordTimings.find((wt) => {
    const clean = wt.word.toLowerCase().replace(/[^a-z0-9]/g, "");
    return clean === needle || clean.startsWith(needle);
  });
  if (!match) return fallbackFrame;
  return Math.max(
    startOffset,
    Math.round(match.start * fps) + startOffset - leadFrames,
  );
}
