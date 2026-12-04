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

const THEMES = new Set(["midnight", "editorial", "neon", "emerald", "studio-light"]);
const ASPECTS = new Set(["9:16", "16:9"]);
const AESTHETICS = new Set(["default", "cloud-os", "editorial-swiss", "cobalt-glass"]);
const TTS_BACKENDS = new Set(["auto", "kokoro", "chatterbox", "qwen3", "orpheus"]);
const SURFACES = new Set(["dark", "light", "paper", "accent"]);
const CAMERAS = new Set(["none", "push", "push-fast", "pull", "float", "punch"]);
const TRANSITIONS = new Set([
  "none",
  "pop",
  "whip-up",
  "whip-left",
  "zoom",
  "white-flash",
  "orb-zoom",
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
  "customizer-split",
  "sky-rail",
  "interactive-grid",
  "clip",
]);

function nonEmptyArray(value) {
  return Array.isArray(value) && value.length > 0;
}

function validateScriptFile(filePath) {
  const errors = [];
  let data;

  try {
    data = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    return [`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`];
  }

  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return ["Root value must be a JSON object with a 'scenes' array."];
  }

  if (data.theme !== undefined && !THEMES.has(data.theme)) {
    errors.push(`Invalid theme '${data.theme}'. Expected one of: ${[...THEMES].join(", ")}`);
  }
  if (data.aspect !== undefined && !ASPECTS.has(data.aspect)) {
    errors.push(`Invalid aspect '${data.aspect}'. Expected one of: ${[...ASPECTS].join(", ")}`);
  }
  if (data.aesthetic !== undefined && !AESTHETICS.has(data.aesthetic)) {
    errors.push(`Invalid aesthetic '${data.aesthetic}'.`);
  }
  if (data.tts !== undefined && !TTS_BACKENDS.has(data.tts)) {
    errors.push(`Invalid tts backend '${data.tts}'.`);
  }
  if (data.showHeader !== undefined && typeof data.showHeader !== "boolean") {
    errors.push("Top-level 'showHeader' must be a boolean.");
  }
  if (data.showCaptions !== undefined && typeof data.showCaptions !== "boolean") {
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
    errors.push(`Invalid pacing '${data.pacing}'. Expected one of: ${[...PACING].join(", ")}`);
  }
  if (data.emotion !== undefined && !EMOTIONS.has(data.emotion)) {
    errors.push(`Invalid emotion '${data.emotion}'. Expected one of: ${[...EMOTIONS].join(", ")}`);
  }
  if (data.music !== undefined) {
    if (typeof data.music === "string") {
      if (data.music.trim().length === 0) {
        errors.push("'music' string cannot be empty.");
      }
    } else if (data.music && typeof data.music === "object" && !Array.isArray(data.music)) {
      if (typeof data.music.track !== "string" || data.music.track.trim().length === 0) {
        errors.push("'music.track' must be a non-empty string.");
      }
    } else {
      errors.push("'music' must be a string path or { track, volume?, duckVolume? }.");
    }
  }
  if (data.sfx !== undefined && typeof data.sfx !== "boolean") {
    errors.push("Top-level 'sfx' must be a boolean.");
  }
  if (data.autoContrast !== undefined && typeof data.autoContrast !== "boolean") {
    errors.push("Top-level 'autoContrast' must be a boolean.");
  }

  if (!nonEmptyArray(data.scenes)) {
    errors.push("'scenes' must be a non-empty array.");
    return errors;
  }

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
    for (const aiKey of ["aiImage", "wallpaperAiImage", "mascotAiImage", "aiVideo", "orbAiVideo"]) {
      const val = scene[aiKey];
      if (val !== undefined) {
        if (typeof val === "string") {
          if (val.trim().length === 0) errors.push(`${label}.${aiKey} prompt cannot be empty.`);
        } else if (!val || typeof val !== "object" || typeof val.prompt !== "string" || val.prompt.trim().length === 0) {
          errors.push(`${label}.${aiKey} must be a non-empty prompt string or { prompt, ... }.`);
        }
      }
    }

    switch (scene.type) {
      case "stat":
        if (scene.value === undefined || (typeof scene.value !== "number" && typeof scene.value !== "string")) {
          errors.push(`${label} (stat) requires 'value' (number or string).`);
        }
        if (scene.startValue !== undefined && typeof scene.startValue !== "number") {
          errors.push(`${label} (stat) startValue must be a number.`);
        }
        if (typeof scene.label !== "string" || scene.label.trim().length === 0) {
          errors.push(`${label} (stat) requires non-empty 'label'.`);
        }
        break;
      case "diff":
        if (!nonEmptyArray(scene.lines) && !nonEmptyArray(scene.removed) && !nonEmptyArray(scene.added)) {
          errors.push(`${label} (diff) requires 'lines', 'removed', or 'added'.`);
        }
        break;
      case "repo":
        if (!nonEmptyArray(scene.items) && !nonEmptyArray(scene.files) && !nonEmptyArray(scene.tree)) {
          errors.push(`${label} (repo) requires 'items', 'files', or 'tree'.`);
        }
        break;
      case "flow":
        if (!nonEmptyArray(scene.steps) && !nonEmptyArray(scene.nodes) && !nonEmptyArray(scene.boxes)) {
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
          errors.push(`${label} (timeline) requires a non-empty 'clips' array.`);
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
          errors.push(`${label} (split) requires 'before.headline' and 'after.headline'.`);
        }
        break;
      case "card-shine":
        if (
          scene.value === undefined ||
          (typeof scene.value !== "number" && typeof scene.value !== "string")
        ) {
          errors.push(`${label} (card-shine) requires 'value' (number or string).`);
        }
        break;
      case "audio-card":
      case "logo-draw":
      case "sky-opener":
        if (typeof scene.title !== "string" || scene.title.trim().length === 0) {
          errors.push(`${label} (${scene.type}) requires non-empty 'title'.`);
        }
        break;
      case "mascot-orb":
        if (typeof scene.promptText !== "string" || scene.promptText.trim().length === 0) {
          errors.push(`${label} (mascot-orb) requires non-empty 'promptText'.`);
        }
        break;
      case "notes-highlight":
        if (!nonEmptyArray(scene.lines) || typeof scene.highlightLine !== "string") {
          errors.push(`${label} (notes-highlight) requires non-empty 'lines' and 'highlightLine'.`);
        }
        break;
      case "dot-orbit":
        if (typeof scene.openingText !== "string" || typeof scene.closingText !== "string") {
          errors.push(`${label} (dot-orbit) requires 'openingText' and 'closingText'.`);
        }
        break;
      case "customizer-split":
        if (
          typeof scene.headlineTop !== "string" ||
          typeof scene.headlineMid !== "string" ||
          typeof scene.headlineBottom !== "string"
        ) {
          errors.push(`${label} (customizer-split) requires 'headlineTop', 'headlineMid', and 'headlineBottom'.`);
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
            errors.push(`${label} (spatial-desktop) 'windows' must be a non-empty array when set.`);
          } else {
            const validKinds = new Set(["video", "image", "code", "daw", "table", "browser"]);
            scene.windows.forEach((win, wIdx) => {
              if (!win || !validKinds.has(win.kind)) {
                errors.push(`${label}.windows[${wIdx}].kind '${win?.kind}' is invalid.`);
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
          errors.push(`${label} (clip) requires non-empty 'src' video or image path.`);
        }
        if (
          scene.layout !== undefined &&
          !["phone", "window", "split-video", "card"].includes(scene.layout)
        ) {
          errors.push(`${label} (clip) invalid layout '${scene.layout}'.`);
        }
        break;
      default:
        break;
    }
  });

  return errors;
}

function validateBrandingFile(filePath) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    return [`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`];
  }
  const errors = [];
  for (const key of ["name", "title", "handle"]) {
    if (typeof data?.[key] !== "string" || data[key].trim().length === 0) {
      errors.push(`Missing or empty '${key}' string.`);
    }
  }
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

  for (const brandingFile of ["branding.json", "branding.example.json"]) {
    const abs = path.join(repoRoot, brandingFile);
    if (!fs.existsSync(abs)) continue;
    const errors = validateBrandingFile(abs);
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
