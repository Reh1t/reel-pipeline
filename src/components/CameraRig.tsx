import { noise2D } from "@remotion/noise";
import React from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { CameraMotion, PacingPreset, SceneTransitionType } from "../types";

export const CameraRig: React.FC<{
  readonly children: React.ReactNode;
  readonly camera?: CameraMotion;
  readonly enterTransition?: SceneTransitionType;
  readonly pacing?: PacingPreset;
  readonly sceneSeed?: number;
}> = ({
  children,
  camera = "push",
  enterTransition = "pop",
  pacing = "balanced",
  sceneSeed = 1,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const isFast = pacing === "fast";

  // Snappy entrance transition (fast mode tightens spring & blur recovery)
  const enterSpring = spring({
    frame,
    fps,
    config: isFast
      ? { damping: 14, stiffness: 270, mass: 0.62 }
      : { damping: 14, stiffness: 210, mass: 0.7 },
  });

  const blurFrames = isFast ? 4 : 5;
  let enterScale = 1;
  let enterTranslateX = 0;
  let enterTranslateY = 0;
  let enterBlur = 0;

  if (enterTransition === "pop") {
    enterScale = (isFast ? 0.91 : 0.93) + enterSpring * (isFast ? 0.09 : 0.07);
  } else if (enterTransition === "whip-up") {
    enterTranslateY = (1 - enterSpring) * (isFast ? 96 : 84);
    enterBlur = interpolate(frame, [0, blurFrames], [5, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  } else if (enterTransition === "whip-left") {
    enterTranslateX = (1 - enterSpring) * (isFast ? 140 : 120);
    enterBlur = interpolate(frame, [0, blurFrames], [5, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  } else if (enterTransition === "zoom") {
    enterScale = (isFast ? 1.2 : 1.16) - enterSpring * (isFast ? 0.2 : 0.16);
    enterBlur = interpolate(frame, [0, blurFrames + 1], [6, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  }

  // Quick exit nudge for snappy cuts without overlapping audio
  const exitFrames = isFast ? 3 : 4;
  const exitProgress =
    durationInFrames > 14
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
  const exitScale = enterTransition !== "none" ? 1 - exitProgress * 0.035 : 1;

  // Continuous camera rig motion across the scene
  const t = frame / fps;
  let camScale = 1;
  let camX = 0;
  let camY = 0;
  let camRotate = 0;

  if (camera === "push") {
    camScale = interpolate(frame, [0, durationInFrames], [1.0, 1.055], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  } else if (camera === "push-fast") {
    camScale = interpolate(frame, [0, durationInFrames], [1.0, 1.095], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.quad),
    });
    camX = noise2D(`cfx-${sceneSeed}`, t * 0.55, 0) * 3.5;
    camY = noise2D(`cfy-${sceneSeed}`, 0, t * 0.55) * 3.5;
  } else if (camera === "pull") {
    camScale = interpolate(frame, [0, durationInFrames], [1.065, 1.0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  } else if (camera === "float") {
    camX = noise2D(`cam-x-${sceneSeed}`, t * 0.4, 0) * 10;
    camY = noise2D(`cam-y-${sceneSeed}`, 0, t * 0.4) * 10;
    camRotate = noise2D(`cam-r-${sceneSeed}`, t * 0.25, t * 0.25) * 0.6;
    camScale = 1.025;
  } else if (camera === "punch") {
    const punchSpring = spring({
      frame,
      fps,
      config: { damping: 10, stiffness: 250, mass: 0.62 },
    });
    const ongoingCreep = interpolate(frame, [0, durationInFrames], [0, 0.045], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    camScale = 0.96 + punchSpring * 0.05 + ongoingCreep;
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
