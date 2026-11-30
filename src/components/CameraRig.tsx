import { noise2D } from "@remotion/noise";
import React from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { CameraMotion, SceneTransitionType } from "../types";

export const CameraRig: React.FC<{
  readonly children: React.ReactNode;
  readonly camera?: CameraMotion;
  readonly enterTransition?: SceneTransitionType;
  readonly sceneSeed?: number;
}> = ({ children, camera = "push", enterTransition = "pop", sceneSeed = 1 }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Snappy entrance transition (6-10 frames)
  const enterSpring = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 210, mass: 0.7 },
  });

  let enterScale = 1;
  let enterTranslateX = 0;
  let enterTranslateY = 0;
  let enterBlur = 0;

  if (enterTransition === "pop") {
    enterScale = 0.93 + enterSpring * 0.07;
  } else if (enterTransition === "whip-up") {
    enterTranslateY = (1 - enterSpring) * 84;
    enterBlur = interpolate(frame, [0, 5], [5, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  } else if (enterTransition === "whip-left") {
    enterTranslateX = (1 - enterSpring) * 120;
    enterBlur = interpolate(frame, [0, 5], [5, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  } else if (enterTransition === "zoom") {
    enterScale = 1.16 - enterSpring * 0.16;
    enterBlur = interpolate(frame, [0, 6], [6, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  }

  // Quick 4-frame exit nudge for snappy cuts without overlapping audio
  const exitFrames = 4;
  const exitProgress =
    durationInFrames > 16
      ? interpolate(
          frame,
          [durationInFrames - exitFrames, durationInFrames],
          [0, 1],
          {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: Easing.bezier(0.55, 0, 1, 0.45),
          },
        )
      : 0;
  const exitScale = enterTransition !== "none" ? 1 - exitProgress * 0.03 : 1;

  // Continuous camera rig motion across the scene
  let camScale = 1;
  let camX = 0;
  let camY = 0;
  let camRotate = 0;

  if (camera === "push") {
    camScale = interpolate(frame, [0, durationInFrames], [1.0, 1.045], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  } else if (camera === "pull") {
    camScale = interpolate(frame, [0, durationInFrames], [1.055, 1.0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  } else if (camera === "float") {
    const t = frame / fps;
    camX = noise2D(`cam-x-${sceneSeed}`, t * 0.4, 0) * 10;
    camY = noise2D(`cam-y-${sceneSeed}`, 0, t * 0.4) * 10;
    camRotate = noise2D(`cam-r-${sceneSeed}`, t * 0.25, t * 0.25) * 0.6;
    camScale = 1.02;
  } else if (camera === "punch") {
    const punchSpring = spring({
      frame,
      fps,
      config: { damping: 10, stiffness: 240, mass: 0.65 },
    });
    camScale = 0.96 + punchSpring * 0.05;
  }

  const finalScale = enterScale * exitScale * camScale;
  const finalX = enterTranslateX + camX;
  const finalY = enterTranslateY + camY;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        scale: `${finalScale}`,
        translate: `${finalX}px ${finalY}px`,
        rotate: `${camRotate}deg`,
        filter: enterBlur > 0.2 ? `blur(${enterBlur.toFixed(1)}px)` : undefined,
      }}
    >
      {children}
    </div>
  );
};
