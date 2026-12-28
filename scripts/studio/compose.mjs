/**
 * On-screen content ("screens") for each storyboard scene, made BEFORE the user approves.
 *
 * A storyboard scene says what the voice says and what the viewer sees. Its `screen` is the exact
 * content the scene type will show (titles, labels, numbers, commands, image prompts), written by
 * the local model from an example of that type plus the research. It lives in storyboard.json, so:
 *   - the user reads and edits the real on-screen text on the review page;
 *   - the approval hash covers it (approved = what will be rendered);
 *   - checkRenderable() runs the same schema and fact checks the renderer needs, so "Approve" stays
 *     locked until the storyboard can become a valid video.json. Nothing fails after approval.
 * scene.screenKey records what the screen was made for (scene type + "shows"); if either changes,
 * the screen is stale and must be recomposed.
 */
import { generate } from "./ollama.mjs";
import { extractJson } from "./json.mjs";
import { MODEL } from "./config.mjs";
import { MIN_TAIL_SEC, SCENE_MIN_SEC, WORDS_PER_SEC, words } from "./copy.mjs";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { findObject } from "./library.mjs";
import { hasImageGenerator } from "./doctor.mjs";
import { CATALOG, hasNumber, numbersAsDigits } from "./storyboard.mjs";
import { projectFormat, voiceProfile } from "./formats.mjs";
import {
  loadFootage,
  loadProject,
  loadSources,
  projectDir,
  readJSON,
  ROOT,
  writeJSON,
} from "./project.mjs";
import {
  avoidHits,
  footageProblems,
  maxUsesOf,
  storyBlockers,
} from "./storyboard.mjs";
import { landsOf, missingPeaks } from "./skeleton.mjs";

export const TIMING_KEYS = ["emotion", "pauseAfterSec", "transition", "camera"];
// Local, gitignored scripts (a gold master, *.local.json, client products) come first only with
// STUDIO_LOCAL_EXAMPLES=1, so a fresh clone and this machine pick the same examples by default.
const LOCAL_FIRST = ["spacefs.json", "supermemory.json", "duolingo.json"];
const isLocal = (f) =>
  f.endsWith("-gold.json") ||
  f.endsWith(".local.json") ||
  f.startsWith("generated-") || // new-video.mjs output, made on this machine
  LOCAL_FIRST.includes(f);

/** Example files in the order they're read: the first example of each scene type wins. */
export function exampleFiles(
  files,
  local = process.env.STUDIO_LOCAL_EXAMPLES === "1",
) {
  // A product's own demo script (spacefs-metaphor-*) is not a neutral shape example.
  const shared = files
    .filter((f) => !isLocal(f) && !f.startsWith("spacefs-metaphor"))
    .sort();
  if (!local) return shared;
  const gold = files.filter((f) => f.endsWith("-gold.json")).sort();
  const mine = files.filter((f) => f.endsWith(".local.json")).sort();
  return [
    ...gold,
    ...LOCAL_FIRST.filter((f) => files.includes(f)),
    ...mine,
    ...shared,
  ];
}

/** One example scene per type: the example scripts, then scene-examples.json for new scenes. */
export function sceneExamples() {
  const dir = path.join(ROOT, "examples");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
  const out = {};
  for (const f of exampleFiles(files)) {
    const p = path.join(dir, f);
    if (!fs.existsSync(p)) continue;
    for (const s of readJSON(p)?.scenes || []) {
      if (s?.type && !out[s.type]) {
        const { say, ...content } = s;
        out[s.type] = content;
      }
    }
  }
  const extra = readJSON(
    path.join(ROOT, "scripts", "studio", "scene-examples.json"),
    {},
  );
  for (const [type, s] of Object.entries(extra))
    if (!type.startsWith("_") && !out[type]) out[type] = s;
  return out;
}

/** Scenes the converter can't make: still "new", unknown, or with no example to follow. */
export function unbuildable(sb, examples) {
  const known = new Set(CATALOG.scenes.map((s) => s.id));
  return (sb.scenes || [])
    .filter(
      (s) =>
        s.scene === "new" ||
        s.fit === "new" ||
        !known.has(s.scene) ||
        !examples[s.scene],
    )
    .map((s) => ({ id: s.id, scene: s.scene, need: s.newSceneNeed || "" }));
}

/** Every AI asset gets a project-unique file name, so two projects never share a cached image. */
export function renameAssets(value, prefix) {
  let n = 0;
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== "object") return v;
    const out = Object.fromEntries(
      Object.entries(v).map(([k, x]) => [k, walk(x)]),
    );
    if (typeof out.outName === "string") out.outName = `${prefix}-${++n}`;
    return out;
  };
  return walk(value);
}

async function ollama(model, system, prompt) {
  const t = await generate(model, system, prompt, {
    temperature: 0.3,
    numPredict: 4000,
    numCtx: 16384,
  });
  return extractJson(t);
}

const SYSTEM = `You fill in the on-screen content of ONE scene of a product launch video, as JSON.

You get: an EXAMPLE of this scene type from a different product (shape only), the approved VOICE LINE, what the viewer must SEE, what it must PROVE, and FACTS about the product.

Rules:
1. Return the same keys as the EXAMPLE, with the same value types and similar lengths. Do not add keys. Do not include "say".
2. Replace ALL of the example's content with content for THIS product and THIS scene: what is on screen must be what SEE describes, so that it proves the VOICE LINE.
3. Text on screen (names, numbers, commands, labels) must come from FACTS. Never invent numbers, customers or features. If a slot needs a value FACTS doesn't give, use plain words instead of a number.
4. Never show another company's name, logo or product.
5. Lists (files, items, lines, branches): about as many entries as the example, each a real item from FACTS.
6. Code, shell commands, file names and API names: copy them from SOURCE PAGES exactly. Never write code or commands that are not there; if there are none, use plain labels instead.
7. Short code-like values (kind, variant, mode, style, surface, type, side) are a fixed list: copy them exactly from the EXAMPLE. Never invent a new one.
8. For image or video prompts (keys like "prompt", "imagePrompt"): describe a visual that fits SEE, in the example's style; never ask for text or logos in an image.
9. Output JSON only.`;

export function factsText(sb, sources) {
  const f = sb.findings || {};
  const lines = [
    `Product: ${f.oneLiner || ""}`,
    `Audience: ${f.audience || ""}`,
    ...(f.features || []).map((x) => `Feature: ${x.name}: ${x.detail}`),
    ...(f.proofPoints || []).map((x) => `Proof: ${x.claim}`),
  ];
  // Every researched page, so real commands and names from the docs are available, not just the home page.
  const pages = Object.entries(sources)
    .map(([id, text]) => `[${id}]\n${text.slice(0, id === "P1" ? 2500 : 1600)}`)
    .join("\n\n");
  return `${lines.join("\n")}\n\nSOURCE PAGES:\n${pages}`;
}

// Keys that are not text on screen (art prompts, ids, styling, timing).
export const NOT_ON_SCREEN = new Set([
  "type",
  "say",
  "prompt",
  "imagePrompt",
  "outName",
  "seed",
  "steps",
  "frames",
  "width",
  "height",
  "loopMode",
  "slowMo",
  "emotion",
  "pauseAfterSec",
  "transition",
  "camera",
  "mode",
  "variant",
  "color",
  "icon",
  "id",
  "kind",
  "markPaths",
  "markStrokes",
  "markViewBox",
  "wordmarkFont",
  "endBg",
  "accent",
  "dockBg",
  "src",
  "surface",
  "stripColors",
  "headHues",
  "side",
  "stores",
  "motion",
  "parts",
  "axis",
  "clip",
  "fps",
  "first",
  "last",
]);

const SHARED_RUN_WORDS = 4;
const runWords = (t) =>
  String(t || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);

/** The longest run of 4+ words two on-screen texts share ("" if none): the viewer reads it twice. */
export function sharedRun(a, b) {
  const x = runWords(a);
  const y = runWords(b);
  let best = [];
  for (let i = 0; i < x.length; i++)
    for (let j = 0; j < y.length; j++) {
      let n = 0;
      while (x[i + n] !== undefined && x[i + n] === y[j + n]) n++;
      if (n > best.length) best = x.slice(i, i + n);
    }
  return best.length >= SHARED_RUN_WORDS ? best.join(" ") : "";
}

