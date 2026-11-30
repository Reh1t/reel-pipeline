import React, { useMemo } from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { INTER_FONT } from "../fonts";
import {
  CONTENT_WIDTH,
  hexToRgba,
  type ResolvedPalette,
  STAGE_HEIGHT,
} from "../theme";
import type { HookSceneData } from "../types";
import { fitWrappedText } from "../utils/fitTextBlock";
import { CursorPointer, SelectionBox, StampBadge } from "../components/MotionEffects";
import { RichText, stripRichMarkers } from "../components/RichText";

export const HookScene: React.FC<{
  readonly scene: HookSceneData;
  readonly palette: ResolvedPalette;
}> = ({ scene, palette }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const rawHeadline = (
    scene.text ??
    scene.headline ??
    scene.title ??
    scene.say
  ).trim();
  const cleanHeadline = stripRichMarkers(rawHeadline);
  const subtext = scene.subtext?.trim();
  const badge = scene.badge?.trim();
  const stamp = scene.stamp?.trim();
  const isSelection = scene.style === "selection";

  const reservedHeight =
    (badge ? 82 : 0) + (subtext ? 150 : 0) + (stamp ? 90 : 0);
  const headlineFitted = useMemo(
    () =>
      fitWrappedText({
        text: cleanHeadline,
        fontFamily: INTER_FONT,
        fontWeight: "800",
        maxWidth: isSelection ? CONTENT_WIDTH - 120 : CONTENT_WIDTH - 48,
        maxHeight: Math.max(240, STAGE_HEIGHT - 170 - reservedHeight),
        maxFontSize: 98,
        minFontSize: 40,
        lineHeightRatio: 1.12,
        letterSpacing: "-0.025em",
      }),
    [cleanHeadline, isSelection, reservedHeight],
  );

  const subtextFitted = useMemo(
    () =>
      subtext
        ? fitWrappedText({
            text: stripRichMarkers(subtext),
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
    config: { damping: 13, stiffness: 170, mass: 0.78 },
  });

  const opacity = interpolate(frame, [0, 7], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const badgeTranslateY = interpolate(frame, [0, 10], [18, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const subtextOpacity = interpolate(frame, [7, 18], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const scaleValue = 0.8 + springScale * 0.2;

  const cursorX = interpolate(frame, [4, 18], [760, 610], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const cursorY = interpolate(frame, [4, 18], [620, 460], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const headlineElement = (
    <div
      style={{
        opacity,
        scale: isSelection ? "1" : `${scaleValue}`,
        width: "100%",
        maxWidth: isSelection ? CONTENT_WIDTH - 108 : CONTENT_WIDTH - 24,
        color: palette.textPrimary,
        fontSize: headlineFitted.fontSize,
        lineHeight: `${headlineFitted.lineHeight}px`,
        fontWeight: 800,
        letterSpacing: "-0.025em",
        textAlign: "center",
        overflowWrap: "anywhere",
        wordBreak: "break-word",
      }}
    >
      <RichText text={rawHeadline} accentColor={palette.accent} />
    </div>
  );

  return (
    <div
      style={{
        position: "relative",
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
            backgroundColor: hexToRgba(palette.accent, 0.14),
            border: `1.5px solid ${hexToRgba(palette.accent, 0.45)}`,
            color: palette.accent,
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

      {isSelection ? (
        <SelectionBox accent={palette.accent} tag="hook.title" delayFrames={2}>
          {headlineElement}
        </SelectionBox>
      ) : (
        headlineElement
      )}

      {/* Accent underline bar */}
      <div
        style={{
          width: interpolate(frame, [4, 16], [0, 176], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: Easing.bezier(0.16, 1, 0.3, 1),
          }),
          height: 6,
          borderRadius: 999,
          backgroundColor: palette.accent,
        }}
      />

      {subtext && subtextFitted ? (
        <div
          style={{
            opacity: subtextOpacity,
            maxWidth: CONTENT_WIDTH - 64,
            color: palette.textSecondary,
            fontSize: subtextFitted.fontSize,
            lineHeight: `${subtextFitted.lineHeight}px`,
            fontWeight: 500,
            textAlign: "center",
            overflowWrap: "anywhere",
            wordBreak: "break-word",
          }}
        >
          <RichText text={subtext} accentColor={palette.accent} />
        </div>
      ) : null}

      {stamp ? (
        <StampBadge
          text={stamp}
          color={palette.mode === "accent" ? "#FFFFFF" : palette.accent}
          delayFrames={12}
        />
      ) : null}

      {isSelection ? (
        <CursorPointer
          x={cursorX}
          y={cursorY}
          clicking={frame >= 18 && frame <= 26}
          clickProgress={(frame - 18) / 8}
          accent={palette.accent}
        />
      ) : null}
    </div>
  );
};
