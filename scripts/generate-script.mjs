#!/usr/bin/env node
/**
 * generate-script.mjs — One-command AI video script generator.
 *
 * 100% local: research uses the installed Chrome/Edge headless (no cloud reader). Backends: ollama (local LLM) → stub (template fallback).
 * Auto-detects: if Ollama ping succeeds → ollama, else → stub.
 *
 * Usage:
 *   node scripts/generate-script.mjs \
 *     --product-url  "https://heyclicky.com" \
 *     --title        "HeyClicky" \
 *     --brand        "NollaFrame" \
 *     --user         "Rehan" \
 *     --aspect       "16:9" \
 *     --preset       "product-launch" \
 *     --backend      "auto|ollama|stub" \
 *     --model        "qwen3.5:9b" \
 *     --research-dir "out/research" \
 *     --out          "examples/generated-heyclicky.json" \
 *     --render
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildSystemPrompt, SCHEMA_EXCERPT } from "./_skills_prompt.mjs";
import { researchUrl } from "./research/local-browser.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// ---------------------------------------------------------------------------
// CLI arg parser
// ---------------------------------------------------------------------------
function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      out[key] = true;
    } else {
      out[key] = next;
      i++;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));

const productUrl     = args["product-url"]     ? String(args["product-url"])     : "";
const referenceUrl   = args["reference-url"]   ? String(args["reference-url"])   : "";
const referenceVideo = args["reference-video"] ? String(args["reference-video"]) : "";
const referenceNotes = args["reference-notes"] ? String(args["reference-notes"]) : "";
const title          = String(args.title   || "Your Product");
const brand          = String(args.brand   || "NollaFrame");
const user           = String(args.user    || "Rehan");
const aspect         = String(args.aspect  || "16:9");
const preset         = String(args.preset  || "product-launch");
const backend        = String(args.backend || "auto");
const model          = String(args.model   || "qwen3.5:9b");
const outRel         = String(args.out     || `examples/generated-${preset}.json`);
const doRender       = Boolean(args.render);

// ---------------------------------------------------------------------------
// Step 1 — Research: load the product page in the local headless browser
// (scripts/research/local-browser.mjs; no cloud reader). Artifacts go to --research-dir.
// ---------------------------------------------------------------------------
const slugOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "").replace(/[^a-z0-9]+/gi, "-");
  } catch {
    return "page";
  }
};
const researchRoot = path.resolve(ROOT, String(args["research-dir"] || "out/research"));

async function probeVideo(videoPath) {
  if (!videoPath) return "";
  const abs = path.resolve(ROOT, videoPath);
  if (!fs.existsSync(abs)) return "";
  try {
    const out = execFileSync("ffprobe", [
      "-v", "quiet",
      "-print_format", "json",
      "-show_format",
      "-show_streams",
      abs,
    ], { encoding: "utf8", timeout: 10_000 });
    const info = JSON.parse(out);
    const fmt = info.format || {};
    const videoStream = (info.streams || []).find((s) => s.codec_type === "video");
    return [
      `Duration: ${parseFloat(fmt.duration || 0).toFixed(2)}s`,
      videoStream ? `Resolution: ${videoStream.width}x${videoStream.height}` : "",
      videoStream ? `FPS: ${videoStream.r_frame_rate}` : "",
    ].filter(Boolean).join(", ");
  } catch {
    return "";
  }
}

// ---------------------------------------------------------------------------
// Step 2 — LLM backends
// ---------------------------------------------------------------------------
async function pingOllama() {
  try {
    const res = await fetch("http://127.0.0.1:11434/api/tags", {
      signal: AbortSignal.timeout(2_000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function ollamaGenerate(systemPrompt, userMessage, modelName, maxTokens = 2048) {
  const body = {
    model: modelName,
    system: systemPrompt,
    prompt: `/no_think\n\n${userMessage}`,
    stream: false,
    // Thinking models (qwen3.5 …) ignore the /no_think tag and spend the whole token budget
    // thinking, leaving an empty response; this API flag turns thinking off.
    think: false,
    options: { temperature: 0.7, num_predict: maxTokens },
  };
  process.stderr.write(`[ollama] Generating with ${modelName}...\n`);
  const res = await fetch("http://127.0.0.1:11434/api/generate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(300_000),
  });
  if (!res.ok) {
    throw new Error(`Ollama HTTP ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  return data.response || "";
}

function extractJSON(text) {
  // Strip <think>...</think> blocks (qwen3 / thinking models)
  const stripped = text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  // Try to extract from markdown fences first
  const fenceMatch = stripped.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenceMatch) return fenceMatch[1].trim();
  // Find first { ... } block
  const objMatch = stripped.match(/(\{[\s\S]*\})/);
  if (objMatch) return objMatch[1].trim();
  return stripped;
}

// ---------------------------------------------------------------------------
// Step 3 — Stub backend (no LLM — injects research data into new-video.mjs)
// ---------------------------------------------------------------------------
function buildStub(productBrief) {
  // Import new-video.mjs presets by spawning it as subprocess
  const stubArgs = [
    path.join(ROOT, "scripts", "new-video.mjs"),
    "--preset", preset,
    "--title", title,
    "--brand", brand,
    "--user", user,
    "--aspect", aspect,
    "--out", outRel,
  ];
  process.stderr.write(`[stub] Running new-video.mjs preset '${preset}'\n`);
  execFileSync(process.execPath, stubArgs, { cwd: ROOT, stdio: "inherit" });

  // Post-process: inject research notes + upgrade TTS to qwen3
  const abs = path.resolve(ROOT, outRel);
  const script = JSON.parse(fs.readFileSync(abs, "utf8"));

  // Upgrade TTS to qwen3 (better emotion than kokoro)
  script.tts = "qwen3";
  script.voiceSpeaker = "Aiden";

  // Patch title if productBrief has a better name
  if (productBrief && script.title && !script.title.includes(title)) {
    // keep user-supplied title
  }

  // Inject reference notes as a comment field (non-rendered, for human reference)
  if (referenceNotes || productBrief) {
    script._generatedFrom = {
      productUrl: productUrl || null,
      referenceNotes: referenceNotes || null,
      briefSnippet: productBrief ? productBrief.slice(0, 300) : null,
      backend: "stub",
      model: null,
    };
  }

  fs.writeFileSync(abs, JSON.stringify(script, null, 2) + "\n", "utf8");
  return script;
}

// ---------------------------------------------------------------------------
// Reference template for example-based prompting (small local models follow
// concrete JSON examples far more reliably than abstract schema descriptions)
// ---------------------------------------------------------------------------
function buildReferenceTemplate(hookSay) {
  return {
    title: `${title} — ${brand}`,
    aspect,
    tts: "qwen3",
    voiceSpeaker: "Aiden",
    theme: "studio-light",
    accent: "#2563EB",
    pacing: "balanced",
    emotion: "crisp",
    showHeader: false,
    showCaptions: false,
    fullBleed: true,
    backdrop: "clean",
    sfx: true,
    music: { track: "music/launch-120bpm.wav", volume: 0.3, duckVolume: 0.11 },
    scenes: [
      {
        type: "hook",
        style: "slam",
        eyebrow: brand.toUpperCase(),
        headline: title,
        subtext: "AI buddy on your desktop",
        say: hookSay,
        emotion: "suspense",
        instruct: "conspiratorial whisper, slow build, let the hook land",
        camera: "none",
        transition: "none",
        pauseAfterSec: 0.2,
      },
      {
        type: "beats",
        say: "REPLACE with 1 punchy sentence about the core feature.",
        emotion: "hyped",
        instruct: "fast and punchy, each beat lands hard",
        beats: ["REPLACE: feature 1 (3-5 words)", "REPLACE: feature 2", "REPLACE: feature 3"],
        camera: "none",
        transition: "whip-up",
        pauseAfterSec: 0.2,
      },
      {
        type: "spatial-desktop",
        say: "REPLACE with 1 sentence demonstrating the product in action.",
        emotion: "story",
        instruct: "warm and clear, like showing a friend",
        cursorLabel: title,
        windows: [
          {
            id: "primary",
            kind: "code",
            title: `${title} — in action`,
            chat: {
              user: "REPLACE: a real user question from the product page",
              reply: "REPLACE: what HeyClicky does in response",
            },
            lines: [
              { code: "REPLACE: a real code or config line from the product", accent: true },
              { code: "REPLACE: second example line" },
            ],
          },
        ],
        camera: "none",
        transition: "orb-zoom",
        pauseAfterSec: 0.25,
      },
      {
        type: "sky-rail",
        say: "REPLACE with 1 sentence listing the key benefits.",
        emotion: "crisp",
        instruct: "clear and confident, each benefit punchy",
        items: [
          { title: "REPLACE: benefit 1", body: "REPLACE: short description" },
          { title: "REPLACE: benefit 2", body: "REPLACE: short description" },
          { title: "REPLACE: benefit 3", body: "REPLACE: short description" },
        ],
        camera: "none",
        transition: "blur-swipe",
        pauseAfterSec: 0.25,
      },
      {
        type: "logo-draw",
        brand: "nollaframe",
        say: `Meet ${title}. Animated by ${brand}.`,
        leadTitle: `Meet ${title}`,
        leadRatio: 0.34,
        eyebrow: `ANIMATED BY ${brand.toUpperCase()}`,
        title: brand,
        subtitle: `Meet ${title}  ·  Animated by ${brand}`,
        monogram: brand.slice(0, 2).toUpperCase(),
        camera: "none",
        transition: "white-flash",
        pauseAfterSec: 0.65,
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Step 4 — 2-call LLM skills chain (example-based for local 8B models)
// ---------------------------------------------------------------------------
async function runSkillsChain(productBrief, videoProbeInfo) {
  // ── Call 1: Hook Strategist (lean prompt, proven to work on all models) ──
  const hookSystemPrompt = [
    "You are an expert social media hook writer for short product launch videos.",
    "Your hooks stop people from scrolling in the first 2 seconds.",
    "Rules: start with the audience pain, use a specific detail (number, action, tool name),",
    "max 12 spoken words, present tense active voice, no filler phrases.",
  ].join(" ");

  const hookUserMessage = [
    `Product brief:\n${productBrief || `"${title}" by ${brand} — AI productivity tool`}`,
    referenceNotes ? `\nStyle notes: ${referenceNotes}` : "",
    videoProbeInfo  ? `\nReference video: ${videoProbeInfo}` : "",
    `\nPlatform: ${aspect} landscape social video, 22–26s total, autoplay-muted, no sound at first.`,
    `\nWrite 3 hooks for "${title}". Different angles: pain-point, curiosity, proof.`,
    `\nReturn ONLY this JSON (no explanation, no markdown):`,
    `{"hooks":[{"rank":1,"archetype":"pain-point","say":"...spoken hook text...","onscreen":"3-6 word on-screen text"},{"rank":2,"archetype":"curiosity","say":"...","onscreen":"..."},{"rank":3,"archetype":"proof","say":"...","onscreen":"..."}]}`,
  ].filter(Boolean).join("\n");

  process.stderr.write(`[chain] Call 1 — generating hooks...\n`);
  let hooksRaw = await ollamaGenerate(hookSystemPrompt, hookUserMessage, model, 512);
  let hooksJSON;
  try {
    hooksJSON = JSON.parse(extractJSON(hooksRaw));
  } catch {
    process.stderr.write("[chain] WARN: hooks JSON parse failed, using product-brief hook\n");
    hooksJSON = { hooks: [{ rank: 1, archetype: "pain-point", say: `Your computer knows everything. Except how to actually help.`, onscreen: `Meet ${title}` }] };
  }
  const winningHook = (hooksJSON.hooks || [])[0] || { say: `Meet ${title}.`, onscreen: title };
  process.stderr.write(`[chain] Winning hook: "${winningHook.say}"\n`);

  // ── Call 2: Full video.json via example-based prompting ──────────────────
  // Build reference template, then ask model to fill it with real product content
  const refTemplate = buildReferenceTemplate(winningHook.say);

  const directorSystemPrompt = [
    "You are a video director writing JSON scripts for a programmatic video renderer.",
    "You will be given a template JSON and product information.",
    "Your job: replace every REPLACE placeholder with real content from the product.",
    "Keep the JSON structure exactly. Only change string values marked REPLACE.",
    "Return ONLY valid JSON. No markdown. No explanation. No trailing text.",
  ].join(" ");

  const directorUserMessage = [
    `Product: ${title} by ${brand}`,
    `Product brief:\n${productBrief || `"${title}" — AI buddy on your desktop`}`,
    "",
    "INSTRUCTIONS:",
    "1. Replace every 'REPLACE' string with real content from the product brief above.",
    `2. Scene 1 (hook): keep the say text as-is: "${winningHook.say}"`,
    "3. Scene 2 (beats): write 3 short feature phrases (3-5 words each) about REAL features.",
    "4. Scene 3 (spatial-desktop): write a real user→AI conversation and 2 real code/config lines.",
    "5. Scene 4 (sky-rail): write 3 real product benefits with short descriptions.",
    "6. Scene 5 (logo-draw): keep as-is.",
    "7. Keep ALL field names, types, and structure identical to the template.",
    "",
    "TEMPLATE JSON TO FILL:",
    JSON.stringify(refTemplate, null, 2),
    "",
    "OUTPUT: Return ONLY the completed JSON object.",
  ].join("\n");

  process.stderr.write(`[chain] Call 2 — generating full video.json...\n`);
  let scriptRaw = await ollamaGenerate(directorSystemPrompt, directorUserMessage, model, 4096);
  let scriptJSON;
  try {
    scriptJSON = JSON.parse(extractJSON(scriptRaw));
  } catch (err) {
    process.stderr.write(`[chain] WARN: Director JSON parse failed (${err.message}), using annotated template\n`);
    // Last resort: use the reference template itself (all REPLACE strings intact)
    // The fix loop will catch remaining issues
    scriptJSON = refTemplate;
  }

  // Ensure required top-level fields
  scriptJSON.title          = scriptJSON.title          || `${title} — ${brand}`;
  scriptJSON.aspect         = scriptJSON.aspect         || aspect;
  scriptJSON.tts            = scriptJSON.tts            || "qwen3";
  scriptJSON.voiceSpeaker   = scriptJSON.voiceSpeaker   || "Aiden";
  scriptJSON.sfx            = scriptJSON.sfx            ?? true;
  scriptJSON.music          = scriptJSON.music          || { track: "music/launch-120bpm.wav", volume: 0.3, duckVolume: 0.11 };
  scriptJSON._generatedFrom = {
    productUrl:     productUrl     || null,
    referenceNotes: referenceNotes || null,
    briefSnippet:   productBrief   ? productBrief.slice(0, 300) : null,
    backend:        "ollama",
    model,
  };

  process.stderr.write(`[chain] Scenes generated: ${(scriptJSON.scenes || []).length}\n`);
  return scriptJSON;
}

// ---------------------------------------------------------------------------
// Step 5 — Validation + fix loop
// ---------------------------------------------------------------------------
function validateOutput(outPath) {
  try {
    execFileSync(process.execPath, [
      path.join(ROOT, "scripts", "validate-script.mjs"),
      outPath,
    ], { cwd: ROOT, encoding: "utf8", stdio: "pipe" });
    return { ok: true, errors: "" };
  } catch (err) {
    return { ok: false, errors: err.stdout + err.stderr };
  }
}

async function fixSchemaErrors(scriptJSON, errors, activeBackend) {
  if (activeBackend !== "ollama") return scriptJSON;

  const fixSystemPrompt = buildSystemPrompt(["reel-director"]);
  const fixUserMessage = [
    "The following video.json has schema validation errors. Fix ONLY the errors listed.",
    "Return ONLY the corrected JSON object (no markdown fences, no explanation).",
    "",
    `Errors:\n${errors}`,
    "",
    "Schema reference:",
    SCHEMA_EXCERPT,
    "",
    `Current JSON:\n${JSON.stringify(scriptJSON, null, 2)}`,
  ].join("\n");

  process.stderr.write("[validate] Sending fix prompt to LLM...\n");
  const raw = await ollamaGenerate(fixSystemPrompt, fixUserMessage, model);
  try {
    return JSON.parse(extractJSON(raw));
  } catch {
    process.stderr.write("[validate] WARN: Fix response was not valid JSON, keeping original\n");
    return scriptJSON;
  }
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  // ── Research ─────────────────────────────────────────────────────────────
  const [productBrief, referenceBrief, videoProbeInfo] = await Promise.all([
    researchUrl(productUrl, { label: "product", outDir: productUrl ? path.join(researchRoot, slugOf(productUrl)) : "" }),
    researchUrl(referenceUrl, { label: "reference", outDir: referenceUrl ? path.join(researchRoot, `ref-${slugOf(referenceUrl)}`) : "" }),
    probeVideo(referenceVideo),
  ]);

  const combinedBrief = [
    productBrief ? `Product page:\n${productBrief}` : "",
    referenceBrief ? `Reference site:\n${referenceBrief}` : "",
    videoProbeInfo ? `Reference video: ${videoProbeInfo}` : "",
  ].filter(Boolean).join("\n\n");

  // ── Backend selection ─────────────────────────────────────────────────────
  let activeBackend = backend;
  if (backend === "auto") {
    const ollamaUp = await pingOllama();
    activeBackend = ollamaUp ? "ollama" : "stub";
    process.stderr.write(`[backend] auto-detected: ${activeBackend}\n`);
  }
  if (activeBackend === "ollama") {
    const ollamaUp = await pingOllama();
    if (!ollamaUp) {
      process.stderr.write("[backend] WARN: Ollama not running, falling back to stub\n");
      activeBackend = "stub";
    }
  }

  // ── Generate ─────────────────────────────────────────────────────────────
  const absOut = path.resolve(ROOT, outRel);
  fs.mkdirSync(path.dirname(absOut), { recursive: true });

  let scriptJSON;

  if (activeBackend === "stub") {
    scriptJSON = buildStub(combinedBrief);
    process.stderr.write(`[stub] Written: ${outRel}\n`);
  } else {
    // ollama: 3-call skills chain
    scriptJSON = await runSkillsChain(combinedBrief, videoProbeInfo);
    fs.writeFileSync(absOut, JSON.stringify(scriptJSON, null, 2) + "\n", "utf8");
    process.stderr.write(`[ollama] Written: ${outRel}\n`);
  }

  // ── Validation + fix loop (max 2 retries) ────────────────────────────────
  let validation = validateOutput(absOut);
  if (!validation.ok) {
    process.stderr.write(`[validate] FAIL on first pass:\n${validation.errors}\n`);
    for (let attempt = 1; attempt <= 2; attempt++) {
      process.stderr.write(`[validate] Fix attempt ${attempt}/2...\n`);
      scriptJSON = await fixSchemaErrors(scriptJSON, validation.errors, activeBackend);
      fs.writeFileSync(absOut, JSON.stringify(scriptJSON, null, 2) + "\n", "utf8");
      validation = validateOutput(absOut);
      if (validation.ok) {
        process.stderr.write(`[validate] PASS after fix attempt ${attempt}\n`);
        break;
      }
      process.stderr.write(`[validate] Still failing:\n${validation.errors}\n`);
    }
  } else {
    process.stderr.write(`[validate] PASS\n`);
  }

  if (!validation.ok) {
    process.stderr.write(
      `[validate] WARNING: Output still has schema errors after 2 fix attempts.\n` +
      `  File written anyway: ${outRel}\n` +
      `  Run: node scripts/validate-script.mjs ${outRel}\n`
    );
  }

  // ── Summary ───────────────────────────────────────────────────────────────
  const sceneCount = Array.isArray(scriptJSON.scenes) ? scriptJSON.scenes.length : "?";
  console.log(
    `Generated ${outRel}  ` +
    `(backend=${activeBackend}, preset=${preset}, aspect=${aspect}, scenes=${sceneCount}, ` +
    `valid=${validation.ok})`
  );

  // ── Optional render ───────────────────────────────────────────────────────
  if (doRender) {
    if (!validation.ok) {
      process.stderr.write("[render] Skipping render: script has validation errors.\n");
      process.exit(1);
    }
    const outMp4 = path.join("out", path.basename(outRel, ".json") + ".mp4");
    process.stderr.write(`[render] Running make.ps1 → ${outMp4}\n`);
    execFileSync(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", ".\\make.ps1",
       "-Script", outRel, "-Out", outMp4],
      { cwd: ROOT, stdio: "inherit" }
    );
  }

  if (!validation.ok) process.exit(1);
}

main().catch((err) => {
  process.stderr.write(`[generate] ERROR: ${err.message}\n`);
  process.exit(1);
});