const wordCount = (t) =>
  String(t || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

/**
 * The format's on-screen word limits, per scene: a scene uses its own beat's limits, else the format's
 * end-card beat (end cards) or first evidence beat (phone-screen scenes after the opener).
 */
export function screenLimitProblems(sb, fmt = null) {
  const beats = fmt?.beats || [];
  const fallback = (s, i) =>
    s.scene === "end-card"
      ? beats.find((b) => b.scene === "end-card")
      : s.scene === "phone-screen" && i > 0
        ? beats.find((b) => b.needs !== "none" && b.screen?.headline_words)
        : undefined;
  return (sb.scenes || []).map((s, i) => {
    const lim = (beats.find((b) => b.id === s.beat) || fallback(s, i))?.screen;
    const n = wordCount(s.screen?.headline);
    const t = wordCount(s.screen?.tagline);
    if (s.scene === "end-card" && lim?.tagline_words && t > lim.tagline_words)
      return [
        `'tagline' has ${t} words: the end card's line reads in at most ${lim.tagline_words}`,
      ];
    return s.scene === "phone-screen" &&
      lim?.headline_words &&
      n > lim.headline_words
      ? [
          `'headline' has ${n} words: this moment reads in at most ${lim.headline_words} (one word for a result is best)`,
        ]
      : [];
  });
}

/** Every string the viewer will read in a scene, as [key, text]. */
export function onScreenText(value, key = "") {
  if (NOT_ON_SCREEN.has(key)) return [];
  if (typeof value === "string") return [[key, value]];
  if (Array.isArray(value)) return value.flatMap((v) => onScreenText(v, key));
  if (value && typeof value === "object")
    return Object.entries(value).flatMap(([k, v]) => onScreenText(v, k));
  return [];
}

/** Names that belong to the example videos (brand.name and brand.aliases: brands, studio, author), never to a new product. */
let foreign;
export function foreignTerms() {
  if (!foreign) {
    const names = new Set();
    for (const f of fs
      .readdirSync(path.join(ROOT, "examples"))
      .filter((x) => x.endsWith(".json"))) {
      const brand = readJSON(path.join(ROOT, "examples", f))?.brand;
      for (const n of [
        brand?.name,
        ...(Array.isArray(brand?.aliases) ? brand.aliases : []),
      ]) {
        if (typeof n === "string" && n.length > 2) names.add(n.toLowerCase());
      }
    }
    foreign = [...names];
  }
  return foreign;
}

/** The model sometimes returns UTF-8 punctuation read as Windows-1252 ("â€”" for "—"). */
const MOJIBAKE = [
  ["â€”", "—"],
  ["â€“", "–"],
  ["â€™", "’"],
  ["â€œ", "“"],
  ["â€", "”"],
  ["Â·", "·"],
  ["Â ", " "],
];
export function cleanText(v) {
  if (typeof v === "string")
    return MOJIBAKE.reduce((t, [bad, good]) => t.split(bad).join(good), v);
  if (Array.isArray(v)) return v.map(cleanText);
  if (v && typeof v === "object")
    return Object.fromEntries(
      Object.entries(v).map(([k, x]) => [k, cleanText(x)]),
    );
  return v;
}

/** The facts a scene may show: the research, plus what its own footage item shows (the clip is the proof). */
export function sceneResearch(research, s, footage = []) {
  const item =
    s.scene === "phone-screen"
      ? footage.find((f) => f.id === String(s.footage || ""))
      : null;
  return item ? `${research}\n${item.shows}` : research;
}

/** Names of the same key, as docs write it and the voice says it ("Ctrl" is "control"). */
const KEY_NAMES = readJSON(path.join(ROOT, "src", "kit", "keyNames.json"));

/** Does the research name this shortcut: its keys together and in order ("Ctrl + K", "⌘K", "Ctrl/Cmd-K")? */
export function shortcutInResearch(keys, research) {
  const either = (names) =>
    `(?:${names.map((n) => n.replace(/[^a-z0-9]/g, "\\$&")).join("|")})`;
  const parts = keys.map((key) => {
    const k = key.trim().toLowerCase();
    return either(KEY_NAMES.find((names) => names.includes(k)) ?? [k]);
  });
  const other = `(?:${either([...KEY_NAMES[0], ...KEY_NAMES[1]])}[^a-z0-9]*)?`; // the "/Cmd" of "Ctrl/Cmd+K"
  return new RegExp(
    `(?<![a-z0-9])${parts.join(`[^a-z0-9]*${other}`)}(?![a-z0-9])`,
  ).test(research.toLowerCase());
}

/**
 * Fact checks the schema can't do: on-screen text copied from the example (another product's
 * content), numbers that aren't in the research, and shell commands that aren't in the research.
 */
export function factProblems(scene, example, researchText) {
  const research = researchText.toLowerCase().replace(/,/g, "");
  // Words this product's own voice line and research use (rough stems: "copied" ~ "copying").
  const stem = (w) =>
    w
      .replace(/(ies|ied)$/, "y")
      .replace(/(ing|ed|es|s)$/, "")
      .slice(0, 5);
  const ownWords = new Set(
    `${scene.say || ""} ${research}`
      .toLowerCase()
      .match(/[a-z]{3,}/g)
      ?.map(stem) || [],
  );
  const backed = (t) => {
    const ws = t.toLowerCase().match(/[a-z]{3,}/g) || [];
    return ws.length > 0 && ws.every((w) => ownWords.has(stem(w)));
  };
  const exampleText = new Set(
    onScreenText(example).map(([, t]) => t.trim().toLowerCase()),
  );
  const problems = [];
  if (
    Array.isArray(scene.keys) &&
    !shortcutInResearch(scene.keys.map(String), researchText)
  )
    problems.push(
      `the shortcut ${scene.keys.join(" + ")} is not in the research (use one the docs name)`,
    );
  for (const [key, text] of onScreenText(scene)) {
    const t = text.trim();
    if (
      t.length > 3 &&
      !commonWord(t) &&
      exampleText.has(t.toLowerCase()) &&
      !research.includes(t.toLowerCase().replace(/,/g, "")) &&
      !backed(t)
    ) {
      problems.push(
        `"${t}" (${key}) is copied from the example, not about this product`,
      );
      continue;
    }
    for (const term of foreignTerms()) {
      if (
        new RegExp(`\\b${term.replace(/[^a-z0-9]/g, ".?")}`, "i").test(t) &&
        !research.includes(term)
      ) {
        problems.push(
          `"${t}" (${key}) mentions "${term}", which belongs to another product or person`,
        );
        break;
      }
    }
    // Numbers that stand alone ("48.6 GB", "10x"), not digits inside names like "dataset_v1.png" or "agent-2".
    for (const m of t.matchAll(
      /(?<![\w.-])(\d[\d,]*(?:\.\d+)?)([kmb])?(?!\d)/gi,
    )) {
      const n = m[1];
      const digits = n.replace(/,/g, "");
      if (m[2] && roundedFromResearch(Number(digits), m[2], research)) continue;
      if (!hasNumber(research, digits))
        problems.push(`"${n}" in "${t}" (${key}) is not in the research`);
    }
    // Commands ("$ space mount …") and code lines must come from the docs: their first two words must appear there.
    const isCommand = /^\$\s+\S/.test(t);
    const isCode = key === "code" && !/^\s*(>|#|\/\/)/.test(t);
    if (isCommand || isCode) {
      const words = t
        .replace(/^\$\s+/, "")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .join(" ")
        .toLowerCase();
      if (words && !research.includes(words))
        problems.push(
          `code "${t}" is not in the research (use commands from the docs)`,
        );
    }
  }
  return problems;
}

/** One plain word ("Synced", "Contains") is UI vocabulary, not another product's content. */
const commonWord = (t) => /^[A-Za-z]+$/.test(t) && t.length < 12;

/** "498k" is sourced when the research has a number that rounds to it (498,213). */
function roundedFromResearch(n, suffix, research) {
  const scale = { k: 1e3, m: 1e6, b: 1e9 }[suffix.toLowerCase()];
  return (research.match(/\d+(?:\.\d+)?/g) || []).some(
    (x) => Math.abs(Number(x) / scale - n) / n < 0.02,
  );
}

/** Paths of code/command lines that aren't in the research (same rule as factProblems). */
export function badCodePaths(scene, researchText) {
  const research = researchText.toLowerCase().replace(/,/g, "");
  return screenLeaves(scene)
    .filter(([p, text]) => {
      const key = p
        .split(".")
        .filter((x) => !/^\d+$/.test(x))
        .pop();
      const t = text.trim();
      const isCommand = /^\$\s+\S/.test(t);
      const isCode = key === "code" && !/^\s*(>|#|\/\/)/.test(t);
      if (!isCommand && !isCode) return false;
      const words = t
        .replace(/^\$\s+/, "")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .join(" ")
        .toLowerCase();
      return Boolean(words) && !research.includes(words);
    })
    .map(([p]) => p);
}

/**
 * Last resort for invented commands: delete the offending line when other lines remain in its list.
 * (A shorter list of real commands beats a full list with invented ones.) Returns how many were removed.
 */
export function dropInventedCode(screen, researchText) {
  let removed = 0;
  for (const p of badCodePaths(screen, researchText).reverse()) {
    const parts = p.split(".");
    // Walk up to the nearest array element that holds this line.
    for (let cut = parts.length - 1; cut >= 1; cut--) {
      if (!/^\d+$/.test(parts[cut])) continue;
      const list = parts.slice(0, cut).reduce((o, k) => o?.[k], screen);
      if (Array.isArray(list) && list.length > 1) {
        list.splice(Number(parts[cut]), 1);
        removed++;
      }
      break;
    }
  }
  return removed;
}

/** Problems new on-screen text can't fix: script-wide errors, and footage that is missing or the wrong one. */
export const NOT_TEXT =
  /^(script: |footage \S+ (file )?is |"phone-screen" needs |set "footage" |"shows" mentions |'src' public\/.* does not exist|requires 'src': a screen recording|needs a generated image)/;

/** The factProblems message for a number the research doesn't have. */
const INVENTED = /^"[^"]+" in ".*\) is not in the research$/s; // s: the text may hold a line break

/**
 * Invented numbers that survived the retries, inside a list: drop that text, or its whole item, when that
 * leaves fewer problems. Never a single slot: its scene would show its own default ("Zero bytes") instead.
 */
export function dropInventedNumbers(scene, problemsOf) {
  let removed = 0;
  const gone = [];
  for (const [p, text] of screenLeaves(scene.screen).reverse()) {
    const parts = p.split(".");
    const at = parts.findLastIndex((x) => /^\d+$/.test(x));
    if (at < 1) continue;
    if (gone.some((item) => p.startsWith(item))) continue; // its item was removed: the index is another item's now
    const was = problemsOf();
    if (
      !was.some((x) => INVENTED.test(x) && x.includes(`in "${text.trim()}" (`))
    )
      continue; // this text is true
    const count = (list) => list.filter((x) => INVENTED.test(x)).length;
    const better = (now) =>
      count(now) < count(was) &&
      now.every((x) => INVENTED.test(x) || was.includes(x)); // no new problem, like a tile without its name
    const before = structuredClone(scene.screen);
    const listOf = () =>
      parts.slice(0, at).reduce((o, k) => o[k], scene.screen);
    const tries = [
      () =>
        at === parts.length - 2 &&
        parts.at(-1) !== "name" && // a list item is nothing without its name
        delete listOf()[parts[at]][parts.at(-1)],
      () =>
        (listOf().length > 1 || scene.scene === PLAIN.scene) && // its line works without tiles
        listOf().splice(Number(parts[at]), 1),
    ];
    for (const attempt of tries) {
      if (attempt() && better(problemsOf())) {
        removed++;
        if (attempt === tries[1])
          gone.push(`${parts.slice(0, at + 1).join(".")}.`);
        break;
      }
      scene.screen = structuredClone(before);
    }
  }
  return removed;
}

/** A repair of scene i counts only if it has fewer problems and gives the other scenes none. */
export const isBetter = (before, after, i) =>
  after[i].length < before[i].length &&
  after.every((list, k) => k === i || list.length <= before[k].length);

/** The scene that needs no number: a typed line with the product's own nouns around it. */
const PLAIN = {
  scene: "tile-line",
  fit: "template",
  shows:
    "A big centred line typed word by word, with small glass tiles naming the product's own things around it.",
  proves: "The tiles name the real things the line is about.",
};

const STOP = new Set(
  "the and for with you your our this that from into over off now its it's are was were has have will".split(
    " ",
  ),
);
/** Content words, cut to their first 4 letters so "wins"/"win" and "timing"/"time" meet; numbers stay whole. */
const stems = (t) =>
  new Set(
    (
      String(t || "")
        .toLowerCase()
        .match(/[a-z]+|\d+(?:\/\d+)?/g) || []
    )
      .filter((w) => /\d/.test(w) || (w.length >= 3 && !STOP.has(w)))
      .map((w) => (/\d/.test(w) ? w : w.slice(0, 4))),
  );

/**
 * Per scene: a headline over real footage must share a word with the voice line or with what the clip shows
 * (visuals prove the line). Store-listing slogans over a gameplay clip fail this.
 */
export function evidenceHeadlineProblems(sb, footage = []) {
  return (sb.scenes || []).map((s) => {
    const item =
      s.scene === "phone-screen" &&
      footage.find((x) => x.id === String(s.footage || ""));
    const head = stems(s.screen?.headline);
    if (!item || !head.size) return [];
    const near = new Set([...stems(s.say), ...stems(item.shows)]);
    return [...head].some((w) => near.has(w))
      ? []
      : [
          `'headline' "${s.screen.headline}" doesn't say what this clip shows or what the voice says; take it from the line or the clip (${item.shows.slice(0, 80)})`,
        ];
  });
}

function sceneMessage(scene, example, facts, brandName, problems) {
  return [
    `PRODUCT NAME: ${brandName}`,
    `EXAMPLE (${scene.scene}, from another video; shape only):\n${JSON.stringify(example)}`,
    `VOICE LINE (fixed): ${scene.say}`,
    `SEE: ${scene.shows}`,
    scene.scene === "phone-screen"
      ? "HEADLINE over a real clip: the voice line's key words or what the clip shows (last line of FACTS), never a slogan."
      : "",
    `PROVE: ${scene.proves}`,
    `FACTS:\n${facts}`,
    problems?.length
      ? `YOUR LAST ANSWER FAILED THESE CHECKS; fix them:\n- ${problems.join("\n- ")}`
      : "",
    "Return the scene JSON now.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Product name: the brand in examples/<slug>.json, else the home page title before any " | " or " - ". */
export function brandNameOf(slug, dir) {
  const own = readJSON(path.join(ROOT, "examples", `${slug}.json`))?.brand
    ?.name;
  if (own) return own;
  const project = readJSON(path.join(dir, "project.json"), {});
  if (project.brand) return project.brand;
  // Facts given as text: "Acme Ledger is a…", "Acme studio turns…" → "Acme Ledger", "Acme"; "The app helps…" is no name.
  const lead =
    /^\s*(?!(?:The|This|That|These|Those|Our|Your|Its|It|We|A|An|My|Their)\b)([A-Z][\w.&+-]*(?:\s+[A-Z][\w.&+-]*){0,2})(?:\s+[a-z]+)?\s+(?:is|helps|lets|makes|turns)\s/.exec(
      project.product?.info || "",
    );
  if (lead && !project.product?.url) return lead[1];
  const title =
    readJSON(path.join(dir, "research", "index.json"))?.sources?.[0]?.title ||
    "";
  // "Acme | Tagline", "Acme - Tagline", "Acme is the tagline." → "Acme". Too long to be a name → slug.
  const name = title.split(/\s+[|—–:-]\s+|\s+is\s+|\.\s/)[0].trim();
  return name && name.split(/\s+/).length <= 3 ? name : slug;
}

export const brandFallbackHint = (slug) =>
  `no product name found; the folder name "${slug}" stands in. Set it: add "brand": "Name" to project.json (or start with --brand "Name"), then run: node scripts/studio.mjs brand ${slug}`;

/**
 * The product's brand for the video: its name, plus what public/brands/<key>/ holds for it.
 * brand.json (made by scripts/brand/brand-kit.mjs, checked by a person) gives the logo and the brand
 * colour; an older hand-placed logo-mark.svg still works. <key> is "acme-ledger" or "acmeledger".
 */
export function brandKit(name) {
  const lower = String(name || "").toLowerCase();
  const keys = [
    ...new Set([
      lower.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""),
      lower.replace(/[^a-z0-9]/g, ""),
    ]),
  ].filter(Boolean);
  for (const key of keys) {
    const kit = readJSON(
      path.join(ROOT, "public", "brands", key, "brand.json"),
    );
    if (kit) {
      const accent = kit.colors?.accent?.hex;
      return {
        name,
        ...(kit.logo && fs.existsSync(path.join(ROOT, "public", kit.logo))
          ? { logo: kit.logo, logoAspect: kit.logoAspect ?? 1.18 }
          : {}),
        // A monochrome brand has no colour to lend; the scenes keep their own accent.
        ...(accent && !kit.colors.mono ? { uiAccent: accent } : {}),
        // Used only by scenes asked for tone "brand" and by phone-screen (opt-in).
        ...(kit.colors?.ink?.hex ? { ink: kit.colors.ink.hex } : {}),
        ...(kit.colors?.background?.hex
          ? { paper: kit.colors.background.hex }
          : {}),
        ...(kit.logoKind === "wordmark" ? { logoKind: "wordmark" } : {}),
        ...(kit.logoStyle === "color" ? { logoStyle: "color" } : {}),
      };
    }
    const rel = `brands/${key}/logo-mark.svg`;
    const file = path.join(ROOT, "public", rel);
    if (!fs.existsSync(file)) continue;
    const vb = /viewBox="[\d.\s-]*?([\d.]+)\s+([\d.]+)"/.exec(
      fs.readFileSync(file, "utf8"),
    );
    const aspect = vb
      ? Math.round((Number(vb[1]) / Number(vb[2])) * 10000) / 10000
      : 1.18;
    return { name, logo: rel, logoAspect: aspect };
  }
  return { name };
}

export function topLevel(project, sb, brandName) {
  const slug = project.slug;
  const brand = brandKit(brandName);
  const own = readJSON(path.join(ROOT, "examples", `${slug}.json`));
  const story = sb.story || {};
  const fmt = projectFormat(project);
  const base = own
    ? (({ scenes, title, ...rest }) => rest)(own)
    : {
        aspect: "16:9",
        aesthetic: "cloud-os",
        // Voice engine per project: Kokoro (default, fastest) or Chatterbox's built-in voice (more expressive).
        ...(project.voice === "chatterbox"
          ? { tts: "chatterbox", voicePrompt: "builtin" }
          : { tts: "kokoro", voiceSpeaker: "af_heart" }),
        // The format's voice, unless the user chose one (--voice).
        ...(project.voice ? {} : voiceProfile(fmt.voice_profile)),
        theme: "studio-light",
        accent: brand.uiAccent || "#2563EB",
        autoContrast: false,
        pacing: "balanced",
        emotion: "crisp",
        showHeader: false,
        showCaptions: false,
        fullBleed: true,
        backdrop: "clean",
        camera: "none",
        transition: "none",
        sfx: true,
        voiceLeadSec: 0.25,
        sfxMix: "under-voice",
        brand,
        // "evidence-first" (moment format): the recording's own sound carries it, no music bed.
        ...(fmt.mix_profile === "evidence-first"
          ? {}
          : {
              music: {
                track: "library/music/space-120bpm.wav",
                volume: 0.3,
                duckVolume: 0.11,
              },
            }),
      };
  // Project opt-ins: captions (true or a caption style) and a music bed from the library.
  const extra = {
    ...(project.captions
      ? {
          showCaptions: true,
          captionStyle:
            project.captions === true ? "minimal" : project.captions,
        }
      : {}),
    ...(project.music
      ? { music: { ...(base.music || {}), track: project.music } }
      : {}),
    ...(project.pronounce ? { pronounce: project.pronounce } : {}),
  };
  return {
    title: `${brandName} — ${story.message || "launch"}`.slice(0, 120),
    ...base,
    ...extra,
    aspect: story.format || base.aspect,
    ...(fmt.beats.length ? { storyFormat: fmt.id } : {}),
  };
}

export function validate(file) {
  const r = spawnSync(
    process.execPath,
    ["scripts/validate-script.mjs", path.relative(ROOT, file)],
    { cwd: ROOT, encoding: "utf8" },
  );
  const text = `${r.stdout}\n${r.stderr}`;
  const errors = text
    .split("\n")
    .filter((l) => l.trim().startsWith("- "))
    .map((l) => l.trim().slice(2));
  return { ok: r.status === 0, errors };
}

/** What a screen was made for. Editing the voice line doesn't stale it; changing the scene or its visual does. */
export const screenKey = (s) =>
  `${s.scene}|${String(s.shows || "").trim()}${s.footage ? `|${s.footage}` : ""}`;

/** Short stable id of a screen's content (art prompts included), so a changed prompt never reuses a cached image. */
export const contentId = (v) =>
  crypto.createHash("sha1").update(JSON.stringify(v)).digest("hex").slice(0, 6);

export const estSpeechSec = (say) => words(say) / WORDS_PER_SEC;
/** Shortest length a scene's fixed timeline works at; a shorter one crashes the renderer (finder-info at 2.7 s did). */
export const minSecFor = (sceneId) =>
  CATALOG.scenes.find((c) => c.id === sceneId)?.minSec ?? SCENE_MIN_SEC;
/** Seconds the scene will run: voice + pause (voice.py), with the pause raised to reach the scene's minimum. */
export function sceneSeconds(scene, example) {
  const basePause = Number(scene.pauseAfterSec ?? example?.pauseAfterSec ?? 0);
  const pause = Math.max(
    basePause,
    Math.round(
      (minSecFor(scene.type || scene.scene) - estSpeechSec(scene.say) + 0.2) *
        100,
    ) / 100,
  );
  return { pause, seconds: estSpeechSec(scene.say) + pause };
}

/** The final scene object for the renderer: type, the screen content, the approved voice line, example timing. */
export function buildScene(slug, s, example) {
  const timing = Object.fromEntries(
    TIMING_KEYS.filter((k) => example[k] !== undefined).map((k) => [
      k,
      example[k],
    ]),
  );
  const out = {
    type: s.scene,
    ...renameAssets(s.screen, `${slug}-${contentId(s.screen)}`),
    say: s.say,
    ...timing,
  };
  const { pause } = sceneSeconds(
    { type: s.scene, say: s.say, pauseAfterSec: timing.pauseAfterSec },
    example,
  );
  if (pause > 0) out.pauseAfterSec = pause;
  if ("showStickers" in out) out.showStickers = false;
  // A voice mood the engine doesn't know ("frustrated") falls back to the script default, never blocks a build.
  if (out.emotion !== undefined && !VOICE_EMOTIONS.includes(out.emotion))
    delete out.emotion;
  return out;
}
const VOICE_EMOTIONS = ["hyped", "crisp", "story", "suspense", "urgent"];

/** Strings the viewer reads, with their path inside the screen: [["windows.0.title", "Docs"], …]. */
export function screenLeaves(value, prefix = "", key = "") {
  if (NOT_ON_SCREEN.has(key)) return [];
  if (typeof value === "string") return [[prefix, value]];
  if (Array.isArray(value))
    return value.flatMap((v, i) =>
      screenLeaves(v, prefix ? `${prefix}.${i}` : String(i), key),
    );
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([k, v]) =>
      screenLeaves(v, prefix ? `${prefix}.${k}` : k, k),
    );
  }
  return [];
}

