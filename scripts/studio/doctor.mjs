/**
 * doctor — is this machine ready to make a video? Checks every local tool the studio uses and says
 * how to fix what is missing. Nothing here calls a paid or cloud service.
 *
 *   required: Node 22.18+ or 24+, ffmpeg/ffprobe, uv (studio API), the Python venv with the voice stack, Remotion's packages
 *   writer:   Ollama running with the storyboard model pulled
 *   images:   ComfyUI + ComfyUI-GGUF + FLUX.2 model files (every generated object/background; build fails without them)
 *   optional: Chrome/Edge (research), Blender (ray-traced 3D shots), yt-dlp (reference links), faster-whisper (reference transcripts)
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { findBlender } from "../motion/blender.mjs";
import { findBrowser } from "../research/local-browser.mjs";
import { ROOT } from "./project.mjs";
import { API_PORT, EMBED_MODEL, MODEL } from "./config.mjs";
import { FLUX_FILES } from "./models.mjs";
import { OLLAMA } from "./ollama.mjs";
import { describeHardware, detectHardware, hardwareHint } from "./hardware.mjs";

const WIN = process.platform === "win32";
const PY = path.join(
  ROOT,
  ".venv",
  WIN ? "Scripts" : "bin",
  WIN ? "python.exe" : "python",
);

function run(cmd, argv, opts = {}) {
  // Importing torch can take a minute on a busy machine; say so instead of failing with no message.
  const r = spawnSync(cmd, argv, {
    encoding: "utf8",
    timeout: 240_000,
    shell: false,
    ...opts,
  });
  const out = `${r.stdout || ""}${r.stderr || ""}`.trim();
  return {
    ok: r.status === 0,
    out:
      out ||
      (r.error
        ? String(r.error.code || r.error.message)
        : r.signal
          ? `timed out (${r.signal})`
          : "no output"),
  };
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

/** The range in package.json "engines": 22.18 or newer in the 22 line, or 24 and up. */
/** The voice and audio stack, checked by doctor and by setup (which installs it when any is missing). */
/** Rows that stop a video: required tools and the writer. Images (ComfyUI) only matter for looks that generate them. */
/** Remotion's own rule: a VERSION file and the browser executable. A cut-off download leaves a .zip and a lock. */
export function renderBrowserReady(dir) {
  if (!fs.existsSync(dir)) return false;
  const files = fs
    .readdirSync(dir, { recursive: true })
    .map((f) => path.basename(String(f)));
  return (
    files.includes("VERSION") &&
    files.some((f) =>
      /^(chrome-headless-shell|headless_shell)(\.exe)?$/.test(f),
    )
  );
}

export const blockingRows = (rows) =>
  rows.filter((r) => !r.ok && (r.level === "required" || r.level === "writer"));

export const VOICE_IMPORTS =
  "kokoro, librosa, soundfile, numpy, scipy, PIL, pyloudnorm, torch";

export function nodeSupported(version) {
  const [major, minor] = version.split(".").map(Number);
  return major >= 24 || (major === 22 && minor >= 18);
}

/** The voice packages in requirements.txt are pinned for Python 3.11. */
export const pythonSupported = (version) => /^3\.11\./.test(version);

/** Free GB on the disk that holds `dir` (renders, voice takes and model caches all land under the repo). */
export function freeGB(dir) {
  const st = fs.statfsSync(dir);
  return (st.bavail * st.bsize) / 1024 ** 3;
}

/** Is the studio API's port free, or already served by the studio API itself? Anything else blocks the review page. */
async function portState(port) {
  const free = await new Promise((resolve) => {
    const srv = net
      .createServer()
      .once("error", () => resolve(false))
      .once("listening", () => srv.close(() => resolve(true)))
      .listen(port, "127.0.0.1");
  });
  if (free) return "free";
  const api = await reachable(`http://127.0.0.1:${port}/openapi.json`);
  return api?.info?.title?.includes("studio API") ? "studio API" : "taken";
}

/** Same discovery as assets.py: COMFYUI_DIR, else the usual install places. `dir` is the first candidate if none has main.py. */
export function findComfy() {
  const home = process.env.USERPROFILE || process.env.HOME || "";
  const candidates = process.env.COMFYUI_DIR
    ? [process.env.COMFYUI_DIR]
    : [
        path.join(home, "ComfyUI"),
        path.join(home, "AI-Models", "ComfyUI"),
        path.join(home, "ComfyUI_windows_portable", "ComfyUI"),
        ...(WIN
          ? "CDEFGH"
              .split("")
              .flatMap((d) => [
                `${d}:/ComfyUI`,
                `${d}:/AI-Models/ComfyUI`,
                `${d}:/ComfyUI_windows_portable/ComfyUI`,
              ])
          : []),
      ];
  const dir =
    candidates.find((d) => fs.existsSync(path.join(d, "main.py"))) ||
    candidates[0];
  return { dir, candidates, found: fs.existsSync(path.join(dir, "main.py")) };
}

