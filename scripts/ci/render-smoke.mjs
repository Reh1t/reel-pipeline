#!/usr/bin/env node
/**
 * CI render smoke test: render the first 2 s of a real example at 270p (no voice, no GPU) and check the file.
 * Bundling alone doesn't prove the composition renders; this does.
 *   node scripts/ci/render-smoke.mjs [examples/bugfix-reel.json]
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
const example = path.resolve(
  ROOT,
  process.argv[2] || "examples/bugfix-reel.json",
);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "render-smoke-"));
const props = path.join(tmp, "props.json");
const out = path.join(tmp, "smoke.mp4");
const branding = JSON.parse(
  fs.readFileSync(path.join(ROOT, "branding.json"), "utf8"),
);
fs.writeFileSync(
  props,
  JSON.stringify({
    script: JSON.parse(fs.readFileSync(example, "utf8")),
    branding,
  }),
);

const fail = (msg) => {
  console.error(`render smoke: ${msg}`);
  process.exit(1);
};
const r = spawnSync(
  process.execPath,
  [
    path.join(ROOT, "node_modules/@remotion/cli/remotion-cli.js"),
    "render",
    "Reel",
    out,
    `--props=${props}`,
    "--scale=0.25",
    "--frames=0-59",
    "--log=error",
  ],
  { cwd: ROOT, stdio: "inherit" },
);
if (r.status !== 0) fail(`remotion render exited with ${r.status}`);
const probe = spawnSync(
  "ffprobe",
  [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    "stream=width,height,nb_frames",
    "-of",
    "json",
    out,
  ],
  { encoding: "utf8" },
);
if (probe.status !== 0) fail(`ffprobe failed: ${probe.stderr}`);
const s = JSON.parse(probe.stdout).streams?.[0] || {};
const short = Math.min(s.width, s.height);
if (short !== 270) fail(`expected a 270p render, got ${s.width}x${s.height}`);
if (Number(s.nb_frames) !== 60) fail(`expected 60 frames, got ${s.nb_frames}`);
console.log(
  `render smoke ok: ${s.width}x${s.height}, ${s.nb_frames} frames from ${path.relative(ROOT, example)}`,
);
