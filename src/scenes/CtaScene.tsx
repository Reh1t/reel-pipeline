import React, { useMemo } from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { INTER_FONT } from "../fonts";
import { CONTENT_WIDTH, hexToRgba, STAGE_HEIGHT, THEME } from "../theme";
import type { BrandingConfig, CtaSceneData } from "../types";
import { fitSingleLineFontSize, fitWrappedText } from "../utils/fitTextBlock";

export const CtaScene: React.FC<{
  readonly scene: CtaSceneData;
  readonly branding: BrandingConfig;
  readonly accent: string;
}> = ({ scene, branding, accent }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const handle = (scene.handle ?? branding.handle ?? "@yourhandle").trim();
  const line = (
    scene.line ??
    scene.text ??
    scene.tagline ??
    scene.say
  ).trim();
  const badge = scene.badge?.trim();

  const handleFontSize = useMemo(
    () =>
      fitSingleLineFontSize({
        text: handle,
        fontFamily: INTER_FONT,
        fontWeight: "800",
        maxWidth: CONTENT_WIDTH - 120,
        maxFontSize: 78,
        minFontSize: 32,
        letterSpacing: "-0.02em",
      }),
    [handle],
  );

  const lineFitted = useMemo(
    () =>
      fitWrappedText({
        text: line,
        fontFamily: INTER_FONT,
        fontWeight: "600",
        maxWidth: CONTENT_WIDTH - 112,
        maxHeight: 280,
        maxFontSize: 44,
        minFontSize: 24,
        lineHeightRatio: 1.28,
      }),
    [line],
  );

  const s = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 120 },
  });
  const opacity = interpolate(frame, [0, 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          opacity,
          scale: `${0.88 + s * 0.12}`,
          width: "100%",
          maxHeight: STAGE_HEIGHT - 32,
          padding: "56px 40px",
          borderRadius: 32,
          backgroundColor: THEME.surface,
          border: `2px solid ${hexToRgba(accent, 0.45)}`,
          boxShadow: `0 28px 72px rgba(0, 0, 0, 0.55), 0 0 80px ${hexToRgba(accent, 0.14)}`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 28,
          boxSizing: "border-box",
          fontFamily: INTER_FONT,
          overflow: "hidden",
        }}
      >
        {badge ? (
          <div
            style={{
              padding: "8px 22px",
              borderRadius: 999,
              backgroundColor: hexToRgba(accent, 0.15),
              border: `1px solid ${hexToRgba(accent, 0.45)}`,
              color: accent,
              fontSize: 20,
              fontWeight: 700,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            {badge}
          </div>
        ) : null}

        {/* Big handle pill */}
        <div
          style={{
            padding: "20px 36px",
            borderRadius: 22,
            backgroundColor: hexToRgba(accent, 0.14),
            border: `2px solid ${accent}`,
            color: THEME.textPrimary,
            fontSize: handleFontSize,
            fontWeight: 800,
            letterSpacing: "-0.02em",
            textAlign: "center",
            maxWidth: "100%",
            overflowWrap: "anywhere",
          }}
        >
          {handle}
        </div>

        {/* One-line CTA */}
        <div
          style={{
            fontSize: lineFitted.fontSize,
            lineHeight: `${lineFitted.lineHeight}px`,
            fontWeight: 600,
            color: THEME.textSecondary,
            textAlign: "center",
            maxWidth: "100%",
            overflowWrap: "anywhere",
            wordBreak: "break-word",
          }}
        >
          {line}
        </div>
      </div>
    </div>
  );
};
