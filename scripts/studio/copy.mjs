/**
 * Launch-copy budgets and a deterministic copy lint. Pure functions; nothing here calls a model.
 *
 *   narrationSec(sb)          the storyboard's narration estimate (the checker's speech rate)
 *   copyBudget(brief, target) words per scene, hook/closer limits and a ±15% length window
 *   copyLint(sb, budget)      measurable copy problems: long lines, filler, raw numbers,
 *                             repeated phrases, a long hook, a closer without the CTA
 *   budgetGap(sb, budget)     how far the copy is from the budget, in words (0 = within budget)
 *
 * The lint shows on the review page (checkStoryboard warnings) and gates the copy-edit pass
 * (copyedit.mjs): an edit is kept only if these numbers get better.
 */

/**
 * Spoken words per second, used for every narration estimate (copy budgets and scene lengths).
 * Measured 2.4 on SpaceFS lines and 2.6 at the gold's pace; 2.5 errs long, the safe side for scene minimums.
 */
export const WORDS_PER_SEC = 2.5;
/** Per-scene breath and cut, on top of the spoken words. */
export const SCENE_OVERHEAD_SEC = 0.6;

/** A scene's shortest render when the catalog gives none (compose.mjs minSecFor); most catalog scenes are 2.4 s. */
export const SCENE_MIN_SEC = 3.0;
/** Spoken words that fit `sec` seconds over `n` scenes, each adding a breath. */
export const speechWords = (sec, n) =>
  Math.round((sec - n * SCENE_OVERHEAD_SEC) * WORDS_PER_SEC);
/** The most scenes a set length holds: each renders for at least SCENE_MIN_SEC. */
export const maxScenes = (sec) => Math.max(2, Math.floor(sec / SCENE_MIN_SEC));

/** The shortest tail after a timed beat's line (compose.mjs endCardPause). */
export const MIN_TAIL_SEC = 0.2;

/** A format beat's word limit: its max_words, and no more than its dur_sec allows to be spoken (less the tail). */
export const beatWords = (b) =>
  b.dur_sec
    ? Math.min(
        b.voice.max_words,
        Math.floor((b.dur_sec[1] - MIN_TAIL_SEC) * WORDS_PER_SEC),
      )
    : b.voice.max_words;