/** Can this machine generate images? STUDIO_IMAGES (1/true/yes/y/on or 0/false/no/n/off) decides; otherwise whether a ComfyUI folder is found. */
let warnedImages = false;
export function hasImageGenerator() {
  const v = String(process.env.STUDIO_IMAGES || "")
    .trim()
    .toLowerCase();
  if (["1", "true", "yes", "y", "on"].includes(v)) return true;
  if (["0", "false", "no", "n", "off"].includes(v)) return false;
  if (v && !warnedImages) {
    warnedImages = true;
    process.stderr.write(
      `STUDIO_IMAGES=${v} is not yes or no: checking for ComfyUI instead\n`,
    );
  }
  return findComfy().found;
}

export async function doctor({ model = MODEL, log = console.log } = {}) {
  const rows = [];
  const add = (level, name, ok, detail, fix = "") =>
    rows.push({ level, name, ok, detail, fix });

  add(
    "required",
    "Node.js 22.18+ or 24+",
    nodeSupported(process.versions.node),
    `v${process.versions.node}`,
    "Install Node.js 24 from nodejs.org",
  );

  const ff = run("ffmpeg", ["-version"]);
  add(
    "required",
    "ffmpeg",
    ff.ok,
    ff.ok ? ff.out.split("\n")[0].slice(0, 60) : "not on PATH",
    "Install ffmpeg and put it on PATH (winget install Gyan.FFmpeg / brew install ffmpeg / apt install ffmpeg)",
  );
  const fp = run("ffprobe", ["-version"]);
  add(
    "required",
    "ffprobe",
    fp.ok,
    fp.ok ? "found" : "not on PATH",
    "Comes with ffmpeg",
  );

  const uv = run("uv", ["--version"]);
  add(
    "required",
    "uv (studio API)",
    uv.ok,
    uv.ok ? uv.out.trim().slice(0, 40) : "not on PATH",
    "Install uv (https://docs.astral.sh/uv/): the review and approve pages run in the studio API",
  );

  const remotion = fs.existsSync(
    path.join(ROOT, "node_modules", "@remotion", "renderer"),
  );
  add(
    "required",
    "npm packages (Remotion)",
    remotion,
    remotion ? "installed" : "node_modules missing",
    "npm install",
  );

  const shell = path.join(
    ROOT,
    "node_modules",
    ".remotion",
    "chrome-headless-shell",
  );
  const browser = renderBrowserReady(shell);
  add(
    "required",
    "Remotion render browser",
    browser,
    browser
      ? "downloaded"
      : "not downloaded (the first render needs the internet)",
    "npx remotion browser ensure",
  );

  const gb = freeGB(ROOT);
  add(
    "required",
    "Free disk space (10 GB or more)",
    gb >= 10,
    `${gb.toFixed(0)} GB free`,
    "Free some space: models, voice takes and renders need about 10 GB, 25 GB with images (README.md, Hardware)",
  );

  const port = await portState(API_PORT);
  add(
    "required",
    `Port ${API_PORT} (review page)`,
    port !== "taken",
    port === "free"
      ? "free"
      : port === "studio API"
        ? "the studio API is running"
        : "used by another program",
    `Stop the program on port ${API_PORT} (the studio API serves the review and approve pages there)`,
  );

  const venv = fs.existsSync(PY);
  const python = venv
    ? run(PY, ["-c", "import platform; print(platform.python_version())"])
    : { ok: false, out: "missing" };
  add(
    "required",
    "Python 3.11 venv (.venv)",
    python.ok && pythonSupported(python.out),
    python.ok ? `Python ${python.out}, ${PY}` : python.out.slice(0, 90),
    venv
      ? "Delete the .venv folder, then npm run setup makes it again with Python 3.11 (or README.md, Prerequisites)"
      : "npm run setup (it makes the venv and asks before the voice packages), or README.md, Prerequisites",
  );
  if (venv) {
    const mods = run(PY, [
      "-c",
      `import ${VOICE_IMPORTS}; print(torch.__version__, torch.cuda.is_available())`,
    ]);
    add(
      "required",
      "Voice + audio stack (Kokoro, librosa, torch)",
      mods.ok,
      mods.ok
        ? `torch ${mods.out.split("\n").pop()}`
        : mods.out.split("\n").pop().slice(0, 90),
      // setup's uv venv has no pip, so the fix goes through setup (it installs PyTorch first, then the rest)
      "npm run setup and answer yes to the voice packages (or README.md, Prerequisites)",
    );
  }

  const tags = await reachable(`${OLLAMA}/api/tags`);
  add(
    "writer",
    "Ollama running",
    Boolean(tags),
    tags ? "http://127.0.0.1:11434" : "not reachable",
    "Install Ollama (ollama.com) and start it: ollama serve",
  );
  if (tags) {
    const have = (tags.models || []).some(
      (m) => m.name === model || m.name === `${model}:latest`,
    );
    add(
      "writer",
      `Writer model ${model}`,
      have,
      have ? "pulled" : "not pulled",
      `ollama pull ${model}`,
    );
    const embed = (tags.models || []).some(
      (m) => m.name === EMBED_MODEL || m.name === `${EMBED_MODEL}:latest`,
    );
    add(
      "optional",
      `Embedding model ${EMBED_MODEL} (footage matching)`,
      embed,
      embed ? "pulled" : "not pulled: draft skips the line-to-footage check",
      `ollama pull ${EMBED_MODEL}`,
    );
  }

  const { dir: comfyDir, candidates: comfyCands } = findComfy();
  const comfy = fs.existsSync(path.join(comfyDir, "main.py"));
  add(
    "images",
    "ComfyUI",
    comfy,
    (comfy
      ? comfyDir
      : `not found (looked in ${comfyCands.slice(0, 3).join(", ")}, …)`) +
      (process.env.STUDIO_IMAGES
        ? ` · STUDIO_IMAGES=${process.env.STUDIO_IMAGES}: images ${hasImageGenerator() ? "on" : "off"}`
        : ""),
    "Install ComfyUI (github.com/comfyanonymous/ComfyUI), or set COMFYUI_DIR to it",
  );
  if (comfy) {
    const comfyPy = firstExisting([
      path.join(comfyDir, ".venv", "Scripts", "python.exe"),
      path.join(comfyDir, ".venv", "bin", "python"),
      path.join(comfyDir, "venv", "Scripts", "python.exe"),
      path.join(comfyDir, "venv", "bin", "python"),
      path.join(comfyDir, "..", "python_embeded", "python.exe"),
    ]);
    add(
      "images",
      "ComfyUI Python",
      Boolean(comfyPy),
      comfyPy || "no .venv, venv or python_embeded",
      "Create ComfyUI's own venv (see ComfyUI's README) so the studio can start it",
    );
    const gguf = fs.existsSync(
      path.join(comfyDir, "custom_nodes", "ComfyUI-GGUF"),
    );
    add(
      "images",
      "ComfyUI-GGUF node",
      gguf,
      gguf ? "installed" : "missing",
      "git clone https://github.com/city96/ComfyUI-GGUF into ComfyUI/custom_nodes",
    );
    const missing = FLUX_FILES.filter(
      (m) => !fs.existsSync(path.join(comfyDir, "models", m.dir, m.file)),
    ).map((m) => `models/${m.dir}/${m.file}`);
    add(
      "images",
      "FLUX.2 model files",
      missing.length === 0,
      missing.length ? `missing ${missing.join(", ")}` : "found",
      "npm run setup (asks before downloading), or the links in README.md (Prerequisites, ComfyUI models)",
    );
  }

  const hw = detectHardware();
  add(
    "optional",
    "Graphics (NVIDIA 8 GB is the tested setup)",
    hw.profile === "cuda" && hw.gpu.vramGB >= 7.5,
    describeHardware(hw),
    hardwareHint(hw),
  );

  const chrome = findBrowser();
  add(
    "optional",
    "Chrome / Edge (research)",
    Boolean(chrome),
    chrome || "not found",
    "Install Chrome or Edge (or set CHROME_PATH); or pass --info with the product facts",
  );

  const blender = findBlender();
  add(
    "optional",
    "Blender (ray-traced 3D shots)",
    Boolean(blender),
    blender || "not found",
    "Install Blender (free, blender.org), or set BLENDER_PATH to its program file",
  );

  if (venv) {
    const yt = run(PY, ["-m", "yt_dlp", "--version"]);
    add(
      "optional",
      "yt-dlp (reference links)",
      yt.ok,
      yt.ok ? yt.out : "missing in .venv",
      "uv pip install --python .venv yt-dlp; or pass a local video file as --reference",
    );
  }
  // Whisper lives in its own venv so its pins can't break the voice stack's transformers/tokenizers.
  const WPY = path.join(
    ROOT,
    ".venv-whisper",
    WIN ? "Scripts" : "bin",
    WIN ? "python.exe" : "python",
  );
  const fw = fs.existsSync(WPY)
    ? run(WPY, ["-c", "import faster_whisper"])
    : { ok: false };
  add(
    "optional",
    "faster-whisper (reference transcript, QA words)",
    fw.ok,
    fw.ok ? ".venv-whisper" : "missing",
    "npm run setup (it asks to install Whisper; QA's 7 speech checks skip without it)",
  );

  const mark = (r) => (r.ok ? "✓" : r.level === "optional" ? "·" : "✗");
  for (const level of ["required", "writer", "images", "optional"]) {
    log(`\n${level.toUpperCase()}`);
    for (const r of rows.filter((x) => x.level === level)) {
      log(
        `  ${mark(r)} ${r.name.padEnd(46)} ${r.detail}${r.ok ? "" : `\n      fix: ${r.fix}`}`,
      );
    }
  }
  const blocking = blockingRows(rows);
  const noImages = rows.some((r) => !r.ok && r.level === "images");
  log(
    blocking.length
      ? `\n${blocking.length} problem(s) to fix before making a video.`
      : `\nReady: everything runs locally, $0 per video.${noImages ? "\nImages aren't set up: the default look works; --look metaphor and generated images need ComfyUI (run npm run setup again)." : ""}`,
  );
  return { rows, ready: blocking.length === 0 };
}