/** Scenes that can't get a screen: gaps ("new"), unknown, or with no example. Same rule as unbuildable(). */
function gapReason(s, examples) {
  const known = new Set(CATALOG.scenes.map((c) => c.id));
  if (
    s.scene === "new" ||
    s.fit === "new" ||
    !known.has(s.scene) ||
    !examples[s.scene]
  ) {
    return `needs a scene we don't have yet${s.newSceneNeed ? ` (${s.newSceneNeed})` : ""}; pick an existing scene or ask for changes`;
  }
  return "";
}

/**
 * A footage item as a public/ path the renderer can load: copied to public/build/footage/<slug>/
 * (never in git) whenever it is missing or older than the original.
 */
export function footageSrc(slug, item) {
  const name = `${item.id.toLowerCase()}-${path.basename(item.file).replace(/[^\w.-]+/g, "-")}`;
  const rel = `build/footage/${slug}/${name}`;
  const dest = path.join(ROOT, "public", rel);
  if (
    fs.existsSync(item.abs) &&
    (!fs.existsSync(dest) ||
      fs.statSync(dest).mtimeMs < fs.statSync(item.abs).mtimeMs)
  ) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(item.abs, dest);
  }
  return rel;
}

/**
 * How footage plays. Its own sound (project.json "footageVolume", 0..1) plays ducked under the voice
 * and replaces the phone's swipe SFX; the "game" look shows it full screen.
 */
