/**
 * Numbers in a text, and whether the research contains them ("facts come from the research").
 * Pure code with no Node imports: the studio and the web page (site/) both use it.
 */

/** True when `digits` appears in `text` as a number of its own ("48" matches "48.6 GB", not "248"). */
const NUMBER_WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];
export const hasNumber = (text, digits) => {
  const escaped = digits.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); // every regex character, not only "."
  if (new RegExp(`(^|[^\\d.])${escaped}(?!\\d)`).test(text)) return true;
  // Small numbers are often written out in the research ("zero bytes", "two seconds").
  const word = NUMBER_WORDS[Number(digits)];
  return (
    Boolean(word) &&
    /^\d+$/.test(digits) &&
    new RegExp(`\\b${word}\\b`, "i").test(text)
  );
};
/** Spelled small numbers as digits ("nine off six" → "9 off 6"), so texts compare alike. */
// shortcut: "one" as a pronoun becomes "1" too; harmless for similarity, not for display text.
export const numbersAsDigits = (text) =>
  String(text || "").replace(
    new RegExp(`\\b(${NUMBER_WORDS.join("|")})\\b`, "gi"),
    (w) => String(NUMBER_WORDS.indexOf(w.toLowerCase())),
  );
export const numbersIn = (s) =>
  (String(s || "").match(/\d[\d,.]*\s*(?:%|x|k|m|b|gb|tb|ms)?/gi) || []).map(
    (n) => n.trim(),
  );

const SMALL = Object.fromEntries(
  (
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen " +
    "sixteen seventeen eighteen nineteen"
  )
    .split(" ")
    .map((w, i) => [w, i]),
);
const TENS = Object.fromEntries(
  "twenty thirty forty fifty sixty seventy eighty ninety"
    .split(" ")
    .map((w, i) => [w, (i + 2) * 10]),
);
const LARGE = { hundred: 100, thousand: 1e3, million: 1e6, billion: 1e9 };
const UNDER_100 = Object.keys({ ...SMALL, ...TENS }).join("|");
const BIG = Object.keys(LARGE).join("|");
const WORD = `${UNDER_100}|${BIG}`;
const SPELLED = new RegExp(
  `(?<![\\w-]|\\d\\s)(?:half[\\s-]+(?:an?[\\s-]+)?(?:${BIG})|(?:${WORD})(?:(?:-|\\s+(?:and\\s+)?)(?:${WORD}))*` +
    `(?:(?:\\s+point(?:[\\s-]+(?:${UNDER_100}))+|[\\s-]+and[\\s-]+a[\\s-]+half)(?:[\\s-]+(?:${BIG}))?)?)(?!\\w)` +
    `|\\btwice(?=\\s+(?:as|the)\\b)`,
  "gi",
);
const RANK = "(?:first|third|fourth|fifth|sixth|seventh|eighth|ninth)"; // "second" can be time, so it counts
const HYPHEN_NAME = new RegExp(`^-(?:way|factor|${RANK})\\b(?!-)`, "i");
const SPACED_RANK = new RegExp(
  `^\\s${RANK}(?=\\s+(?:of|century)\\b|\\s*(?:[.,;:!?]|$))`,
  "i",
);
/** Is this number only part of a name or a rank ("two-way", "twenty-first", "the twenty first of May")? */
const isName = (number, after) =>
  HYPHEN_NAME.test(after) || (/ty$/i.test(number) && SPACED_RANK.test(after));
/** After a small number, these words mean it doesn't count anything ("a six over cover", "two of you"). */
const NOT_A_UNIT =
  /^(a|an|and|as|at|but|by|factor|for|from|if|in|into|is|it|of|off|on|or|over|so|that|the|then|they|to|way|we|when|which|with|you)$/i;

