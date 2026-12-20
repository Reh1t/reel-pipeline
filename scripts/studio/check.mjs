/**
 * The storyboard checks, for callers in other languages (studio_api): one rule, one place.
 *   node scripts/studio/check.mjs <slug> [--renderable] < storyboard.json
 * Prints {errors, warnings, gaps, unsourced: [{scene, text}], blockers, est_sec, words: [{scene, n}]} as JSON.
 */
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { checkRenderable } from "./compose.mjs";
import { narrationSec, words } from "./copy.mjs";
import { projectFormat } from "./formats.mjs";
import {
  loadReference,
  loadSources,
  projectDir,
  readJSON,
} from "./project.mjs";
import path from "node:path";
import {
  checkStoryboard,
  researchText,
  unsourcedNumbers,
} from "./storyboard.mjs";

export function checkAll(slug, sb, { renderable = false } = {}) {
  const sources = loadSources(slug);
  const { errors, warnings, gaps } = checkStoryboard(
    sb,
    sources,
    loadReference(slug),
    projectFormat(readJSON(path.join(projectDir(slug), "project.json"))),
  );
  // Spoken numbers the research doesn't contain (the same test checkStoryboard warns about).
  const research = researchText(sources);
  const unsourced = (sb.scenes || []).flatMap((s) =>
    unsourcedNumbers(s.say, research).map((n) => ({
      scene: s.id,
      text: n.text,
    })),
  );
  const blockers = renderable
    ? checkRenderable(slug, sb, { sources }).blockers
    : [];
  // Facts the policy rules (studio_api/policy.py) judge, counted the way the copy budget counts them.
  const est_sec = narrationSec(sb);
  const counts = (sb.scenes || []).map((s) => ({
    scene: s.id,
    n: words(s.say),
  }));
  return {
    errors,
    warnings,
    gaps,
    unsourced,
    blockers,
    est_sec,
    words: counts,
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const slug = process.argv[2];
  const sb = JSON.parse(fs.readFileSync(0, "utf8"));
  process.stdout.write(
    JSON.stringify(
      checkAll(slug, sb, { renderable: process.argv.includes("--renderable") }),
    ),
  );
}
