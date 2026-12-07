#!/usr/bin/env node
/**
 * _skills_prompt.mjs — Read SKILL.md files and assemble system prompts.
 *
 * Usage (import):
 *   import { buildSystemPrompt } from "./_skills_prompt.mjs";
 *   const prompt = buildSystemPrompt(["marketing-psychology", "reel-hook-strategist"]);
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILLS_ROOT = path.resolve(__dirname, "../.agents/skills");

/**
 * Read a single SKILL.md file. Returns empty string if not found.
 * @param {string} skillName
 * @returns {string}
 */
export function readSkill(skillName) {
  const skillPath = path.join(SKILLS_ROOT, skillName, "SKILL.md");
  if (!fs.existsSync(skillPath)) {
    process.stderr.write(`[skills] WARNING: skill not found: ${skillPath}\n`);
    return "";
  }
  return fs.readFileSync(skillPath, "utf8").trim();
}

/**
 * Concatenate multiple SKILL.md files into one system prompt string.
 * @param {string[]} skillNames
 * @returns {string}
 */
export function buildSystemPrompt(skillNames) {
  return skillNames
    .map((name) => readSkill(name))
    .filter(Boolean)
    .join("\n\n---\n\n");
}

/**
 * Schema excerpt for Call 3 (director) — mirrors validate-script.mjs constants.
 * Keep in sync with scripts/validate-script.mjs.
 */
export const SCHEMA_EXCERPT = `
## video.json Schema (reel-pipeline)

Top-level fields:
  title: string (required)
  aspect: "9:16" | "16:9"
  aesthetic: "default" | "cloud-os" | "editorial-swiss" | "cobalt-glass"
  tts: "auto" | "kokoro" | "chatterbox" | "qwen3"
  voiceSpeaker: string
  theme: "midnight" | "editorial" | "neon" | "emerald" | "studio-light"
  accent: hex color string e.g. "#2563EB"
  pacing: "fast" | "balanced" | "explainer"
  emotion: "hyped" | "crisp" | "story" | "suspense" | "urgent"
  showHeader: boolean
  showCaptions: boolean
  fullBleed: boolean
  backdrop: "grid" | "dots" | "shapes" | "code" | "clean"
  sfx: boolean
  music: { track: string, volume: number, duckVolume: number }
  autoContrast: boolean
  scenes: Scene[]

Scene fields (all scenes):
  type: one of the scene types below (required)
  say: non-empty string narration (required)
  emotion: "hyped" | "crisp" | "story" | "suspense" | "urgent"
  instruct: string acting direction for TTS (optional but recommended for qwen3)
  camera: "none" | "push" | "push-fast" | "pull" | "float" | "punch"
  transition: "none" | "pop" | "whip-up" | "whip-left" | "zoom" | "white-flash" | "orb-zoom" | "macro-pull" | "blur-swipe"
  pauseAfterSec: number >= 0
  surface: "dark" | "light" | "paper" | "accent"

Scene types and their required fields:
  "hook"              — { style?: "slam"|"editorial"|"selection", eyebrow?, headline?, subtext? }
  "beats"             — { beats: string[] }
  "stat"              — { value: number|string, label: string, startValue?: number }
  "terminal"          — { title?, commands: string[] }
  "chat"              — { messages: [{role,text},...] }
  "split"             — { before: {headline}, after: {headline} }
  "diff"              — { lines?: string[], removed?: string[], added?: string[] }
  "repo"              — { items?: [], files?: [], tree?: [] }
  "flow"              — { steps?: [], nodes?: [], boxes?: [] }
  "cta"               — { style?: "dm-funnel"|"liquid-glass" }
  "timeline"          — { clips: [] }
  "card-shine"        — { value: number|string }
  "audio-card"        — { title }
  "clip"              — { src: string, layout?: "phone"|"window"|"split-video"|"card" }
  "sky-opener"        — { title, subtitle?, mode?, cursorPill?, showStickers? }
  "mascot-orb"        — { promptText, mascotVariant?, orbProgressStart? }
  "spatial-desktop"   — { windows?: [{id,kind,title,...}], cursorLabel? }
  "notes-highlight"   — { lines: string[], highlightLine: string }
  "dot-orbit"         — { openingText: string, closingText: string }
  "customizer-split"  — { headlineTop, headlineMid, headlineBottom }
  "sky-rail"          — { items: [{title,body},...] }
  "interactive-grid"  — { rollingWords: string[], prefix?, widgets? }
  "logo-draw"         — { title, variant?: "monogram" | "lockup", eyebrow?, subtitle?, leadTitle?, leadRatio? }
`.trim();
