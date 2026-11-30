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
import type { StatSceneData } from "../types";
import { fitSingleLineFontSize, fitWrappedText } from "../utils/fitTextBlock";
import { RichText, stripRichMarkers } from "../components/RichText";

function parseNumericTarget(raw: number | string): {
  target: number;
  inferredDecimals: number;
  inlineSuffix: string;
} {
  if (typeof raw === "number" && Number.isFinite(raw)) {
    const str = String(raw);
    const dot = str.indexOf(".");
    return {
      target: raw,
      inferredDecimals: dot >= 0 ? str.length - dot - 1 : 0,
      inlineSuffix: "",
    };
  }
  const cleaned = String(raw).replace(/,/g, "").trim();
  const match = cleaned.match(/^([-+]?\d*\.?\d+)(.*)$/);
  const parsed = match ? Number.parseFloat(match[1]) : Number.NaN;
  const numPart = match ? match[1] : "";
  const dot = numPart.indexOf(".");
  return {
    target: Number.isFinite(parsed) ? parsed : 0,
    inferredDecimals: dot >= 0 ? numPart.length - dot - 1 : 0,
    inlineSuffix: match ? match[2].trim() : "",
  };
}

export const StatScene: React.FC<{
  readonly scene: StatSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, palette, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const { target, inferredDecimals, inlineSuffix } = useMemo(
    () => parseNumericTarget(scene.value),
    [scene.value],
  );
  const decimals = scene.decimals ?? inferredDecimals;
  const prefix = scene.prefix ?? "";
  const unit = scene.unit ?? inlineSuffix;
  const label = (scene.label ?? "").trim();
  const sublabel = scene.sublabel?.trim();
  const isRing = scene.variant === "ring";

  const countDuration = Math.max(
    18,
    Math.min(Math.round((durationInFrames - Math.round(0.3 * fps)) * 0.6), 44),
  );

  const progress = interpolate(frame, [2, countDuration], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const currentVal = target * progress;
  const formattedTarget = target.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const formattedCurrent =
    progress >= 1
      ? formattedTarget
      : currentVal.toLocaleString("en-US", {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        });

  const fullTargetDisplay = `${prefix}${formattedTarget}${unit ? ` ${unit}` : ""}`;
  const valueFontSize = useMemo(
    () =>
      fitSingleLineFontSize({
        text: fullTargetDisplay,
        fontFamily: INTER_FONT,
        fontWeight: "800",
        maxWidth: isRing ? CONTENT_WIDTH - 220 : CONTENT_WIDTH - 96,
        maxFontSize: isRing ? 112 : 148,
        minFontSize: 40,
        letterSpacing: "-0.03em",
      }),
    [fullTargetDisplay, isRing],
  );

  const labelFitted = useMemo(
    () =>
      fitWrappedText({
        text: stripRichMarkers(label || "Metric"),
        fontFamily: INTER_FONT,
        fontWeight: "700",
        maxWidth: CONTENT_WIDTH - 96,
        maxHeight: 220,
        maxFontSize: 46,
        minFontSize: 24,
        lineHeightRatio: 1.22,
      }),
    [label],
  );

  const sublabelFitted = useMemo(
    () =>
      sublabel
        ? fitWrappedText({
            text: stripRichMarkers(sublabel),
            fontFamily: INTER_FONT,
            fontWeight: "500",
            maxWidth: CONTENT_WIDTH - 112,
            maxHeight: 110,
            maxFontSize: 28,
            minFontSize: 18,
            lineHeightRatio: 1.35,
          })
        : null,
    [sublabel],
  );

  const cardSpring = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 150 },
  });
  const settlePunch =
    frame >= countDuration
      ? 1 +
        Math.sin(
          Math.min(1, (frame - countDuration) / 10) * Math.PI,
        ) *
          0.035
      : 1;
  const cardScale = (0.9 + cardSpring * 0.1) * settlePunch;
  const cardOpacity = interpolate(frame, [0, 7], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const ringRadius = 112;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progress);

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
      {sfxEnabled ? (
        <Sequence from={countDuration} durationInFrames={10} layout="none">
          <Audio src={staticFile("sfx/pop.wav")} volume={0.2} />
        </Sequence>
      ) : null}

      <div
        style={{
          opacity: cardOpacity,
          scale: `${cardScale}`,
          width: "100%",
          maxHeight: STAGE_HEIGHT - 32,
          padding: isRing ? "40px 36px" : "56px 40px",
          borderRadius: 32,
          backgroundColor: palette.card,
          border: `1.5px solid ${hexToRgba(palette.accent, 0.35)}`,
          boxShadow: `0 28px 72px rgba(0, 0, 0, 0.42), 0 0 64px ${hexToRgba(palette.accent, 0.1)}`,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 24,
          boxSizing: "border-box",
          fontFamily: INTER_FONT,
          overflow: "hidden",
        }}
      >
        {isRing ? (
          <div
            style={{
              position: "relative",
              width: 260,
              height: 260,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <svg width={260} height={260} viewBox="0 0 260 260">
              <circle
                cx={130}
                cy={130}
                r={ringRadius}
                fill="none"
                stroke={palette.borderStrong}
                strokeWidth={14}
              />
              <circle
                cx={130}
                cy={130}
                r={ringRadius}
                fill="none"
                stroke={palette.accent}
                strokeWidth={14}
                strokeLinecap="round"
                strokeDasharray={ringCircumference}
                strokeDashoffset={ringOffset}
                transform="rotate(-90 130 130)"
              />
            </svg>
            <div
              style={{
                position: "absolute",
                display: "flex",
                alignItems: "baseline",
                justifyContent: "center",
                gap: 6,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              <span
                style={{
                  fontSize: Math.min(72, valueFontSize),
                  fontWeight: 800,
                  color: palette.textPrimary,
                }}
              >
                {prefix}
                {formattedCurrent}
              </span>
              {unit ? (
                <span
                  style={{
                    fontSize: Math.max(24, Math.round(Math.min(72, valueFontSize) * 0.48)),
                    fontWeight: 800,
                    color: palette.accent,
                  }}
                >
                  {unit}
                </span>
              ) : null}
            </div>
          </div>
        ) : (
          <>
            <div
              style={{
                display: "flex",
                alignItems: "baseline",
                justifyContent: "center",
                flexWrap: "wrap",
                gap: 12,
                maxWidth: "100%",
                fontVariantNumeric: "tabular-nums",
                lineHeight: 1.05,
              }}
            >
              <span
                style={{
                  fontSize: valueFontSize,
                  fontWeight: 800,
                  letterSpacing: "-0.03em",
                  color: palette.textPrimary,
                }}
              >
                {prefix}
                {formattedCurrent}
              </span>
              {unit ? (
                <span
                  style={{
                    fontSize: Math.max(28, Math.round(valueFontSize * 0.52)),
                    fontWeight: 800,
                    color: palette.accent,
                  }}
                >
                  {unit}
                </span>
              ) : null}
            </div>

            <div
              style={{
                width: "72%",
                height: 8,
                borderRadius: 999,
                backgroundColor: palette.border,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${Math.round(progress * 100)}%`,
                  height: "100%",
                  borderRadius: 999,
                  backgroundColor: palette.accent,
                }}
              />
            </div>
          </>
        )}

        {/* Label */}
        <div
          style={{
            fontSize: labelFitted.fontSize,
            lineHeight: `${labelFitted.lineHeight}px`,
            fontWeight: 700,
            color: palette.textPrimary,
            textAlign: "center",
            maxWidth: "100%",
            overflowWrap: "anywhere",
            wordBreak: "break-word",
          }}
        >
          <RichText text={label} accentColor={palette.accent} />
        </div>

        {sublabel && sublabelFitted ? (
          <div
            style={{
              fontSize: sublabelFitted.fontSize,
              lineHeight: `${sublabelFitted.lineHeight}px`,
              fontWeight: 500,
              color: palette.textSecondary,
              textAlign: "center",
              maxWidth: "100%",
              overflowWrap: "anywhere",
              wordBreak: "break-word",
            }}
          >
            <RichText text={sublabel} accentColor={palette.accent} />
          </div>
        ) : null}
      </div>
    </div>
  );
};
