import { Audio } from "@remotion/media";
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
import type { CardShineSceneData } from "../types";

export const CardShineScene: React.FC<{
  readonly scene: CardShineSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, palette, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const enterSpring = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 170, mass: 0.75 },
  });
  const cardScale = 0.88 + enterSpring * 0.12;
  const rotY = interpolate(frame, [0, durationInFrames], [-8, 7], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const rotX = interpolate(frame, [0, durationInFrames], [5, -3], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Sweeping specular light gleam across dark metallic bevel
  const shineX = interpolate(
    frame,
    [8, Math.max(24, durationInFrames - 8)],
    [-40, 140],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.22, 1, 0.36, 1),
    },
  );

  const cardWidth = CONTENT_WIDTH - 92;
  const cardHeight = Math.round(cardWidth * 0.62);

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 24,
        fontFamily: INTER_FONT,
        overflow: "hidden",
      }}
    >
      {sfxEnabled ? (
        <Sequence from={10} durationInFrames={10} layout="none">
          <Audio src={staticFile("library/sfx/whoosh.wav")} volume={0.14} />
        </Sequence>
      ) : null}

      <div
        style={{
          perspective: "1100px",
          width: cardWidth,
          height: cardHeight,
          maxHeight: STAGE_HEIGHT - 120,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            position: "relative",
            width: "100%",
            height: "100%",
            borderRadius: 32,
            transform: `scale(${cardScale.toFixed(3)}) rotateY(${rotY.toFixed(2)}deg) rotateX(${rotX.toFixed(2)}deg)`,
            background: `linear-gradient(145deg, #1E1B2E 0%, #0B0F1A 65%, ${hexToRgba(palette.accent, 0.24)} 100%)`,
            border: "1.5px solid rgba(255,255,255,0.22)",
            boxShadow: `0 34px 80px rgba(0, 0, 0, 0.55), 0 0 60px ${hexToRgba(palette.accent, 0.16)}, inset 0 1.5px 2px rgba(255,255,255,0.3)`,
            padding: "36px 40px",
            boxSizing: "border-box",
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            overflow: "hidden",
          }}
        >
          {/* Specular gleam stripe */}
          <div
            style={{
              position: "absolute",
              top: -80,
              bottom: -80,
              left: `${shineX}%`,
              width: 140,
              transform: "rotate(22deg)",
              background:
                "linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.24) 50%, transparent 100%)",
              pointerEvents: "none",
            }}
          />

          {/* Top Row: Gold Metallic Chip + Eyebrow */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              zIndex: 2,
            }}
          >
            <div
              style={{
                width: 62,
                height: 46,
                borderRadius: 10,
                background: "linear-gradient(135deg, #FDE68A 0%, #D97706 100%)",
                boxShadow: "inset 0 1px 2px rgba(255,255,255,0.7)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <div
                style={{
                  width: 34,
                  height: 22,
                  borderRadius: 4,
                  border: "1.5px solid rgba(120, 53, 15, 0.45)",
                }}
              />
            </div>

            <div
              style={{
                fontFamily: MONO_FONT,
                fontSize: 18,
                fontWeight: 700,
                letterSpacing: "0.14em",
                textTransform: "uppercase",
                color: "rgba(255,255,255,0.68)",
              }}
            >
              {scene.eyebrow ?? "CREATOR PASS"}
            </div>
          </div>

          {/* Center Value / Title */}
          <div style={{ zIndex: 2 }}>
            <div
              style={{
                fontSize: 96,
                lineHeight: 1.0,
                fontWeight: 900,
                letterSpacing: "-0.03em",
                color: "#FFFFFF",
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {scene.value}
              {scene.unit ? (
                <span
                  style={{
                    fontSize: 44,
                    color: palette.accent,
                    marginLeft: 10,
                  }}
                >
                  {scene.unit}
                </span>
              ) : null}
            </div>
            {scene.label ? (
              <div
                style={{
                  marginTop: 8,
                  fontSize: 28,
                  fontWeight: 600,
                  color: "rgba(226, 232, 240, 0.84)",
                }}
              >
                {scene.label}
              </div>
            ) : null}
          </div>

          {/* Bottom Row */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              zIndex: 2,
            }}
          >
            {scene.badge ? (
              <div
                style={{
                  padding: "6px 14px",
                  borderRadius: 999,
                  backgroundColor: hexToRgba(palette.accent, 0.22),
                  border: `1px solid ${hexToRgba(palette.accent, 0.55)}`,
                  color: palette.accent,
                  fontFamily: MONO_FONT,
                  fontSize: 16,
                  fontWeight: 700,
                }}
              >
                {scene.badge}
              </div>
            ) : (
              <div />
            )}
            <div
              style={{
                fontFamily: MONO_FONT,
                fontSize: 22,
                fontWeight: 700,
                color: "rgba(255,255,255,0.85)",
              }}
            >
              {scene.handle ?? "@acme_studio"}
            </div>
          </div>
        </div>
      </div>

      {scene.caption ? (
        <div
          style={{
            fontSize: 28,
            fontWeight: 600,
            color: palette.textSecondary,
            textAlign: "center",
          }}
        >
          {scene.caption}
        </div>
      ) : null}
    </div>
  );
};