/** The numbers in a run of number words: "two hundred and fifty" → [250], "twenty twenty-six" → [20, 26]. */
function wordValues(text) {
  const values = [];
  let total = 0;
  let current = null; // null: nothing said since the last large word
  const next = () => {
    if (total || current !== null) values.push(total + (current || 0));
    total = 0;
    current = null;
  };
  for (const w of text.toLowerCase().split(/[\s-]+/)) {
    const n = SMALL[w] ?? TENS[w];
    if (n !== undefined) {
      const room = current ? (current % 100 ? 10 : 100) : Infinity;
      const fits =
        current === null ||
        (n > 0 &&
          current > 0 &&
          n < room &&
          current % 10 === 0 &&
          current % 100 !== 10);
      if (!fits) next();
      current = (current || 0) + n;
    } else if (w === "hundred") current = (current ?? 1) * 100;
    else if (w in LARGE) {
      total += (current ?? 1) * LARGE[w];
      current = null;
    }
  }
  next();
  return values;
}

/** Digits for a written-out number, and its parts when it is spoken in parts ("twenty-four seven" → 24 and 7). */
function spelledDigits(text) {
  if (/^twice$/i.test(text)) return { digits: "2", parts: [] };
  const words = text.toLowerCase().split(/[\s-]+/);
  const scale = LARGE[words.at(-1)] ?? 1;
  if (words[0] === "half") return { digits: String(scale / 2), parts: [] };
  const [whole, decimals] = text.split(
    /[\s-]+(?:point|and[\s-]+a(?=[\s-]+half))[\s-]+/i,
  );
  const parts = wordValues(whole).map(String);
  if (!decimals) return { digits: parts.join(""), parts };
  const n = Number(parts.join(""));
  // "two and a half" adds 0.5, "a million and a half" adds half a million.
  const value = /^half/i.test(decimals)
    ? (n +
        (LARGE[
          whole
            .toLowerCase()
            .split(/[\s-]+/)
            .at(-1)
        ] ?? 1) /
          2) *
      scale
    : Number(
        `${n}.${wordValues(decimals.replace(new RegExp(`\\s+(${BIG})$`, "i"), "")).join("")}`,
      ) * scale;
  return { digits: String(Number(value.toPrecision(12))), parts: [] };
}

/**
 * Written-out numbers in a text, in the shape of findNumbers. "one" and "zero" alone are everyday words, and two to
 * ten count only in front of what they measure ("ten hours", not "smash it for a six").
 */
const spelledNumbers = (text) =>
  [...String(text || "").matchAll(SPELLED)]
    .map((m) => ({
      index: m.index,
      text: m[0],
      ...spelledDigits(m[0]),
      unit: (
        text.slice(m.index + m[0].length).match(/^[\s-]+([a-z]+)/i)?.[1] || ""
      ).toLowerCase(),
    }))
    .filter(
      ({ text: t, digits, unit }) =>
        !/^fifty[\s-]fifty$/i.test(t) &&
        (Number(digits) > 10 ||
          /^twice$|^half\b|[\s-](?:point|half)\b/i.test(t) ||
          (Number(digits) > 1 && unit && !NOT_A_UNIT.test(unit))),
    );

