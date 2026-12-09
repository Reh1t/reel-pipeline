import type { WordTimingEntry } from "../../types";

const clean = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * The frame each on-screen word should appear, so type lands on the spoken word.
 * Words are matched in order against the voice's word timings; words the voice never says (or when
 * there are no timings, e.g. in a preview) are spread evenly between `fromFrac` and `toFrac` of the scene.
 */
export function wordRevealFrames(
  words: string[],
  timings: WordTimingEntry[] | undefined,
  fps: number,
  durationInFrames: number,
  fromFrac = 0.08,
  toFrac = 0.7,
  leadFrames = 2,
): number[] {
  const start = Math.round(durationInFrames * fromFrac);
  const end = Math.round(durationInFrames * toFrac);
  const spread = (i: number) =>
    Math.round(start + ((end - start) * i) / Math.max(1, words.length - 1));
  const out: number[] = new Array(words.length).fill(-1);
  let ptr = 0;
  words.forEach((w, i) => {
    const needle = clean(w);
    if (!needle || !timings?.length) return;
    for (let k = ptr; k < timings.length; k++) {
      const t = clean(timings[k].word);
      if (t === needle || (needle.length > 3 && t.startsWith(needle))) {
        out[i] = Math.max(0, Math.round(timings[k].start * fps) - leadFrames);
        ptr = k + 1;
        break;
      }
    }
  });
  // Fill the gaps: keep matched frames, spread the rest between their neighbours (never going backwards).
  let prev = start;
  return out.map((f, i) => {
    const v = f >= 0 ? f : Math.max(prev, spread(i));
    prev = Math.max(prev, v);
    return v;
  });
}

/**
 * The frame the voice says the first of `words` (start, or end with `at: "end"`), so a visual beat lands on
 * the spoken word. Falls back to `fallback` when there are no timings (previews) or no word matches.
 */
export function spokenFrame(
  words: string[],
  timings: WordTimingEntry[] | undefined,
  fps: number,
  fallback: number,
  at: "start" | "end" = "start",
  leadFrames = 2,
): number {
  const needles = words.map(clean).filter(Boolean);
  for (const t of timings ?? []) {
    const w = clean(t.word);
    if (needles.some((n) => w === n || (n.length > 3 && w.startsWith(n)))) {
      return Math.max(
        0,
        Math.round((at === "end" ? t.end : t.start) * fps) - leadFrames,
      );
    }
  }
  return fallback;
}
