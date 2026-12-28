// caption.karaoke's pure parts (src/plan/karaoke.ts): word timing, line and page chunking, the lit word, RTL and fonts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { FONT_FACES } from "../../src/fontManifest.ts";
import { hexToRgba, isLightHex } from "../../src/theme.ts";
import {
  CAPTION_STYLES,
  activeWord,
  captionParams,
  chunkPages,
  emphasized,
  isRtl,
  pageAt,
  noFallback,
  scriptFonts,
  timedWords,
  uncoveredChars,
} from "../../src/plan/karaoke.ts";

const texts = (page) => page.lines.map((l) => l.map((w) => w.text).join(" "));

test("word timings from the plan become frames; empty words are dropped", () => {
  const w = timedWords(
    "ignored",
    [
      { text: "Hello", startSec: 0.1, endSec: 0.4 },
      { text: " ", startSec: 0.4, endSec: 0.5 },
      { text: "world", startSec: 0.5, endSec: 0.5 },
    ],
    30,
    90,
  );
  assert.deepEqual(w, [
    { text: "Hello", start: 3, end: 12 },
    { text: "world", start: 15, end: 16 }, // never zero frames long
  ]);
});

test("without timings the say's words share the shot evenly, ending before the cut", () => {
  const w = timedWords("one two three", undefined, 30, 99); // 99 frames minus a 0.3 s tail
  assert.deepEqual(
    w.map((x) => x.start + "-" + x.end),
    ["0-30", "30-60", "60-90"],
  );
});

test("lines hold perLine words, pages two lines; sentence ends close a page, commas a line", () => {
  const words = timedWords(
    "This is fast, simple and very safe to use. Try it today",
    undefined,
    30,
    300,
  );
  const pages = chunkPages(words, 4, 2, 300);
  assert.deepEqual(pages.map(texts), [
    ["This is fast,", "simple and very safe"],
    ["to use."],
    ["Try it today"],
  ]);
  assert.equal(pages[0].from, 0);
  assert.equal(pages[0].to, pages[1].from);
  assert.equal(pages.at(-1).to, 300);
});

test("Dr., U.S. and ... don't end a page; a quote after a stop does; Urdu ۔ and ، work like . and ,", () => {
  const w = timedWords(
    "Dr. J. Smith of Acme Inc. met U.S. officials. Wait... what?! “Stop.” ایک، دو تین۔ چار",
    undefined,
    30,
    300,
  );
  assert.deepEqual(chunkPages(w, 4, 2, 300).map(texts), [
    ["Dr. J. Smith of", "Acme Inc. met U.S."],
    ["officials."],
    ["Wait...", "what?!"],
    ["“Stop.”"],
    ["ایک،", "دو تین۔"],
    ["چار"],
  ]);
});

test("a single capital or No. ends a sentence when the next word opens a new one", () => {
  const pages = (say) =>
    chunkPages(timedWords(say, undefined, 30, 300), 4, 2, 300).map((p) =>
      texts(p).join(" "),
    );
  assert.deepEqual(pages("Pick plan A. Then ship."), [
    "Pick plan A.",
    "Then ship.",
  ]);
  assert.deepEqual(pages("Too slow? No. It is instant."), [
    "Too slow?",
    "No.",
    "It is instant.",
  ]);
  for (const name of ["Ask J. Smith today", "Ask J. A. Smith", "Pick No. 5"])
    assert.deepEqual(pages(name), [name]); // an initial, a number
});

test("the lit word is the last one started, and stays lit through a pause", () => {
  const words = [
    { text: "a", start: 0, end: 5 },
    { text: "b", start: 10, end: 15 },
  ];
  assert.equal(activeWord(words, 0).text, "a");
  assert.equal(activeWord(words, 7).text, "a");
  assert.equal(activeWord(words, 10).text, "b");
  assert.equal(activeWord([{ text: "a", start: 4, end: 9 }], 2), null);
  const pages = chunkPages(words, 1, 1, 30);
  assert.equal(pageAt(pages, 12), pages[1]);
  assert.equal(pageAt(pages, 99), pages[1]);
  assert.equal(pageAt([], 0), null);
});

