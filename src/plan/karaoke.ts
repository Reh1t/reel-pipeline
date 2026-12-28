/** caption.karaoke's pure parts (timing, chunking, script and font coverage), free of Remotion so `node --test` runs them. */
import { withDefaults } from "./registry.ts";
import type { ShotWord } from "./types";

export type TimedWord = { text: string; start: number; end: number }; // frames from the shot's start
export type CaptionPage = { lines: TimedWord[][]; from: number; to: number };

/** The shot's words in frames: its word timings when given, else the say's words spread evenly over the shot. */
export function timedWords(
  say: string,
  words: readonly ShotWord[] | undefined,
  fps: number,
  durationInFrames: number,
): TimedWord[] {
  const timed = (words ?? []).filter((w) => w.text.trim());
  if (timed.length)
    return timed.map((w) => {
      const start = Math.max(0, Math.round(w.startSec * fps));
      return {
        text: w.text.trim(),
        start,
        end: Math.max(start + 1, Math.round(w.endSec * fps)),
      };
    });
  const raw = say.split(/\s+/).filter(Boolean);
  const span = Math.max(raw.length, durationInFrames - 0.3 * fps); // the voice ends before the cut
  return raw.map((text, i) => ({
    text,
    start: Math.round((span * i) / raw.length),
    end: Math.round((span * (i + 1)) / raw.length),
  }));
}

const CLOSERS = `["')\\]”’»]?$`;
const CLAUSE_END = new RegExp(`(?:[,;:،؛…]|\\.\\.\\.)${CLOSERS}`);
const SENTENCE_END = new RegExp(`[.!?؟۔]${CLOSERS}`);
// "Dr.", "J." and "U.S." end in a full stop but not a sentence
const NOT_AN_END =
  /^(?:(?:\p{L}\.){2,}|(?:\p{Lu}|Mr|Mrs|Ms|Dr|Prof|St|Jr|Sr|Inc|Ltd|Co|No|Fig|vs|etc|approx)\.)$/u;

