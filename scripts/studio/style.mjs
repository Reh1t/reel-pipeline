/**
 * The reference video's STYLE as numbers the storyboard must follow.
 *
 * The user's reference is creative direction, never footage. reference.py measures it; this turns the
 * measurements into a style brief (how many scenes, how long a line runs, how the hook opens, the
 * light/dark rhythm, pace, music) that the writer is told to follow and the review page checks the
 * storyboard against. Pure functions; nothing here calls a model.
 */
import { maxScenes, speechWords, words } from "./copy.mjs";

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const sentences = (t) =>
  String(t || "")
    .replace(/\s+/g, " ")
    .trim()
    .split(/(?<=[.!?])\s+/)
    .filter(Boolean);

/** How a hook opens, from its first sentence. Style only: used to describe, never to copy. */
export function hookKind(sentence) {
  const s = String(sentence || "").trim();
  if (!s) return "none";
  if (/\?$/.test(s)) return "a question";
  if (/^(meet|introducing|say hello to|welcome to)\b/i.test(s))
    return "a name-the-product introduction";
  if (/^(stop|don'?t|never|quit|forget)\b/i.test(s))
    return "a command that rejects the old way";
  if (/^(what if|imagine|picture)\b/i.test(s))
    return "an invitation to imagine";
  if (/\d/.test(s)) return "a number-led claim";
  return "a plain statement";
}

const lightDark = (luma) =>
  luma >= 170 ? "light" : luma <= 95 ? "dark" : "mid";

/**
 * @param ref reference.json (+ optional `shots` [{dur, luma, motion}] from summary.json)
 * @returns null without a reference, else the style brief
 */
export function styleBrief(ref) {
  if (!ref || !ref.duration_sec) return null;
  const dur = ref.duration_sec;
  const shotCount = ref.pacing?.shot_count || Math.round(dur / 5);
  const sceneTarget = clamp(Math.round(shotCount * 1.2), 5, 12);
  const narrated = Boolean(ref.speech?.narrated);
  const wpm = ref.speech?.wpm || 0;
  const totalWords = ref.speech?.words || 0;
  const beats = sentences(ref.speech?.transcript).map((s) => words(s));
  const firstSentence =
    sentences(ref.speech?.transcript)[0] || ref.speech?.hook_first_3s || "";
  const rhythm = (ref.shots || []).map((s) => lightDark(s.luma));
  return {
    // a storyboard is 9:16 or 16:9 (STORYBOARD_ASPECTS): a square reference (a phone post) gets 9:16
    format: /9:16|vertical|1:1|square/i.test(ref.format || "")
      ? "9:16"
      : "16:9",
    targetSec: Math.round(dur),
    scenes: {
      target: sceneTarget,
      min: Math.max(4, sceneTarget - 1),
      max: sceneTarget + 1,
    },
    narrated,
    wpm,
    wordsPerScene:
      narrated && totalWords ? Math.round(totalWords / sceneTarget) : 0,
    hook: {
      kind: hookKind(firstSentence),
      maxWords: clamp(words(firstSentence) + 2, 6, 16),
      opening: ref.speech?.hook_first_3s || "",
    },
    beats, // words per spoken sentence in the reference: its rhythm (never its content)
    pace: ref.pacing?.label || "balanced",
    avgSceneSec: Math.round((dur / sceneTarget) * 10) / 10,
    surfaces: ref.look?.brightness || "mid",
    rhythm, // ["mid","light","light","dark",…] per shot
    palette: ref.look?.top_colors || [],
    music: ref.audio?.has_music_or_beat
      ? { bpm: Math.round(ref.audio.tempo_bpm || 0) }
      : null,
  };
}

/** The brief as instructions for the writer. */
export function styleText(b) {
  if (!b)
    return "none given (default: 16:9, about 40 s, calm premium pace, narrated)";
  const lines = [
    `FORMAT ${b.format}; total length about ${b.targetSec} s.`,
    `SCENES: ${b.scenes.target} scenes (between ${b.scenes.min} and ${b.scenes.max}), each about ${b.avgSceneSec} s. Pace is "${b.pace}".`,
    b.narrated
      ? `NARRATION: about ${b.wpm} words per minute, roughly ${b.wordsPerScene} words per scene (total about ${Math.round((b.wpm * b.targetSec) / 60)}).`
      : "NARRATION: none in the reference (music-led); keep voice lines short.",
    `HOOK: open with ${b.hook.kind}, at most ${b.hook.maxWords} words, naming the product in the first line.`,
    b.beats.length
      ? `SPOKEN RHYTHM of the reference (words per sentence, in order): ${b.beats.join(", ")}. Mirror the rhythm, not the words.`
      : "",
    b.rhythm.length
      ? `LIGHT/DARK RHYTHM of the reference scenes: ${b.rhythm.join(" → ")}. Alternate surfaces similarly; do not stay on one.`
      : `LOOK: ${b.surfaces} brightness.`,
    b.music ? `MUSIC: a bed around ${b.music.bpm} bpm.` : "MUSIC: none.",
  ];
  return lines.filter(Boolean).join("\n");
}

/** Storyboard vs brief, for the review page and the checker: [{label, reference, storyboard, ok}]. */
export function compareToBrief(sb, b, estSec) {
  if (!b || !sb) return [];
  const scenes = (sb.scenes || []).length;
  const hook = words(sentences(sb.scenes?.[0]?.say || sb.story?.hook)[0]);
  const wordCounts = (sb.scenes || []).map((s) => words(s.say));
  const avg = scenes
    ? Math.round(wordCounts.reduce((a, c) => a + c, 0) / scenes)
    : 0;
  const rows = [
    {
      label: "Format",
      reference: b.format,
      storyboard: sb.story?.format,
      ok: !sb.story?.format || sb.story.format === b.format,
    },
    {
      label: "Scenes",
      reference: `${b.scenes.min}–${b.scenes.max}`,
      storyboard: String(scenes),
      ok: scenes >= b.scenes.min && scenes <= b.scenes.max,
    },
    {
      label: "Length",
      reference: `${b.targetSec} s`,
      storyboard: `${estSec} s of narration`,
      ok: !estSec || Math.abs(estSec - b.targetSec) / b.targetSec <= 0.3,
    },
    {
      label: "Hook length",
      reference: `≤ ${b.hook.maxWords} words`,
      storyboard: `${hook} words`,
      ok: hook <= b.hook.maxWords + 4,
    },
  ];
  if (b.narrated && b.wordsPerScene) {
    rows.push({
      label: "Words per scene",
      reference: `about ${b.wordsPerScene}`,
      storyboard: String(avg),
      ok: Math.abs(avg - b.wordsPerScene) / b.wordsPerScene <= 0.5,
    });
  }
  return rows;
}

/** The length rule: a scene cap and word budget, since every scene adds a breath on top of its words. */
export function lengthText(seconds) {
  const scenes = maxScenes(seconds);
  const total = speechWords(seconds, scenes);
  return `- total length about ${seconds} s (never over by more than 15 %): at most ${scenes} scenes and ${total} spoken words in all (about ${Math.round(total / scenes)} per scene); cut words rather than rush them`;
}

/** The user's own format and length (start --aspect / --seconds), as writer instructions that override any brief. */
export function formatText({ format, seconds } = {}) {
  if (!format && !seconds) return "";
  return [
    "THE USER'S FORMAT (overrides the style brief):",
    format
      ? `- format ${format}${format === "9:16" ? " (vertical, for phones)" : ""}`
      : "",
    seconds ? lengthText(seconds) : "",
  ]
    .filter(Boolean)
    .join("\n");
}