test("RTL and script fonts: most letters decide; Urdu letters pick Nastaliq, other Arabic Naskh", () => {
  assert.equal(isRtl("Acme ایک آسان ایپ ہے"), true); // most letters decide
  assert.equal(isRtl("«۲» هذا سهل"), true); // punctuation and digits are skipped
  assert.equal(isRtl("שלום Acme"), false); // four letters each: a tie reads left to right
  assert.equal(isRtl("זה קל עם Acme"), true);
  assert.equal(isRtl("Get Acme ایک"), false);
  assert.deepEqual(scriptFonts("یہ بہت آسان ہے"), ["Noto Nastaliq Urdu"]);
  assert.deepEqual(scriptFonts("هذا سهل جدا"), ["Noto Naskh Arabic"]);
  assert.deepEqual(scriptFonts("سهل שלום"), [
    "Noto Naskh Arabic",
    "Noto Sans Hebrew",
  ]); // every script in the line gets its font
  assert.deepEqual(scriptFonts("Fast and safe"), []);
});

test("the render refuses the same characters as the plan check (tests/fixtures/glyphs.json, also in test_plan.py)", () => {
  const { drawn, refused } = JSON.parse(
    readFileSync("tests/fixtures/glyphs.json", "utf8"),
  );
  const fails = (text) =>
    uncoveredChars(text, [...scriptFonts(text), "Inter"], FONT_FACES).filter(
      noFallback,
    );
  for (const text of drawn) assert.deepEqual(fails(text), [], text);
  for (const [text, chars] of Object.entries(refused))
    assert.deepEqual(fails(text), chars, text);
  // vendored now, so no system font draws them
  assert.deepEqual(uncoveredChars("Łİğ₹→✓", ["Inter"], FONT_FACES), []);
});

test("a character no vendored face covers is reported, so the block shows a placeholder instead of tofu", () => {
  assert.deepEqual(uncoveredChars("Fast — safe", ["Inter"], FONT_FACES), []);
  assert.deepEqual(
    uncoveredChars(
      "یہ بہت آسان ہے۔",
      ["Inter", "Noto Nastaliq Urdu"],
      FONT_FACES,
    ),
    [],
  );
  assert.deepEqual(uncoveredChars("یہ", ["Inter"], FONT_FACES), ["ی", "ہ"]);
  assert.deepEqual(uncoveredChars("Hi 🚀", ["Inter"], FONT_FACES), ["🚀"]);
  assert.equal(uncoveredChars("Hi", ["Arial"], FONT_FACES).length, 2); // not vendored
  for (const f of FONT_FACES) assert.ok(existsSync(`public/${f.file}`), f.file); // and every face's file is there
});

const DEFAULTS = JSON.parse(
  readFileSync("src/plan/blocks.json", "utf8"),
).blocks.find((b) => b.id === "caption.karaoke").params;
const words = (n) =>
  Array.from({ length: n }, (_, i) => ({
    text: `w${i}`,
    start: i * 10,
    end: i * 10 + 9,
  }));

test("no style keeps today's caption: the block's own defaults, two lines", () => {
  const p = captionParams(DEFAULTS, {});
  assert.deepEqual(p, DEFAULTS);
  assert.equal(p.style, "");
  assert.equal(p.lines, 2);
  assert.equal(captionParams(DEFAULTS, { style: "nope" }).size, DEFAULTS.size); // unknown style: today's look
  assert.equal(
    captionParams(DEFAULTS, { style: " Punch " }).size,
    CAPTION_STYLES.punch.size,
  );
});

