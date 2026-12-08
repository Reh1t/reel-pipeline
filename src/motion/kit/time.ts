import { interpolate } from "remotion";
import { EASE } from "./tokens";

export const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;

/** 0 → 1 from `start` over `dur` frames with an easing curve (clamped on both sides). */
export function prog(
  frame: number,
  start: number,
  dur: number,
  ease: (t: number) => number = EASE.out,
): number {
  return interpolate(frame, [start, start + Math.max(1, dur)], [0, 1], {
    ...clamp,
    easing: ease,
  });
}

/** Map a 0 → 1 progress onto a range. */
export const mix = (p: number, from: number, to: number): number =>
  from + (to - from) * p;

/** One spoken word with its time in seconds (from pipeline/voice.py, relative to the line's start). */
export type Word = { word: string; start: number; end: number };

const norm = (s: string): string =>
  s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/**
 * The frame at which the `n`-th occurrence of `needle` starts in a line (or `fallback`).
 * `lead` moves the cue earlier: visuals should land 2–4 frames *before* the word is heard.
 */
export function wordFrame(
  words: Word[] | undefined,
  needle: string,
  fps: number,
  fallback: number,
  lead = 3,
  n = 0,
): number {
  if (!words?.length) return fallback;
  const target = norm(needle);
  const hits = words.filter((w) => {
    const c = norm(w.word);
    return c === target || (target.length > 3 && c.startsWith(target));
  });
  const hit = hits[n];
  return hit ? Math.max(0, Math.round(hit.start * fps) - lead) : fallback;
}

/** Frames at which each word of a line starts (for word-by-word type), or an even stagger without timings. */
export function wordFrames(
  words: Word[] | undefined,
  count: number,
  fps: number,
  start: number,
  stagger: number,
  lead = 3,
): number[] {
  if (words && words.length >= count)
    return words
      .slice(0, count)
      .map((w) => Math.max(0, Math.round(w.start * fps) - lead));
  return Array.from({ length: count }, (_, i) =>
    Math.round(start + i * stagger),
  );
}

/** The beat grid of a music bed: frame of beat `n` (0-based) at `bpm`, optionally offset to the first downbeat. */
export const beatFrame = (
  n: number,
  bpm: number,
  fps: number,
  offsetFrames = 0,
): number => Math.round(offsetFrames + (n * 60 * fps) / bpm);

/** Snap a frame to the nearest beat of the grid (cuts and hits feel intentional on the beat). */
export function snapToBeat(
  frame: number,
  bpm: number,
  fps: number,
  offsetFrames = 0,
): number {
  const per = (60 * fps) / bpm;
  return Math.round(
    offsetFrames + Math.round((frame - offsetFrames) / per) * per,
  );
}

/** A beat of the film as directed: which voice line plays in it (if any) and how long it must at least hold. */
export type BeatSpec = {
  id: string;
  line?: string;
  minSec?: number;
  leadSec?: number;
  tailSec?: number;
};
/** One voiced line, as written by scripts/motion/vo.mjs into public/motion/<slug>/vo.json. */
export type VoLine = {
  id: string;
  say: string;
  src: string;
  durationSec: number;
  words: Word[];
};
export type LaidBeat = {
  id: string;
  from: number; // absolute frame
  durationInFrames: number;
  /** The beat's voice line, starting `frame` frames into the beat. `words` are relative to the line. */
  voice?: { frame: number; src: string; durationSec: number; words: Word[] };
};

/**
 * Lay the beats out on the timeline from the real voice durations.
 * Each beat lasts lead + voice + tail (at least minSec). With `bpm`, every beat is rounded up to
 * whole music beats, so each scene change lands on the beat. `overlap` = transition frames when
 * the film uses <TransitionSeries> (scenes overlap by that much).
 */
export function layoutBeats(
  beats: BeatSpec[],
  vo: { lines: VoLine[] },
  fps: number,
  opts: {
    bpm?: number;
    overlap?: number;
    leadSec?: number;
    tailSec?: number;
  } = {},
): {
  beats: LaidBeat[];
  voice: { frame: number; src: string; durationSec: number }[];
  durationInFrames: number;
} {
  const perBeat = opts.bpm ? (60 * fps) / opts.bpm : 0;
  const overlap = opts.overlap ?? 0;
  const laid: LaidBeat[] = [];
  let cursor = 0;
  for (const b of beats) {
    const line = b.line ? vo.lines.find((l) => l.id === b.line) : undefined;
    if (b.line && !line)
      throw new Error(
        `beat ${b.id}: voice line "${b.line}" is not in vo.json (run scripts/motion/vo.mjs)`,
      );
    const lead = Math.round((b.leadSec ?? opts.leadSec ?? 0.15) * fps);
    const tail = Math.round((b.tailSec ?? opts.tailSec ?? 0.35) * fps);
    let dur = Math.max(
      Math.round((b.minSec ?? 0) * fps),
      line ? lead + Math.round(line.durationSec * fps) + tail : 0,
      Math.round(0.8 * fps),
    );
    if (perBeat) dur = Math.ceil(dur / perBeat - 1e-6) * perBeat;
    dur = Math.round(dur) + (laid.length ? overlap : 0);
    const from = laid.length ? cursor - overlap : 0;
    laid.push({
      id: b.id,
      from,
      durationInFrames: dur,
      ...(line
        ? {
            voice: {
              frame: lead + (laid.length ? overlap : 0),
              src: line.src,
              durationSec: line.durationSec,
              words: line.words,
            },
          }
        : {}),
    });
    cursor = from + dur;
  }
  return {
    beats: laid,
    voice: laid
      .filter((b) => b.voice)
      .map((b) => ({
        frame: b.from + b.voice!.frame,
        src: b.voice!.src,
        durationSec: b.voice!.durationSec,
      })),
    durationInFrames: cursor,
  };
}

/** A beat's word timings shifted to be relative to the beat's own Sequence (what KineticLine / wordFrame expect). */
export function beatWords(beat: LaidBeat, fps: number): Word[] | undefined {
  const v = beat.voice;
  if (!v) return undefined;
  const off = v.frame / fps;
  return v.words.map((w) => ({ ...w, start: w.start + off, end: w.end + off }));
}
