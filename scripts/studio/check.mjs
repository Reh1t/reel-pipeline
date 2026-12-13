/**
 * The storyboard checks, for callers in other languages (studio_api): one rule, one place.
 *   node scripts/studio/check.mjs <slug> [--renderable] < storyboard.json
 * Prints {errors, warnings, gaps, unsourced: [{scene, text}], blockers} as JSON.
 */
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { checkRenderable } from "./compose.mjs";
import { loadReference, loadSources } from "./project.mjs";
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
  return { errors, warnings, gaps, unsourced, blockers };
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
