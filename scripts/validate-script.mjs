#!/usr/bin/env node
/**
 * Validate reel-pipeline video.json scripts and branding.json against src/types.ts contracts.
 * Usage:
 *   node scripts/validate-script.mjs                 # validates video.json, branding.json, and examples/*.json
 *   node scripts/validate-script.mjs custom.json     # validates specific script file(s)
 */

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { STORYBOARD_ASPECTS } from "./studio/formats.mjs";

const THEMES = new Set([
  "midnight",
  "editorial",
  "neon",
  "emerald",
  "studio-light",
]);
const ASPECTS = new Set(STORYBOARD_ASPECTS);
const AESTHETICS = new Set([
  "default",
  "cloud-os",
  "editorial-swiss",
  "cobalt-glass",
]);
const TTS_BACKENDS = new Set(["auto", "kokoro", "chatterbox", "qwen3"]);
const SURFACES = new Set(["dark", "light", "paper", "accent"]);
const CAMERAS = new Set([
  "none",
  "push",
  "push-fast",
  "pull",
  "float",
  "punch",
]);
const TRANSITIONS = new Set([
  "none",
  "pop",
  "whip-up",
  "whip-left",
  "zoom",
  "white-flash",
  "orb-zoom",
  "dissolve",
  "macro-pull",
  "blur-swipe",
]);
const BACKDROPS = new Set(["grid", "dots", "shapes", "code", "clean"]);
const CAPTIONS = new Set(["pill", "minimal", "kinetic", "block"]);
const HEADER_STYLES = new Set(["default", "glass-tag"]);
const PACING = new Set(["fast", "balanced", "explainer"]);
const EMOTIONS = new Set(["hyped", "crisp", "story", "suspense", "urgent"]);
const SCENE_TYPES = new Set([
  "hook",
  "terminal",
  "stat",
  "diff",
  "repo",
  "flow",
  "cta",
  "beats",
  "timeline",
  "chat",
  "split",
  "card-shine",
  "audio-card",
  "logo-draw",
  "sky-opener",
  "mascot-orb",
  "spatial-desktop",
  "notes-highlight",
  "dot-orbit",
  "finder-info",
  "branch-graph",
  "object-line",
  "end-card",
  "tile-line",
  "before-after",
  "type-sky",
  "file-meter",
  "orb-agents",
  "checklist",
  "shortcut",
  "word-swap",
  "customizer-split",
  "sky-rail",
  "interactive-grid",
  "clip",
  "phone-screen",
  "object-3d",
  "product-assemble",
]);

