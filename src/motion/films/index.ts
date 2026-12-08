import type React from "react";

/**
 * Directed films (one folder per film: src/motion/films/<slug>/Film.tsx + plan.ts).
 * Add an entry here to register a film as its own composition; the Reel composition is untouched.
 *   npx remotion render <id> out/<slug>.mp4
 */
export type FilmEntry = {
  id: string; // composition id, letters/numbers/dashes
  component: React.FC;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
};

export const FILMS: FilmEntry[] = [];
