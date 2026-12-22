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
const WORD = Object.keys({ ...SMALL, ...TENS, ...LARGE }).join("|");
const SPELLED = new RegExp(
  `(?<![\\w-]|\\d\\s)(?:${WORD})(?:(?:-|\\s+(?:and\\s+)?)(?:${WORD}))*(?![\\w])|\\btwice(?=\\s+(?:as|the)\\b)`,
  "gi",
);
/** After a small number, these words mean it doesn't count anything ("a six over cover", "two of you"). */
const NOT_A_UNIT =
  /^(a|an|and|as|at|by|for|from|in|into|is|of|off|on|or|over|the|to|with)$/i;

function spelledValue(text) {
  if (/^twice$/i.test(text)) return 2;
  let total = 0;
  let current = 0;
  for (const w of text.toLowerCase().split(/[\s-]+/)) {
    if (w in SMALL) current += SMALL[w];
    else if (w in TENS) current += TENS[w];
    else if (w === "hundred") current = (current || 1) * 100;
    else if (w in LARGE) {
      total += (current || 1) * LARGE[w];
      current = 0;
    }
  }
  return total + current;
}

/**
 * Written-out numbers in a text, in the shape of findNumbers. "one" and "zero" alone are everyday words, and two to
 * ten count only in front of what they measure ("ten hours", not "smash it for a six").
 * shortcut: spoken years ("twenty twenty-six") are read as a sum; write years as digits.
 */
const spelledNumbers = (text) =>
  [...String(text || "").matchAll(SPELLED)]
    .map((m) => ({
      index: m.index,
      text: m[0],
      value: spelledValue(m[0]),
      unit:
        text.slice(m.index + m[0].length).match(/^[\s-]+([a-z]+)/i)?.[1] || "",
    }))
    .filter(
      ({ text: t, value, unit }) =>
        value > 10 ||
        /^twice$/i.test(t) ||
        (value > 1 && unit && !NOT_A_UNIT.test(unit)),
    )
    .map(({ index, text: t, value, unit }) => ({
      index,
      text: t,
      digits: String(value),
      unit: unit.toLowerCase(),
      spelled: true,
    }));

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
    UNIT_SCALES.find(([re]) => re.test(unit))?.[1].includes(value / Number(n)),
  );

/**
 * Is this number in the research? Either as written, or as the human-unit rounding of a raw research
 * number ("48.6 GB" / "48.6 gigabytes" from "48,601,234,688 bytes", "498k" from "498,213").
 * `research` is lower-cased with commas removed.
 */
export function numberSourced({ digits, unit = "", spelled }, research) {
  if (hasNumber(research, digits)) return true;
  if (spelled && inOtherForm(Number(digits), research)) return true;
  const scales = UNIT_SCALES.find(([re]) => re.test(unit))?.[1];
  const n = Number(digits);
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

/** All research text, normalised for number lookup (lower case, no thousands commas). */
export const researchText = (sources) =>
  Object.values(sources).join("\n").toLowerCase().replace(/,/g, "");

/** Numbers in a voice line that the research doesn't contain. */
export const unsourcedNumbers = (say, research) =>
  findNumbers(say).filter((n) => !numberSourced(n, research));
