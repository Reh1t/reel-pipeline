import { noise2D } from "@remotion/noise";
import React from "react";
import {
  Easing,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { useSceneDurationInFrames } from "../../sceneContext";
import type {
  CameraMotion,
  PacingPreset,
  SceneTransitionType,
} from "../../types";

type TransitionTransform = {
  scale: number;
  x: number;
  y: number;
};

function computeTransitionTransform(
  frame: number,
  fps: number,
  enterTransition: SceneTransitionType,
  isFast: boolean,
): TransitionTransform {
  const f = Math.max(0, frame);
  const enterSpring = spring({
    frame: f,
    fps,
    config: isFast
      ? { damping: 14, stiffness: 270, mass: 0.62 }
      : { damping: 14, stiffness: 210, mass: 0.7 },
  });

  if (enterTransition === "pop") {
    return {
      scale: (isFast ? 0.91 : 0.93) + enterSpring * (isFast ? 0.09 : 0.07),
      x: 0,
      y: 0,
    };
  }
  if (enterTransition === "whip-up") {
    return { scale: 1, x: 0, y: (1 - enterSpring) * (isFast ? 110 : 94) };
  }
  if (enterTransition === "whip-left") {
    return { scale: 1, x: (1 - enterSpring) * (isFast ? 160 : 136), y: 0 };
  }
  if (enterTransition === "zoom") {
    return {
      scale: (isFast ? 1.22 : 1.18) - enterSpring * (isFast ? 0.22 : 0.18),
      x: 0,
      y: 0,
    };
  }
  if (enterTransition === "white-flash") {
    return { scale: 1.05 - enterSpring * 0.05, x: 0, y: 0 };
  }
  if (enterTransition === "orb-zoom") {
    const orbProg = interpolate(f, [0, 14], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.16, 1, 0.3, 1),
    });
    return { scale: 1.16 - orbProg * 0.16, x: 0, y: 0 };
  }
  if (enterTransition === "macro-pull") {
    const pullProg = interpolate(f, [0, 18], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.22, 1, 0.36, 1),
    });
    return { scale: 2.35 - pullProg * 1.35, x: 0, y: 0 };
  }
  if (enterTransition === "blur-swipe") {
    const swipeProg = interpolate(f, [0, 10], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.16, 1, 0.3, 1),
    });
    return { scale: 1.03 - swipeProg * 0.03, x: 0, y: (1 - swipeProg) * -260 };
  }
  return { scale: 1, x: 0, y: 0 };
}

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

  const curr = computeTransitionTransform(frame, fps, enterTransition, isFast);
  const prev = computeTransitionTransform(
    Math.max(0, frame - 1),
    fps,
    enterTransition,
    isFast,
  );

  // True 1D directional shutter blur driven by per-frame velocity (zero blur once settled)
  const vx =
    frame > 0
      ? Math.abs(curr.x - prev.x)
      : enterTransition === "whip-left"
        ? 28
        : 0;
  const vy =
    frame > 0
      ? Math.abs(curr.y - prev.y)
      : enterTransition === "blur-swipe"
        ? 44
        : enterTransition === "whip-up"
          ? 24
          : 0;
  const vs =
    frame > 0
      ? Math.abs(curr.scale - prev.scale) * 280
      : enterTransition === "macro-pull" || enterTransition === "zoom"
        ? 22
        : enterTransition === "white-flash"
          ? 12
          : 0;

  const blurX = Math.min(18, vx * 0.28 + vs * 0.32);
  const blurY = Math.min(20, vy * 0.32 + vs * 0.32);
  const useDirectionalBlur = blurX > 0.45 || blurY > 0.45;
  const filterId = `cam-shutter-${sceneSeed}-${enterTransition}`;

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

  const finalScale = curr.scale * exitScale * camScale;
  const finalX = curr.x + camX;
  const finalY = curr.y + camY;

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
        filter: useDirectionalBlur ? `url(#${filterId})` : undefined,
      }}
    >
      {useDirectionalBlur ? (
        <svg
          width="0"
          height="0"
          style={{ position: "absolute", pointerEvents: "none" }}
        >
          <defs>
            <filter id={filterId} x="-15%" y="-15%" width="130%" height="130%">
              <feGaussianBlur
                stdDeviation={`${blurX.toFixed(2)} ${blurY.toFixed(2)}`}
              />
            </filter>
          </defs>
        </svg>
      ) : null}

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