export const footageSound = ({ footageVolume, look } = {}) => ({
  ...(footageVolume > 0 ? { volume: footageVolume, sfx: false } : {}),
  ...(look === "game" ? { fullScreen: true } : {}),
});

/** What a footage item sets on its scene: where the moment starts in the recording, and where text goes. */
/** Formats that open on evidence also end on it: the last clip's last frame holds behind the end card (voice.py sets atSec). */
export function endOverEvidence(scenes, fmt) {
  if (fmt.rules.first_frame !== "evidence") return;
  scenes.forEach((s, j) => {
    const prev = scenes[j - 1];
    if (s.type === "end-card" && prev?.type === "phone-screen" && prev.src)
      s.over = { src: prev.src };
  });
}

/** A format's end card keeps to its beat's length (dur_sec): the line, then a short tail, no long held beat. */
export function endCardPause(scene, beat) {
  if (scene.type !== "end-card" || !beat?.dur_sec) return scene.pauseAfterSec;
  const pause = Math.max(
    MIN_TAIL_SEC,
    beat.dur_sec[1] - estSpeechSec(scene.say),
  );
  return Math.round(pause * 100) / 100;
}

/** A scene keeps to its beat's length (dur_sec): an end card gets a short tail, any scene a cap. */
export function keepToBeat(scene, beat) {
  if (scene.type === "end-card")
    scene.pauseAfterSec = endCardPause(scene, beat);
  // voice.py trims the tail to this once the real voice length is known (pipeline/timing.py cap_scenes).
  if (beat?.dur_sec) scene.maxSec = beat.dur_sec[1];
}

export const footageFields = ({ startAtSec, textAt, peak, end }) => ({
  ...(startAtSec !== undefined ? { startAtSec } : {}),
  // From the moments finder: voice.py times "on-peak" lines to these (pipeline/timing.py).
  ...(peak !== undefined ? { peakAtSec: peak } : {}),
  ...(end !== undefined ? { momentEndSec: end } : {}),
  ...(textAt !== undefined ? { textAt } : {}),
});

// The full-screen headline's bands, as fractions of the frame's height (PhoneScreenScene FullScreen):
// its shade, which for top and bottom runs solid out to the frame's edge; a number textAt is a band centred there.
const TEXT_BANDS = {
  top: [0, 0.22],
  middle: [0.4, 0.6],
  bottom: [0.78, 1],
};
const bandOf = (at) => TEXT_BANDS[at] || [at - 0.1, at + 0.1];

/**
 * Where a full-screen headline goes: the item's textAt (default top) unless the footage's own text sits
 * there (OCR boxes: text_at, else numbers_at); then the band that hides least of it. No boxes: textAt as is.
 * The camera pushes in around focus (PhoneScreenScene's zoom), so each box counts where it is at rest and at full push.
 */
