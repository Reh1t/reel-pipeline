import React, { useMemo } from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { INTER_FONT } from "../fonts";
import { CONTENT_WIDTH, hexToRgba, STAGE_HEIGHT, THEME } from "../theme";
import type { HookSceneData } from "../types";
import { fitWrappedText } from "../utils/fitTextBlock";

export const HookScene: React.FC<{
  readonly scene: HookSceneData;
  readonly accent: string;
}> = ({ scene, accent }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const headline = (
    scene.text ??
    scene.headline ??
    scene.title ??
    scene.say
  ).trim();
  const subtext = scene.subtext?.trim();
  const badge = scene.badge?.trim();

  const reservedHeight = (badge ? 82 : 0) + (subtext ? 150 : 0);
  const headlineFitted = useMemo(
    () =>
      fitWrappedText({
        text: headline,
        fontFamily: INTER_FONT,
        fontWeight: "800",
        maxWidth: CONTENT_WIDTH - 48,
        maxHeight: Math.max(240, STAGE_HEIGHT - 160 - reservedHeight),
        maxFontSize: 96,
        minFontSize: 40,
        lineHeightRatio: 1.12,
        letterSpacing: "-0.025em",
      }),
    [headline, reservedHeight],
  );

  const subtextFitted = useMemo(
    () =>
      subtext
        ? fitWrappedText({
            text: subtext,
            fontFamily: INTER_FONT,
            fontWeight: "500",
            maxWidth: CONTENT_WIDTH - 80,
            maxHeight: 130,
            maxFontSize: 36,
            minFontSize: 22,
            lineHeightRatio: 1.35,
          })
        : null,
    [subtext],
  );

  const springScale = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 130, mass: 0.85 },
  });

  const opacity = interpolate(frame, [0, 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const badgeTranslateY = interpolate(frame, [0, 12], [18, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const subtextOpacity = interpolate(frame, [8, 20], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const scaleValue = 0.78 + springScale * 0.22;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 28,
        padding: "24px 16px",
        boxSizing: "border-box",
        fontFamily: INTER_FONT,
        overflow: "hidden",
      }}
    >
      {badge ? (
        <div
          style={{
            opacity,
            translate: `0px ${badgeTranslateY}px`,
            padding: "10px 24px",
            borderRadius: 999,
            backgroundColor: hexToRgba(accent, 0.14),
            border: `1.5px solid ${hexToRgba(accent, 0.45)}`,
            color: accent,
            fontSize: 22,
            fontWeight: 700,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            maxWidth: CONTENT_WIDTH - 80,
            overflowWrap: "anywhere",
            textAlign: "center",
          }}
        >
          {badge}
        </div>
      ) : null}

      <div
        style={{
          opacity,
          scale: `${scaleValue}`,
          width: "100%",
          maxWidth: CONTENT_WIDTH - 24,
          color: THEME.textPrimary,
          fontSize: headlineFitted.fontSize,
          lineHeight: `${headlineFitted.lineHeight}px`,
          fontWeight: 800,
          letterSpacing: "-0.025em",
          textAlign: "center",
          overflowWrap: "anywhere",
          wordBreak: "break-word",
        }}
      >
        {headline}
      </div>

      {/* Accent underline bar */}
      <div
        style={{
          width: interpolate(frame, [4, 18], [0, 160], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: Easing.bezier(0.16, 1, 0.3, 1),
          }),
          height: 6,
          borderRadius: 999,
          backgroundColor: accent,
        }}
      />

      {subtext && subtextFitted ? (
        <div
          style={{
            opacity: subtextOpacity,
            maxWidth: CONTENT_WIDTH - 64,
            color: THEME.textSecondary,
            fontSize: subtextFitted.fontSize,
            lineHeight: `${subtextFitted.lineHeight}px`,
            fontWeight: 500,
            textAlign: "center",
            overflowWrap: "anywhere",
            wordBreak: "break-word",
          }}
        >
          {subtext}
        </div>
      ) : null}
    </div>
  );
};
