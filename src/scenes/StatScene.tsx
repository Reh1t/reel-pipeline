import React, { useMemo } from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { INTER_FONT } from "../fonts";
import { CONTENT_WIDTH, hexToRgba, STAGE_HEIGHT, THEME } from "../theme";
import type { StatSceneData } from "../types";
import { fitSingleLineFontSize, fitWrappedText } from "../utils/fitTextBlock";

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
  readonly accent: string;
}> = ({ scene, accent }) => {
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

  const countDuration = Math.max(
    18,
    Math.min(Math.round((durationInFrames - Math.round(0.3 * fps)) * 0.65), 48),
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
        maxWidth: CONTENT_WIDTH - 96,
        maxFontSize: 148,
        minFontSize: 44,
        letterSpacing: "-0.03em",
      }),
    [fullTargetDisplay],
  );

  const labelFitted = useMemo(
    () =>
      fitWrappedText({
        text: label || "Metric",
        fontFamily: INTER_FONT,
        fontWeight: "700",
        maxWidth: CONTENT_WIDTH - 96,
        maxHeight: 240,
        maxFontSize: 48,
        minFontSize: 26,
        lineHeightRatio: 1.22,
      }),
    [label],
  );

  const sublabelFitted = useMemo(
    () =>
      sublabel
        ? fitWrappedText({
            text: sublabel,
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
    config: { damping: 16, stiffness: 120 },
  });
  const cardScale = 0.9 + cardSpring * 0.1;
  const cardOpacity = interpolate(frame, [0, 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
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
          opacity: cardOpacity,
          scale: `${cardScale}`,
          width: "100%",
          maxHeight: STAGE_HEIGHT - 32,
          padding: "56px 40px",
          borderRadius: 32,
          backgroundColor: THEME.surface,
          border: `1.5px solid ${hexToRgba(accent, 0.35)}`,
          boxShadow: `0 28px 72px rgba(0, 0, 0, 0.55), 0 0 64px ${hexToRgba(accent, 0.1)}`,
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
        {/* Value + Unit */}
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
              color: THEME.textPrimary,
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
                color: accent,
              }}
            >
              {unit}
            </span>
          ) : null}
        </div>

        {/* Animated progress meter */}
        <div
          style={{
            width: "72%",
            height: 8,
            borderRadius: 999,
            backgroundColor: "rgba(255, 255, 255, 0.08)",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${Math.round(progress * 100)}%`,
              height: "100%",
              borderRadius: 999,
              backgroundColor: accent,
            }}
          />
        </div>

        {/* Label */}
        <div
          style={{
            fontSize: labelFitted.fontSize,
            lineHeight: `${labelFitted.lineHeight}px`,
            fontWeight: 700,
            color: THEME.textPrimary,
            textAlign: "center",
            maxWidth: "100%",
            overflowWrap: "anywhere",
            wordBreak: "break-word",
          }}
        >
          {label}
        </div>

        {sublabel && sublabelFitted ? (
          <div
            style={{
              fontSize: sublabelFitted.fontSize,
              lineHeight: `${sublabelFitted.lineHeight}px`,
              fontWeight: 500,
              color: THEME.textSecondary,
              textAlign: "center",
              maxWidth: "100%",
              overflowWrap: "anywhere",
              wordBreak: "break-word",
            }}
          >
            {sublabel}
          </div>
        ) : null}
      </div>
    </div>
  );
};