export function textSlot({ textAt, text_at, numbers_at }, ...focuses) {
  const boxes = text_at || numbers_at;
  if (!boxes?.length) return textAt;
  const views = [
    [1, 0.5],
    ...(focuses.length ? focuses : [undefined]).map((f) => [
      Math.min(1.6, Math.max(1, f?.scale ?? 1.05)),
      f?.y ?? 0.5,
    ]),
  ];
  const hidden = (at) => {
    const [a, b] = bandOf(at);
    return boxes.reduce((sum, { box: [, y, w, h] }) => {
      const top = Math.min(...views.map(([s, oy]) => oy + (y - oy) * s));
      const bottom = Math.max(...views.map(([s, oy]) => oy + (y + h - oy) * s));
      return sum + w * Math.max(0, Math.min(b, bottom) - Math.max(a, top));
    }, 0);
  };
  return [textAt ?? "top", "top", "middle", "bottom"].reduce((best, at) =>
    hidden(at) < hidden(best) ? at : best,
  );
}

/** The recording's width / height (ffprobe); undefined when it can't be read. */
// shortcut: ignores a rotation flag; screen recorders don't write one, a filmed clip might.
function clipAspect(file) {
  const r = spawnSync(
    "ffprobe",
    // prettier-ignore
    ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0:s=x", file],
    { encoding: "utf8" },
  );
  const [w, h] = (r.stdout || "").trim().split("x").map(Number);
  return w > 0 && h > 0 ? w / h : undefined;
}

/**
 * A 9:16 full-screen recording covers the frame, centred, and its overflow is cropped (PhoneScreenScene
 * FullScreen): its boxes, as fractions of the recording, become fractions of the frame (cropped away: gone).
 */
export function coverBoxes(item, aspect) {
  if (!aspect) return item;
  const k = 9 / 16 / aspect;
  const [kx, ky] = k > 1 ? [1, k] : [1 / k, 1];
  const cut = (v, scale) => Math.min(1, Math.max(0, 0.5 + (v - 0.5) * scale));
  const crop = ([x, y, w, h]) => {
    const [left, top] = [cut(x, kx), cut(y, ky)];
    const box = [left, top, cut(x + w, kx) - left, cut(y + h, ky) - top];
    return box[2] > 0 && box[3] > 0 ? box : undefined;
  };
  const onFrame = (list) =>
    list
      ?.map(({ text, box }) => ({ text, box: crop(box) }))
      .filter(({ box }) => box);
  return {
    ...item,
    ...(item.action_at ? { action_at: crop(item.action_at) } : {}),
    ...(item.result_at ? { result_at: crop(item.result_at) } : {}),
    text_at: onFrame(item.text_at),
    numbers_at: onFrame(item.numbers_at),
  };
}

/** A callout on the on-screen number the line says ("175" or a score's runs, "169" of "169/5"). */
export function calloutFor(say, item, lands) {
  // shortcut: "one" is skipped as a word (mostly a pronoun); a spoken "one run" won't match a 1.
  const words = numbersAsDigits(String(say || "").replace(/\bone\b/gi, ""));
  const said = new Set(words.match(/\d+(?:[./]\d+)?/g) || []);
  const numbers = item?.numbers_at || [];
  const spoken = (n) => said.has(n.text) || said.has(n.text.split("/")[0]);
  // Numbers read from one line share its box. On the hit the line is about what happened, so a line that also
  // holds a number nobody says is about something else ("Six!" is not the 6 of "NEED 9 OFF 6").
  const whole = (n) =>
    numbers.every((o) => spoken(o) || String(o.box) !== String(n.box));
  const hit = numbers.find(
    (n) => spoken(n) && (lands !== "on-peak" || whole(n)),
  );
  return hit ? { box: hit.box } : undefined;
}

/**
 * Full-screen gameplay shows whose game it is from the first frame. A brand with no logo file gets no mark.
 * brandAt: how far down the left edge it sits in 9:16, off the headline and off the footage's own text in every view.
 */
export function markGameplay(scenes, brand, items = []) {
  if (!brand?.logo) return;
  scenes.forEach((s, i) => {
    if (!s.fullScreen) return;
    s.brandMark = true;
    const boxes = items[i]?.text_at || items[i]?.numbers_at || [];
    const views = s.closeUps || [{ x: 0.5, y: 0.5, scale: 1 }];
    const [a, b] = bandOf(s.textAt ?? "top");
    const across = (lo, hi, from, to) =>
      Math.max(0, Math.min(hi, to) - Math.max(lo, from));
    const hidden = (top) =>
      across(top, top + MARK.h, a, b) * 10 + // never on the headline
      views.reduce(
        (sum, { x: ox, y: oy, scale }) =>
          boxes.reduce((n, { box: [x, y, w, h] }) => {
            const [left, up] = [ox + (x - ox) * scale, oy + (y - oy) * scale];
            return (
              n +
              across(MARK.x, MARK.x + MARK.w, left, left + w * scale) *
                across(top, top + MARK.h, up, up + h * scale)
            );
          }, sum),
        0,
      );
    s.brandAt = MARK.tops.reduce((best, top) =>
      hidden(top) < hidden(best) ? top : best,
    );
  });
}
// The corner mark in 9:16 (PhoneScreenScene CornerBrand) as fractions of the frame, and the heights it may sit at:
// below the top 14% and above the bottom 20% that Reels covers.
const MARK = { x: 0.05, w: 0.14, h: 0.1, tops: [0.145, 0.3, 0.42, 0.58, 0.68] };

/** The zoom (scale and origin, like scene.focus) that frames a box, centred as far as the frame's edges allow. */
export function closeUp([x, y, w, h]) {
  const scale = Math.min(1.6, Math.max(1, 0.9 / Math.max(w, h)));
  const origin = (mid) =>
    scale === 1
      ? 0.5
      : Math.min(1, Math.max(0, (mid * scale - 0.5) / (scale - 1)));
  return { x: origin(x + w / 2), y: origin(y + h / 2), scale };
}

/** A box's centre as an empty box: closeUp goes in as far as it can. */
const middle = ([x, y, w, h]) => [x + w / 2, y + h / 2, 0, 0];

/**
 * The camera's moves in full-screen gameplay, timed in seconds of the recording: a line on the hit opens close on
 * the action and moves to what the hit changed on screen; any other line moves to the number it says.
 * A follow-up plays wide: the screen's layout may have changed since its boxes were read.
 */
export function closeUpsFor(scene, item) {
  if (!scene.fullScreen || !item || scene.continues) return [];
  const { peak, action_at, result_at } = item;
  if (scene.lands === "on-peak" && peak !== undefined)
    return [
      ...(action_at ? [{ atSec: 0, ...closeUp(middle(action_at)) }] : []),
      // 0.5 s after the hit: when the boxes were read, so the new text is up.
      ...(result_at ? [{ atSec: peak + 0.5, ...closeUp(result_at) }] : []),
    ];
  if (!scene.callout) return [];
  return [
    { atSec: (scene.startAtSec ?? 0) + 0.5, ...closeUp(scene.callout.box) },
  ];
}

/** App projects (with footage or store badges): the closer shows the badges, and end cards use the brand's colours. */
export function applyAppProject(script, project, brand) {
  const app = Boolean(project.footage || project.stores?.length);
  if (!app) return script;
  const ends = script.scenes.filter((x) => x.type === "end-card");
  // Light text scenes and closers take the brand's colours (opt-in through the brand kit's ink).
  if (brand?.ink)
    for (const x of script.scenes)
      if (["end-card", "word-swap", "checklist"].includes(x.type))
        x.tone = "brand";
  const closer =
    ends.filter((x) => x.cta).at(-1) ||
    (script.scenes.at(-1)?.type === "end-card" ? script.scenes.at(-1) : null);
  if (closer && project.stores?.length) closer.stores = [...project.stores];
  return script;
}

/**
 * An object-3d scene shows the project model the storyboard names (project.json "models":
 * [{ id, file: "<path under public/>.glb", pivot?: [x, y, z], parts?: ["head"] }]), else the first one.
 * Never a path the writer made up: no model leaves no src, and the validator blocks the scene.
 */
export function modelFields(models = [], id = "") {
  const m = id ? models.find((x) => x.id === id) : models[0];
  if (!m) return {};
  return {
    src: m.file,
    ...(m.pivot ? { pivot: m.pivot } : {}),
    ...(m.parts ? { parts: m.parts } : {}),
  };
}

