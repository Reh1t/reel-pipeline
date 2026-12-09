import type React from "react";

/**
 * Directed films (one folder per film: src/motion/films/<slug>/Film.tsx + plan.ts).
 * Each film's Film.tsx exports `FILM: FilmEntry`; every folder here is found automatically, so a
 * client's film can stay out of git (list its folder in .git/info/exclude) and a fresh clone still builds.
 * The Reel composition is untouched.
 *   npx remotion render <id> out/<slug>.mp4 --gl=angle
 */
export type FilmEntry = {
  id: string; // composition id, letters/numbers/dashes
  component: React.FC;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
};

type FilmModule = { FILM?: FilmEntry };
type Context = { keys(): string[]; (key: string): FilmModule };
// webpack (Remotion's bundler) resolves require.context at build time; folders starting with "_" are templates.
const ctx = (
  require as unknown as {
    context(dir: string, deep: boolean, re: RegExp): Context;
  }
).context("./", true, /^\.\/[a-z0-9][a-z0-9-]*\/Film\.tsx$/);

const seen = new Set<string>();
export const FILMS: FilmEntry[] = ctx
  .keys()
  .map((k) => ctx(k).FILM)
  .filter((f): f is FilmEntry => {
    if (!f || seen.has(f.id)) return false;
    seen.add(f.id);
    return true;
  });
