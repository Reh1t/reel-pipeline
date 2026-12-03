import { noise2D } from "@remotion/noise";
import React from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { useSceneDurationInFrames } from "../sceneContext";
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
  const { fps } = useVideoConfig();
  const durationInFrames = useSceneDurationInFrames();
  const isFast = pacing === "fast";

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
  } else if (enterTransition === "white-flash") {
    enterScale = 1.04 - enterSpring * 0.04;
    enterBlur = interpolate(frame, [0, 5], [7, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  } else if (enterTransition === "orb-zoom") {
    // Incoming spatial shot rides smoothly inside the orb zoom portal from 1.14 -> 1.0
    const orbProg = interpolate(frame, [0, 14], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.16, 1, 0.3, 1),
    });
    enterScale = 1.14 - orbProg * 0.14;
  } else if (enterTransition === "macro-pull") {
    // Tight macro pullback zoom (e.g., giant script copy settling inside Apple Notes frame)
    const pullProg = interpolate(frame, [0, 18], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.22, 1, 0.36, 1),
    });
    enterScale = 2.35 - pullProg * 1.35;
    enterBlur = interpolate(frame, [0, 7], [4, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  } else if (enterTransition === "blur-swipe") {
    const swipeProg = interpolate(frame, [0, 10], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.16, 1, 0.3, 1),
    });
    enterTranslateY = (1 - swipeProg) * -220;
    enterBlur = interpolate(frame, [0, 8], [14, 0], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
  }

  // Gentle exit nudge only on boxed social pops; world transitions ("none", "white-flash", "orb-zoom", etc.) cut cleanly
  const hasExitNudge =
    enterTransition === "pop" ||
    enterTransition === "whip-up" ||
    enterTransition === "whip-left" ||
    enterTransition === "zoom";
  const exitFrames = isFast ? 3 : 4;
  const exitProgress =
    hasExitNudge && durationInFrames > 14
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
  const exitScale = hasExitNudge ? 1 - exitProgress * 0.035 : 1;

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

  const flashAlpha =
    enterTransition === "white-flash"
      ? interpolate(frame, [0, 7], [0.92, 0], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: Easing.out(Easing.quad),
        })
      : 0;

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        scale: `${finalScale}`,
        translate: `${finalX}px ${finalY}px`,
        rotate: `${camRotate}deg`,
        filter: enterBlur > 0.2 ? `blur(${enterBlur.toFixed(1)}px)` : undefined,
      }}
    >
      {children}
      {flashAlpha > 0.01 ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(circle at 50% 45%, rgba(255,255,255,0.98) 0%, rgba(240,248,255,0.94) 100%)",
            opacity: flashAlpha,
            pointerEvents: "none",
            zIndex: 99,
          }}
        />
      ) : null}
    </div>
  );
};
