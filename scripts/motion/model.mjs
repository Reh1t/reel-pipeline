#!/usr/bin/env node
/**
 * Model a 3D object with Sculta (headless, local, ~30 ms) and export a .glb the kit's <Object3D> renders.
 *
 *   node scripts/motion/model.mjs <model.sculta> <out.glb> [--preview out.png] [--view iso|front|...]
 *
 * Sculta (github.com/wrong-nebula/sculta) is GPL-3.0, so it is run as an external tool through npx and
 * never added to this MIT repo's dependencies. The .sculta script and the .glb it makes are ours.
 * Materials named with mat("name", …) can be recoloured in the film: <Object3D tint={{ name: "#hex" }}>.
 * Language reference: `npx -y sculta-3d@0.4.6 spec` (and `spec --topic deform|curves|uv|remesh|scene`).
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const SCULTA = "sculta-3d@0.4.6";
const [input, output, ...rest] = process.argv.slice(2);
if (!input || !output || !output.endsWith(".glb")) {
  console.error(
    "usage: node scripts/motion/model.mjs <model.sculta> <out.glb> [--preview out.png] [--view iso]",
  );
  process.exit(2);
}
const opt = (name, fallback) => {
  const i = rest.indexOf(name);
  return i >= 0 ? rest[i + 1] : fallback;
};
const preview = opt("--preview", output.replace(/\.glb$/, ".preview.png"));
mkdirSync(dirname(resolve(output)), { recursive: true });
const args = [
  "-y",
  SCULTA,
  "eval",
  "--strict",
  "--critique",
  "--scene",
  "--out",
  resolve(output),
  "--render",
  resolve(preview),
  "--view",
  opt("--view", "iso"),
  "--size",
  "640",
  resolve(input),
];
// Run npm's own npx script with this node (no shell, so paths with spaces are safe on Windows too).
const npxCli = [
  join(dirname(process.execPath), "node_modules/npm/bin/npx-cli.js"),
  join(dirname(process.execPath), "../lib/node_modules/npm/bin/npx-cli.js"),
].find((p) => existsSync(p));
const run = npxCli
  ? spawnSync(process.execPath, [npxCli, ...args], { stdio: "inherit" })
  : spawnSync("npx", args, { stdio: "inherit" });
if (run.status !== 0) {
  console.error(
    `sculta failed (exit ${run.status}): 1 = script error, 3 = not watertight (see the WT/NM lines above)`,
  );
  process.exit(run.status ?? 1);
}
console.log(`→ ${output}\n→ ${preview} (look at it before using the model)`);
