/**
 * A project's own copy of the resolved script it was built from (qa/video.resolved.json).
 * The voice takes and music it points at live in the shared public/build/, which the next build of any
 * project replaces, so QA may only re-run while the shared resolved script is still this project's.
 */
import fs from "node:fs";
import path from "node:path";
import { ROOT } from "./project.mjs";

export const SHARED_RESOLVED = path.join(
  ROOT,
  "public",
  "build",
  "video.resolved.json",
);

export const builtCopy = (dir) => path.join(dir, "qa", "video.resolved.json");

/** Why QA can't measure this project now, or "" when it can. */
export function staleBuild(dir, shared = SHARED_RESOLVED) {
  const own = builtCopy(dir);
  if (!fs.existsSync(own))
    return "this project has no build to measure yet (a build made before v0.3 needs one rebuild)";
  if (
    !fs.existsSync(shared) ||
    fs.readFileSync(own, "utf8") !== fs.readFileSync(shared, "utf8")
  )
    return "another video was built since this one, so its voice and music files are gone";
  return "";
}
