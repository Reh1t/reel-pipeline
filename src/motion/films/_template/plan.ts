import {
  layoutBeats,
  type BeatSpec,
  type Cue,
  type MotionTheme,
  type VoLine,
} from "../../../kit/motion";

/**
 * The film's plan: format, beats (from the treatment), timing, sound cues, theme.
 * Copy this folder to src/motion/films/<slug>/ and replace every TODO.
 *
 * After `node scripts/motion/vo.mjs <slug> <lines.json>`, swap the empty `vo` for:
 *   import vo from "../../../../public/motion/<slug>/vo.json";
 */
const vo: { lines: VoLine[] } = { lines: [] };

export const FPS = 30;
export const SIZE = { width: 1080, height: 1920 }; // 9:16. 16:9 = 1920x1080, 1:1 = 1080x1080, 4:5 = 1080x1350
export const MUSIC = { src: "library/music/launch-120bpm.wav", bpm: 120 };

/** TODO: from the brand kit (public/brands/<key>/brand.json) via themeFromBrandKit(). One accent only. */
export const THEME: Partial<MotionTheme> = {};

/** One entry per beat of the treatment. `line` = the vo.json line id voiced in this beat. */
export const BEATS: BeatSpec[] = [
  { id: "hook", minSec: 2.2 }, // TODO line: "hook"
  { id: "action", minSec: 3.5 }, // TODO line: "action"
  { id: "proof", minSec: 2.5 }, // TODO line: "proof"
  { id: "close", minSec: 2.5 }, // TODO line: "close"
];

export const TIMELINE = layoutBeats(BEATS, vo, FPS, { bpm: MUSIC.bpm });

/** Absolute frame of a beat's start (+ offset frames). Use it to place SFX cues. */
export const at = (id: string, offset = 0): number => {
  const b = TIMELINE.beats.find((x) => x.id === id);
  if (!b) throw new Error(`no beat ${id}`);
  return b.from + offset;
};

/** One sound per visible action (tap → click, card lands → pop, transition → whoosh). Keep in step with the beats. */
export const CUES: Cue[] = [
  { frame: at("action", 20), src: "library/sfx/click.wav" },
  { frame: at("proof"), src: "library/sfx/whoosh.wav", volume: 0.5 },
  { frame: at("close", 6), src: "library/sfx/lockup-chime.wav" },
];