/** A time of day ("3 AM", "11:30 p.m.", "7 o'clock") sets a scene; it isn't a claim to source. */
const CLOCK_AFTER = /^(?::[0-5]\d)?\s*(?:[ap]\.?m\b\.?|o['’]clock\b)/i;
const isClockTime = (s, { index, text, digits }) =>
  /^\d{1,2}$/.test(digits) &&
  ((Number(digits) <= 24 && CLOCK_AFTER.test(s.slice(index + text.length))) ||
    /\d{1,2}:$/.test(s.slice(Math.max(0, index - 3), index)));

/** Numbers in a text with the word after them: [{text, digits, unit}] ("48.6 gigabytes" → "48.6", "gigabytes"). */
export const findNumbers = (s) =>
  [
    ...[
      ...String(s || "").matchAll(
        /(?<![\w.])(\d[\d,]*(?:\.\d+)?)(?:\s*([A-Za-z]+))?/g,
      ),
    ].map((m) => ({
      index: m.index,
      text: m[1],
      digits: m[1].replace(/,/g, ""),
      unit: (m[2] || "").toLowerCase(),
    })),
    ...spelledNumbers(s),
  ]
    .filter(
      (n) =>
        !isName(n.text, String(s).slice(n.index + n.text.length)) &&
        !isClockTime(String(s), n),
    )
    .sort((a, b) => a.index - b.index)
    .map(({ index: _, ...n }) => n);

const UNIT_SCALES = [
  [/^(k|thousand)$/, [1e3]],
  [/^(kb|kilobytes?)$/, [1e3, 1024]],
  [/^(m|mn|million|millions)$/, [1e6]],
  [/^(mb|megabytes?)$/, [1e6, 1024 ** 2]],
  [/^(b|bn|billion|billions)$/, [1e9]],
  [/^(gb|gigabytes?)$/, [1e9, 1024 ** 3]],
  [/^(tb|terabytes?)$/, [1e12, 1024 ** 4]],
];

/** Does the research hold this value in words ("fifty"), or shortened ("10k", "1 million")? */
const inOtherForm = (value, research) =>
  spelledNumbers(research).some((n) => Number(n.digits) === value) ||
  [...research.matchAll(/(\d+(?:\.\d+)?)\s*([a-z]+)/g)].some(([, n, unit]) =>
    UNIT_SCALES.find(([re]) => re.test(unit))?.[1].some(
      (sc) => Math.abs(value / Number(n) / sc - 1) < 1e-9,
    ),
  );

/**
 * Is this number in the research? Either as written, or as the human-unit rounding of a raw research
 * number ("48.6 GB" / "48.6 gigabytes" from "48,601,234,688 bytes", "498k" from "498,213").
 * `research` is lower-cased with commas removed.
 */
export function numberSourced({ digits, unit = "", parts }, research) {
  if (hasNumber(research, digits)) return true;
  if (parts?.length > 1 && parts.every((p) => hasNumber(research, p)))
    return true;
  // A price is spoken in parts too: "nineteen ninety-nine" is 19.99, "ninety-nine cents" is the .99 of a price.
  if (
    parts?.length > 1 &&
    /^[1-9]\d$/.test(parts.at(-1)) &&
    hasNumber(research, digits.replace(/(\d\d)$/, ".$1"))
  )
    return true;
  if (
    /^cents?$/.test(unit) &&
    /^\d{1,2}$/.test(digits) &&
    new RegExp(`\\.${digits.padStart(2, "0")}(?!\\d)`).test(research)
  )
    return true;
  const scales = UNIT_SCALES.find(([re]) => re.test(unit))?.[1];
  const n = Number(digits);
  if ([1, ...(scales ?? [])].some((sc) => inOtherForm(n * sc, research)))
    return true;
  if (!scales || !n) return false;
  const half = 0.5 * 10 ** -(digits.split(".")[1] || "").length;
  return (research.match(/\d+(?:\.\d+)?/g) || []).some((x) => {
    const v = Number(x);
    return (
      v >= 1000 &&
      scales.some((sc) => Math.abs(v / sc - n) <= Math.max(half, n * 0.02))
    );
  });
}

/** Arabic and Urdu digits and separators as 0-9, "." and ",". */
const plainDigits = (text) =>
  String(text || "")
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => d.charCodeAt(0) & 15)
    .replace(/\u066b/g, ".")
    .replace(/\u066c/g, ",");

/** All research text, normalised for number lookup (lower case, no thousands commas). */
export const researchText = (sources) =>
  plainDigits(Object.values(sources).join("\n"))
    .toLowerCase()
    .replace(/,/g, "");

/** Numbers in a voice line that the research doesn't contain. */
export const unsourcedNumbers = (say, research) =>
  findNumbers(plainDigits(say)).filter((n) => !numberSourced(n, research));
