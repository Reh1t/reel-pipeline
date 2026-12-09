import React, { useMemo } from "react";
import {
  Easing,
  interpolate,
  spring,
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
import type { HookSceneData } from "../types";
import { fitWrappedText } from "../kit/utils/fitTextBlock";
import {
  CursorPointer,
  SelectionBox,
  StampBadge,
} from "../kit/components/MotionEffects";
import { RichText, stripRichMarkers } from "../kit/components/RichText";

function splitSlamLines(raw: string): string[] {
  const byNewline = raw
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (byNewline.length > 1) return byNewline.slice(0, 4);

  const bySentence = raw
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (bySentence.length > 1) return bySentence.slice(0, 4);

  const words = raw.trim().split(/\s+/).filter(Boolean);
  if (words.length <= 3) return words;
  // Pack longer hooks cleanly into 3 impactful lines
  const perLine = Math.ceil(words.length / 3);
  const grouped: string[] = [];
  for (let i = 0; i < words.length; i += perLine) {
    grouped.push(words.slice(i, i + perLine).join(" "));
  }
  return grouped.slice(0, 4);
}

export const HookScene: React.FC<{
  readonly scene: HookSceneData;
  readonly palette: ResolvedPalette;
}> = ({ scene, palette }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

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
  const isSlam = scene.style === "slam";

  const slamLines = useMemo(() => splitSlamLines(rawHeadline), [rawHeadline]);
  const slamFontSize = useMemo(() => {
    const longest = slamLines.reduce(
      (max, l) =>
        stripRichMarkers(l).length > stripRichMarkers(max).length ? l : max,
      "",
    );
    return fitWrappedText({
      text: stripRichMarkers(longest || rawHeadline),
      fontFamily: INTER_FONT,
      fontWeight: "900",
      maxWidth: CONTENT_WIDTH - 96,
      maxHeight: 165,
      maxFontSize: 108,
      minFontSize: 44,
      lineHeightRatio: 1.0,
      letterSpacing: "-0.035em",
    }).fontSize;
  }, [slamLines, rawHeadline]);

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
    config: { damping: 13, stiffness: 200, mass: 0.72 },
  });

  // Visible from frame 0 (stops muted autoplay scrollers immediately)
  const opacity = 1;

  const badgeTranslateY = interpolate(frame, [0, 8], [10, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const subtextOpacity = interpolate(frame, [0, 10], [0.72, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const subtextTranslateY = interpolate(frame, [5, 16], [14, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const barBaseWidth = interpolate(frame, [2, 14], [0, 176], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const barPulse = frame > 14 ? Math.sin((frame - 14) * 0.14) * 16 : 0;

  const stampRatio =
    typeof scene.stampAtProgress === "number" &&
    Number.isFinite(scene.stampAtProgress)
      ? Math.min(0.85, Math.max(0.1, scene.stampAtProgress))
      : 0.52;
  const stampDelayFrames = Math.min(
    Math.max(12, durationInFrames - 8),
    Math.max(12, Math.round(durationInFrames * stampRatio)),
  );

  const scaleValue = 0.94 + springScale * 0.06;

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

  if (isSlam) {
    const eyebrow = (scene.eyebrow ?? badge ?? "REEL / HOOK").trim();
    const slamBg = palette.isLight ? palette.card : "#F7F3EA";
    const slamInk = palette.isLight ? palette.textPrimary : "#0F172A";
    const slamGrid = palette.isLight
      ? hexToRgba(palette.textMuted, 0.15)
      : "rgba(15, 23, 42, 0.08)";
    const slamAccent = palette.accent;
    const ruleWidth = interpolate(
      frame,
      [0, Math.max(14, Math.min(24, durationInFrames - 10))],
      [220, CONTENT_WIDTH - 260],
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
          fontFamily: INTER_FONT,
        }}
      >
        <div
          style={{
            width: "92%",
            minHeight: Math.round(STAGE_HEIGHT * 0.64),
            maxHeight: STAGE_HEIGHT - 36,
            padding: "42px 42px",
            borderRadius: 28,
            backgroundColor: slamBg,
            backgroundImage: `linear-gradient(to right, ${slamGrid} 1px, transparent 1px), linear-gradient(to bottom, ${slamGrid} 1px, transparent 1px)`,
            backgroundSize: "38px 38px",
            border: `2px solid ${hexToRgba(slamInk, 0.14)}`,
            boxShadow: "0 26px 70px rgba(0, 0, 0, 0.35)",
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            justifyContent: "center",
            gap: 20,
            boxSizing: "border-box",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              fontFamily: MONO_FONT,
              fontSize: 18,
              fontWeight: 700,
              letterSpacing: "0.14em",
              textTransform: "uppercase",
              color: hexToRgba(slamInk, 0.58),
            }}
          >
            {eyebrow}
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: 6,
              width: "100%",
            }}
          >
            {slamLines.map((line, idx) => {
              const startF = idx * 5;
              const isFirst = idx === 0;
              const slamSpring = spring({
                frame: Math.max(0, frame - startF),
                fps,
                config: { damping: 14, stiffness: 280, mass: 0.65 },
              });
              const lineScale = isFirst
                ? 1.0 + (1 - slamSpring) * 0.04
                : 1.0 + Math.sin(slamSpring * Math.PI) * 0.06;
              const lineOpacity = isFirst
                ? 1
                : interpolate(frame, [0, startF + 4], [0.86, 1], {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                  });
              const hasRichMarkers = line.includes("*");
              const isFinalAccent =
                !hasRichMarkers &&
                idx === slamLines.length - 1 &&
                slamLines.length > 1;

              return (
                <div
                  key={idx}
                  style={{
                    opacity: lineOpacity,
                    transformOrigin: "left center",
                    scale: `${lineScale}`,
                    fontSize: slamFontSize,
                    lineHeight: 0.98,
                    fontWeight: 900,
                    letterSpacing: "-0.035em",
                    color: isFinalAccent ? slamAccent : slamInk,
                    textAlign: "left",
                    maxWidth: "100%",
                    overflowWrap: "anywhere",
                  }}
                >
                  {hasRichMarkers ? (
                    <RichText text={line} accentColor={slamAccent} />
                  ) : (
                    line
                  )}
                </div>
              );
            })}
          </div>

          <div
            style={{
              marginTop: 8,
              width: ruleWidth,
              height: 10,
              borderRadius: 4,
              backgroundColor: slamInk,
            }}
          />

          {subtext && subtextFitted ? (
            <div
              style={{
                opacity: subtextOpacity,
                translate: `0px ${subtextTranslateY}px`,
                fontSize: subtextFitted.fontSize,
                lineHeight: `${subtextFitted.lineHeight}px`,
                fontWeight: 600,
                color: hexToRgba(slamInk, 0.72),
                maxWidth: "100%",
              }}
            >
              <RichText text={subtext} accentColor={slamAccent} />
            </div>
          ) : null}
        </div>

        {stamp ? (
          <div style={{ position: "absolute", right: 36, bottom: 44 }}>
            <StampBadge
              text={stamp}
              color={slamAccent}
              delayFrames={stampDelayFrames}
            />
          </div>
        ) : null}
      </div>
    );
  }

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
        <SelectionBox accent={palette.accent} tag="hook.title" delayFrames={0}>
          {headlineElement}
        </SelectionBox>
      ) : (
        headlineElement
      )}

      {/* Accent underline bar */}
      <div
        style={{
          width: Math.max(0, barBaseWidth + barPulse),
          height: 6,
          borderRadius: 999,
          backgroundColor: palette.accent,
        }}
      />

      {subtext && subtextFitted ? (
        <div
          style={{
            opacity: subtextOpacity,
            translate: `0px ${subtextTranslateY}px`,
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
          delayFrames={stampDelayFrames}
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
