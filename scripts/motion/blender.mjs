#!/usr/bin/env node
/**
 * Render a ray-traced 3D shot with your local Blender (Cycles) as numbered PNGs that the kit's <Shot3D> plays.
 *
 *   node scripts/motion/blender.mjs <scene.py> public/motion/<slug>/shots/<shot> --frames 0-89
 *     [--props product.json] [--samples 96] [--size 1920x1080] [--scale 100] [--fps 30] [--alpha]
 *
 * The scene is a Python script on pipeline/blender/kit3d.py (example: pipeline/blender/product_stage.py).
 * Finished frames are kept: run the same command again to carry on after a stop. A folder never mixes two
 * versions of a shot. Try a look first with --scale 25 --samples 16 in its own folder.
 * Needs Blender 4.2 or newer. Blender (GPL) is run as an external program and is not a dependency of this repo. Set BLENDER_PATH (full path) if it isn't found.
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

const KIT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../pipeline/blender",
);

/** Exit codes shared with kit3d.py. */
const TOO_HOT = 99;
const OTHER_VERSION = 98;

function installedBlenders() {
  const win = process.platform === "win32";
  const onPath = (process.env.PATH || "")
    .split(path.delimiter)
    .filter(Boolean)
    .map((d) => path.join(d, win ? "blender.exe" : "blender"));
  if (process.platform === "darwin")
    return ["/Applications/Blender.app/Contents/MacOS/Blender", ...onPath];
  if (!win) return onPath;
  const root = path.join(
    process.env.ProgramFiles || "C:\\Program Files",
    "Blender Foundation",
  );
  const dirs = existsSync(root) ? readdirSync(root) : [];
  return [...onPath, ...dirs.map((d) => path.join(root, d, "blender.exe"))];
}

const isFile = (p) => {
  try {
    return statSync(p).isFile();
  } catch {
    return false; // missing, or a folder on PATH we may not read
  }
};

/** The Blender to run: BLENDER_PATH if set (and only that), else the newest one installed, else "". */
export function findBlender({
  env = process.env,
  installed = installedBlenders,
  exists = isFile,
} = {}) {
  if (env.BLENDER_PATH) return exists(env.BLENDER_PATH) ? env.BLENDER_PATH : "";
  const version = (p) => {
    const [, major = 0, minor = 0] = /blender[ -](\d+)\.(\d+)/i.exec(p) ?? [];
    return Number(major) * 1000 + Number(minor);
  };
  return (
    installed()
      .filter(exists)
      .sort((a, b) => version(b) - version(a))[0] ?? ""
  );
}

/** Command line → shot settings. Throws a readable error on anything it doesn't understand. */
export function parseShot(argv) {
  const { values: v, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      frames: { type: "string", default: "0" },
      samples: { type: "string", default: "96" },
      size: { type: "string", default: "1920x1080" },
      scale: { type: "string", default: "100" },
      fps: { type: "string", default: "30" },
      props: { type: "string" },
      alpha: { type: "boolean", default: false },
    },
  });
  if (positionals.length !== 2)
    throw new Error("give one scene file and one output folder");
  const range = /^(\d+)(?:-(\d+))?$/.exec(v.frames);
  const first = Number(range?.[1]);
  const last = Number(range?.[2] ?? range?.[1]);
  if (!range || last < first)
    throw new Error(`--frames must look like 0-89, got "${v.frames}"`);
  if (!/^[1-9]\d*x[1-9]\d*$/i.test(v.size))
    throw new Error(`--size must look like 1920x1080, got "${v.size}"`);
  const whole = (name) => {
    if (!/^[1-9]\d*$/.test(v[name]))
      throw new Error(
        `--${name} must be a whole number above 0 (no fractions)`,
      );
    return Number(v[name]);
  };
  if (!/^\d+(\.\d+)?$/.test(v.fps) || !Number(v.fps))
    throw new Error(`--fps must be a number above 0, got "${v.fps}"`);
  return {
    scene: path.resolve(positionals[0]),
    out: path.resolve(positionals[1]),
    props: v.props ? path.resolve(v.props) : null,
    first,
    last,
    size: v.size.toLowerCase(),
    samples: whole("samples"),
    scale: whole("scale"),
    fps: Number(v.fps),
    alpha: v.alpha,
  };
}

export const blenderArgs = (shot) => [
  "--background",
  "--factory-startup",
  "--python-exit-code",
  "1",
  "--python-expr",
  `import sys; sys.path.insert(0, ${JSON.stringify(KIT)})`,
  "--python",
  shot.scene,
  "--",
  JSON.stringify(shot),
];

/** Frames the shot should have but the scene did not write (a scene that never calls render() still exits 0). */
export const missingFrames = (shot, exists = existsSync) =>
  Array.from(
    { length: shot.last - shot.first + 1 },
    (_, i) => `${String(shot.first + i).padStart(4, "0")}.png`,
  ).filter((f) => !exists(path.join(shot.out, f)));

/** What a Blender exit code means for the person, "" when it went well. */
export function verdict(code, stopped = false) {
  if (stopped)
    return "Blender was stopped. Finished frames are kept; run the same command again to carry on.";
  if (code === 0) return "";
  if (code === TOO_HOT)
    return "Stopped: the GPU got too hot. Finished frames are kept; let it cool, then run the same command again.";
  if (code === OTHER_VERSION)
    return "This folder holds frames of another version of the shot. Nothing was changed; give a new folder.";
  return `Blender failed (exit ${code}); the reason is in the lines above.`;
}

async function main() {
  let shot;
  try {
    shot = parseShot(process.argv.slice(2));
    for (const f of [shot.scene, shot.props])
      if (f && !existsSync(f)) throw new Error(`not found: ${f}`);
  } catch (e) {
    console.error(
      `${e.message}\nusage: node scripts/motion/blender.mjs <scene.py> <out-folder> --frames 0-89 [--props p.json] [--samples 96] [--size 1920x1080] [--scale 100] [--fps 30] [--alpha]`,
    );
    process.exit(2);
  }
  const blender = findBlender();
  if (!blender) {
    console.error(
      process.env.BLENDER_PATH
        ? `BLENDER_PATH must be the full path of Blender's program file; not found: ${process.env.BLENDER_PATH}`
        : "Blender not found. Install it (free, blender.org) or set BLENDER_PATH to its program file.",
    );
    process.exit(2);
  }
  let stopped = false; // Ctrl-C reaches Blender too, which then exits like after any error
  process.on("SIGINT", () => (stopped = true));
  const run = spawn(blender, blenderArgs(shot), { stdio: "inherit" });
  const [code, signal] = await once(run, "close").catch((e) => {
    console.error(e.message);
    return [1, null];
  });
  const problem = verdict(code ?? 1, stopped || signal !== null);
  if (problem) {
    console.error(problem);
    process.exit(code || 1);
  }
  const missing = missingFrames(shot);
  if (missing.length) {
    console.error(
      `The scene finished but wrote no ${missing[0]} (${missing.length} missing). Does it end with shot.render()?`,
    );
    process.exit(1);
  }
  console.log(`→ ${shot.out} (frames ${shot.first}-${shot.last})`);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main();
}