// Words that open a sentence and are no surname: "Plan A. Then" is two sentences, "J. Smith" one name
const OPENER =
  /^["'([“‘«]*(?:The|An?|This|That|These|Those|It|It['’]s|He|She|We|You|They|I|My|Your|Our|His|Her|Their|And|But|Or|So|If|When|While|Then|Now|Here|There|What|Why|How|Who|Where|Which|In|On|At|For|From|With|To|No|Not|Yes|Just|All|Every|Each|One)[,:]?$/;

/** Does the sentence end at `word` ("A." or "No."), going by the next word? A number after "No." means "number". */
const opensNext = (word: string, next: string) =>
  word === "No."
    ? /^["'([“‘«]*\p{Lu}/u.test(next)
    : /^\p{Lu}\.$/u.test(word) && OPENER.test(next);

/**
 * Lines of at most `perLine` words (a clause or sentence end closes a line early), pages of at most `maxLines`
 * lines (a sentence end closes a page early). A page shows from its first word until the next page's first word.
 */
export function chunkPages(
  words: readonly TimedWord[],
  perLine: number,
  maxLines: number,
  durationInFrames: number,
): CaptionPage[] {
  const pages: TimedWord[][][] = [];
  let page: TimedWord[][] = [];
  let line: TimedWord[] = [];
  const closeLine = () => {
    if (line.length) page.push(line);
    line = [];
  };
  const closePage = () => {
    closeLine();
    if (page.length) pages.push(page);
    page = [];
  };
  for (const [i, w] of words.entries()) {
    line.push(w);
    if (
      SENTENCE_END.test(w.text) &&
      !CLAUSE_END.test(w.text) &&
      (!NOT_AN_END.test(w.text) || opensNext(w.text, words[i + 1]?.text ?? ""))
    )
      closePage();
    else if (line.length >= perLine || CLAUSE_END.test(w.text)) {
      closeLine();
      if (page.length >= maxLines) closePage();
    }
  }
  closePage();
  return pages.map((lines, i) => ({
    lines,
    from: i === 0 ? 0 : lines[0][0].start,
    to: i + 1 < pages.length ? pages[i + 1][0][0].start : durationInFrames,
  }));
}

/** The page on screen at `frame` (the last one after the voice ends), or null when there are no words. */
export const pageAt = (pages: readonly CaptionPage[], frame: number) =>
  pages.find((p) => frame >= p.from && frame < p.to) ?? pages.at(-1) ?? null;

/** The word highlighted at `frame`: the last word that has started (it stays lit through a pause), or null before the first. */
export function activeWord(
  words: readonly TimedWord[],
  frame: number,
): TimedWord | null {
  let lit: TimedWord | null = null;
  for (const w of words) if (w.start <= frame) lit = w;
  return lit;
}

const HEBREW = /[\u0590-\u05FF\uFB1D-\uFB4F]/;
const RTL_CHAR = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;

/** True when most letters are Arabic script (Urdu, Arabic, Persian) or Hebrew, so "Acme ایک آسان ایپ" reads right to left. */
export function isRtl(text: string): boolean {
  const letters = [...text].filter((c) => /\p{L}/u.test(c));
  return letters.filter((c) => RTL_CHAR.test(c)).length * 2 > letters.length;
}

// Letters Urdu uses and Arabic does not: ٹ ڈ ڑ ں ھ ہ ۂ ۃ ے ۓ
const URDU_ONLY = /[\u0679\u0688\u0691\u06BA\u06BE\u06C1-\u06C3\u06D2\u06D3]/;
const ARABIC_SCRIPT =
  /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

/**
 * The vendored fonts for the text's scripts: Noto Nastaliq Urdu when an Urdu-only letter appears, Noto Naskh Arabic for
 * other Arabic script, Noto Sans Hebrew for Hebrew; none for Latin. A short Urdu line may have no Urdu-only letter:
 * set the block's `font` for the film.
 */
export function scriptFonts(text: string): string[] {
  const fonts: string[] = [];
  if (URDU_ONLY.test(text)) fonts.push("Noto Nastaliq Urdu");
  else if (ARABIC_SCRIPT.test(text)) fonts.push("Noto Naskh Arabic");
  if (HEBREW.test(text)) fonts.push("Noto Sans Hebrew");
  return fonts;
}

type Face = { family: string; unicodeRange: string };

const inRange = (cp: number, unicodeRange: string) =>
  unicodeRange.split(",").some((part) => {
    const [lo, hi = lo] = part.trim().replace(/^U\+/i, "").split("-");
    return cp >= parseInt(lo, 16) && cp <= parseInt(hi, 16);
  });

/**
 * The characters of `text` that no loaded face of `families` covers (whitespace aside), so a caption shows a placeholder
 * naming them instead of drawing tofu. shortcut: checks each face's declared unicode-range, not the font's own glyph table;
 * read the woff2 cmap if a subset ever drops letters inside its range.
 */
export function uncoveredChars(
  text: string,
  families: readonly string[],
  faces: readonly Face[],
): string[] {
  const ranges = faces
    .filter((f) => families.includes(f.family))
    .map((f) => f.unicodeRange);
  return [...new Set(text.replace(/\s/g, ""))].filter(
    (c) => !ranges.some((r) => inRange(c.codePointAt(0) ?? 0, r)),
  );
}

/**
 * True for an uncovered character that fails the render: emoji, picture symbols and letters of other scripts. Latin
 * letters (Vietnamese) and maths signs may fall back to a system font. A plan's check finds them first, by the same
 * rule: undrawable() in studio_api/typefaces.py.
 */
export const noFallback = (char: string) =>
  /\p{So}|[^\P{L}\p{Script=Latin}]/u.test(char);

/**
 * Shorts caption looks. Each sets params (a param the plan sets still wins) and how words are drawn: `stroke` (outline
 * width in em), `upper`, `reveal` (a word appears, popping in, as it is spoken), `weight`, `shadow`.
 * Sizes are px at a 1080 px short side: in 9:16, 84 is a word about 4.5% of the frame's height.
 */
export const CAPTION_STYLES = {
  outline: {
    size: 84,
    color: "#FFFFFF",
    highlight: "#FFFFFF",
    box: false,
    wordsPerLine: 3,
    lines: 1,
    look: {
      stroke: 0.2,
      upper: false,
      reveal: true,
      weight: "800",
      shadow: true,
    },
  },
  clean: {
    size: 58,
    color: "#FFFFFF",
    highlight: "#FFFFFF",
    box: false,
    wordsPerLine: 4,
    lines: 1,
    look: {
      stroke: 0.12,
      upper: false,
      reveal: false,
      weight: "800",
      shadow: true,
    }, // the edge reads on white too
  },
  box: {
    size: 72,
    color: "#C7C7CC",
    highlight: "#FFFFFF",
    box: true,
    wordsPerLine: 3,
    lines: 2,
    look: {
      stroke: 0,
      upper: false,
      reveal: false,
      weight: "800",
      shadow: false,
    },
  },
  punch: {
    size: 120,
    color: "#FFFFFF",
    highlight: "#FFFFFF",
    box: false,
    wordsPerLine: 2,
    lines: 1,
    look: {
      stroke: 0.16,
      upper: true,
      reveal: true,
      weight: "800",
      shadow: true,
    },
  },
} as const;

export type CaptionLook =
  (typeof CAPTION_STYLES)[keyof typeof CAPTION_STYLES]["look"];

/** The style's preset, or null for "" and unknown names (today's caption). */
export const captionStyle = (style: unknown) => {
  const name = typeof style === "string" ? style.trim().toLowerCase() : ""; // a model may write "Punch"
  return Object.hasOwn(CAPTION_STYLES, name)
    ? CAPTION_STYLES[name as keyof typeof CAPTION_STYLES]
    : null;
};

/** A caption layer's params: the block's defaults, then its style's preset, then what the plan set. */
export function captionParams<T extends Record<string, unknown>>(
  defaults: T,
  raw: Record<string, unknown>,
): T {
  const preset: Record<string, unknown> = captionStyle(raw.style) ?? {};
  // the block's own keys only: the preset's `look` is not a param
  const base = Object.fromEntries(
    Object.entries(defaults).map(([k, d]) => [k, preset[k] ?? d]),
  );
  // one string ("new room") is a list of one: withDefaults would drop it against the [] default
  const emphasis =
    typeof raw.emphasis === "string" ? [raw.emphasis] : raw.emphasis;
  return withDefaults(base as T, { ...raw, emphasis });
}

// A word without its surrounding punctuation, any case; curly apostrophes read as straight ones.
const bare = (w: string) =>
  w
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/^[^\p{L}\p{N}\p{M}]+|[^\p{L}\p{N}\p{M}]+$/gu, ""); // marks stay: "को" is not "की"

// A word without its sentence punctuation only: "C++," -> "c++", "$5." -> "$5".
const literal = (w: string) =>
  w
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/^["'\u201C\u201D([]+|[.,!?;:"'\u201C\u201D)\]]+$/g, "");

/**
 * A test for the plan's `emphasis` words: whole words, any case, punctuation ignored; "Maya" also marks "Maya's"
 * (a possessive; contractions like "let's" or "that's" are not forms of "let" or "that"), and "well" marks "well-known".
 * Each word of an entry is marked on its own ("new room" marks every "new" and "room"). An entry holding symbols
 * ("C++", ".NET", "$5", "5%") marks only that exact form, never the bare word.
 */
// words whose "'s" is "is"/"us"/"has", not a possessive: "let's" is not a form of "let"
const CONTRACTED = new Set(
  "let that it he she what there here who where how when why".split(" "),
);

export function emphasized(list: unknown): (word: string) => boolean {
  // a non-list (an object passes the type check of withDefaults) marks nothing: never throw mid-render
  const items: unknown[] = Array.isArray(list) ? list : [];
  const words = items
    .flatMap((e) =>
      typeof e === "string" || (typeof e === "number" && Number.isFinite(e))
        ? String(e).split(/\s+/) // a model may write [2024] for "2024"
        : [],
    )
    .filter((w) => bare(w));
  // a real symbol ("C++", "$5", "5%", ".NET"), not markdown or an ellipsis ("**now**", "Wait…", "...and")
  const symbolic = (w: string) => /[+$%#&@]|^\.\p{L}/u.test(w);
  const exact = new Set(words.filter(symbolic).map(literal));
  const marked = new Set(words.filter((w) => !symbolic(w)).map(bare));
  return (word) => {
    if (exact.has(literal(word))) return true;
    const b = bare(word);
    // "Maya" marks "Maya's" (a possessive); "let" never marks the contraction "let's"
    const stem = b.replace(/'s$/, "");
    return (
      (stem !== b && !CONTRACTED.has(stem) && marked.has(stem)) ||
      marked.has(b) ||
      b.split(/[-–—/…]+/).some((part) => marked.has(bare(part)))
    );
  };
}
