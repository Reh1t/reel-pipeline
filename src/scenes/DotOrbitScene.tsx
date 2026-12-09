import React from "react";
import { Sfx } from "../kit/audio/mix";
import {
  Easing,
  interpolate,
  Sequence,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { DotGridCanvas } from "../kit/components/MacOSChrome";
import { DISPLAY_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import type { ResolvedPalette } from "../theme";
import type { DotOrbitSceneData } from "../types";

const GOOGLE_DOT_COLORS = ["#4285F4", "#EA4335", "#FBBC05", "#34A853"] as const;

/**
 * Generates initial `4x4` right-angle bracket coordinates (`┏ ┓ ┗ ┛`) inside a `1920x1080` stage,
 * then pairs every dot smoothly to an equidistant circular ring orbit.
 */
function buildBracketPositions(
  cx: number,
  cy: number,
): readonly { x: number; y: number }[] {
  const halfW = 365;
  const halfH = 195;
  const step = 42;
  // 4 corners x 4 dots per right-angle bracket = 16 dots
  return [
    // Top-left ┏
    { x: cx - halfW, y: cy - halfH },
    { x: cx - halfW + step, y: cy - halfH },
    { x: cx - halfW + step * 2, y: cy - halfH },
    { x: cx - halfW, y: cy - halfH + step },
    // Top-right ┓
    { x: cx + halfW, y: cy - halfH },
    { x: cx + halfW - step, y: cy - halfH },
    { x: cx + halfW - step * 2, y: cy - halfH },
    { x: cx + halfW, y: cy - halfH + step },
    // Bottom-right ┛
    { x: cx + halfW, y: cy + halfH },
    { x: cx + halfW - step, y: cy + halfH },
    { x: cx + halfW - step * 2, y: cy + halfH },
    { x: cx + halfW, y: cy + halfH - step },
    // Bottom-left ┗
    { x: cx - halfW, y: cy + halfH },
    { x: cx - halfW + step, y: cy + halfH },
    { x: cx - halfW + step * 2, y: cy + halfH },
    { x: cx - halfW, y: cy + halfH - step },
  ];
}

export const DotOrbitScene: React.FC<{
  readonly scene: DotOrbitSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const durationInFrames = useSceneDurationInFrames();

  const stageScale = Math.min(width / 1920, height / 1080);
  const cx = 960;
  const cy = 540;

  const morphStart = Math.round(durationInFrames * 0.24);
  const morphEnd = Math.round(durationInFrames * 0.56);
  const morph = interpolate(frame, [morphStart, morphEnd], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  // Continuous gentle orbital rotation after ring forms
  const spinAngle = interpolate(
    frame,
    [morphStart, durationInFrames - 1],
    [0, 0.95],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.quad),
    },
  );

  const brackets = buildBracketPositions(cx, cy);
  const totalDots = Math.min(16, Math.max(8, scene.dotCount ?? 16));
  const orbitRadius = 405;

  // Text switch: openingText ("Give it a goal") -> closingText ("and it gets done...")
  const openOpacity = interpolate(
    frame,
    [morphStart - 2, morphStart + 10],
    [1, 0],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    },
  );
  const closeReveal = interpolate(
    frame,
    [morphStart + 6, morphEnd + 16],
    [0, 1],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    },
  );
  const closingWords = (scene.closingText || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  return (
    <DotGridCanvas>
      {sfxEnabled ? (
        <>
          <Sequence
            from={Math.max(0, morphStart)}
            durationInFrames={12}
            layout="none"
          >
            <Sfx src={"library/sfx/ui-tick.wav"} volume={0.74} />
          </Sequence>
          <Sequence
            from={Math.max(0, Math.round((morphStart + morphEnd) * 0.5))}
            durationInFrames={12}
            layout="none"
          >
            <Sfx src={"library/sfx/ui-tick.wav"} volume={0.68} />
          </Sequence>
        </>
      ) : null}

      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: 1920,
          height: 1080,
          transform: `translate(-50%, -50%) scale(${stageScale})`,
          fontFamily: DISPLAY_FONT,
        }}
      >
        {/* 16 morphing Google-colored dots */}
        {Array.from({ length: totalDots }).map((_, i) => {
          const startPos = brackets[i % brackets.length];
          const theta = (i / totalDots) * Math.PI * 2 - Math.PI / 2 + spinAngle;
          const ringX = cx + Math.cos(theta) * orbitRadius;
          const ringY = cy + Math.sin(theta) * orbitRadius;

          const x = interpolate(morph, [0, 1], [startPos.x, ringX]);
          const y = interpolate(morph, [0, 1], [startPos.y, ringY]);
          const dotRadius = interpolate(morph, [0, 0.5, 1], [9, 10.5, 9]);
          const color = GOOGLE_DOT_COLORS[i % GOOGLE_DOT_COLORS.length];

          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: x,
                top: y,
                width: dotRadius * 2,
                height: dotRadius * 2,
                transform: "translate(-50%, -50%)",
                borderRadius: "50%",
                backgroundColor: color,
                boxShadow: `0 4px 12px ${color}44`,
              }}
            />
          );
        })}

        {/* Centered opening headline */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            transform: `translate(-50%, -50%) scale(${interpolate(openOpacity, [0, 1], [0.94, 1])})`,
            opacity: openOpacity,
            fontSize: 72,
            fontWeight: 500,
            letterSpacing: "-0.045em",
            color: "#0F172A",
            whiteSpace: "nowrap",
          }}
        >
          {scene.openingText}
        </div>

        {/* Centered closing headline morphing seamlessly inside orbit */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: 780,
            transform: "translate(-50%, -50%)",
            textAlign: "center",
            fontSize: 35.5,
            fontWeight: 500,
            letterSpacing: "-0.04em",
            lineHeight: 1.24,
            color: "#0F172A",
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            gap: "6px 9px",
          }}
        >
          {closingWords.map((word, wIdx) => {
            const threshold = wIdx / Math.max(1, closingWords.length);
            const wordOpacity = interpolate(
              closeReveal,
              [threshold * 0.72, threshold * 0.72 + 0.28],
              [0, 1],
              { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
            );
            return (
              <span
                key={`${word}-${wIdx}`}
                style={{
                  opacity: wordOpacity,
                  transform: `translateY(${(1 - wordOpacity) * 10}px)`,
                }}
              >
                {word}
              </span>
            );
          })}
        </div>
      </div>
    </DotGridCanvas>
  );
};
