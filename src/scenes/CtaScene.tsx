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
import type { BrandingConfig, CtaSceneData } from "../types";
import { fitSingleLineFontSize, fitWrappedText } from "../utils/fitTextBlock";
import { CursorPointer, StampBadge } from "../components/MotionEffects";
import { RichText, stripRichMarkers } from "../components/RichText";

export const CtaScene: React.FC<{
  readonly scene: CtaSceneData;
  readonly branding: BrandingConfig;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, branding, palette, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const handle = (scene.handle ?? branding.handle ?? "@yourhandle").trim();
  const line = (
    scene.line ??
    scene.text ??
    scene.tagline ??
    scene.say
  ).trim();
  const sub = (scene.sub ?? scene.subtext)?.trim();
  const badge = scene.badge?.trim();
  const buttonText = (scene.buttonText ?? "+ Follow").trim();
  const clickedText = (scene.clickedText ?? "✓ Following").trim();
  const stamp = scene.stamp?.trim();

  const handleFontSize = useMemo(
    () =>
      fitSingleLineFontSize({
        text: handle,
        fontFamily: INTER_FONT,
        fontWeight: "800",
        maxWidth: CONTENT_WIDTH - 120,
        maxFontSize: 72,
        minFontSize: 32,
        letterSpacing: "-0.02em",
      }),
    [handle],
  );

  const lineFitted = useMemo(
    () =>
      fitWrappedText({
        text: stripRichMarkers(line),
        fontFamily: INTER_FONT,
        fontWeight: "600",
        maxWidth: CONTENT_WIDTH - 112,
        maxHeight: sub ? 165 : 230,
        maxFontSize: 42,
        minFontSize: 22,
        lineHeightRatio: 1.25,
      }),
    [line, sub],
  );

  const subFitted = useMemo(
    () =>
      sub
        ? fitWrappedText({
            text: stripRichMarkers(sub),
            fontFamily: INTER_FONT,
            fontWeight: "500",
            maxWidth: CONTENT_WIDTH - 112,
            maxHeight: 96,
            maxFontSize: 28,
            minFontSize: 18,
            lineHeightRatio: 1.3,
          })
        : null,
    [sub],
  );

  const s = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 150 },
  });
  const opacity = interpolate(frame, [0, 7], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const clickFrame = Math.min(34, Math.max(18, Math.round(durationInFrames * 0.35)));
  const isClicked = frame >= clickFrame;
  const btnScale = isClicked
    ? 1 + Math.sin(Math.min(1, (frame - clickFrame) / 8) * Math.PI) * 0.08
    : 1;

  const cursorX = interpolate(frame, [8, clickFrame - 2], [780, 480], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const targetCursorY = stamp
    ? STAGE_HEIGHT * 0.61
    : STAGE_HEIGHT * 0.7;
  const cursorY = interpolate(
    frame,
    [8, clickFrame - 2],
    [STAGE_HEIGHT - 90, targetCursorY],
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
        overflow: "hidden",
      }}
    >
      {sfxEnabled ? (
        <>
          <Sequence from={clickFrame} durationInFrames={8} layout="none">
            <Audio src={staticFile("sfx/click.wav")} volume={0.22} />
          </Sequence>
          <Sequence from={clickFrame + 2} durationInFrames={14} layout="none">
            <Audio src={staticFile("sfx/chime.wav")} volume={0.18} />
          </Sequence>
        </>
      ) : null}

      <div
        style={{
          opacity,
          scale: `${0.88 + s * 0.12}`,
          width: "100%",
          maxHeight: STAGE_HEIGHT - 32,
          padding: "46px 38px",
          borderRadius: 32,
          backgroundColor: palette.card,
          border: `2px solid ${hexToRgba(palette.accent, 0.45)}`,
          boxShadow: `0 28px 72px rgba(0, 0, 0, 0.42), 0 0 80px ${hexToRgba(palette.accent, 0.12)}`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 22,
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
              backgroundColor: hexToRgba(palette.accent, 0.15),
              border: `1px solid ${hexToRgba(palette.accent, 0.45)}`,
              color: palette.accent,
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
            padding: "16px 34px",
            borderRadius: 22,
            backgroundColor: hexToRgba(palette.accent, 0.14),
            border: `2px solid ${palette.accent}`,
            color: palette.textPrimary,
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
            color: palette.textSecondary,
            textAlign: "center",
            maxWidth: "100%",
            overflowWrap: "anywhere",
            wordBreak: "break-word",
          }}
        >
          <RichText text={line} accentColor={palette.accent} />
        </div>

        {sub && subFitted ? (
          <div
            style={{
              fontSize: subFitted.fontSize,
              lineHeight: `${subFitted.lineHeight}px`,
              fontWeight: 500,
              color: palette.textMuted,
              textAlign: "center",
              maxWidth: "100%",
              overflowWrap: "anywhere",
              wordBreak: "break-word",
            }}
          >
            {sub}
          </div>
        ) : null}

        {/* Interactive Follow CTA button */}
        <div
          style={{
            marginTop: 4,
            padding: "16px 40px",
            borderRadius: 999,
            backgroundColor: isClicked ? "#22C55E" : palette.accent,
            color: isClicked ? "#052E16" : palette.onAccent,
            fontSize: 26,
            fontWeight: 800,
            letterSpacing: "-0.01em",
            boxShadow: `0 14px 36px ${hexToRgba(
              isClicked ? "#22C55E" : palette.accent,
              0.35,
            )}`,
            scale: `${btnScale}`,
          }}
        >
          {isClicked ? clickedText : buttonText}
        </div>

        {stamp ? (
          <StampBadge
            text={stamp}
            color="#EF4444"
            delayFrames={clickFrame + 4}
          />
        ) : null}
      </div>

      <CursorPointer
        x={cursorX}
        y={cursorY}
        clicking={frame >= clickFrame && frame <= clickFrame + 10}
        clickProgress={(frame - clickFrame) / 10}
        accent={palette.accent}
        opacity={interpolate(frame, [6, 10], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })}
      />
    </div>
  );
};
