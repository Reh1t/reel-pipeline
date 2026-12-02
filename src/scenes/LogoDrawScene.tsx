import { Audio } from "@remotion/media";
import { evolvePath } from "@remotion/paths";
import React from "react";
import {
  Easing,
  interpolate,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { INTER_FONT, MONO_FONT } from "../fonts";
import {
  CONTENT_WIDTH,
  hexToRgba,
  type ResolvedPalette,
  STAGE_HEIGHT,
} from "../theme";
import type { LogoDrawSceneData } from "../types";

// Clean architectural geometric "R" path inside 200x200 viewBox
const DEFAULT_MONOGRAM_PATH =
  "M 52 166 L 52 34 L 116 34 C 142 34 156 50 156 72 C 156 92 142 106 118 108 L 52 108 M 106 108 L 154 166";

export const LogoDrawScene: React.FC<{
  readonly scene: LogoDrawSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, palette, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const drawEnd = Math.max(20, Math.round(durationInFrames * 0.56));
  const drawProgress = interpolate(frame, [2, drawEnd], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });

  const fillOpacity = interpolate(frame, [drawEnd - 4, drawEnd + 10], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const titleSpring = spring({
    frame: Math.max(0, frame - drawEnd + 4),
    fps,
    config: { damping: 14, stiffness: 180 },
  });

  const svgPath = scene.svgPath?.trim() || DEFAULT_MONOGRAM_PATH;
  const evolved = evolvePath(drawProgress, svgPath);

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: INTER_FONT,
        overflow: "hidden",
      }}
    >
      {sfxEnabled ? (
        <Sequence from={drawEnd} durationInFrames={14} layout="none">
          <Audio src={staticFile("sfx/chime.wav")} volume={0.18} />
        </Sequence>
      ) : null}

      <div
        style={{
          width: "92%",
          height: Math.round(STAGE_HEIGHT * 0.72),
          borderRadius: 30,
          backgroundColor: palette.isLight ? palette.card : "#FFFFFF",
          border: `1.5px solid ${hexToRgba(palette.accent, 0.3)}`,
          boxShadow: "0 26px 70px rgba(0,0,0,0.36)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 22,
          padding: "40px 36px",
          boxSizing: "border-box",
          overflow: "hidden",
        }}
      >
        {/* Vector trace -> gradient fill */}
        <div
          style={{
            position: "relative",
            width: 220,
            height: 220,
            borderRadius: 48,
            background: `linear-gradient(135deg, rgba(248,250,252,1) 0%, ${hexToRgba(palette.accent, 0.14)} 100%)`,
            border: `2px solid ${hexToRgba(palette.accent, 0.25)}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <svg width={180} height={180} viewBox="0 0 200 200">
            <defs>
              <linearGradient id="logoGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor={palette.accent} />
                <stop offset="100%" stopColor="#6366F1" />
              </linearGradient>
            </defs>

            {scene.monogram && !scene.svgPath ? (
              <>
                <rect
                  x={24}
                  y={24}
                  width={152}
                  height={152}
                  rx={36}
                  fill="url(#logoGrad)"
                  opacity={fillOpacity}
                />
                {fillOpacity > 0.1 ? (
                  <text
                    x="100"
                    y="124"
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontFamily={INTER_FONT}
                    fontWeight="900"
                    fontSize="88"
                    opacity={fillOpacity}
                  >
                    {scene.monogram.slice(0, 2).toUpperCase()}
                  </text>
                ) : null}
              </>
            ) : null}

            {(!scene.monogram || scene.svgPath) && (
              <path
                d={svgPath}
                fill="none"
                stroke="url(#logoGrad)"
                strokeWidth={18}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={evolved.strokeDasharray}
                strokeDashoffset={evolved.strokeDashoffset}
              />
            )}

            {scene.monogram && !scene.svgPath && fillOpacity < 0.95 ? (
              <path
                d={svgPath}
                fill="none"
                stroke="url(#logoGrad)"
                strokeWidth={14}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={1 - fillOpacity * 0.9}
                strokeDasharray={evolved.strokeDasharray}
                strokeDashoffset={evolved.strokeDashoffset}
              />
            ) : null}
          </svg>
        </div>

        <div
          style={{
            opacity: fillOpacity,
            scale: `${0.92 + titleSpring * 0.08}`,
            fontSize: 52,
            fontWeight: 900,
            letterSpacing: "-0.025em",
            color: "#0F172A",
            textAlign: "center",
            maxWidth: CONTENT_WIDTH - 100,
          }}
        >
          {scene.title}
        </div>

        {scene.subtitle ? (
          <div
            style={{
              opacity: fillOpacity,
              fontFamily: MONO_FONT,
              fontSize: 22,
              fontWeight: 600,
              color: palette.accent,
              textAlign: "center",
            }}
          >
            {scene.subtitle}
          </div>
        ) : null}
      </div>
    </div>
  );
};