/** A local media path (not a URL) must exist under public/. */
function missingPublic(src) {
  if (typeof src !== "string" || /^https?:\/\//i.test(src)) return false;
  return !fs.existsSync(path.join(repoRoot, "public", src.replace(/^\/+/, "")));
}

function nonEmptyArray(value) {
  return Array.isArray(value) && value.length > 0;
}

const isStringArray = (v) =>
  Array.isArray(v) &&
  v.length > 0 &&
  v.every((x) => typeof x === "string" && x.trim());
const isNumberTuple = (v, n) =>
  Array.isArray(v) && v.length === n && v.every((x) => typeof x === "number");

/** script.brand (src/brand.tsx): optional, but a mark or mascot must be drawable. */
function brandErrors(brand) {
  if (brand === undefined) return [];
  if (!brand || typeof brand !== "object" || Array.isArray(brand))
    return ["Top-level 'brand' must be an object."];
  const errors = [];
  if (brand.aliases !== undefined && !isStringArray(brand.aliases))
    errors.push("brand.aliases must be an array of names.");
  if (brand.mark !== undefined) {
    if (
      typeof brand.mark?.viewBox !== "string" ||
      !isStringArray(brand.mark?.paths)
    ) {
      errors.push(
        "brand.mark needs 'viewBox' (string) and 'paths' (array of SVG path strings).",
      );
    }
  }
  if (brand.mascot !== undefined) {
    const m = brand.mascot;
    if (typeof m?.body !== "string" || !m.body.trim())
      errors.push("brand.mascot needs 'body' (SVG path string).");
    if (m?.eyes !== undefined && !isStringArray(m.eyes))
      errors.push("brand.mascot.eyes must be an array of SVG paths.");
    if (m?.highlight !== undefined && !isNumberTuple(m.highlight, 4))
      errors.push("brand.mascot.highlight must be [cx, cy, rx, ry].");
    if (m?.eyePivot !== undefined && !isNumberTuple(m.eyePivot, 2))
      errors.push("brand.mascot.eyePivot must be [x, y].");
    if (
      m?.paws !== undefined &&
      !(Array.isArray(m.paws) && m.paws.every((p) => isNumberTuple(p, 4)))
    ) {
      errors.push("brand.mascot.paws must be a list of [cx, cy, rx, ry].");
    }
  }
  return errors;
}

function validateScriptFile(filePath) {
  const errors = [];
  let data;

  try {
    data = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    return [
      `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
    ];
  }

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return ["Root value must be a JSON object with a 'scenes' array."];
  }

  if (data.theme !== undefined && !THEMES.has(data.theme)) {
    errors.push(
      `Invalid theme '${data.theme}'. Expected one of: ${[...THEMES].join(", ")}`,
    );
  }
  if (data.aspect !== undefined && !ASPECTS.has(data.aspect)) {
    errors.push(
      `Invalid aspect '${data.aspect}'. Expected one of: ${[...ASPECTS].join(", ")}`,
    );
  }
  if (data.aesthetic !== undefined && !AESTHETICS.has(data.aesthetic)) {
    errors.push(`Invalid aesthetic '${data.aesthetic}'.`);
  }
  if (data.tts !== undefined && !TTS_BACKENDS.has(data.tts)) {
    errors.push(`Invalid tts backend '${data.tts}'.`);
  }
  errors.push(...brandErrors(data.brand));
  if (data.showHeader !== undefined && typeof data.showHeader !== "boolean") {
    errors.push("Top-level 'showHeader' must be a boolean.");
  }
  if (
    data.showCaptions !== undefined &&
    typeof data.showCaptions !== "boolean"
  ) {
    errors.push("Top-level 'showCaptions' must be a boolean.");
  }
  if (data.fullBleed !== undefined && typeof data.fullBleed !== "boolean") {
    errors.push("Top-level 'fullBleed' must be a boolean.");
  }
  if (data.backdrop !== undefined && !BACKDROPS.has(data.backdrop)) {
    errors.push(`Invalid backdrop '${data.backdrop}'.`);
  }
  if (data.captionStyle !== undefined && !CAPTIONS.has(data.captionStyle)) {
    errors.push(`Invalid captionStyle '${data.captionStyle}'.`);
  }
  if (data.headerStyle !== undefined && !HEADER_STYLES.has(data.headerStyle)) {
    errors.push(`Invalid headerStyle '${data.headerStyle}'.`);
  }
  if (data.camera !== undefined && !CAMERAS.has(data.camera)) {
    errors.push(`Invalid camera '${data.camera}'.`);
  }
  if (data.transition !== undefined && !TRANSITIONS.has(data.transition)) {
    errors.push(`Invalid transition '${data.transition}'.`);
  }
  if (data.pacing !== undefined && !PACING.has(data.pacing)) {
    errors.push(
      `Invalid pacing '${data.pacing}'. Expected one of: ${[...PACING].join(", ")}`,
    );
  }
  if (data.emotion !== undefined && !EMOTIONS.has(data.emotion)) {
    errors.push(
      `Invalid emotion '${data.emotion}'. Expected one of: ${[...EMOTIONS].join(", ")}`,
    );
  }
  if (data.music !== undefined) {
    if (typeof data.music === "string") {
      if (data.music.trim().length === 0) {
        errors.push("'music' string cannot be empty.");
      }
    } else if (
      data.music &&
      typeof data.music === "object" &&
      !Array.isArray(data.music)
    ) {
      if (
        typeof data.music.track !== "string" ||
        data.music.track.trim().length === 0
      ) {
        errors.push("'music.track' must be a non-empty string.");
      }
    } else {
      errors.push(
        "'music' must be a string path or { track, volume?, duckVolume? }.",
      );
    }
  }
  if (data.sfx !== undefined && typeof data.sfx !== "boolean") {
    errors.push("Top-level 'sfx' must be a boolean.");
  }
  if (
    data.autoContrast !== undefined &&
    typeof data.autoContrast !== "boolean"
  ) {
    errors.push("Top-level 'autoContrast' must be a boolean.");
  }

  if (!nonEmptyArray(data.scenes)) {
    errors.push("'scenes' must be a non-empty array.");
    return errors;
  }

  const validTakes = (v) => Number.isInteger(v) && v >= 1 && v <= 12;
  if (data.voiceTakes !== undefined && !validTakes(data.voiceTakes)) {
    errors.push("'voiceTakes' must be an integer from 1 to 12.");
  }
  if (
    data.storyFormat !== undefined &&
    !(
      typeof data.storyFormat === "string" &&
      /^[a-z0-9-]+$/.test(data.storyFormat)
    )
  )
    errors.push("'storyFormat' must be a format id (formats/<id>.json).");

  data.scenes.forEach((scene, index) => {
    const label = `scenes[${index}]`;
    if (!scene || typeof scene !== "object" || Array.isArray(scene)) {
      errors.push(`${label} must be an object.`);
      return;
    }

    if (!SCENE_TYPES.has(scene.type)) {
      errors.push(`${label}.type '${scene.type}' is unsupported.`);
      return;
    }
    if (typeof scene.say !== "string" || scene.say.trim().length === 0) {
      errors.push(`${label}.say must be a non-empty string.`);
    }
    if (scene.surface !== undefined && !SURFACES.has(scene.surface)) {
      errors.push(`${label}.surface '${scene.surface}' is invalid.`);
    }
    if (scene.camera !== undefined && !CAMERAS.has(scene.camera)) {
      errors.push(`${label}.camera '${scene.camera}' is invalid.`);
    }
    if (scene.transition !== undefined && !TRANSITIONS.has(scene.transition)) {
      errors.push(`${label}.transition '${scene.transition}' is invalid.`);
    }
    if (scene.backdrop !== undefined && !BACKDROPS.has(scene.backdrop)) {
      errors.push(`${label}.backdrop '${scene.backdrop}' is invalid.`);
    }
    if (scene.emotion !== undefined && !EMOTIONS.has(scene.emotion)) {
      errors.push(`${label}.emotion '${scene.emotion}' is invalid.`);
    }
    if (scene.voiceTakes !== undefined && !validTakes(scene.voiceTakes)) {
      errors.push(`${label}.voiceTakes must be an integer from 1 to 12.`);
    }
    if (scene.stress !== undefined) {
      const words =
        String(scene.say ?? "")
          .toLowerCase()
          .replace(/[’]/g, "'")
          .match(/[a-z0-9']+/g) ?? [];
      if (
        !Array.isArray(scene.stress) ||
        scene.stress.some((w) => typeof w !== "string" || !w.trim())
      ) {
        errors.push(`${label}.stress must be an array of words.`);
      } else {
        for (const w of scene.stress) {
          if (!words.includes(w.toLowerCase().replace(/[’]/g, "'").trim())) {
            errors.push(`${label}.stress word '${w}' does not appear in say.`);
          }
        }
      }
    }
    if (
      scene.pauseAfterSec !== undefined &&
      (typeof scene.pauseAfterSec !== "number" || scene.pauseAfterSec < 0)
    ) {
      errors.push(`${label}.pauseAfterSec must be a non-negative number.`);
    }
    if (
      scene.stampAtProgress !== undefined &&
      (typeof scene.stampAtProgress !== "number" ||
        scene.stampAtProgress < 0 ||
        scene.stampAtProgress > 1)
    ) {
      errors.push(`${label}.stampAtProgress must be between 0 and 1.`);
    }
    if (scene.sfx !== undefined && typeof scene.sfx !== "boolean") {
      errors.push(`${label}.sfx must be a boolean.`);
    }
    for (const aiKey of [
      "aiImage",
      "wallpaperAiImage",
      "mascotAiImage",
      "aiVideo",
      "orbAiVideo",
    ]) {
      const val = scene[aiKey];
      if (val !== undefined) {
        if (typeof val === "string") {
          if (val.trim().length === 0)
            errors.push(`${label}.${aiKey} prompt cannot be empty.`);
        } else if (
          !val ||
          typeof val !== "object" ||
          typeof val.prompt !== "string" ||
          val.prompt.trim().length === 0
        ) {
          errors.push(
            `${label}.${aiKey} must be a non-empty prompt string or { prompt, ... }.`,
          );
        }
      }
    }

    switch (scene.type) {
      case "stat":
        if (
          scene.value === undefined ||
          (typeof scene.value !== "number" && typeof scene.value !== "string")
        ) {
          errors.push(`${label} (stat) requires 'value' (number or string).`);
        }
        if (
          scene.startValue !== undefined &&
          typeof scene.startValue !== "number"
        ) {
          errors.push(`${label} (stat) startValue must be a number.`);
        }
        if (
          typeof scene.label !== "string" ||
          scene.label.trim().length === 0
        ) {
          errors.push(`${label} (stat) requires non-empty 'label'.`);
        }
        break;
      case "diff":
        if (
          !nonEmptyArray(scene.lines) &&
          !nonEmptyArray(scene.removed) &&
          !nonEmptyArray(scene.added)
        ) {
          errors.push(
            `${label} (diff) requires 'lines', 'removed', or 'added'.`,
          );
        }
        break;
      case "repo":
        if (
          !nonEmptyArray(scene.items) &&
          !nonEmptyArray(scene.files) &&
          !nonEmptyArray(scene.tree)
        ) {
          errors.push(`${label} (repo) requires 'items', 'files', or 'tree'.`);
        }
        break;
      case "flow":
        if (
          !nonEmptyArray(scene.steps) &&
          !nonEmptyArray(scene.nodes) &&
          !nonEmptyArray(scene.boxes)
        ) {
          errors.push(`${label} (flow) requires 'steps', 'nodes', or 'boxes'.`);
        }
        break;
      case "beats":
        if (!nonEmptyArray(scene.beats)) {
          errors.push(`${label} (beats) requires a non-empty 'beats' array.`);
        }
        break;
      case "timeline":
        if (!nonEmptyArray(scene.clips)) {
          errors.push(
            `${label} (timeline) requires a non-empty 'clips' array.`,
          );
        }
        break;
      case "chat":
        if (!nonEmptyArray(scene.messages)) {
          errors.push(`${label} (chat) requires a non-empty 'messages' array.`);
        }
        break;
      case "split":
        if (
          typeof scene.before?.headline !== "string" ||
          scene.before.headline.trim().length === 0 ||
          typeof scene.after?.headline !== "string" ||
          scene.after.headline.trim().length === 0
        ) {
          errors.push(
            `${label} (split) requires 'before.headline' and 'after.headline'.`,
          );
        }
        break;
      case "card-shine":
        if (
          scene.value === undefined ||
          (typeof scene.value !== "number" && typeof scene.value !== "string")
        ) {
          errors.push(
            `${label} (card-shine) requires 'value' (number or string).`,
          );
        }
        break;
      case "audio-card":
      case "logo-draw":
      case "sky-opener":
        if (
          typeof scene.title !== "string" ||
          scene.title.trim().length === 0
        ) {
          errors.push(`${label} (${scene.type}) requires non-empty 'title'.`);
        }
        if (scene.type === "logo-draw") {
          if (
            scene.variant !== undefined &&
            !["monogram", "lockup"].includes(scene.variant)
          ) {
            errors.push(
              `${label}.variant '${scene.variant}' is invalid. Expected "monogram" or "lockup".`,
            );
          }
          for (const key of ["markPaths", "markStrokes"]) {
            if (scene[key] !== undefined && !isStringArray(scene[key]))
              errors.push(`${label}.${key} must be an array of SVG paths.`);
          }
        }
        break;
      case "mascot-orb":
        if (
          typeof scene.promptText !== "string" ||
          scene.promptText.trim().length === 0
        ) {
          errors.push(`${label} (mascot-orb) requires non-empty 'promptText'.`);
        }
        break;
      case "notes-highlight":
        if (
          !nonEmptyArray(scene.lines) ||
          typeof scene.highlightLine !== "string"
        ) {
          errors.push(
            `${label} (notes-highlight) requires non-empty 'lines' and 'highlightLine'.`,
          );
        }
        break;
      case "finder-info":
        if (
          !nonEmptyArray(scene.items) ||
          typeof scene.target !== "string" ||
          !scene.info ||
          typeof scene.info.size !== "string"
        ) {
          errors.push(
            `${label} (finder-info) requires 'items', 'target' and 'info.size'.`,
          );
        } else if (!scene.items.some((i) => i.name === scene.target)) {
          errors.push(
            `${label} (finder-info) 'target' must be the name of one of the items.`,
          );
        }
        break;
      case "object-line":
        if (
          !nonEmptyArray(scene.lines) ||
          scene.lines.some((l) => typeof l !== "string" || !l.trim())
        ) {
          errors.push(
            `${label} (object-line) requires 'lines': one or two short strings.`,
          );
        } else if (
          scene.lines.length > 2 ||
          scene.lines.some((l) => l.trim().split(/\s+/).length > 6)
        ) {
          // Name the offending line: a small model fixes "this line has 8 words" far more often than a rule.
          const long = scene.lines.find(
            (l) => l.trim().split(/\s+/).length > 6,
          );
          const detail = long
            ? ` "${long.trim()}" has ${long.trim().split(/\s+/).length} words: show only its key words (not the voice line), 6 or fewer.`
            : ` It has ${scene.lines.length} lines.`;
          errors.push(
            `${label} (object-line) takes at most 2 lines of at most 6 words.${detail}`,
          );
        }
        for (const [key, allowed] of [
          ["tone", ["mist", "sky", "paper"]],
          ["layout", ["left", "right", "center"]],
          ["motion", ["float", "swing", "tilt"]],
        ]) {
          if (scene[key] !== undefined && !allowed.includes(scene[key]))
            errors.push(
              `${label} (object-line) '${key}' must be one of ${allowed.join(", ")}.`,
            );
        }
        break;
      case "orb-agents":
        if (
          scene.tone !== undefined &&
          !["mist", "sky", "paper"].includes(scene.tone)
        )
          errors.push(
            `${label} (orb-agents) 'tone' must be mist, sky or paper.`,
          );
        if (
          typeof scene.line !== "string" ||
          !scene.line.trim() ||
          scene.line.split(/\s+/).length > 8
        )
          errors.push(
            `${label} (orb-agents) requires 'line': at most 8 words.`,
          );
        if (
          scene.items !== undefined &&
          (!Array.isArray(scene.items) ||
            scene.items.length > 6 ||
            scene.items.some((x) => typeof x !== "string" || !x.trim()))
        )
          errors.push(
            `${label} (orb-agents) 'items' must be at most 6 non-empty strings.`,
          );
        break;
      case "checklist":
        if (
          scene.tone !== undefined &&
          !["mist", "sky", "paper", "brand"].includes(scene.tone)
        )
          errors.push(
            `${label} (checklist) 'tone' must be mist, sky, paper or brand.`,
          );
        if (
          typeof scene.line !== "string" ||
          !scene.line.trim() ||
          scene.line.split(/\s+/).length > 7
        )
          errors.push(`${label} (checklist) requires 'line': at most 7 words.`);
        if (
          !Array.isArray(scene.rows) ||
          scene.rows.length < 2 ||
          scene.rows.length > 5 ||
          scene.rows.some((x) => typeof x !== "string" || !x.trim())
        )
          errors.push(
            `${label} (checklist) 'rows' must be 2 to 5 non-empty strings.`,
          );
        break;
      case "shortcut":
        if (
          scene.tone !== undefined &&
          !["mist", "sky", "paper", "brand"].includes(scene.tone)
        )
          errors.push(
            `${label} (shortcut) 'tone' must be mist, sky, paper or brand.`,
          );
        if (
          typeof scene.line !== "string" ||
          !scene.line.trim() ||
          scene.line.trim().split(/\s+/).length > 7
        )
          errors.push(`${label} (shortcut) requires 'line': at most 7 words.`);
        if (
          !isStringArray(scene.keys) ||
          scene.keys.length > 4 ||
          scene.keys.some((k) => k.length > 10)
        )
          errors.push(
            `${label} (shortcut) 'keys' must be 1 to 4 key names of at most 10 characters, one per item: ["Ctrl", "K"].`,
          );
        break;
      case "word-swap":
        if (
          scene.tone !== undefined &&
          !["mist", "sky", "paper", "brand"].includes(scene.tone)
        )
          errors.push(
            `${label} (word-swap) 'tone' must be mist, sky, paper or brand.`,
          );
        if (typeof scene.lead !== "string" || !scene.lead.trim())
          errors.push(`${label} (word-swap) requires 'lead'.`);
        if (
          !Array.isArray(scene.words) ||
          scene.words.length < 2 ||
          scene.words.length > 4 ||
          scene.words.some(
            (x) => typeof x !== "string" || !x.trim() || x.length > 14,
          )
        )
          errors.push(
            `${label} (word-swap) 'words' must be 2 to 4 short strings (max 14 characters).`,
          );
        break;
      case "file-meter":
        if (
          typeof scene.line !== "string" ||
          !scene.line.trim() ||
          scene.line.split(/\s+/).length > 9
        )
          errors.push(
            `${label} (file-meter) requires 'line': at most 9 words.`,
          );
        if (
          !scene.file ||
          typeof scene.file.name !== "string" ||
          typeof scene.file.size !== "string"
        )
          errors.push(`${label} (file-meter) requires 'file': { name, size }.`);
        if (
          scene.files &&
          (!Array.isArray(scene.files) || scene.files.length > 3)
        )
          errors.push(
            `${label} (file-meter) 'files' is at most 3 { name, size }.`,
          );
        if (
          scene.tone !== undefined &&
          !["mist", "sky", "paper"].includes(scene.tone)
        )
          errors.push(`${label} (file-meter) tone must be mist, sky or paper.`);
        break;
      case "type-sky":
        if (
          typeof scene.line !== "string" ||
          !scene.line.trim() ||
          scene.line.split(/\s+/).length > 10
        )
          errors.push(`${label} (type-sky) requires 'line': at most 10 words.`);
        if (scene.line?.includes("{chip}") && !scene.chip)
          errors.push(
            `${label} (type-sky) uses {chip} but has no 'chip' text.`,
          );
        break;
      case "before-after": {
        if (
          scene.tone !== undefined &&
          !["mist", "sky", "paper", "brand"].includes(scene.tone)
        )
          errors.push(
            `${label} (before-after) 'tone' must be mist, sky, paper or brand.`,
          );
        if (
          typeof scene.line !== "string" ||
          !scene.line.trim() ||
          scene.line.trim().split(/\s+/).length > 7
        )
          errors.push(
            `${label} (before-after) requires 'line': at most 7 words.`,
          );
        for (const [key, min, max] of [
          ["before", 2, 12],
          ["after", 1, 5],
        ])
          if (
            !isStringArray(scene[key]) ||
            scene[key].length < min ||
            scene[key].length > max ||
            scene[key].some((x) => x.length > 24)
          )
            errors.push(
              `${label} (before-after) '${key}' must be ${min} to ${max} short items (max 24 characters).`,
            );
        if (scene.after?.length > scene.before?.length)
          errors.push(
            `${label} (before-after) 'after' must not have more items than 'before'.`,
          );
        for (const key of ["beforeLabel", "afterLabel"])
          if (
            scene[key] !== undefined &&
            (typeof scene[key] !== "string" ||
              !scene[key].trim() ||
              scene[key].length > 20)
          )
            errors.push(
              `${label} (before-after) '${key}' must be at most 20 characters.`,
            );
        break;
      }
      case "tile-line":
        if (
          scene.tone !== undefined &&
          !["mist", "sky", "paper"].includes(scene.tone)
        )
          errors.push(
            `${label} (tile-line) 'tone' must be mist, sky or paper.`,
          );
        if (
          typeof scene.line !== "string" ||
          !scene.line.trim() ||
          scene.line.split(/\s+/).length > 8
        )
          errors.push(
            `${label} (tile-line) requires 'line': one string of at most 8 words.`,
          );
        if (
          scene.tiles !== undefined &&
          (!Array.isArray(scene.tiles) ||
            scene.tiles.length > 6 ||
            scene.tiles.some(
              (x) => !x || typeof x.name !== "string" || !x.name.trim(),
            ))
        )
          errors.push(
            `${label} (tile-line) 'tiles' must be at most 6 items, each with a 'name'.`,
          );
        break;
      case "end-card":
        if (
          scene.tone !== undefined &&
          !["mist", "sky", "paper", "brand"].includes(scene.tone)
        )
          errors.push(
            `${label} (end-card) 'tone' must be mist, sky, paper or brand.`,
          );
        if (
          scene.over !== undefined &&
          !(
            typeof scene.over?.src === "string" &&
            scene.over.src &&
            (scene.over.atSec === undefined ||
              (typeof scene.over.atSec === "number" && scene.over.atSec >= 0))
          )
        )
          errors.push(
            `${label} (end-card) 'over' must be { src: "<clip>", atSec?: seconds ≥ 0 }.`,
          );
        if (scene.stores !== undefined) {
          const files = {
            "google-play": "brands/stores/google-play.png",
            "app-store": "brands/stores/app-store.svg",
          };
          if (
            !Array.isArray(scene.stores) ||
            scene.stores.some((s) => !files[s])
          )
            errors.push(
              `${label} (end-card) 'stores' must be a list of "google-play" and/or "app-store".`,
            );
          else
            for (const s of scene.stores)
              if (missingPublic(files[s]))
                errors.push(
                  `${label} (end-card) store badge public/${files[s]} is missing: download the official badge (Google Play badge PNG with its padding trimmed, or Apple's App Store SVG) to that path.`,
                );
        }
        break;
      case "branch-graph":
        if (
          scene.zoom !== undefined &&
          (typeof scene.zoom !== "number" || scene.zoom < 1 || scene.zoom > 1.4)
        )
          errors.push(
            `${label} (branch-graph) 'zoom' must be a number from 1 to 1.4.`,
          );
        if (
          !nonEmptyArray(scene.branches) ||
          scene.branches.some((b) => typeof b.name !== "string")
        ) {
          errors.push(
            `${label} (branch-graph) requires 'branches' with a 'name' each.`,
          );
        } else if (scene.branches.length > 3) {
          errors.push(`${label} (branch-graph) takes at most 3 branches.`);
        }
        break;
      case "dot-orbit":
        if (
          typeof scene.openingText !== "string" ||
          typeof scene.closingText !== "string"
        ) {
          errors.push(
            `${label} (dot-orbit) requires 'openingText' and 'closingText'.`,
          );
        }
        break;
      case "customizer-split":
        if (
          typeof scene.headlineTop !== "string" ||
          typeof scene.headlineMid !== "string" ||
          typeof scene.headlineBottom !== "string"
        ) {
          errors.push(
            `${label} (customizer-split) requires 'headlineTop', 'headlineMid', and 'headlineBottom'.`,
          );
        }
        break;
      case "sky-rail":
        if (!nonEmptyArray(scene.items)) {
          errors.push(`${label} (sky-rail) requires non-empty 'items' array.`);
        }
        break;
      case "spatial-desktop":
        if (scene.windows !== undefined) {
          if (!Array.isArray(scene.windows) || scene.windows.length === 0) {
            errors.push(
              `${label} (spatial-desktop) 'windows' must be a non-empty array when set.`,
            );
          } else {
            const validKinds = new Set([
              "video",
              "image",
              "code",
              "daw",
              "table",
              "browser",
            ]);
            scene.windows.forEach((win, wIdx) => {
              if (!win || !validKinds.has(win.kind)) {
                errors.push(
                  `${label}.windows[${wIdx}].kind '${win?.kind}' is invalid.`,
                );
              }
            });
          }
        }
        break;
      case "interactive-grid":
        if (
          !nonEmptyArray(scene.rollingWords) &&
          (!Array.isArray(scene.triplets) || scene.triplets.length !== 3)
        ) {
          errors.push(
            `${label} (interactive-grid) requires non-empty 'rollingWords' array or 3-item 'triplets' array.`,
          );
        }
        break;
      case "clip":
        if (typeof scene.src !== "string" || scene.src.trim().length === 0) {
          errors.push(
            `${label} (clip) requires non-empty 'src' video or image path.`,
          );
        }
        if (
          scene.layout !== undefined &&
          !["phone", "window", "split-video", "card"].includes(scene.layout)
        ) {
          errors.push(`${label} (clip) invalid layout '${scene.layout}'.`);
        }
        break;
      case "phone-screen":
        if (typeof scene.src !== "string" || !scene.src.trim())
          errors.push(
            `${label} (phone-screen) requires 'src': a screen recording or screenshot under public/.`,
          );
        else if (missingPublic(scene.src))
          errors.push(
            `${label} (phone-screen) 'src' public/${scene.src} does not exist.`,
          );
        if (
          scene.headline !== undefined &&
          (typeof scene.headline !== "string" ||
            scene.headline.split(/\s+/).length > 9)
        )
          errors.push(
            `${label} (phone-screen) 'headline' must be one string of at most 9 words.`,
          );
        if (scene.side !== undefined && !["left", "right"].includes(scene.side))
          errors.push(`${label} (phone-screen) 'side' must be left or right.`);
        if (
          scene.focus !== undefined &&
          !(
            scene.focus &&
            [scene.focus.x, scene.focus.y].every(
              (n) => typeof n === "number" && n >= 0 && n <= 1,
            )
          )
        )
          errors.push(
            `${label} (phone-screen) 'focus' needs x and y between 0 and 1.`,
          );
        if (
          scene.closeUps !== undefined &&
          !(
            Array.isArray(scene.closeUps) &&
            scene.closeUps.every(
              (c) =>
                c &&
                Number.isFinite(c.atSec) &&
                [c.x, c.y].every((n) => n >= 0 && n <= 1) &&
                c.scale >= 1 &&
                c.scale <= 1.6,
            )
          )
        )
          errors.push(
            `${label} (phone-screen) 'closeUps' needs atSec, x and y between 0 and 1, and scale from 1 to 1.6 in each.`,
          );
        if (
          scene.chip !== undefined &&
          (typeof scene.chip !== "string" || scene.chip.split(/\s+/).length > 4)
        )
          errors.push(
            `${label} (phone-screen) 'chip' must be at most 4 words.`,
          );
        if (
          scene.volume !== undefined &&
          !(
            typeof scene.volume === "number" &&
            scene.volume >= 0 &&
            scene.volume <= 1
          )
        )
          errors.push(
            `${label} (phone-screen) 'volume' must be a number from 0 to 1.`,
          );
        if (
          scene.fullScreen !== undefined &&
          typeof scene.fullScreen !== "boolean"
        )
          errors.push(
            `${label} (phone-screen) 'fullScreen' must be true or false.`,
          );
        if (
          scene.brandMark !== undefined &&
          typeof scene.brandMark !== "boolean"
        )
          errors.push(
            `${label} (phone-screen) 'brandMark' must be true or false.`,
          );
        if (
          scene.brandAt !== undefined &&
          !(scene.brandAt >= 0 && scene.brandAt <= 1)
        )
          errors.push(
            `${label} (phone-screen) 'brandAt' must be a number from 0 to 1.`,
          );
        if (
          scene.textAt !== undefined &&
          !["top", "middle", "bottom"].includes(scene.textAt) &&
          !(
            typeof scene.textAt === "number" &&
            scene.textAt >= 0 &&
            scene.textAt <= 1
          )
        )
          errors.push(
            `${label} (phone-screen) 'textAt' must be top, middle, bottom or a number from 0 to 1.`,
          );
        if (
          scene.continues !== undefined &&
          typeof scene.continues !== "boolean"
        )
          errors.push(
            `${label} (phone-screen) 'continues' must be true or false.`,
          );
        if (
          scene.lands !== undefined &&
          !["during", "on-peak", "before"].includes(scene.lands)
        )
          errors.push(
            `${label} (phone-screen) 'lands' must be during, on-peak or before.`,
          );
        if (scene.slam !== undefined && typeof scene.slam !== "boolean")
          errors.push(`${label} (phone-screen) 'slam' must be true or false.`);
        if (
          scene.callout !== undefined &&
          !(
            Array.isArray(scene.callout?.box) &&
            scene.callout.box.length === 4 &&
            scene.callout.box.every(
              (v) => typeof v === "number" && v >= 0 && v <= 1,
            ) &&
            (scene.callout.atSec === undefined ||
              (typeof scene.callout.atSec === "number" &&
                scene.callout.atSec >= 0))
          )
        )
          errors.push(
            `${label} (phone-screen) 'callout' must be { box: [x, y, w, h] as fractions 0..1, atSec?: seconds }.`,
          );
        for (const k of ["peakAtSec", "momentEndSec", "voiceLeadSec"])
          if (
            scene[k] !== undefined &&
            !(typeof scene[k] === "number" && scene[k] >= 0)
          )
            errors.push(
              `${label} (phone-screen) '${k}' must be a number of seconds (0 or more).`,
            );
        break;
      case "object-3d":
        if (typeof scene.src !== "string" || !/\.glb$/i.test(scene.src))
          errors.push(
            `${label} (object-3d) 'src' must be a .glb model under public/.`,
          );
        else if (missingPublic(scene.src))
          errors.push(
            `${label} (object-3d) 'src' public/${scene.src} does not exist.`,
          );
        if (
          scene.headline !== undefined &&
          (typeof scene.headline !== "string" ||
            scene.headline.split(/\s+/).length > 6)
        )
          errors.push(
            `${label} (object-3d) 'headline' must be one string of at most 6 words.`,
          );
        if (
          scene.motion !== undefined &&
          !["spin", "rise", "swing", "head-dip"].includes(scene.motion)
        )
          errors.push(
            `${label} (object-3d) 'motion' must be spin, rise, swing or head-dip.`,
          );
        if (scene.pivot !== undefined && !isNumberTuple(scene.pivot, 3))
          errors.push(
            `${label} (object-3d) 'pivot' must be [x, y, z] in the model's units.`,
          );
        if (scene.parts !== undefined && !isStringArray(scene.parts))
          errors.push(
            `${label} (object-3d) 'parts' must be a list of the model's part names.`,
          );
        break;
      case "product-assemble":
        if (
          typeof scene.src !== "string" ||
          !/\.glb$/i.test(scene.src) ||
          /^https?:\/\//i.test(scene.src)
        )
          errors.push(
            `${label} (product-assemble) 'src' must be a .glb model under public/.`,
          );
        else if (missingPublic(scene.src))
          errors.push(
            `${label} (product-assemble) 'src' public/${scene.src} does not exist.`,
          );
        if (
          scene.words !== undefined &&
          (!Array.isArray(scene.words) ||
            scene.words.length > 2 ||
            scene.words.some(
              (w) =>
                typeof w !== "string" ||
                !w.trim() ||
                w.trim().split(/\s+/).length > 6,
            ))
        )
          errors.push(
            `${label} (product-assemble) 'words' must be up to 2 lines of at most 6 words.`,
          );
        if (scene.axis !== undefined && !["x", "y", "z"].includes(scene.axis))
          errors.push(`${label} (product-assemble) 'axis' must be x, y or z.`);
        if (
          scene.clip !== undefined &&
          (typeof scene.clip !== "string" ||
            !/^build\/blender\/[\w-]+$/.test(scene.clip) ||
            missingPublic(scene.clip))
        )
          errors.push(
            `${label} (product-assemble) 'clip' must be an existing folder under public/build/blender/ (set at build time).`,
          );
        if (
          scene.fps !== undefined &&
          !(typeof scene.fps === "number" && scene.fps > 0)
        )
          errors.push(
            `${label} (product-assemble) 'fps' must be a number above 0 (set at build time).`,
          );
        for (const k of ["first", "last"])
          if (
            scene[k] !== undefined &&
            !(Number.isInteger(scene[k]) && scene[k] >= 0)
          )
            errors.push(
              `${label} (product-assemble) '${k}' must be a whole frame number (set at build time).`,
            );
        if (scene.clip !== undefined && scene.last === undefined)
          errors.push(
            `${label} (product-assemble) 'last' must be set with 'clip'.`,
          );
        else if (scene.last < (scene.first ?? 0))
          errors.push(
            `${label} (product-assemble) 'last' must not be before 'first'.`,
          );
        break;
      default:
        break;
    }
  });

  return errors;
}

