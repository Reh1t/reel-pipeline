/**
 * Building a plan project (plan.json, no storyboard.json): the approved plan is voiced and timed by
 * studio_api.plan_timing, then rendered by the PlanFilm composition. `studio build` runs it.
 */
import fs from "node:fs";
import path from "node:path";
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