test("each style sets its chunk size: punch 1-2 words, the others at most 4 a line and 2 lines", () => {
  const most = {};
  for (const style of Object.keys(CAPTION_STYLES)) {
    const p = captionParams(DEFAULTS, { style });
    assert.ok(p.lines >= 1 && p.lines <= 2, style);
    assert.ok(p.wordsPerLine >= 1 && p.wordsPerLine <= 4, style);
    const pages = chunkPages(words(20), p.wordsPerLine, p.lines, 200);
    most[style] = Math.max(...pages.map((pg) => pg.lines.flat().length));
  }
  assert.deepEqual(most, { outline: 3, clean: 4, box: 6, punch: 2 });
  assert.ok(
    captionParams(DEFAULTS, { style: "punch" }).size >
      captionParams(DEFAULTS, { style: "outline" }).size,
  );
});

test("a param the plan sets wins over its style; a wrong type falls back to the style", () => {
  const p = captionParams(DEFAULTS, {
    style: "punch",
    wordsPerLine: 3,
    size: "big",
  });
  assert.equal(p.wordsPerLine, 3);
  assert.equal(p.size, CAPTION_STYLES.punch.size);
});

test("emphasis matches whole words, any case, around punctuation and curly quotes", () => {
  const hit = emphasized([
    "New room",
    "DON'T",
    "",
    2024,
    "  memories ",
    "को",
    {},
  ]);
  for (const w of [
    "NEW",
    "room,",
    "“Room”",
    "don’t",
    "Memories...",
    "(new)",
    "2024.",
    "को",
  ])
    assert.ok(hit(w), w);
  for (const w of ["newer", "rooms", "don", "5", "", "—", "की", "के"])
    assert.ok(!hit(w), w); // a Hindi vowel sign is part of the word
  assert.ok(!emphasized([])("anything"));
  for (const bad of [{ a: 1 }, null, 7, "a"]) assert.ok(!emphasized(bad)("a")); // never throws
  const name = emphasized(["Maya", "well", "it's", "simple"]);
  for (const w of [
    "Maya’s",
    "well-known",
    "WELL.",
    "it’s",
    "simple—really",
    "and/simple",
  ])
    assert.ok(name(w), w);
  for (const w of ["Mayan", "wellness", "it", "its"]) assert.ok(!name(w), w); // "it's" never marks every "it"
  const bare = emphasized(["let", "that"]);
  for (const w of ["let's", "That's", "let’s"]) assert.ok(!bare(w), w); // a contraction is not the bare word
  assert.ok(bare("let") && bare("That"));
  assert.deepEqual(captionParams(DEFAULTS, { emphasis: "new room" }).emphasis, [
    "new room",
  ]); // one string is a list of one
  assert.deepEqual(DEFAULTS.emphasis, []);
  assert.equal(DEFAULTS.emphasisColor, ""); // brand default: underline, no colour
});

test("colours with alpha are read by their colour: #FFFFFFEE is light, #000A dark", () => {
  assert.ok(isLightHex("#FFFFFFEE"));
  assert.ok(isLightHex("#FFFE"));
  assert.ok(!isLightHex("#000000CC"));
  assert.ok(!isLightHex("#000A"));
  assert.ok(isLightHex("#fff") && !isLightHex("#1C1C1E"));
  assert.equal(hexToRgba("#1C1C1E", 0.5), "rgba(28, 28, 30, 0.5)");
  assert.equal(hexToRgba("#1C1C1EFF", 1), "rgba(28, 28, 30, 1)");
  assert.equal(hexToRgba("nope", 1), "rgba(56, 189, 248, 1)"); // unchanged fallback
});

test("emphasis with symbols marks only that form; bare 4/8-letter words are not colours", () => {
  const m = emphasized(["C++", ".NET", "$5", "5%"]);
  for (const w of ["C++,", ".NET", "$5.", "5%"]) assert.ok(m(w), w);
  for (const w of ["C", "net", "5"]) assert.ok(!m(w), w);
  // markdown accents and ellipses are not symbols: they mark the plain word
  assert.ok(emphasized(["**now**"])("now"));
  assert.ok(emphasized(["Wait…"])("Wait,"));
  assert.ok(emphasized(["...and"])("and"));
  assert.equal(hexToRgba("face", 1), "rgba(56, 189, 248, 1)"); // unchanged fallback, not #FFAACC
  assert.ok(isLightHex("#FFFFFFEE"));
});
