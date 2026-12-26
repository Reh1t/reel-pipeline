#!/usr/bin/env node
/**
 * Build one video from a video.json script, on any OS:
 *   voice -> AI assets -> arranged music -> preflight -> render -> master.
 *
 *   npm run make -- my.json out/my.mp4
 *   npm run make -- --script my.json --out out/my.mp4 [--scene N] [--force] [--draft] [--quick] [--no-align] [--no-voice]
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { acquire } from "./studio/buildlock.mjs";
import { glFor } from "./studio/gl.mjs";
import { span, stageSpan } from "./studio/trace.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const opts = {
  script: "video.json",
  out: "out/video.mp4",
  scene: "",
  force: false,
  draft: false,
  quick: false,
  noAlign: false,
  noVoice: false,
};
const pos = [];
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === "--script" || a === "--out" || a === "--scene")
    opts[a.slice(2)] = argv[++i] ?? "";
  else if (a === "--force") opts.force = true;
  else if (a === "--draft") opts.draft = true;
  else if (a === "--quick") opts.quick = true;
  else if (a === "--no-align") opts.noAlign = true;
  else if (a === "--no-voice") opts.noVoice = true;
  else if (a.startsWith("-")) fail(`Unknown flag: ${a}`);
  else pos.push(a);
}
if (pos[0]) opts.script = pos[0];
if (pos[1]) opts.out = pos[1];

const py = join(
  ROOT,
  process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python",
);
const script = resolve(ROOT, opts.script);
const out = resolve(ROOT, opts.out);
const resolved = join(ROOT, "public/build/video.resolved.json");
if (!existsSync(py)) fail(`Python virtual environment not found at ${py}`);
if (!existsSync(script)) fail(`Script file not found at ${script}`);
try {
  acquire(); // released on exit; a no-op under `studio build`, which already holds it
} catch (err) {
  fail(err.message);
}

function fail(msg) {
  console.error(`ERROR: ${msg}`);
  process.exit(1);
}
function run(stage, cmd, args, why) {
  const t = Date.now();
  const r = spawnSync(cmd, args, { cwd: ROOT, stdio: "inherit" });
  span(stageSpan(stage, Date.now() - t, r.status));
  if (r.status !== 0)
    fail(why ?? `${args[0]} failed with exit code ${r.status}`);
}
const step = (n, text) => console.log(`==> [${n}/4] ${text}`);
const t0 = Date.now();

if (!opts.noVoice) {
  step(1, `Generating voiceover, captions & SFX for ${opts.script}...`);
  const args = [join(ROOT, "pipeline/voice.py"), "--script", script];
  if (opts.scene) args.push("--scene", opts.scene);
  if (opts.force) args.push("--force");
  if (opts.noAlign) args.push("--no-align");
  run("voice", py, args);
} else {
  step(1, "Skipping voice synthesis (--no-voice), checking local clips...");
  mkdirSync(dirname(resolved), { recursive: true });
  if (!existsSync(resolved)) copyFileSync(script, resolved);
  run("clips", py, [
    join(ROOT, "pipeline/clips.py"),
    "--script",
    script,
    "--resolved-out",
    resolved,
  ]);
}

// Always resolve assets: a cache lookup when nothing changed; skipping it leaves CSS placeholders.
step(2, "Generating & caching local AI visual assets (FLUX.2 / LTX-Video)...");
run("assets", py, [
  join(ROOT, "pipeline/assets.py"),
  "--script",
  script,
  "--resolved-out",
  resolved,
  ...(opts.force ? ["--force"] : []),
]);
run("score", py, [join(ROOT, "scripts/audio/score.py"), resolved]);
run(
  "preflight",
  py,
  [join(ROOT, "scripts/qa/preflight.py"), resolved],
  "Preflight failed: AI assets are unresolved, so the render would use CSS placeholders.",
);

mkdirSync(dirname(out), { recursive: true });
const gl = glFor(JSON.parse(readFileSync(script, "utf8")));
step(3, `Rendering Reel to ${opts.out}...`);
// Remotion's CLI run by this Node directly: no shell, so paths with spaces stay whole.
run(
  "render",
  process.execPath,
  [
    join(ROOT, "node_modules/@remotion/cli/remotion-cli.js"),
    "render",
    "Reel",
    out,
    // --quick: a quarter size (270p: 480x270 or 270x480, even sides for H.264) to check a video fast
    ...(opts.quick ? ["--scale=0.25"] : opts.draft ? ["--scale=0.5"] : []),
    ...(gl ? [`--gl=${gl}`] : []),
  ],
  "remotion render failed",
);

step(4, "Mastering audio (-14 LUFS, true peak <= -1.5 dBTP)...");
run(
  "master",
  py,
  [join(ROOT, "scripts/master_audio.py"), out],
  "Mastering is out of spec (see the line above); the file was not accepted.",
);

console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)}s -> ${out}`);
