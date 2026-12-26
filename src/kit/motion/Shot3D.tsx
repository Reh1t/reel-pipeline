import React from "react";
import { Img, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { shotFrame } from "./overlayMath";

/**
 * Plays a ray-traced shot rendered by scripts/motion/blender.mjs, full frame, then holds its last frame.
 * Put it in a <Sequence> to start it later. A shot rendered with --alpha layers over whatever is behind it.
 */
export const Shot3D: React.FC<{
  /** Folder under public/ with 0000.png, 0001.png, … */
  readonly src: string;
  /** The range given to --frames; a shot that does not start at 0 needs `first`. */
  readonly first?: number;
  readonly last: number;
  /** The --fps it was rendered at. */
  readonly fps?: number;
  readonly style?: React.CSSProperties;
}> = ({ src, first = 0, last, fps: shotFps = 30, style }) => {
  const { fps } = useVideoConfig();
  if (last < first)
    throw new Error(`Shot3D ${src}: last (${last}) is before first (${first})`);
  const n = shotFrame({ frame: useCurrentFrame(), fps, first, last, shotFps });
  return (
    <Img
      src={staticFile(`${src}/${String(n).padStart(4, "0")}.png`)}
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        objectFit: "cover",
        ...style,
      }}
    />
  );
};
