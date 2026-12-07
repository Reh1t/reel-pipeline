/**
 * doctor — is this machine ready to make a video? Checks every local tool the studio uses and says
 * how to fix what is missing. Nothing here calls a paid or cloud service.
 *
 *   required: Node 20+, ffmpeg/ffprobe, the Python venv with the voice stack, Remotion's packages
 *   writer:   Ollama running with the storyboard model pulled
 *   optional: ComfyUI with FLUX (generated objects/backgrounds; scenes fall back to placeholders),
 *             Chrome/Edge (research), yt-dlp (reference links), faster-whisper (reference transcripts)
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./project.mjs";

const WIN = process.platform === "win32";
const PY = path.join(ROOT, ".venv", WIN ? "Scripts" : "bin", WIN ? "python.exe" : "python");

function run(cmd, argv, opts = {}) {
  const r = spawnSync(cmd, argv, { encoding: "utf8", timeout: 60_000, shell: false, ...opts });
  return { ok: r.status === 0, out: `${r.stdout || ""}${r.stderr || ""}`.trim() };
}

async function reachable(url, ms = 3000) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(ms) });
    return res.ok ? await res.json().catch(() => ({})) : null;
  } catch {
    return null;
  }
}

function firstExisting(paths) {
  return paths.find((p) => p && fs.existsSync(p)) || "";
}

export async function doctor({ model = "qwen3.5:9b", log = console.log } = {}) {
  const rows = [];
  const add = (level, name, ok, detail, fix = "") => rows.push({ level, name, ok, detail, fix });

  const major = Number(process.versions.node.split(".")[0]);
  add("required", "Node.js 20+", major >= 20, `v${process.versions.node}`, "Install Node.js 20 or newer from nodejs.org");

  const ff = run("ffmpeg", ["-version"]);
  add("required", "ffmpeg", ff.ok, ff.ok ? ff.out.split("\n")[0].slice(0, 60) : "not on PATH", "Install ffmpeg and put it on PATH (winget install Gyan.FFmpeg / brew install ffmpeg / apt install ffmpeg)");
  const fp = run("ffprobe", ["-version"]);
  add("required", "ffprobe", fp.ok, fp.ok ? "found" : "not on PATH", "Comes with ffmpeg");

  const remotion = fs.existsSync(path.join(ROOT, "node_modules", "@remotion", "renderer"));
  add("required", "npm packages (Remotion)", remotion, remotion ? "installed" : "node_modules missing", "npm install");

  const venv = fs.existsSync(PY);
  add("required", "Python venv (.venv)", venv, venv ? PY : "missing", "python -m venv .venv, then install requirements.txt into it (see README)");
  if (venv) {
    const mods = run(PY, ["-c", "import kokoro, librosa, soundfile, numpy, scipy, PIL, pyloudnorm, torch; print(torch.__version__, torch.cuda.is_available())"]);
    add("required", "Voice + audio stack (Kokoro, librosa, torch)", mods.ok, mods.ok ? `torch ${mods.out.split("\n").pop()}` : mods.out.split("\n").pop().slice(0, 90), ".venv python -m pip install -r requirements.txt");
  }

  const tags = await reachable("http://127.0.0.1:11434/api/tags");
  add("writer", "Ollama running", Boolean(tags), tags ? "http://127.0.0.1:11434" : "not reachable", "Install Ollama (ollama.com) and start it: ollama serve");
  if (tags) {
    const have = (tags.models || []).some((m) => m.name === model || m.name === `${model}:latest`);
    add("writer", `Writer model ${model}`, have, have ? "pulled" : "not pulled", `ollama pull ${model}`);
  }

  const comfyDir = process.env.COMFYUI_DIR || (WIN ? "D:\\AI-Models\\ComfyUI" : path.join(process.env.HOME || "", "ComfyUI"));
  const comfy = fs.existsSync(path.join(comfyDir, "main.py"));
  add("optional", "ComfyUI (FLUX objects/backgrounds)", comfy, comfy ? comfyDir : `not found at ${comfyDir}`, "Install ComfyUI + FLUX.2 and set COMFYUI_DIR; without it generated images show as placeholders");

  const chrome = firstExisting(
    WIN
      ? ["C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"]
      : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"],
  );
  add("optional", "Chrome / Edge (research)", Boolean(chrome), chrome || "not found", "Install Chrome or Edge; or pass --info with the product facts");

  if (venv) {
    const yt = run(PY, ["-m", "yt_dlp", "--version"]);
    add("optional", "yt-dlp (reference links)", yt.ok, yt.ok ? yt.out : "missing in .venv", ".venv python -m pip install yt-dlp; or pass a local video file as --reference");
  }
  // Whisper lives in its own venv so its pins can't break the voice stack's transformers/tokenizers.
  const WPY = path.join(ROOT, ".venv-whisper", WIN ? "Scripts" : "bin", WIN ? "python.exe" : "python");
  const fw = fs.existsSync(WPY) ? run(WPY, ["-c", "import faster_whisper"]) : { ok: false };
  add("optional", "faster-whisper (reference transcript, QA words)", fw.ok, fw.ok ? ".venv-whisper" : "missing", "python -m venv .venv-whisper, then .venv-whisper python -m pip install -r requirements-whisper.txt");

  const mark = (r) => (r.ok ? "✓" : r.level === "optional" ? "·" : "✗");
  for (const level of ["required", "writer", "optional"]) {
    log(`\n${level.toUpperCase()}`);
    for (const r of rows.filter((x) => x.level === level)) {
      log(`  ${mark(r)} ${r.name.padEnd(46)} ${r.detail}${r.ok ? "" : `\n      fix: ${r.fix}`}`);
    }
  }
  const blocking = rows.filter((r) => !r.ok && r.level !== "optional");
  log(blocking.length ? `\n${blocking.length} problem(s) to fix before making a video.` : "\nReady: everything runs locally, $0 per video.");
  return { rows, ready: blocking.length === 0 };
}