/** The whole script from the scenes whose screens are current. map[j] = index of that scene in the storyboard. */
export function assemble(project, sb, brandName, examples) {
  // brandNameOf fell back to the folder name: the name the writer put on the end card is the better guess.
  if (brandName === project.slug)
    brandName =
      sb.scenes.find((s) => s.scene === "end-card" && s.screen?.name)?.screen
        .name || brandName;
  const script = { ...topLevel(project, sb, brandName), scenes: [] };
  const map = [];
  sb.scenes.forEach((s, i) => {
    if (gapReason(s, examples) || !s.screen || s.screenKey !== screenKey(s))
      return;
    script.scenes.push(buildScene(project.slug, s, examples[s.scene]));
    map.push(i);
  });
  polish(script, { cta: sb.story?.cta, brand: brandName });
  applyAppProject(script, project, script.brand);
  // phone-screen shows the footage item the storyboard names (never a path the model wrote).
  const footage = loadFootage(project.slug);
  const story = projectFormat(project);
  const onScreen = []; // each scene's footage item, its boxes as seen in the frame
  script.scenes.forEach((scene, j) => {
    if (scene.type === "object-3d") {
      delete scene.src; // the writer's copy of the example's model
      Object.assign(
        scene,
        modelFields(project.models, sb.scenes[map[j]].model),
      );
    }
    if (scene.type === "product-assemble") {
      delete scene.src; // only the project's own model, never the example's
      const { src } = modelFields(project.models, sb.scenes[map[j]].model);
      if (src) scene.src = src;
    }
    if (scene.type !== "phone-screen") return;
    const item = footage.find(
      (x) => x.id === String(sb.scenes[map[j]].footage || ""),
    );
    if (item) scene.src = footageSrc(project.slug, item);
    if (item) Object.assign(scene, footageFields(item));
    const sbScene = sb.scenes[map[j]];
    if (sbScene.part === "follow") scene.continues = true;
    // How the line lands on its moment comes from the format's beat (the call always on the hit).
    const lands = landsOf(sbScene, story);
    if (lands && item) scene.lands = lands;
    if (sbScene.part === "call") scene.slam = true;
    Object.assign(scene, footageSound(project));
    // Every aspect but 16:9 renders on the 9:16 canvas (getCanvasDimensions in src/theme.ts).
    const covers = item && scene.fullScreen && script.aspect !== "16:9";
    const seen = covers ? coverBoxes(item, clipAspect(item.abs)) : item;
    onScreen[j] = seen;
    const callout = seen && calloutFor(sbScene.say, seen, lands);
    if (callout) scene.callout = callout;
    const closeUps = closeUpsFor(scene, seen);
    if (closeUps.length) scene.closeUps = closeUps;
    // Full screen, the headline sits over the footage: keep it off the footage's own text.
    // Close-ups show the board large in one shot and not in the next: a spot the list names holds through them.
    const at =
      seen && scene.fullScreen
        ? ((closeUps.length ? seen.textAt : undefined) ??
          textSlot(seen, ...(closeUps.length ? closeUps : [scene.focus])))
        : undefined;
    if (at !== undefined) scene.textAt = at;
  });
  endOverEvidence(script.scenes, story);
  markGameplay(script.scenes, script.brand, onScreen);
  script.scenes.forEach((scene, j) =>
    keepToBeat(
      scene,
      story.beats.find((b) => b.id === sb.scenes[map[j]].beat),
    ),
  );
  return { script, map };
}

/** One look for every generated object: the writer only chooses WHAT the object is, never its material. */
export const OBJECT_STYLE =
  "glossy blue clay-glass 3D render, soft translucent frosted glass and white porcelain, rounded chunky friendly forms, gentle studio lighting, subtle sparkle, single object centered, isolated on a plain pure white seamless studio background, no clouds, no base, no stand, no text, no letters, no logo, no shadow, no cables or wires, no reflection or glow on the floor";
const MATERIAL_WORDS =
  /\b(made of|metal(lic)?|steel|chrome|silver|gold(en)?|iron|wood(en)?|plastic|rusty|dull|grey|gray|realistic|photo(realistic)?|leather|stone|concrete|icon)\b/gi;

