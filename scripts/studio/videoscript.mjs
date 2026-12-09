/**
 * Step 5 — turn the APPROVED storyboard into the video script (video.json + video.meta.json).
 *
 * The approved storyboard is the contract, and it already contains the on-screen content of every
 * scene (compose.mjs made it, the user saw and approved it). So this step is deterministic:
 *   - only runs when approval.json matches the current storyboard;
 *   - refuses while any scene is a gap, or lacks current on-screen content;
 *   - copies each voice line word for word and the screens as approved; no model is called;
 *   - re-runs the schema and fact checks (the same ones that locked "Approve").
 * `--check` re-checks a hand-edited video.json instead.
 */
import path from "node:path";
import { storyboardHash } from "./storyboard.mjs";
import {
  assemble,
  brandNameOf,
  checkRenderable,
  factProblems,
  sceneExamples,
  validate,
} from "./compose.mjs";
import {
  loadProject,
  loadSources,
  projectDir,
  readJSON,
  writeJSON,
} from "./project.mjs";

// Re-exported for callers and tests that used to import these from here.
export {
  factProblems,
  onScreenText,
  renameAssets,
  sceneExamples,
  unbuildable,
} from "./compose.mjs";

/** checkOnly: re-check a hand-edited video.json and refresh video.meta.json. */
export async function makeVideoScript(
  slug,
  { checkOnly = false, log = (m) => process.stderr.write(`${m}\n`) } = {},
) {
  const project = loadProject(slug);
  const dir = projectDir(slug);
  const sb = readJSON(path.join(dir, "storyboard.json"));
  const approval = readJSON(path.join(dir, "approval.json"));
  if (!sb || !approval)
    throw Object.assign(new Error("The storyboard isn't approved yet."), {
      code: 3,
    });
  const hash = storyboardHash(sb);
  if (approval.hash !== hash)
    throw Object.assign(
      new Error(
        "The storyboard changed after it was approved; approve it again.",
      ),
      { code: 3 },
    );

  const examples = sceneExamples();
  const sources = loadSources(slug);
  const file = path.join(dir, "video.json");
  let problems;
  let script;
  if (checkOnly) {
    script = readJSON(file);
    if (!script)
      throw Object.assign(new Error("No video.json to check yet."), {
        code: 4,
      });
    const v = validate(file);
    const research = Object.values(sources).join("\n");
    problems = [
      ...v.errors,
      ...script.scenes.flatMap((s, i) =>
        factProblems(s, examples[s.type] || {}, research).map(
          (p) => `scenes[${i}] (${s.type}): ${p}`,
        ),
      ),
    ];
  } else {
    const r = checkRenderable(slug, sb, { sources, examples });
    if (!r.ready) {
      throw Object.assign(
        new Error(
          `The approved storyboard isn't renderable:\n${r.blockers.map((b) => `  - ${b}`).join("\n")}\nOpen the review page, fix or recompose these scenes, and approve again.`,
        ),
        { code: 5 },
      );
    }
    ({ script } = assemble(project, sb, brandNameOf(slug, dir), examples));
    writeJSON(file, script);
    problems = validate(file).errors;
  }

  // The voice must be exactly what was approved.
  sb.scenes.forEach((s, i) => {
    if (script.scenes[i]?.say !== s.say)
      throw Object.assign(
        new Error(`scene ${s.id}: voice line differs from the approved one`),
        { code: 3 },
      );
  });

  const meta = {
    storyboardHash: hash,
    approvedAt: approval.approvedAt,
    madeAt: new Date().toISOString(),
    writer: checkOnly
      ? readJSON(path.join(dir, "video.meta.json"))?.writer || "edited by hand"
      : "approved storyboard (no model)",
    checkedAt: new Date().toISOString(),
    valid: problems.length === 0,
    problems,
    scenes: sb.scenes.map((s) => ({ id: s.id, type: s.scene, say: s.say })),
  };
  writeJSON(path.join(dir, "video.meta.json"), meta);
  log(
    `[script] video.json: ${script.scenes.length} scenes · ${problems.length ? `${problems.length} problem(s):\n${problems.map((p) => `  - ${p}`).join("\n")}` : "valid, on-screen facts check out"}`,
  );
  return { script, meta };
}
