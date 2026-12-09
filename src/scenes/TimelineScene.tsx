import { Audio } from "@remotion/media";
import React, { useMemo } from "react";
import {
  Easing,
  interpolate,
  Sequence,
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
import type { TimelineClipObject, TimelineSceneData } from "../types";
import { fitWrappedText } from "../kit/utils/fitTextBlock";

function normalizeClips(raw: TimelineSceneData["clips"]): TimelineClipObject[] {
  return raw.map((c) => (typeof c === "string" ? { label: c } : c));
}

export const TimelineScene: React.FC<{
  readonly scene: TimelineSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, palette, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const clips = useMemo(() => normalizeClips(scene.clips ?? []), [scene.clips]);
  const count = Math.max(1, clips.length);

  const speechFrames = useMemo(() => {
    if (scene.audioDuration && scene.audioDuration > 0) {
      return Math.max(
        24,
        Math.min(durationInFrames, Math.round(scene.audioDuration * fps)),
      );
    }
    return Math.max(24, durationInFrames - Math.round(0.3 * fps));
  }, [scene.audioDuration, durationInFrames, fps]);

  const playProgress = interpolate(frame, [4, speechFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const activeClipIndex = Math.min(count - 1, Math.floor(playProgress * count));
  const activeClip = clips[activeClipIndex] ?? { label: "Scene" };

  const previewHeadline = scene.preview?.trim() || activeClip.label;
  const previewFit = useMemo(
    () =>
      fitWrappedText({
        text: previewHeadline,
        fontFamily: INTER_FONT,
        fontWeight: "800",
        maxWidth: CONTENT_WIDTH - 120,
        maxHeight: 160,
        maxFontSize: 54,
        minFontSize: 24,
        lineHeightRatio: 1.18,
      }),
    [previewHeadline],
  );

  const cardOpacity = interpolate(frame, [0, 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const barHeights = useMemo(
    () =>
      Array.from({ length: 34 }).map((_, i) =>
        Math.round(14 + Math.abs(Math.sin(i * 1.37 + 0.5)) * 28),
      ),
    [],
  );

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
        opacity: cardOpacity,
        fontFamily: INTER_FONT,
        overflow: "hidden",
      }}
    >
      {sfxEnabled
        ? clips.map((_, idx) => {
            if (idx === 0) return null;
            const triggerFrame = Math.round(
              4 + (idx / count) * (speechFrames - 4),
            );
            return (
              <Sequence
                key={`tl-sfx-${idx}`}
                from={triggerFrame}
                durationInFrames={8}
                layout="none"
              >
                <Audio
                  src={staticFile("library/sfx/click.wav")}
                  volume={0.18}
                />
              </Sequence>
            );
          })
        : null}

      {/* Top preview monitor */}
      <div
        style={{
          width: "92%",
          height: Math.round(STAGE_HEIGHT * 0.44),
          borderRadius: 26,
          backgroundColor: palette.card,
          border: `1.5px solid ${palette.borderStrong}`,
          boxShadow: "0 20px 56px rgba(0,0,0,0.4)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            height: 48,
            padding: "0 20px",
            backgroundColor: palette.cardElevated,
            borderBottom: `1px solid ${palette.border}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 10,
                height: 10,
                borderRadius: "50%",
                backgroundColor: "#EF4444",
              }}
            />
            <span
              style={{
                fontFamily: MONO_FONT,
                fontSize: 16,
                fontWeight: 600,
                color: palette.textSecondary,
              }}
            >
              {scene.title ?? "TIMELINE MONITOR"}
            </span>
          </div>
          <span
            style={{
              fontFamily: MONO_FONT,
              fontSize: 16,
              fontWeight: 600,
              color: palette.accent,
            }}
          >
            00:{String(Math.floor(frame / fps)).padStart(2, "0")}:
            {String(frame % fps).padStart(2, "0")}
          </span>
        </div>

        <div
          style={{
            position: "relative",
            flex: 1,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: "20px 32px",
            gap: 12,
            background: `radial-gradient(circle at ${(25 + playProgress * 50).toFixed(0)}% 45%, ${hexToRgba(palette.accent, 0.22)} 0%, transparent 72%)`,
            overflow: "hidden",
          }}
        >
          {activeClip.badge ? (
            <span
              style={{
                padding: "6px 14px",
                borderRadius: 999,
                backgroundColor: hexToRgba(palette.accent, 0.16),
                color: palette.accent,
                fontSize: 16,
                fontWeight: 700,
                letterSpacing: "0.06em",
                textTransform: "uppercase",
              }}
            >
              {activeClip.badge}
            </span>
          ) : null}
          <div
            style={{
              fontSize: previewFit.fontSize,
              lineHeight: `${previewFit.lineHeight}px`,
              fontWeight: 800,
              color: palette.textPrimary,
              textAlign: "center",
              overflowWrap: "anywhere",
              scale: `${1 + 0.03 * Math.sin(playProgress * count * Math.PI)}`,
            }}
          >
            {previewHeadline}
          </div>
          <div
            style={{
              position: "absolute",
              bottom: 0,
              left: 0,
              height: 4,
              width: `${Math.round(playProgress * 100)}%`,
              backgroundColor: palette.accent,
            }}
          />
        </div>
      </div>

      {/* Multi-track timeline panel */}
      <div
        style={{
          position: "relative",
          width: "92%",
          padding: "24px 20px",
          borderRadius: 24,
          backgroundColor: palette.card,
          border: `1.5px solid ${palette.borderStrong}`,
          boxSizing: "border-box",
          display: "flex",
          flexDirection: "column",
          gap: 14,
          overflow: "hidden",
        }}
      >
        {/* V1 Video clips track */}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span
            style={{
              width: 58,
              fontFamily: MONO_FONT,
              fontSize: 15,
              fontWeight: 700,
              color: palette.textMuted,
              flexShrink: 0,
            }}
          >
            V1
          </span>
          <div
            style={{
              position: "relative",
              flex: 1,
              display: "flex",
              gap: 8,
              height: 82,
            }}
          >
            {clips.map((clip, idx) => {
              const isActive = idx === activeClipIndex;
              const isAccented = clip.accent ?? isActive;
              return (
                <div
                  key={idx}
                  style={{
                    flex: 1,
                    borderRadius: 14,
                    padding: "10px 12px",
                    backgroundColor: isActive
                      ? hexToRgba(palette.accent, 0.24)
                      : isAccented
                        ? hexToRgba(palette.accent, 0.12)
                        : palette.cardElevated,
                    border: `1.5px solid ${
                      isActive ? palette.accent : palette.borderStrong
                    }`,
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "center",
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      fontSize: count > 4 ? 17 : 20,
                      fontWeight: 700,
                      color: isActive
                        ? palette.textPrimary
                        : palette.textSecondary,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {clip.label}
                  </div>
                  {clip.badge ? (
                    <div
                      style={{
                        fontFamily: MONO_FONT,
                        fontSize: 13,
                        color: palette.accent,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {clip.badge}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        {/* A1 Voice waveform track */}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span
            style={{
              width: 58,
              fontFamily: MONO_FONT,
              fontSize: 15,
              fontWeight: 700,
              color: palette.textMuted,
              flexShrink: 0,
            }}
          >
            A1
          </span>
          <div
            style={{
              flex: 1,
              height: 58,
              borderRadius: 12,
              backgroundColor: hexToRgba(palette.accent, 0.1),
              border: `1px solid ${hexToRgba(palette.accent, 0.3)}`,
              padding: "0 12px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 4,
              overflow: "hidden",
            }}
          >
            {barHeights.map((h, i) => {
              const passed = i / barHeights.length <= playProgress;
              return (
                <div
                  key={i}
                  style={{
                    flex: 1,
                    height: h,
                    borderRadius: 999,
                    backgroundColor: passed
                      ? palette.accent
                      : hexToRgba(palette.accent, 0.32),
                  }}
                />
              );
            })}
          </div>
        </div>

        {/* A2 SFX track */}
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span
            style={{
              width: 58,
              fontFamily: MONO_FONT,
              fontSize: 15,
              fontWeight: 700,
              color: palette.textMuted,
              flexShrink: 0,
            }}
          >
            SFX
          </span>
          <div
            style={{
              flex: 1,
              height: 36,
              borderRadius: 10,
              backgroundColor: palette.cardElevated,
              border: `1px solid ${palette.border}`,
              display: "flex",
              alignItems: "center",
              padding: "0 8px",
              gap: 8,
            }}
          >
            {clips.map((_, idx) => (
              <div
                key={idx}
                style={{ flex: 1, display: "flex", alignItems: "center" }}
              >
                <div
                  style={{
                    width: 44,
                    height: 18,
                    borderRadius: 6,
                    backgroundColor:
                      idx <= activeClipIndex
                        ? "#22C55E"
                        : "rgba(34, 197, 94, 0.25)",
                  }}
                />
              </div>
            ))}
          </div>
        </div>

        {/* Playhead vertical line */}
        <div
          style={{
            position: "absolute",
            top: 10,
            bottom: 10,
            left: 90 + playProgress * (CONTENT_WIDTH - 122),
            width: 3,
            backgroundColor: "#FFFFFF",
            boxShadow: `0 0 12px ${palette.accent}`,
            pointerEvents: "none",
          }}
        >
          <div
            style={{
              position: "absolute",
              top: -2,
              left: -8,
              width: 19,
              height: 16,
              borderRadius: "4px 4px 2px 2px",
              backgroundColor: palette.accent,
            }}
          />
        </div>
      </div>
    </div>
  );
};