/** branding.local.json holds only the fields it changes, so there a missing one is fine. */
function validateBrandingFile(filePath, partial) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    return [
      `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
    ];
  }
  const errors = [];
  for (const key of ["name", "title", "handle"]) {
    if (partial && data?.[key] === undefined) continue;
    if (typeof data?.[key] !== "string" || data[key].trim().length === 0) {
      errors.push(`Missing or empty '${key}' string.`);
    }
  }
  const avatar = data?.avatar;
  if (
    avatar !== undefined &&
    !/^(?!\w+:|.*\.\.).+\.(png|jpe?g|webp)$/i.test(String(avatar))
  )
    errors.push(
      "'avatar' must be a picture under public/ (png, jpg or webp), for example \"brands/me.jpg\".",
    );
  else if (missingPublic(avatar))
    errors.push(`'avatar' public/${avatar} does not exist.`);
  return errors;
}

const repoRoot = process.cwd();
const cliArgs = process.argv.slice(2);
let hasFailures = false;

if (cliArgs.length > 0) {
  for (const rel of cliArgs) {
    const abs = path.resolve(repoRoot, rel);
    const errors = validateScriptFile(abs);
    if (errors.length > 0) {
      console.error(`FAIL ${rel}:\n  - ${errors.join("\n  - ")}`);
      hasFailures = true;
    } else {
      console.log(`PASS ${rel}`);
    }
  }
} else {
  const scriptTargets = [];
  if (fs.existsSync(path.join(repoRoot, "video.json"))) {
    scriptTargets.push("video.json");
  }
  const examplesDir = path.join(repoRoot, "examples");
  if (fs.existsSync(examplesDir)) {
    for (const entry of fs.readdirSync(examplesDir)) {
      if (entry.endsWith(".json")) {
        scriptTargets.push(path.join("examples", entry));
      }
    }
  }

  for (const rel of scriptTargets) {
    const errors = validateScriptFile(path.join(repoRoot, rel));
    if (errors.length > 0) {
      console.error(`FAIL ${rel}:\n  - ${errors.join("\n  - ")}`);
      hasFailures = true;
    } else {
      console.log(`PASS ${rel}`);
    }
  }

  for (const brandingFile of [
    "branding.json",
    "branding.example.json",
    "branding.local.json",
  ]) {
    const abs = path.join(repoRoot, brandingFile);
    if (!fs.existsSync(abs)) continue;
    const errors = validateBrandingFile(
      abs,
      brandingFile === "branding.local.json",
    );
    if (errors.length > 0) {
      console.error(`FAIL ${brandingFile}:\n  - ${errors.join("\n  - ")}`);
      hasFailures = true;
    } else {
      console.log(`PASS ${brandingFile}`);
    }
  }
}

if (hasFailures) {
  process.exit(1);
}