/** Words on an object: image models misspell them ("No APPI keys"), and the scene's own text says it anyway. */
const TEXT_ON_OBJECT =
  /\b(with|showing|bearing|displaying)\s+(an?\s+|the\s+)?(text|words?|letters|labels?|captions?|signs?)(?![\w-]).*$|\s(saying|that says|which says)\s.*$|\b(labell?ed|reading|inscribed(\s+with)?|engraved(\s+with)?)\s+(["“'‘]|[A-Z]{2,}\b).*$|["“][^"”]*["”]/g;

/** The object itself: the first clause of the writer's prompt, minus any material or style words and any text on it. */
export function objectSubject(prompt) {
  const first = String(prompt || "").split(",")[0];
  const clean = first
    .replace(TEXT_ON_OBJECT, " ")
    .replace(MATERIAL_WORDS, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^a (?=[aeiou])/i, "an ");
  return clean || "a simple rounded object";
}

/**
 * Deterministic finishing rules applied to every assembled script (they never change the approved words):
 * - pauses depend on position: short between scenes, a held beat only on the last scene;
 * - an end-card that opens the video is a title (no button) and runs short;
 * - every object-line object gets the one house style (clay-glass, cut out and trimmed), and an object the
 *   library already has (public/library/objects, matched by name) is reused instead of generated;
 * - the branch graph is enlarged when it sits among the light metaphor scenes, and plays its rewind
 *   only when its own line talks about going back (a beat the voice never mentions reads as out of sync);
 * - the closing end-card always has a button (the story's call to action when the writer left it out);
 * - an end-card always shows the product's name (it is the brand lockup, not a headline);
 * - neighbours never share a background tone, and object-lines alternate layout and motion;
 * - in metaphor videos every scene dissolves in over the previous one.
 */
/**
 * A button label: the first sentence that asks for an action (a sentence that only names the product,
 * like "Acme: Notes App", is skipped: the logo above already says it), at most `max` characters, cut at a
 * word, never ending on "to"/"and"/"for".
 */
export function buttonText(text, max = 32, brand = "") {
  const sentences = String(text)
    .split(/[.!?]/)
    .map((x) => x.trim())
    .filter(Boolean);
  const namesOnly = (x) =>
    brand &&
    x.toLowerCase().startsWith(brand.toLowerCase()) &&
    x.split(/\s+/).length <= 6;
  let t = (sentences.find((x) => !namesOnly(x)) || sentences[0] || "").trim();
  if (t.length > max) t = t.slice(0, max + 1).replace(/\s+\S*$/, "");
  const DANGLING = /\s+(to|and|or|for|the|a|an|on|in|with|of|get|your)$/i;
  while (DANGLING.test(t)) t = t.replace(DANGLING, "");
  return t.trim();
}

const TONES = ["mist", "sky", "paper"];
const REWIND_WORDS =
  /\b(rewind|revert|undo|restore|roll ?back|go back|back in time|any point in time)/i;
const LAYOUTS = ["right", "left", "center"];
const MOTIONS = ["float", "swing", "tilt"];
const pickOther = (list, want, avoid) =>
  want && want !== avoid && list.includes(want)
    ? want
    : list.find((x) => x !== avoid);

const textKey = (x) =>
  String(x || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/**
 * End-card problems seen only after assemble fills the name and button: the button repeating the tagline
 * (one fact, once), and a name wider than the frame. The name renders at 132px bold beside a ~90px mark
 * on a 1080px (portrait) or 1920px (landscape) stage that pushes in to 1.05x.
 * shortcut: width is estimated at 0.56em a character (no font metrics in Node); measure if names near the limit misfit.
 */
export function endCardProblems(scene, script) {
  if (scene.type !== "end-card") return [];
  const out = [];
  if (scene.cta && textKey(scene.cta) === textKey(scene.tagline))
    out.push(
      `'tagline' is the same as the button ("${scene.cta}"): give the tagline a different fact`,
    );
  const wordmark = script.brand?.logoKind === "wordmark" && script.brand?.logo;
  const [w, h] = String(script.aspect || "16:9")
    .split(":")
    .map(Number);
  const stage = h > w ? 1080 : 1920; // EndCardScene: portrait frames get a 1080-wide stage
  const room = stage / 1.05 - 90 - 26 - 80;
  const width = Array.from(scene.name || "").length * 132 * 0.56;
  if (!wordmark && width > room)
    out.push(
      `the end card's name "${scene.name}" is too wide for the frame (~${Math.round(width)}px of ${Math.round(room)}px): use the product's short name`,
    );
  return out;
}

export function polish(
  script,
  { cta = "", brand = "", useLibrary = true } = {},
) {
  const scenes = script.scenes;
  const metaphor = scenes.some(
    (s) => CATALOG.scenes.find((c) => c.id === s.type)?.family === "metaphor",
  );
  let prevTone = "";
  let prevObj = null;
  // Metaphor videos get music arranged to the story (scripts/audio/score.py) instead of a flat loop.
  if (metaphor && script.music && typeof script.music === "object")
    script.music.arrange = true;
  scenes.forEach((s, j) => {
    const last = j === scenes.length - 1;
    if (s.type === "end-card" && brand) s.name = brand;
    if (s.type === "end-card" && !last) delete s.cta;
    if (s.type === "end-card" && last && !s.cta && cta) s.cta = cta;
    if (s.type === "end-card" && s.cta) s.cta = buttonText(s.cta, 40, brand);
    // The tagline doesn't repeat the button.
    if (s.type === "end-card" && s.cta && s.tagline) {
      const kept = s.tagline
        .split(/(?<=[.!?])\s+/)
        .filter((x) => textKey(x) !== textKey(s.cta));
      if (kept.length) s.tagline = kept.join(" ").replace(/\.$/, "");
    }
    if (
      "tone" in s ||
      [
        "object-line",
        "tile-line",
        "before-after",
        "orb-agents",
        "checklist",
        "shortcut",
        "word-swap",
        "end-card",
        "file-meter",
      ].includes(s.type)
    ) {
      s.tone = pickOther(TONES, s.tone, prevTone);
      prevTone = s.tone;
    } else {
      prevTone = "";
    }
    if (s.type === "object-line") {
      s.layout = pickOther(LAYOUTS, s.layout, prevObj?.layout);
      s.motion = pickOther(MOTIONS, s.motion, prevObj?.motion);
      prevObj = s;
    }
    if (s.type === "object-line" && s.objectAiImage) {
      const o = s.objectAiImage;
      // The library already has this exact object in the house style: reuse it instead of generating one.
      const hit = useLibrary && findObject(objectSubject(o.prompt));
      if (hit) {
        s.objectImage = hit.file;
        delete s.objectAiImage;
      } else {
        s.objectAiImage = {
          ...o,
          prompt: `${objectSubject(o.prompt)}, ${OBJECT_STYLE}`,
          width: 1024,
          height: 1024,
          steps: o.steps ?? 6,
          cutout: true,
          trim: true,
        };
      }
    }
    if (s.type === "branch-graph" && metaphor && s.zoom === undefined)
      s.zoom = 1.12;
    if (
      s.type === "branch-graph" &&
      s.rewindLabel &&
      !REWIND_WORDS.test(String(s.say || ""))
    )
      delete s.rewindLabel;
    // Light metaphor scenes flow into each other (no hard cut to an empty frame).
    if (metaphor) {
      if (j > 0) s.transition = "dissolve";
      else delete s.transition;
    }
    const speech = estSpeechSec(s.say);
    const min = s.type === "end-card" && !last ? 2.4 : minSecFor(s.type);
    const want = last
      ? Math.max(2.6, Number(s.pauseAfterSec) || 0)
      : Math.min(0.6, Number(s.pauseAfterSec ?? 0.4));
    s.pauseAfterSec =
      Math.round(Math.max(want, min - speech + 0.2) * 100) / 100;
  });
  return script;
}

/** Does this composed scene ask for an image or clip to be generated (FLUX / LTX through ComfyUI)? */
// The keys pipeline/assets.py generates, as an object with a prompt or a prompt string.
const GENERATED = new Set([
  "aiImage",
  "aiVideo",
  "objectAiImage",
  "skyAiImage",
  "wallpaperAiImage",
  "mascotAiImage",
  "orbAiVideo",
]);
// shortcut: a generated file already in the asset cache still counts; fine until people build without ComfyUI after generating with it.
export const needsGeneratedImage = (x) =>
  Boolean(x) &&
  typeof x === "object" &&
  Object.entries(x).some(
    ([k, v]) =>
      (GENERATED.has(k) &&
        String(typeof v === "string" ? v : v?.prompt || "").trim() !== "") ||
      needsGeneratedImage(v),
  );

/**
 * Can this storyboard become a valid video.json? Returns problems per scene (same order as sb.scenes).
 * Used by the review page (locks Approve) and by the script step (belt and braces).
 */
export function checkRenderable(
  slug,
  sb,
  {
    sources = loadSources(slug),
    examples = sceneExamples(),
    imageGenerator = hasImageGenerator(),
  } = {},
) {
  const project = loadProject(slug);
  const dir = projectDir(slug);
  const perScene = screenLimitProblems(sb, projectFormat(project));
  (sb.scenes || []).forEach((s, i) => {
    const gap = gapReason(s, examples);
    if (gap) perScene[i].push(gap);
    else if (!s.screen)
      perScene[i].push("on-screen content isn't made yet: press Compose");
    else if (s.screenKey !== screenKey(s))
      perScene[i].push(
        "on-screen content is out of date (the scene or what it shows changed): press Recompose",
      );
  });
  const { script, map } = assemble(
    project,
    sb,
    brandNameOf(slug, dir),
    examples,
  );
  if (script.scenes.length) {
    writeJSON(path.join(dir, "video.preview.json"), script); // to look at
    // Its own file per process: a check while a stage composes must not read the other one's script.
    const file = path.join(dir, `video.preview.${process.pid}.json`);
    writeJSON(file, script);
    let v;
    try {
      v = validate(file);
    } finally {
      fs.rmSync(file);
    }
    const research = Object.values(sources).join("\n");
    script.scenes.forEach((scene, j) => {
      const i = map[j];
      for (const e of v.errors)
        if (e.startsWith(`scenes[${j}]`))
          perScene[i].push(
            e.replace(/^scenes\[\d+\]\s*(\([^)]*\))?:?\s*/, "") || e,
          );
      perScene[i].push(...endCardProblems(scene, script));
      if (!imageGenerator && needsGeneratedImage(scene))
        perScene[i].push(
          "needs a generated image, and no image generator (ComfyUI) is installed: pick another scene, use a library object, or install ComfyUI",
        );
      perScene[i].push(
        ...factProblems(
          scene,
          examples[scene.type],
          sceneResearch(research, sb.scenes[i], loadFootage(slug)),
        ),
      );
    });
    const global = v.errors.filter((e) => !e.startsWith("scenes["));
    if (global.length) perScene[0]?.push(...global.map((e) => `script: ${e}`));
  }
  // Product shots only from the project's own footage, and the files must still be there.
  const footage = loadFootage(slug);
  for (const p of footageProblems(sb, footage)) {
    const n = Number(/^scene (\d+)/.exec(p)?.[1]);
    const i = sb.scenes.findIndex((s, k) => (s.id ?? k + 1) === n);
    if (i >= 0) perScene[i].push(p.replace(/^scene \d+: /, ""));
  }
  evidenceHeadlineProblems(sb, footage).forEach((ps, i) =>
    perScene[i].push(...ps),
  );
  sb.scenes.forEach((s, i) => {
    const item =
      s.scene === "phone-screen" &&
      footage.find((x) => x.id === String(s.footage || ""));
    if (item && !fs.existsSync(item.abs))
      perScene[i].push(`footage ${item.id} file is missing: ${item.file}`);
  });
  // On-screen text: no phrase the product must never say, nothing copied word for word from the example,
  // and no text an earlier scene (or this one) already showed: each fact is read once.
  const avoid = Array.isArray(project.avoid) ? project.avoid : [];
  const shown = []; // [{ id, key, text }] read so far
  sb.scenes.forEach((s, i) => {
    if (!s.screen) return;
    for (const [key, text] of onScreenText(s.screen)) {
      const id = sb.scenes[i].id ?? i + 1;
      const twice = shown
        .map((p) => ({ ...p, run: sharedRun(text, p.text) }))
        .find((p) => p.run);
      if (twice)
        perScene[i].push(
          `'${key}' repeats "${twice.run}" from ${twice.id === id ? "this scene" : `scene ${twice.id}`} ('${twice.key}'): say something new or leave it out`,
        );
      shown.push({ id, key, text });
    }
    const ex = examples[s.scene] || {};
    for (const [key, text] of onScreenText(s.screen)) {
      const hits = avoidHits(text, avoid);
      if (hits.length)
        perScene[i].push(
          `'${key}' says ${hits.map((h) => JSON.stringify(h)).join(", ")}, which this product must never say`,
        );
    }
    for (const [key, text] of onScreenText(ex)) {
      if (
        text.trim().split(/\s+/).length >= 2 &&
        onScreenText(s.screen).some(
          ([k, t]) =>
            k === key && t.trim().toLowerCase() === text.trim().toLowerCase(),
        )
      ) {
        perScene[i].push(
          `'${key}' is the example's text (${JSON.stringify(text)}): write it for this scene, or leave it out if it is optional`,
        );
      }
    }
  });
  const blockers = [
    ...perScene.flatMap((list, i) =>
      list.map((p) => `Scene ${sb.scenes[i].id ?? i + 1}: ${p}`),
    ),
    ...storyBlockers(sb, loadFootage(slug), projectFormat(project), project),
  ];
  return { perScene, blockers, ready: blockers.length === 0 };
}

async function fillContent(
  model,
  s,
  example,
  facts,
  brandName,
  problems,
  slug = "",
) {
  const got = await ollama(
    model,
    SYSTEM,
    sceneMessage(s, example, facts, brandName, problems),
  );
  const screen = currencyFirst(
    fixEnums(
      cleanText(
        Object.fromEntries(
          Object.entries(got).filter(
            ([k]) => k in example && k !== "say" && k !== "type",
          ),
        ),
      ),
      example,
    ),
  );
  // An optional slot copied word for word from the example says nothing about this scene: leave it out.
  for (const k of CATALOG.scenes.find((x) => x.id === s.scene)?.optional ||
    []) {
    if (
      typeof screen[k] === "string" &&
      typeof example[k] === "string" &&
      screen[k].trim().toLowerCase() === example[k].trim().toLowerCase()
    )
      delete screen[k];
  }
  // The footage file comes from the project's list, never from the model.
  if (s.scene === "phone-screen" && slug) {
    const item = loadFootage(slug).find(
      (x) => x.id === String(s.footage || ""),
    );
    if (item) screen.src = footageSrc(slug, item);
    else delete screen.src;
  }
  return screen;
}

/** A currency symbol the writer put in `unit` ("0 $") moves to `prefix` ("$0"), on the stat and its tiles. */
const CURRENCY = new Set(["$", "€", "£", "¥", "₹", "Rs"]);
export function currencyFirst(screen) {
  for (const s of [
    screen,
    ...(Array.isArray(screen.stats) ? screen.stats : []),
  ]) {
    if (s && CURRENCY.has(String(s.unit ?? "").trim()) && !s.prefix) {
      s.prefix = s.unit.trim();
      delete s.unit;
    }
  }
  return screen;
}

/** Style switches the writer invents ("tone": "clean") fall back to the example's value: a style word is never worth a fix pass. */
const ENUMS = {
  tone: ["mist", "sky", "paper"],
  layout: ["left", "right", "center"],
  motion: ["float", "swing", "tilt"],
};
export function fixEnums(screen, example) {
  // Only the light metaphor scenes share these switches (clip's "layout" means something else).
  if (CATALOG.scenes.find((c) => c.id === example?.type)?.family !== "metaphor")
    return screen;
  for (const [key, allowed] of Object.entries(ENUMS)) {
    if (key in screen && !allowed.includes(screen[key])) {
      if (allowed.includes(example?.[key])) screen[key] = example[key];
      else delete screen[key];
    }
  }
  return screen;
}

/**
 * Make (or remake) the on-screen content. Default: every scene that has none or a stale one.
 * `all: true` remakes everything; `only: [indexes]` remakes just those. Without `only`, kept scenes that
 * would lock Approve are repaired too. `draft: true` (the writer chose the scene types) may swap a scene for the
 * plain one, and its notes join "Last revision"; else they are "Last Compose". Reads and writes storyboard.json
 * (so any earlier approval no longer matches: the user approves again).
 */
export async function composeScreens(
  slug,
  {
    model = MODEL,
    only = null,
    all = false,
    draft = false,
    log = (m) => process.stderr.write(`${m}\n`),
  } = {},
) {
  const dir = projectDir(slug);
  const sbPath = path.join(dir, "storyboard.json");
  const sb = readJSON(sbPath);
  if (!sb) throw new Error("No storyboard yet.");
  const project = loadProject(slug); // throws if the project is missing
  const sources = loadSources(slug);
  const examples = sceneExamples();
  const facts = factsText(sb, sources);
  const brandName = brandNameOf(slug, dir);
  if (brandName === slug) log(`[compose] WARN: ${brandFallbackHint(slug)}`);
  for (const w of missingPeaks(
    sb.scenes,
    loadFootage(slug),
    projectFormat(project),
  ))
    log(`[compose] WARN: ${w}`);
  const research = Object.values(sources).join("\n");
  const fbPath = path.join(dir, "feedback.json");
  const { composeChanges, ...feedback } = readJSON(fbPath, {});
  if (!draft && composeChanges) writeJSON(fbPath, feedback); // "Last Compose" is this run's, even when it changes nothing

  const todo = sb.scenes
    .map((s, i) => i)
    .filter((i) => !gapReason(sb.scenes[i], examples))
    .filter((i) =>
      only
        ? only.includes(i)
        : all ||
          !sb.scenes[i].screen ||
          sb.scenes[i].screenKey !== screenKey(sb.scenes[i]),
    );
  const kept = !only
    ? checkRenderable(slug, sb, { sources, examples }).perScene
    : [];
  const broken = sb.scenes
    .map((s, i) => i)
    .filter(
      (i) =>
        kept[i]?.some((p) => !NOT_TEXT.test(p)) &&
        !todo.includes(i) &&
        !gapReason(sb.scenes[i], examples),
    );
  if (!todo.length && !broken.length) {
    log("[compose] every scene already has current on-screen content");
    return {
      composed: [],
      left: checkRenderable(slug, sb, { sources, examples }).blockers,
    };
  }
  for (const i of todo) {
    const s = sb.scenes[i];
    log(`[compose] scene ${i + 1}/${sb.scenes.length} ${s.scene} …`);
    s.screen = await fillContent(
      model,
      s,
      examples[s.scene],
      facts,
      brandName,
      null,
      slug,
    );
    s.screenKey = screenKey(s);
  }
  const work = [...todo, ...broken];
  const old = new Map(
    broken.map((i) => [i, screenLeaves(sb.scenes[i].screen)]),
  );
  // Check, then give each scene with problems up to two more tries; keep whichever has fewer problems.
  const problemsOf = () => {
    writeJSON(sbPath, sb);
    return checkRenderable(slug, sb, { sources, examples }).perScene;
  };
  let per = problemsOf();
  for (let pass = 1; pass <= 2; pass++) {
    const bad = work.filter((i) => per[i].length);
    if (!bad.length) break;
    log(
      `[compose] ${bad.reduce((n, i) => n + per[i].length, 0)} problem(s) in ${bad.length} scene(s); fix pass ${pass}…`,
    );
    for (const i of bad) {
      const s = sb.scenes[i];
      const before = s.screen;
      const was = checkRenderable(slug, sb, { sources, examples }).perScene;
      s.screen = await fillContent(
        model,
        s,
        examples[s.scene],
        facts,
        brandName,
        per[i],
        slug,
      );
      // Count everything the approval lock counts (schema + facts), not only the facts.
      const after = checkRenderable(slug, sb, { sources, examples }).perScene;
      if (!isBetter(was, after, i)) s.screen = before; // not better: keep the old one
    }
    per = problemsOf();
  }
  // Invented commands that survived the retries: drop them. A shorter list of real commands is still true.
  for (const i of work) {
    const n = dropInventedCode(sb.scenes[i].screen, research);
    if (n)
      log(
        `[compose] scene ${i + 1}: removed ${n} command line(s) that are not in the docs`,
      );
  }
  const changes = []; // the review page lists them under "Last revision" (draft) or "Last Compose"
  // Invented numbers that survived too: leave them out, or use the scene that needs none.
  for (const i of work) {
    const s = sb.scenes[i];
    const all = () => checkRenderable(slug, sb, { sources, examples }).perScene;
    const problems = () => all()[i];
    const invented = () => problems().some((p) => INVENTED.test(p));
    if (!invented()) continue;
    const n = dropInventedNumbers(s, problems);
    if (n)
      log(
        `[compose] scene ${i + 1}: removed ${n} number(s) that are not in your facts`,
      );
    const light =
      CATALOG.scenes.find((c) => c.id === s.scene)?.family === "metaphor";
    const plainUsed = sb.scenes.filter((x) => x.scene === PLAIN.scene).length;
    if (
      !draft || // Compose: a person chose these scenes
      !invented() ||
      !light ||
      s.scene === "end-card" ||
      s.scene === PLAIN.scene ||
      (i === 0 && s.scene === "type-sky") || // the hook: a person decides
      plainUsed >= maxUsesOf(PLAIN.scene)
    )
      continue;
    let [best, was] = [s, all()];
    // The same number of tries as any other scene: one, then two with its problems. The best one stays.
    for (let left = null, n = 0; n < 3 && left?.length !== 0; n++) {
      const next = (sb.scenes[i] = { ...s, ...PLAIN });
      try {
        next.screen = await fillContent(
          model,
          next,
          examples[next.scene],
          facts,
          brandName,
          left,
          slug,
        );
      } catch (err) {
        log(`[compose] scene ${i + 1}: no replacement made (${err.message})`);
        break;
      }
      next.screenKey = screenKey(next);
      dropInventedNumbers(next, problems);
      const now = all();
      left = now[i];
      if (isBetter(was, now, i)) [best, was] = [next, now];
    }
    sb.scenes[i] = best;
    if (best === s) continue;
    const request = `Scene ${s.id ?? i + 1}: ${s.scene} needs a number your facts don't have`;
    changes.push({ request, change: `Uses ${best.scene} instead` });
    log(`[compose] ${request}; using ${best.scene} instead`);
  }
  writeJSON(sbPath, sb);
  // The person may have typed the text a repair replaced.
  for (const i of broken) {
    const now = new Set(screenLeaves(sb.scenes[i].screen).map(([, t]) => t));
    const lost = old.get(i).filter(([p, t]) => !now.has(t) && !(p in ENUMS));
    if (lost.length)
      changes.push({
        request: `Scene ${sb.scenes[i].id ?? i + 1} could not be approved`,
        change: `Replaced or removed: ${lost.map(([, t]) => `"${t}"`).join(", ")}`,
      });
  }
  if (changes.length) {
    const fb = readJSON(fbPath, {});
    writeJSON(fbPath, {
      notes: "",
      ...fb,
      ...(draft
        ? { changesMade: [...(fb.changesMade || []), ...changes] }
        : { composeChanges: changes }),
    });
  }
  const result = checkRenderable(slug, sb, { sources, examples });
  log(
    `[compose] done: ${work.length} scene(s) made · ${result.blockers.length} problem(s) left${result.blockers.length ? " (fix them on the review page)" : ""}`,
  );
  return { composed: work, left: result.blockers };
}
