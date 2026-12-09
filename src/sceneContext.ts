import React, { useContext } from "react";
import { useVideoConfig } from "remotion";

export const SceneDurationContext = React.createContext<number | null>(null);

/**
 * Return the active scene's `<Sequence>` duration in frames cleanly, falling back
 * to the composition's `durationInFrames` if rendered standalone.
 */
export function useSceneDurationInFrames(): number {
  const { durationInFrames } = useVideoConfig();
  const sceneDuration = useContext(SceneDurationContext);
  return sceneDuration !== null && sceneDuration > 0
    ? sceneDuration
    : durationInFrames;
}
