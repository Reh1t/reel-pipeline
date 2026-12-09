import { Audio } from "@remotion/media";
import React from "react";
import {
  interpolate,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { INTER_FONT, MONO_FONT } from "../fonts";
import { hexToRgba, type ResolvedPalette, STAGE_HEIGHT } from "../theme";
import type { AudioCardSceneData } from "../types";

export const AudioCardScene: React.FC<{
  readonly scene: AudioCardSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, palette, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps;

  const s = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 170 },
  });

  const progress = interpolate(
    frame,
    [4, Math.max(20, durationInFrames - 6)],
    [0.06, 0.94],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    },
  );

  const barCount = 16;
  const barValues = Array.from({ length: barCount }).map((_, idx) => {
    const waveA = Math.sin(t * 7.5 + idx * 0.72);
    const waveB = Math.cos(t * 11.2 - idx * 0.45);
    const amp = 0.28 + 0.72 * (0.5 + 0.25 * waveA + 0.25 * waveB);
    return Math.round(14 + amp * 54);
  });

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
        <Sequence from={6} durationInFrames={8} layout="none">
          <Audio src={staticFile("library/sfx/pop.wav")} volume={0.18} />
        </Sequence>
      ) : null}

      <div
        style={{
          position: "relative",
          width: "92%",
          maxHeight: STAGE_HEIGHT - 36,
          height: Math.round(STAGE_HEIGHT * 0.62),
          borderRadius: 34,
          background:
            "linear-gradient(135deg, #1E1B4B 0%, #312E81 48%, #701A75 100%)",
          border: "1.5px solid rgba(255,255,255,0.22)",
          boxShadow: "0 28px 72px rgba(0,0,0,0.48)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: 36,
          boxSizing: "border-box",
          overflow: "hidden",
        }}
      >
        {/* Warm vibrant background orbs */}
        <div
          style={{
            position: "absolute",
            left: 30 + Math.sin(t * 1.9) * 30,
            top: 20,
            width: 320,
            height: 320,
            borderRadius: "50%",
            backgroundColor: palette.accent,
            opacity: 0.46,
            filter: "blur(64px)",
          }}
        />
        <div
          style={{
            position: "absolute",
            right: 20,
            bottom: 10 + Math.cos(t * 1.6) * 26,
            width: 300,
            height: 300,
            borderRadius: "50%",
            backgroundColor: "#38BDF8",
            opacity: 0.42,
            filter: "blur(68px)",
          }}
        />

        {/* Frosted glass player card */}
        <div
          style={{
            position: "relative",
            zIndex: 2,
            width: "90%",
            borderRadius: 28,
            padding: "30px 32px",
            background:
              "linear-gradient(145deg, rgba(255,255,255,0.22), rgba(255,255,255,0.08))",
            border: "1.5px solid rgba(255,255,255,0.36)",
            boxShadow:
              "0 24px 60px rgba(0,0,0,0.36), inset 0 1.5px 3px rgba(255,255,255,0.5)",
            backdropFilter: "blur(24px)",
            display: "flex",
            flexDirection: "column",
            gap: 24,
            scale: `${0.92 + s * 0.08}`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 22 }}>
            {/* Cover tile */}
            <div
              style={{
                width: 112,
                height: 112,
                borderRadius: 22,
                background: `linear-gradient(135deg, ${palette.accent} 0%, #EC4899 100%)`,
                boxShadow: `0 12px 28px ${hexToRgba(palette.accent, 0.4)}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: "50%",
                  border: "4px solid rgba(255,255,255,0.9)",
                }}
              />
            </div>

            <div style={{ minWidth: 0, flex: 1 }}>
              {scene.badge ? (
                <div
                  style={{
                    fontFamily: MONO_FONT,
                    fontSize: 15,
                    fontWeight: 700,
                    letterSpacing: "0.08em",
                    textTransform: "uppercase",
                    color: "#FDE047",
                    marginBottom: 6,
                  }}
                >
                  {scene.badge}
                </div>
              ) : null}
              <div
                style={{
                  fontSize: 36,
                  fontWeight: 800,
                  lineHeight: 1.12,
                  color: "#FFFFFF",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {scene.title}
              </div>
              {scene.subtitle ? (
                <div
                  style={{
                    marginTop: 6,
                    fontSize: 22,
                    fontWeight: 500,
                    color: "rgba(255,255,255,0.78)",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {scene.subtitle}
                </div>
              ) : null}
            </div>
          </div>

          {/* Equalizer Bars + Scrub Track + Play/Pause Button */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 20,
            }}
          >
            <div
              style={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                gap: 14,
              }}
            >
              <div
                style={{
                  height: 68,
                  display: "flex",
                  alignItems: "flex-end",
                  gap: 6,
                }}
              >
                {barValues.map((h, idx) => (
                  <div
                    key={idx}
                    style={{
                      flex: 1,
                      height: h,
                      borderRadius: 999,
                      backgroundColor:
                        idx / barCount <= progress
                          ? "#FFFFFF"
                          : "rgba(255,255,255,0.38)",
                    }}
                  />
                ))}
              </div>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                }}
              >
                <div
                  style={{
                    flex: 1,
                    height: 6,
                    borderRadius: 999,
                    backgroundColor: "rgba(255,255,255,0.24)",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      width: `${Math.round(progress * 100)}%`,
                      height: "100%",
                      backgroundColor: "#FFFFFF",
                      borderRadius: 999,
                    }}
                  />
                </div>
                {scene.durationLabel ? (
                  <span
                    style={{
                      fontFamily: MONO_FONT,
                      fontSize: 16,
                      fontWeight: 600,
                      color: "rgba(255,255,255,0.8)",
                    }}
                  >
                    {scene.durationLabel}
                  </span>
                ) : null}
              </div>
            </div>

            {/* Pause pill button */}
            <div
              style={{
                width: 72,
                height: 72,
                borderRadius: "50%",
                backgroundColor: "#FFFFFF",
                color: "#0F172A",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                boxShadow: "0 12px 28px rgba(0,0,0,0.32)",
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  width: 6,
                  height: 22,
                  borderRadius: 3,
                  backgroundColor: "#0F172A",
                }}
              />
              <div
                style={{
                  width: 6,
                  height: 22,
                  borderRadius: 3,
                  backgroundColor: "#0F172A",
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
