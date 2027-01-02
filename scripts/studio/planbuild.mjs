/**
 * Building a plan project (plan.json, no storyboard.json): the approved plan is voiced and timed by
 * studio_api.plan_timing, then rendered by the PlanFilm composition. `studio build` runs it.
 */
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { VOICE_IMPORTS } from "./doctor.mjs";
import { ROOT } from "./project.mjs";

export const isPlanProject = (dir) =>
  fs.existsSync(path.join(dir, "plan.json")) &&
  !fs.existsSync(path.join(dir, "storyboard.json"));

/** The file plan_timing wrote, from its last line "<path> (N s in durSec shots)"; null if it wrote none. */
export function timedPlanPath(stdout) {
  const last = stdout.trim().split("\n").pop() ?? "";
  const m = last.match(/^(.*) \([\d.]+ s in durSec shots\)$/);
  return m ? m[1].trim() : null;
}

/** Voices and times the plan, plan_timing's output shown as it comes: its exit code and the file it wrote (or null). */
export async function timePlan(planFile) {
  const child = spawn(
    "uv",
    ["run", "python", "-m", "studio_api.plan_timing", planFile],
    {
      cwd: ROOT,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, PYTHONUNBUFFERED: "1" }, // else Python holds its lines back until it ends
    },
  );
  // Keep Python's diagnostics live. A traceback line can span several chunks.
  child.stderr.pipe(process.stderr, { end: false });
  let missing;
  createInterface({ input: child.stderr }).on("line", (line) => {
    const name = line.match(
      /^ModuleNotFoundError: No module named '([^']+)'$/,
    )?.[1];
    if (name && VOICE_IMPORTS.split(", ").includes(name)) missing = name;
  });
  let stdout = "";
  child.stdout.setEncoding("utf8").on("data", (text) => {
    stdout += text;
    process.stdout.write(text);
  });
  const [status] = await once(child, "close");
  if (status && missing) {
    console.error(
      `Voice step: this checkout's .venv is missing ${missing}. Run npm run setup here and answer yes to the voice packages.`,
    );
  }
  return { status, timed: status === 0 ? timedPlanPath(stdout) : null };
}

/** Draws the plan's world art (pipeline/plan_art.py), its progress shown as it comes: the plan it wrote, read
 * from its last line, or null. */
export async function drawArt(
  py,
  planFile,
  script = path.join("pipeline", "plan_art.py"),
) {
  const child = spawn(py, [script, planFile], {
    cwd: ROOT,
    stdio: ["ignore", "pipe", "inherit"],
    env: { ...process.env, PYTHONUNBUFFERED: "1" },
  });
  let stdout = "";
  child.stdout.setEncoding("utf8").on("data", (text) => {
    stdout += text;
    process.stdout.write(text);
  });
  const [status] = await once(child, "close");
  const last = stdout.trim().split("\n").pop()?.trim();
  const out = last && path.resolve(ROOT, last);
  return status === 0 && out && fs.existsSync(out) ? out : null;
}

/** renders/<slug>-<time>.mp4 (never overwritten; -270p for a quarter-size --quick check), its props file
 * and the Remotion CLI arguments. */
export function planRender(
  dir,
  slug,
  plan,
  now = new Date(),
  { quick = false } = {},
) {
  const name = `${slug}-${now.toISOString().replace(/[:.]/g, "-")}${quick ? "-270p" : ""}`;
  const out = path.join(dir, "renders", `${name}.mp4`);
  const props = path.join(dir, "renders", `${name}.props.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(props, JSON.stringify({ plan }));
  const cli = path.join(ROOT, "node_modules/@remotion/cli/remotion-cli.js");
  return {
    out,
    props,
    args: [
      cli,
      "render",
      "PlanFilm",
      out,
      `--props=${props}`,
      ...(quick ? ["--scale=0.25"] : []),
    ],
  };
}

/** QA for a plan build: measure.py on the video, then check.py on its numbers. No storyboard, so no --script/--stems. */
export const planQaSteps = (video, qaDir) => [
  [path.join("scripts", "qa", "measure.py"), video, qaDir],
  [
    path.join("scripts", "qa", "check.py"),
    path.join(qaDir, "metrics.json"),
    "--json",
    path.join(qaDir, "checks.json"),
    "--report",
    path.join(qaDir, "report.md"),
  ],
];

/** Whether a plan has world art left to draw (pipeline/plan_art.py): a backdrop or image-piece prompt without its picture. */
export const wantsArt = (plan) =>
  (plan.shots ?? []).some((s) =>
    (s.layers ?? []).some((l) => {
      const p = l.block === "world.cutaway" ? (l.params ?? {}) : null;
      if (!p) return false;
      const pieces = [...(p.add ?? []), ...(p.pieces ?? [])];
      return (
        (Boolean(p.backdropPrompt?.trim?.()) && !p.backdrop) ||
        pieces.some((q) => q.kind === "image" && q.prompt?.trim?.() && !q.src)
      );
    }),
  );
