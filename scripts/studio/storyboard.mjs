/**
 * Storyboard: the one page the user approves before anything is generated.
 *
 *   findings  what the research found (every claim cites research sources: "P1", "P2", …, "REF")
 *   story     the message, hook, arc and call to action
 *   scenes    one row per scene: what the voice says, what the screen shows, why that proves it,
 *             which existing scene can show it (catalog id) or "new" (a gap to build)
 *
 * checkStoryboard() returns { errors, warnings, gaps, estSec } and never changes the storyboard.
 * storyboardHash() fingerprints it; an approval is valid only for the exact hash it approved.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  copyBudget,
  copyLint,
  lineSec,
  narrationSec,
  normWords,
  STOP as COPY_STOP,
  words,
} from "./copy.mjs";
import { compareToBrief, styleBrief } from "./style.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const CATALOG = JSON.parse(
  fs.readFileSync(path.join(HERE, "scene-catalog.json"), "utf8"),
);
const CATALOG_IDS = new Set(CATALOG.scenes.map((s) => s.id));
const DECORATIVE = new Set(["dot-orbit", "interactive-grid"]);

export function skeleton(project) {
  return {
    version: 1,
    project: project?.slug ?? "",
    draftedBy: "manual",
    findings: {
      oneLiner: "",
      audience: "",
      problem: "",
      features: [{ name: "", detail: "", proofShot: "", sources: [] }],
      proofPoints: [{ claim: "", sources: [] }],
      tone: "",
    },
    story: {
      corePromise: "",
      message: "",
      hook: "",
      arc: [""],
      cta: "",
      format: "16:9",
      targetSec: 40,
      styleNotes: "",
    },
    scenes: [
      {
        id: 1,
        role: "",
        say: "",
        shows: "",
        proves: "",
        scene: "",
        fit: "template",
        newSceneNeed: "",
      },
    ],
    openQuestions: [],
  };
}

function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(v[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v);
}

/** Content fingerprint (key order and formatting don't matter; any edit to content does). */
export function storyboardHash(sb) {
  return crypto
    .createHash("sha256")
    .update(stable(sb))
    .digest("hex")
    .slice(0, 16);
}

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

/** Numbers in a text with the word after them: [{text, digits, unit}] ("48.6 gigabytes" → "48.6", "gigabytes"). */
export const findNumbers = (s) =>
  [
    ...String(s || "").matchAll(
      /(?<![\w.])(\d[\d,]*(?:\.\d+)?)(?:\s*([A-Za-z]+))?/g,
    ),
  ].map((m) => ({
    text: m[1],
    digits: m[1].replace(/,/g, ""),
    unit: (m[2] || "").toLowerCase(),
  }));

const UNIT_SCALES = [
  [/^(k|thousand)$/, [1e3]],
  [/^(kb|kilobytes?)$/, [1e3, 1024]],
  [/^(m|mn|million|millions)$/, [1e6]],
  [/^(mb|megabytes?)$/, [1e6, 1024 ** 2]],
  [/^(b|bn|billion|billions)$/, [1e9]],
  [/^(gb|gigabytes?)$/, [1e9, 1024 ** 3]],
  [/^(tb|terabytes?)$/, [1e12, 1024 ** 4]],
];

/**
 * Is this number in the research? Either as written, or as the human-unit rounding of a raw research
 * number ("48.6 GB" / "48.6 gigabytes" from "48,601,234,688 bytes", "498k" from "498,213").
 * `research` is lower-cased with commas removed.
 */