// as words() in studio_api/plan_import.py: anything but letters, marks, digits and apostrophes splits
const WORD_SPLIT = /[^\p{L}\p{M}\p{N}'’]+/u;
// Words split on spaces and punctuation but not apostrophes, any script (marks stay in their word).
// shortcut: Chinese, Japanese and Thai have no spaces, so a run counts as one word.
export const words = (s) =>
  String(s || "")
    .split(WORD_SPLIT)
    .filter((t) => /[\p{L}\p{N}]/u.test(t)).length;

/** Estimated narration seconds of one line / of the whole storyboard. */
export const lineSec = (say) => words(say) / WORDS_PER_SEC + SCENE_OVERHEAD_SEC;
export const narrationSec = (sb) =>
  Math.round((sb?.scenes || []).reduce((n, s) => n + lineSec(s.say), 0));

/** Hard ceiling for one scene's voice line, whatever the reference does. */
export const HARD_CAP_WORDS = 16;
export const HOOK_MAX_WORDS = 6;
export const CLOSER_PROMISE_WORDS = 10;
const LENGTH_TOLERANCE = 0.15;

/**
 * Copy budgets from the reference's style brief and the story's target length.
 * Words per scene follow the reference (its words / its scene count); without a narrated reference
 * they come from the target length spread over the scenes.
 */
export function copyBudget(
  brief,
  targetSec,
  { scenes = 0, cta = "", format = null } = {},
) {
  const target = Number(targetSec) || brief?.targetSec || 40;
  const n = scenes || brief?.scenes?.target || 8;
  const fromTarget = Math.max(4, Math.round(speechWords(target, n) / n));
  const perScene =
    brief?.narrated && brief.wordsPerScene ? brief.wordsPerScene : fromTarget;
  // A format with beats sets the length range and each slot's words; launch keeps the ±15% window.
  const [lo, hi] = format?.beats?.length
    ? format.rules.length
    : [1 - LENGTH_TOLERANCE, 1 + LENGTH_TOLERANCE];
  return {
    targetSec: target,
    minSec: Math.round(target * lo * 10) / 10,
    maxSec: Math.round(target * hi * 10) / 10,
    wordsPerScene: perScene,
    maxWords: Math.min(HARD_CAP_WORDS, Math.max(8, Math.ceil(perScene * 1.6))),
    hookMaxWords: HOOK_MAX_WORDS,
    closerMaxWords: CLOSER_PROMISE_WORDS + words(cta),
    totalWords: speechWords(target, n),
    ...(format?.beats?.length
      ? {
          slotWords: Object.fromEntries(
            format.beats.map((b) => [b.id, beatWords(b)]),
          ),
        }
      : {}),
  };
}

/** A line's word limit: its format slot's (a result call is 1-2 words), else hook / closer / any line. */
function lineLimit(s, b, hook, closer) {
  if (b.slotWords?.[s.beat]) return s.part === "call" ? 2 : b.slotWords[s.beat];
  return s === hook
    ? b.hookMaxWords
    : s === closer
      ? b.closerMaxWords
      : b.maxWords;
}

/** Filler a launch editor cuts on sight. */
export const FILLER = [
  "simply",
  "seamless",
  "seamlessly",
  "powerful",
  "revolutionary",
  "revolutionize",
  "effortless",
  "effortlessly",
  "game-changer",
  "game-changing",
  "cutting-edge",
  "state-of-the-art",
  "next-level",
  "supercharge",
  "leverage",
  "robust",
  "with ease",
  "that allows you to",
  "allows you to",
  "enables you to",
  "lets you easily",
  "say goodbye to",
  "look no further",
  "in today's",
  "whether you're",
  "the power of",
  "designed to",
];
const fillerRe = new RegExp(
  `\\b(${FILLER.map((f) => f.replace(/[-']/g, (c) => (c === "'" ? "['’]" : "[- ]"))).join("|")})\\b`,
  "gi",
);

export const STOP = new Set([
  "a",
  "an",
  "the",
  "and",
  "or",
  "but",
  "to",
  "of",
  "in",
  "on",
  "at",
  "for",
  "with",
  "by",
  "from",
  "is",
  "are",
  "it",
  "its",
  "it's",
  "you",
  "your",
  "we",
  "our",
  "they",
  "this",
  "that",
  "be",
  "can",
  "just",
  "so",
  "as",
  "up",
  "into",
  "no",
]);
export const normWords = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/’/g, "'")
    .match(/[a-z0-9']+/g) || [];

/** Every 3-word phrase of a line that carries content (not "and you can"). */
function trigrams(say) {
  const w = normWords(say);
  const out = new Set();
  for (let i = 0; i + 3 <= w.length; i++) {
    const g = w.slice(i, i + 3);
    if (g.filter((x) => !STOP.has(x)).length >= 2) out.add(g.join(" "));
  }
  return out;
}

/**
 * Numbers a viewer can't take in: raw byte counts ("48,601,234,688 bytes") and big unformatted
 * numbers ("1234567 files"). Human units ("48.6 GB", "498k") are fine.
 */
export function rawNumbers(text) {
  const out = [];
  for (const m of String(text || "").matchAll(
    /(?<![\w.])(\d[\d,]*)(\.\d+)?(?!\d)(\s*bytes?\b)?/gi,
  )) {
    const n = Number(m[1].replace(/,/g, ""));
    if (m[3] && n >= 1000) out.push(m[0].trim());
    else if (!m[2] && n >= 100000) out.push(m[0].trim());
  }
  return out;
}

/** The scene the video opens on (role "hook", else the first) and the one it closes on. */
const hookOf = (scenes) => scenes.find((s) => s.role === "hook") || scenes[0];
const closerOf = (scenes) => scenes[scenes.length - 1];

/** Does the closer ask for the action? With a story CTA: most of its words; without: a call verb. */
export function hasCta(say, cta) {
  const key = normWords(cta).filter((w) => !STOP.has(w) && w.length > 2);
  const got = new Set(normWords(say));
  if (key.length)
    return key.filter((w) => got.has(w)).length / key.length >= 0.6;
  return /\b(try|get|start|apply|join|download|sign up|book|request|visit|install|grab)\b/i.test(
    String(say || ""),
  );
}

/** Strings the viewer reads on a scene's screen (keys that aren't art prompts, ids or styling). */
const SKIP_KEYS =
  /^(type|say|prompt|imagePrompt|outName|seed|src|surface|tone|layout|motion|mode|variant|kind|color|icon|id|accent|emphasis)$/;
export function screenStrings(v, key = "") {
  if (SKIP_KEYS.test(key)) return [];
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap((x) => screenStrings(x, key));
  if (v && typeof v === "object")
    return Object.entries(v).flatMap(([k, x]) => screenStrings(x, k));
  return [];
}
const flat = (s) => normWords(s).join(" ");

/**
 * Measurable copy problems, as [{kind, scene, message}]. kinds: "long-scene", "length", "filler",
 * "raw-number", "repeat", "hook", "closer", "screen-echo".
 */
export function copyLint(sb, budget) {
  const scenes = sb?.scenes || [];
  if (!scenes.length) return [];
  const b =
    budget ||
    copyBudget(null, sb.story?.targetSec, {
      scenes: scenes.length,
      cta: sb.story?.cta,
    });
  const out = [];
  const add = (kind, scene, message) =>
    out.push({
      kind,
      scene,
      message: scene ? `scene ${scene}: ${message}` : message,
    });
  const hook = hookOf(scenes);
  const closer = closerOf(scenes);

  scenes.forEach((s, i) => {
    const id = s.id ?? i + 1;
    const w = words(s.say);
    const limit = lineLimit(s, b, hook, closer);
    if (s !== hook && s !== closer && w > limit)
      add(
        "long-scene",
        id,
        `${w} words; the reference runs about ${b.wordsPerScene} a scene (cut to ${limit} or fewer)`,
      );
    if (s === hook && w > limit)
      add("hook", id, `the hook is ${w} words; keep it to ${limit} or fewer`);
    if (s === closer && w > limit)
      add(
        "closer",
        id,
        `the closer is ${w} words; the promise in ${CLOSER_PROMISE_WORDS} or fewer, then the call to action`,
      );
    const filler = [
      ...new Set(
        (String(s.say || "").match(fillerRe) || []).map((x) => x.toLowerCase()),
      ),
    ];
    if (filler.length)
      add(
        "filler",
        id,
        `filler "${filler.join('", "')}": say the concrete thing instead`,
      );
    const raw = rawNumbers(s.say);
    if (raw.length)
      add(
        "raw-number",
        id,
        `"${raw.join('", "')}" in the voice line: use human units (48.6 GB, 498k)`,
      );
    if (s.screen) {
      const shown = screenStrings(s.screen);
      const rawShown = [...new Set(shown.flatMap(rawNumbers))];
      if (rawShown.length)
        add(
          "raw-number",
          id,
          `"${rawShown.join('", "')}" on screen: use human units (48.6 GB, 498k)`,
        );
      const said = flat(s.say);
      // The hook's typed question is meant to be read as it is spoken.
      if (
        s !== hook &&
        words(s.say) >= 5 &&
        shown.some((t) => flat(t) === said)
      )
        add(
          "screen-echo",
          id,
          "the on-screen text repeats the voice line word for word; show the key words or the proof instead",
        );
    }
  });

  // The same phrase in two scenes reads as padding. The closer may repeat the core promise.
  const promise = new Set(
    normWords(sb.story?.corePromise).filter((w) => !STOP.has(w)),
  );
  const seen = new Map();
  scenes.forEach((s, i) => {
    const id = s.id ?? i + 1;
    const repeats = new Map(); // earlier scene → phrases
    for (const g of trigrams(s.say)) {
      if (s === closer && g.split(" ").some((w) => promise.has(w))) continue;
      if (!seen.has(g)) seen.set(g, id);
      else if (seen.get(g) !== id)
        repeats.set(seen.get(g), [...(repeats.get(seen.get(g)) || []), g]);
    }
    for (const [from, phrases] of repeats)
      add(
        "repeat",
        id,
        `repeats "${phrases.slice(0, 2).join('", "')}" from scene ${from}: one fact, one scene`,
      );
  });

  if (!hasCta(closer.say, sb.story?.cta))
    add(
      "closer",
      closer.id ?? scenes.length,
      `the closer doesn't ask for the action${sb.story?.cta ? ` ("${sb.story.cta}")` : ""}`,
    );

  const est = narrationSec(sb);
  if (est > b.maxSec || est < b.minSec) {
    add(
      "length",
      null,
      `about ${est} s of narration for a ${b.targetSec} s target (aim for ${Math.round(b.minSec)}–${Math.round(b.maxSec)} s, about ${b.totalWords} words in all)`,
    );
  }
  return out;
}

/** Distance from the budget, in words: 0 when every line and the total fit. */
export function budgetGap(sb, budget) {
  const scenes = sb?.scenes || [];
  if (!scenes.length) return 0;
  const hook = hookOf(scenes);
  const closer = closerOf(scenes);
  let gap = 0;
  for (const s of scenes) {
    const limit = lineLimit(s, budget, hook, closer);
    gap += Math.max(0, words(s.say) - limit);
  }
  const est = narrationSec(sb);
  if (est > budget.maxSec) gap += (est - budget.maxSec) * WORDS_PER_SEC;
  if (est < budget.minSec) gap += (budget.minSec - est) * WORDS_PER_SEC;
  return Math.round(gap);
}
