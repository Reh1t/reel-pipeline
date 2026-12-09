import { Audio } from "@remotion/media";
import React, { useMemo } from "react";
import {
  Easing,
  interpolate,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { INTER_FONT } from "../fonts";
import {
  CONTENT_WIDTH,
  hexToRgba,
  type ResolvedPalette,
  STAGE_HEIGHT,
} from "../theme";
import type { ChatSceneData } from "../types";
import { CursorPointer, StampBadge } from "../kit/components/MotionEffects";

export const ChatScene: React.FC<{
  readonly scene: ChatSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, palette, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const messages = useMemo(() => scene.messages ?? [], [scene.messages]);
  const count = Math.max(1, messages.length);
  const compact = count >= 4;
  const fontSize = compact ? 24 : 28;
  const gap = compact ? 14 : 20;

  const highlightIdx = useMemo(() => {
    const explicit = messages.findIndex((m) => m.highlight || m.stamp);
    return explicit >= 0 ? explicit : 0;
  }, [messages]);

  const cardOpacity = interpolate(frame, [0, 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const clickFrame = 18 + highlightIdx * 10;
  const cursorX = interpolate(frame, [10, clickFrame], [760, 775], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const cursorY = interpolate(
    frame,
    [10, clickFrame],
    [STAGE_HEIGHT - 140, 268 + highlightIdx * (compact ? 118 : 138)],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.16, 1, 0.3, 1),
    },
  );

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: INTER_FONT,
        overflow: "hidden",
      }}
    >
      {sfxEnabled
        ? messages.map((m, idx) => (
            <Sequence
              key={`chat-sfx-${idx}`}
              from={4 + idx * 10}
              durationInFrames={8}
              layout="none"
            >
              <Audio
                src={staticFile(m.stamp ? "library/sfx/stamp.wav" : "library/sfx/pop.wav")}
                volume={0.18}
              />
            </Sequence>
          ))
        : null}

      <div
        style={{
          opacity: cardOpacity,
          width: "100%",
          maxHeight: STAGE_HEIGHT - 24,
          borderRadius: 28,
          backgroundColor: palette.card,
          border: `1.5px solid ${palette.borderStrong}`,
          boxShadow: palette.isLight
            ? "0 16px 34px rgba(15, 23, 42, 0.12)"
            : "0 20px 44px rgba(0, 0, 0, 0.45)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            height: 62,
            padding: "0 26px",
            backgroundColor: palette.cardElevated,
            borderBottom: `1px solid ${palette.border}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexShrink: 0,
          }}
        >
          <span
            style={{
              fontSize: 22,
              fontWeight: 700,
              color: palette.textPrimary,
            }}
          >
            {scene.title ?? "Comments"}
          </span>
          <span
            style={{
              fontSize: 17,
              fontWeight: 600,
              color: palette.accent,
            }}
          >
            {messages.length} {messages.length === 1 ? "note" : "messages"}
          </span>
        </div>

        {/* Message rows */}
        <div
          style={{
            padding: "22px 24px 36px 24px",
            display: "flex",
            flexDirection: "column",
            gap,
            overflow: "hidden",
          }}
        >
          {messages.map((msg, idx) => {
            const start = 4 + idx * 10;
            const s = spring({
              frame: Math.max(0, frame - start),
              fps,
              config: { damping: 14, stiffness: 165 },
            });
            const opacity = interpolate(frame, [start, start + 6], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            const isRight = msg.side === "right";
            const isLiked = idx === highlightIdx && frame >= clickFrame;
            const initial = (msg.author?.trim()[0] || "U").toUpperCase();

            return (
              <div
                key={idx}
                style={{
                  opacity,
                  translate: `0px ${(1 - s) * 24}px`,
                  display: "flex",
                  flexDirection: isRight ? "row-reverse" : "row",
                  alignItems: "flex-start",
                  gap: 14,
                }}
              >
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: "50%",
                    backgroundColor: isRight
                      ? palette.accent
                      : hexToRgba(palette.accent, 0.16),
                    color: isRight ? palette.onAccent : palette.accent,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 20,
                    fontWeight: 800,
                    flexShrink: 0,
                  }}
                >
                  {initial}
                </div>

                <div
                  style={{
                    position: "relative",
                    maxWidth: CONTENT_WIDTH - 180,
                    flex: 1,
                    padding: compact ? "14px 18px" : "18px 22px",
                    borderRadius: 20,
                    backgroundColor: isRight
                      ? hexToRgba(palette.accent, 0.16)
                      : msg.highlight
                        ? hexToRgba(palette.accent, 0.1)
                        : palette.cardElevated,
                    border: `1.5px solid ${
                      msg.highlight || isLiked
                        ? palette.accent
                        : palette.border
                    }`,
                    display: "flex",
                    flexDirection: "column",
                    gap: 6,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                    }}
                  >
                    {msg.author ? (
                      <span
                        style={{
                          fontSize: 17,
                          fontWeight: 700,
                          color: palette.accent,
                        }}
                      >
                        {msg.author}
                      </span>
                    ) : (
                      <span />
                    )}
                    {msg.likes !== undefined ? (
                      <span
                        style={{
                          fontSize: 16,
                          fontWeight: 700,
                          color: isLiked ? "#EF4444" : palette.textSecondary,
                        }}
                      >
                        ♥ {msg.likes}
                      </span>
                    ) : null}
                  </div>

                  <div
                    style={{
                      fontSize,
                      lineHeight: 1.32,
                      fontWeight: 600,
                      color: palette.textPrimary,
                      overflowWrap: "anywhere",
                      wordBreak: "break-word",
                    }}
                  >
                    {msg.text}
                  </div>

                  {msg.stamp ? (
                    <div
                      style={{
                        position: "absolute",
                        right: 16,
                        bottom: -14,
                      }}
                    >
                      <StampBadge
                        text={msg.stamp}
                        color="#EF4444"
                        delayFrames={clickFrame + 2}
                        rotateDeg={-6}
                      />
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {messages.some((m) => m.highlight || m.likes !== undefined) ? (
        <CursorPointer
          x={cursorX}
          y={cursorY}
          clicking={frame >= clickFrame && frame <= clickFrame + 10}
          clickProgress={(frame - clickFrame) / 10}
          accent={palette.accent}
          opacity={interpolate(frame, [8, 12], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })}
        />
      ) : null}
    </div>
  );
};