export function numberSourced({ digits, unit = "" }, research) {
  if (hasNumber(research, digits)) return true;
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

/**
 * @param sb       storyboard object
 * @param sources  { P1: "page text…", REF: "…" } — text the claims may cite
 * @param ref      reference summary (reference.json) or null
 */
/**
 * Is the video about one thing? The core promise must exist, arrive within the first three scenes,
 * get at least 35% of the narration, and come back in the closer. Old storyboards without roles are skipped.
 * A story format with beats decides what each scene says, so it skips the 35% share rule.
 */
export function coreProblems(sb, fmt = null) {
  const scenes = sb?.scenes || [];
  if (!scenes.some((s) => s.role)) return [];
  const out = [];
  const promise = String(sb.story?.corePromise || "").trim();
  if (!promise)
    out.push(
      "story.corePromise is empty: name the one thing that makes this product different",
    );
  const total = scenes.reduce((n, s) => n + words(s.say), 0) || 1;
  const core = scenes.filter((s) => s.role === "core");
  const share = core.reduce((n, s) => n + words(s.say), 0) / total;
  const first = scenes.findIndex((s) => s.role === "core");
  if (!core.length)
    out.push('no scene has role "core": the core promise is never shown');
  else {
    if (first > 2)
      out.push(
        `the core promise first appears in scene ${first + 1}; bring it into the first three scenes`,
      );
    if (share < 0.35 && !fmt?.beats?.length)
      out.push(
        `the core promise gets ${Math.round(share * 100)}% of the narration; give it at least 35% (2-4 scenes that show it)`,
      );
  }
  scenes.forEach((s, i) => {
    if (i > 0 && s.scene === "end-card" && scenes[i - 1].scene === "end-card") {
      out.push(
        `scenes ${i} and ${i + 1} are both end-cards; use ONE closing end-card whose line repeats the core promise and ends with the call to action`,
      );
    }
  });
  const key = (t) =>
    new Set(
      (
        String(t)
          .toLowerCase()
          .match(/[a-z0-9]{4,}/g) || []
      ).filter((w) => !STOP.has(w)),
    );
  const last = scenes[scenes.length - 1];
  const promiseWords = key(promise);
  if (
    promise &&
    last &&
    ![...key(`${last.say} ${JSON.stringify(last.screen || {})}`)].some((w) =>
      promiseWords.has(w),
    )
  ) {
    out.push("the closer doesn't repeat the core promise");
  }
  return out;
}
const STOP = new Set([
  "your",
  "with",
  "that",
  "this",
  "from",
  "they",
  "have",
  "every",
  "into",
  "than",
  "what",
  "just",
  "more",
  "it's",
  "without",
]);

/** Budgets for this storyboard: the reference's style brief, the story's target length and its story format. */
export function budgetFor(sb, ref, format = null) {
  return copyBudget(
    styleBrief(ref),
    Number(sb?.story?.targetSec) || ref?.duration_sec || 0,
    {
      scenes: (sb?.scenes || []).length,
      cta: sb?.story?.cta,
      format,
    },
  );
}

export function checkStoryboard(sb, sources = {}, ref = null, fmt = null) {
  const errors = [];
  const warnings = [];
  const gaps = [];
  const need = (cond, msg) => cond || errors.push(msg);

  need(sb && typeof sb === "object", "storyboard is not an object");
  if (!sb || typeof sb !== "object")
    return { errors, warnings, gaps, estSec: 0 };
  const f = sb.findings || {};
  const st = sb.story || {};
  need(f.oneLiner, "findings.oneLiner is empty");
  need(f.audience, "findings.audience is empty");
  need(
    Array.isArray(f.features) && f.features.length > 0,
    "findings.features is empty",
  );
  need(st.message, "story.message is empty");
  need(st.hook, "story.hook is empty");
  need(st.cta, "story.cta is empty");
  need(Array.isArray(sb.scenes) && sb.scenes.length > 0, "no scenes");

  const known = new Set(Object.keys(sources));
  const checkClaim = (label, text, cites) => {
    const list = Array.isArray(cites) ? cites : [];
    if (list.length === 0) {
      warnings.push(`${label}: no source cited`);
      return;
    }
    for (const c of list)
      if (!known.has(c)) errors.push(`${label}: unknown source "${c}"`);
    const cited = list
      .map((c) => String(sources[c] || ""))
      .join("\n")
      .toLowerCase()
      .replace(/,/g, "");
    for (const n of numbersIn(text)) {
      const bare = n.toLowerCase().replace(/,/g, "").replace(/\s+/g, "");
      const digits = bare.match(/\d[\d.]*/)?.[0] ?? bare;
      if (!hasNumber(cited, digits))
        warnings.push(
          `${label}: number "${n}" not found in cited source(s) ${list.join(", ")}`,
        );
    }
  };
  (f.features || []).forEach((x, i) => {
    need(x.name, `findings.features[${i}].name is empty`);
    if (!x.proofShot)
      warnings.push(
        `feature "${x.name || i}": no proof shot (what should the viewer see?)`,
      );
    checkClaim(`feature "${x.name || i}"`, `${x.name} ${x.detail}`, x.sources);
  });
  (f.proofPoints || []).forEach((x, i) =>
    checkClaim(`proof point ${i + 1}`, x.claim, x.sources),
  );

  // Voice lines don't cite sources, so every number spoken must appear somewhere in the research.
  const allText = researchText(sources);
  let estSec = 0;
  (sb.scenes || []).forEach((s, i) => {
    const tag = `scene ${s.id ?? i + 1}`;
    need(s.say, `${tag}: no voice line`);
    for (const n of unsourcedNumbers(s.say, allText)) {
      if (Object.keys(sources).length) {
        warnings.push(
          `${tag}: says "${n.text}" but no source contains that number (made up?)`,
        );
      }
    }
    need(s.shows, `${tag}: nothing on screen described`);
    if (!s.proves) warnings.push(`${tag}: doesn't say what the visual proves`);
    const w = words(s.say);
    estSec += lineSec(s.say);
    if (w > 28)
      warnings.push(`${tag}: ${w} words is long for one scene (aim for 8–24)`);
    const fit = s.fit || "template";
    if (!["template", "adapt", "new"].includes(fit))
      errors.push(`${tag}: fit must be template, adapt or new`);
    if (fit === "new" || !s.scene || s.scene === "new") {
      gaps.push({ scene: s.id ?? i + 1, need: s.newSceneNeed || s.shows });
    } else if (!CATALOG_IDS.has(s.scene)) {
      errors.push(
        `${tag}: unknown scene "${s.scene}" (use a catalog id or "new")`,
      );
    } else {
      const cat = CATALOG.scenes.find((c) => c.id === s.scene);
      if (cat.family === "reel" && fit === "template") {
        warnings.push(
          `${tag}: "${s.scene}" has the older reel look; mark fit "adapt" (needs restyling)`,
        );
      }
      if (DECORATIVE.has(s.scene)) {
        warnings.push(
          `${tag}: "${s.scene}" is decorative; it can't prove "${(s.proves || s.say).slice(0, 60)}"`,
        );
      }
      if (fit === "adapt")
        gaps.push({
          scene: s.id ?? i + 1,
          need: s.newSceneNeed || `adapt ${s.scene}: ${s.shows}`,
        });
    }
  });
  estSec = Math.round(estSec);

  // Variety: the same scene layout over and over reads as a template, not a story.
  const counts = {};
  for (const s of sb.scenes || [])
    if (s.scene && s.scene !== "new")
      counts[s.scene] = (counts[s.scene] || 0) + 1;
  for (const [id, n] of Object.entries(counts)) {
    const max =
      CATALOG.scenes.find((x) => x.id === id)?.maxUses ??
      (id === "object-line" ? 4 : 2);
    if (n > max)
      errors.push(
        `scene "${id}" is used ${n} times (max ${max}): vary the visuals`,
      );
  }
  // Scenes used for something they can't mean.
  (sb.scenes || []).forEach((s, i) => {
    const tag = `scene ${s.id ?? i + 1}`;
    if (
      s.scene === "branch-graph" &&
      !/\b(fork|branch|version|revert|rewind|undo|history|roll ?back|copy|copies|merge)/i.test(
        `${s.say} ${s.shows}`,
      )
    ) {
      warnings.push(
        `${tag}: "branch-graph" only proves forks, branches, versions or rewinds; pick another scene for "${String(s.say).slice(0, 50)}"`,
      );
    }
    if (
      s.scene === "type-sky" &&
      s.screen?.line &&
      !s.screen.line.includes("{chip}") &&
      sb.scenes[i + 1]?.scene !== "end-card"
    ) {
      warnings.push(
        `${tag}: the hook doesn't name the product; put {chip} in its line or follow it with an end-card title`,
      );
    }
  });
  for (const p of coreProblems(sb, fmt)) warnings.push(p);
  // The product must be named on screen in the first seconds.
  const first = sb.scenes?.[0]?.scene;
  const metaphor = (sb.scenes || []).some(
    (s) => CATALOG.scenes.find((c) => c.id === s.scene)?.family === "metaphor",
  );
  if (metaphor && first && !["end-card", "type-sky"].includes(first)) {
    warnings.push(
      'scene 1 should name the product: a "type-sky" hook question with the product as {chip}, or an "end-card" title',
    );
  }

  // Copy budgets (words per line, hook, closer; length range from the story format) and copy problems.
  const brief = styleBrief(ref);
  for (const p of copyLint(sb, budgetFor(sb, ref, fmt)))
    warnings.push(`copy: ${p.message}`);
  // Style the reference asked for: scene count, hook length, words per scene, format.
  for (const r of compareToBrief(sb, brief, estSec)) {
    if (!r.ok && r.label !== "Length")
      warnings.push(
        `reference style: ${r.label} is ${r.storyboard}, the reference has ${r.reference}`,
      );
  }
  return { errors, warnings, gaps, estSec };
}

/** phone-screen scenes must name one item of the project's FOOTAGE list (the only real shots of the app). */
export function footageProblems(sb, footage = []) {
  const ids = new Set(footage.map((f) => f.id));
  const used = new Map();
  return (sb?.scenes || [])
    .map((s, i) => ({ s, tag: `scene ${s.id ?? i + 1}` }))
    .filter(({ s }) => s.scene === "phone-screen")
    .flatMap(({ s, tag }) => {
      if (!footage.length)
        return [
          `${tag}: "phone-screen" needs real footage of the app, and this project has none (add a footage list)`,
        ];
      if (!ids.has(String(s.footage || "")))
        return [
          `${tag}: set "footage" to one FOOTAGE id that shows ${JSON.stringify(String(s.shows || "").slice(0, 60))} (got ${JSON.stringify(s.footage ?? "")})`,
        ];
      const out = [];
      const id = String(s.footage);
      // A result's follow-up plays on in the clip its call scene showed (see skeleton.mjs).
      if (used.has(id) && s.part !== "follow")
        out.push(
          `${tag}: footage ${id} is already shown in scene ${used.get(id)}; pick another FOOTAGE item or a text scene`,
        );
      else used.set(id, s.id ?? "?");
      // "shows" may only describe the one item it names.
      const named = [
        ...new Set(String(s.shows || "").match(/\bF\d+\b/g) || []),
      ].filter((x) => x !== id);
      if (named.length)
        out.push(
          `${tag}: "shows" mentions ${named.join(", ")}, but a phone-screen shows only its own footage (${id})${named.some((x) => !ids.has(x)) ? "; some of those ids aren't in FOOTAGE" : ""}`,
        );
      return out;
    });
}

/** project.json "avoid": phrases the product must never say (claims, ad-policy words). Whole words, any case. */
export function avoidHits(text, avoid = []) {
  const t = String(text || "");
  const esc = (p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return avoid.filter(
    (p) => p && new RegExp(`(^|[^\\p{L}])${esc(p)}($|[^\\p{L}])`, "iu").test(t),
  );
}

/** Voice lines that use an avoided phrase. */
export function avoidProblems(sb, avoid = []) {
  if (!avoid.length) return [];
  return (sb?.scenes || []).flatMap((s, i) => {
    const hits = avoidHits(s.say, avoid);
    return hits.length
      ? [
          `scene ${s.id ?? i + 1}: the voice line uses ${hits.map((h) => JSON.stringify(h)).join(", ")}, which this product must never say: rephrase`,
        ]
      : [];
  });
}

/** The storyboard schema the typed API validates against (generated from studio_api/models.py). */
const SCHEMA = JSON.parse(
  fs.readFileSync(
    new URL("../../studio_api/schema/storyboard.v1.json", import.meta.url),
    "utf8",
  ),
);

function prune(v, node, dropped, at) {
  if (node?.$ref) node = SCHEMA.$defs[node.$ref.split("/").pop()];
  if (node?.anyOf)
    node =
      node.anyOf.find(
        (n) => n.$ref || n.type === "object" || n.type === "array",
      ) ?? node;
  if (node?.$ref) node = SCHEMA.$defs[node.$ref.split("/").pop()];
  if (Array.isArray(v))
    return node?.items
      ? v.map((x, i) => prune(x, node.items, dropped, `${at}[${i}]`))
      : v;
  if (!v || typeof v !== "object" || !node?.properties) return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) {
    const where = at ? `${at}.${k}` : k;
    if (Object.hasOwn(node.properties, k))
      out[k] = prune(x, node.properties[k], dropped, where);
    else if (node.additionalProperties === false) dropped.push(where);
    else out[k] = x;
  }
  return out;
}

/**
 * Keep only the keys the storyboard schema has. An LLM reply can carry extras (a revise once left "changesMade" in
 * storyboard.json), and the typed API refuses a file with unknown keys, which would lock the project.
 */
export function pruneStoryboard(sb) {
  const dropped = [];
  return { sb: prune(sb, SCHEMA, dropped, ""), dropped };
}

/** The user's format and length (project.json "format", "seconds") override what the writer put in the story. */
export function applyFormat(sb, { format, seconds } = {}) {
  if (!format && !seconds) return sb;
  return {
    ...sb,
    story: {
      ...sb.story,
      ...(format ? { format } : {}),
      ...(seconds ? { targetSec: seconds } : {}),
    },
  };
}

/** The narration should land near the user's length; the story format sets the range (default 60-115 %). */
export function formatProblems(sb, { seconds } = {}, fmt = null) {
  if (!seconds) return [];
  const [lo, hi] = fmt?.rules?.length || [0.6, 1.15];
  const est = narrationSec(sb);
  if (est > seconds * hi)
    return [
      `the narration runs about ${est} s but the user asked for at most ${seconds} s: cut words or scenes`,
    ];
  if (est < seconds * lo)
    return [
      `the narration runs about ${est} s but the user asked for about ${seconds} s: add a scene on another FOOTAGE moment, or say more about what is on screen`,
    ];
  return [];
}

/** Short lines score low in embeddings even in the clip's own words: 2+ shared content words or a shared number is a fit. */
const sharesWords = (say, shows) => {
  const key = (t) =>
    new Set(normWords(numbersAsDigits(t)).filter((w) => !COPY_STOP.has(w)));
  const own = key(shows);
  const shared = [...key(say)].filter((w) => own.has(w));
  return shared.length >= 2 || shared.some((w) => /\d/.test(w));
};

/** How far below the best-fitting clip a scene's own clip may score before its line is sent back. */
const FIT_MARGIN = 0.04;

/**
 * Lines that don't fit the footage under them. `sims[sceneId][footageId]` is the similarity of the
 * voice line to each clip's description (local embeddings, see draft.mjs). Relative, not absolute:
 * a line is sent back when another clip fits it clearly better than its own.
 */
export function footageFitProblems(sb, footage = [], sims = {}) {
  const out = [];
  for (const s of sb.scenes || []) {
    // A result call ("Six.") is too short to match a clip; the skeleton chose its clip.
    if (s.part === "call") continue;
    const row = sims[s.id];
    const own = row?.[s.footage];
    if (own === undefined) continue;
    if (sharesWords(s.say, footage.find((f) => f.id === s.footage)?.shows))
      continue;
    const best = Math.max(...Object.values(row));
    if (best - own > FIT_MARGIN) {
      const item = footage.find((f) => f.id === s.footage);
      out.push(
        `scene ${s.id}: the line doesn't match its footage ${s.footage} ("${item?.shows || ""}"). Rewrite the line about what ${s.footage} shows, or use the footage that shows the line`,
      );
    }
  }
  return out;
}

/**
 * A story that opens on one session (one match, one run) stays in it while that session has clips left:
 * jumping to another match's result breaks the stakes the opener set.
 */
export function sessionProblems(sb, footage = [], fmt = null) {
  const byId = new Map(footage.map((f) => [f.id, f]));
  const shots = (sb.scenes || []).filter(
    (s) => s.scene === "phone-screen" && byId.has(String(s.footage || "")),
  );
  // Moments of one recording (same file) must keep the order they happened in.
  const order = shots.slice(1).flatMap((s, k) => {
    const a = byId.get(String(shots[k].footage));
    const b = byId.get(String(s.footage));
    return a.file &&
      a.file === b.file &&
      (b.startAtSec ?? 0) < (a.startAtSec ?? 0)
      ? [
          `scene ${s.id}: ${b.id} happens before ${a.id} in the same recording; show the moments in the order they happened`,
        ]
      : [];
  });
  const sessionOf = (s) => byId.get(String(s.footage)).session;
  // A one-session format's session is the first one it shows, and it opens inside it (the stakes), not on a menu.
  const game = Boolean(fmt?.rules?.one_session);
  const start = game ? shots.findIndex(sessionOf) : 0;
  const open = start >= 0 && shots[start] ? sessionOf(shots[start]) : undefined;
  const opener =
    game && open && start > 0
      ? [
          `scene ${shots[0].id}: this story opens inside one session (its stakes), not on ${shots[0].footage}; open on a "${open}" item`,
        ]
      : [];
  if (!open) return order;
  const used = new Set(shots.map((s) => String(s.footage)));
  const left = footage.filter((f) => f.session === open && !used.has(f.id));
  return [
    ...opener,
    ...order,
    ...shots.slice(start + 1).flatMap((s) => {
      const other = sessionOf(s);
      if (game && !other)
        return [
          `scene ${s.id}: ${s.footage} is not part of the "${open}" session; this story stays inside that session (use a "${open}" item or drop the scene)`,
        ];
      if (!other || other === open) return [];
      // A gameplay reel's stakes belong to one match: another match's scoreboard contradicts them.
      if (game)
        return [
          `scene ${s.id}: the story opened in session "${open}" but this clip is from "${other}" (another match, another score). Use only "${open}" items${left.length ? ` (${left.map((f) => f.id).join(", ")})` : ""}, or drop the scene`,
        ];
      return left.length
        ? [
            `scene ${s.id}: the story opened in session "${open}" but this clip is from "${other}"; use ${left.map((f) => f.id).join(" or ")} from "${open}"`,
          ]
        : [];
    }),
  ];
}

/** The format's shape: where it opens, and how many end cards it has (only ever as the last scene). */
export function shapeProblems(sb, fmt = null) {
  const r = fmt?.rules || {};
  const scenes = sb.scenes || [];
  const out = [];
  if (
    r.first_frame === "evidence" &&
    scenes[0] &&
    scenes[0].scene !== "phone-screen"
  )
    out.push(
      `scene ${scenes[0].id}: this story opens on its evidence (phone-screen on the stakes), not on ${scenes[0].scene}`,
    );
  if (r.end_cards > 0) {
    const cards = scenes.filter((s) => s.scene === "end-card");
    scenes.forEach((s, i) => {
      if (i > 0 && s.scene === "end-card" && i < scenes.length - 1)
        out.push(`scene ${s.id}: the end card comes only as the last scene`);
    });
    if (cards.length > r.end_cards)
      out.push(
        `this story has ${cards.length} end cards; it has at most ${r.end_cards}`,
      );
  }
  return out;
}

/**
 * Story problems that still block approval after the writer's fix pass. Only structured formats (with beats):
 * free-form launch storyboards keep these as draft-time hints, as before.
 */
export function storyBlockers(sb, footage = [], fmt = null, { seconds } = {}) {
  if (!fmt?.beats?.length) return [];
  return [
    ...shapeProblems(sb, fmt),
    ...sessionProblems(sb, footage, fmt),
    ...formatProblems(sb, { seconds }, fmt),
  ];
}
