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
import { INTER_FONT, MONO_FONT } from "../fonts";
import {
  CONTENT_WIDTH,
  hexToRgba,
  type ResolvedPalette,
  STAGE_HEIGHT,
} from "../theme";
import type { BentoStatTile, StatSceneData } from "../types";
import {
  fitSingleLineFontSize,
  fitWrappedText,
} from "../kit/utils/fitTextBlock";
import { RichText, stripRichMarkers } from "../kit/components/RichText";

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

function buildSparklinePoints(
  rawPoints: number[] | undefined,
  width: number,
  height: number,
): { linePath: string; areaPath: string; totalLength: number } {
  const values =
    rawPoints && rawPoints.length >= 2
      ? rawPoints
      : [12, 18, 16, 31, 42, 38, 64, 78, 96];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1e-6, max - min);
  const padY = 10;
  const usableH = Math.max(10, height - padY * 2);

  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * width;
    const y = padY + usableH - ((v - min) / span) * usableH;
    return { x, y };
  });

  const lineParts = pts.map(
    (p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`,
  );
  const linePath = lineParts.join(" ");
  const areaPath = `${linePath} L${width.toFixed(1)},${height.toFixed(1)} L0,${height.toFixed(1)} Z`;

  let length = 0;
  for (let i = 1; i < pts.length; i++) {
    length += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return { linePath, areaPath, totalLength: Math.max(1, length) };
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
  const startVal =
    typeof scene.startValue === "number" && Number.isFinite(scene.startValue)
      ? scene.startValue
      : 0;
  const isCountdown = startVal > target;
  const decimals = scene.decimals ?? inferredDecimals;
  const prefix = scene.prefix ?? "";
  const unit = scene.unit ?? inlineSuffix;
  const label = (scene.label ?? "").trim();
  const sublabel = scene.sublabel?.trim();
  const isRing = scene.variant === "ring";
  const isBento = scene.variant === "bento";

  const countDuration = Math.max(
    18,
    Math.min(Math.round((durationInFrames - Math.round(0.2 * fps)) * 0.65), 48),
  );

  const progress = interpolate(frame, [2, countDuration], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const currentVal = startVal + (target - startVal) * progress;
  const formattedTarget = target.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  const formattedStart = startVal.toLocaleString("en-US", {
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

  const widestNumericText =
    formattedStart.length > formattedTarget.length
      ? formattedStart
      : formattedTarget;
  const fullTargetDisplay = `${prefix}${widestNumericText}${unit ? ` ${unit}` : ""}`;
  const valueFontSize = useMemo(
    () =>
      fitSingleLineFontSize({
        text: fullTargetDisplay,
        fontFamily: INTER_FONT,
        fontWeight: "800",
        maxWidth: isBento
          ? Math.round(CONTENT_WIDTH * 0.44)
          : isRing
            ? CONTENT_WIDTH - 220
            : CONTENT_WIDTH - 96,
        maxFontSize: isBento ? 94 : isRing ? 112 : 148,
        minFontSize: 38,
        letterSpacing: "-0.03em",
      }),
    [fullTargetDisplay, isRing, isBento],
  );

  const labelFitted = useMemo(
    () =>
      fitWrappedText({
        text: stripRichMarkers(label || "Metric"),
        fontFamily: INTER_FONT,
        fontWeight: "700",
        maxWidth: CONTENT_WIDTH - 96,
        maxHeight: 220,
        maxFontSize: isBento ? 32 : 46,
        minFontSize: 22,
        lineHeightRatio: 1.22,
      }),
    [label, isBento],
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

  const spark = useMemo(
    () => buildSparklinePoints(scene.sparkline, 360, 128),
    [scene.sparkline],
  );

  const bentoTiles: BentoStatTile[] = useMemo(() => {
    if (scene.stats && scene.stats.length > 0) return scene.stats.slice(0, 3);
    return [
      { label: "Cloud APIs", value: 0, prefix: "$", accent: true },
      { label: "GPU Memory", value: 8, unit: "GB" },
      { label: "Export", value: "1080p", unit: "MP4" },
    ];
  }, [scene.stats]);

  const cardSpring = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 165 },
  });
  const settlePunch =
    frame >= countDuration
      ? 1 +
        Math.sin(Math.min(1, (frame - countDuration) / 10) * Math.PI) * 0.035
      : 1;
  const cardScale = (0.94 + cardSpring * 0.06) * settlePunch;
  const cardOpacity = interpolate(frame, [0, 5], [0.4, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const ringRadius = 112;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const gaugeProgress = isCountdown ? 1 - progress * 0.92 : progress;
  const ringOffset = ringCircumference * (1 - gaugeProgress);

  const sublabelDelay = isBento ? 2 : Math.max(10, countDuration - 4);
  const sublabelOpacity = interpolate(
    frame,
    [sublabelDelay, sublabelDelay + 8],
    [isBento ? 0.65 : 0, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  const sublabelY = interpolate(
    frame,
    [sublabelDelay, sublabelDelay + 8],
    [14, 0],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.bezier(0.16, 1, 0.3, 1),
    },
  );
  const glowIntensity =
    0.1 +
    (frame >= countDuration
      ? 0.055 * Math.sin(((frame - countDuration) / fps) * 4.2)
      : 0);

  if (isBento) {
    const sparkProgress = interpolate(
      frame,
      [4, Math.max(24, Math.round(durationInFrames * 0.72))],
      [0, 1],
      {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: Easing.bezier(0.16, 1, 0.3, 1),
      },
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
          gap: 18,
          overflow: "hidden",
          fontFamily: INTER_FONT,
        }}
      >
        {sfxEnabled ? (
          <Sequence from={countDuration} durationInFrames={10} layout="none">
            <Audio src={staticFile("library/sfx/pop.wav")} volume={0.2} />
          </Sequence>
        ) : null}

        <div
          style={{
            opacity: cardOpacity,
            scale: `${cardScale}`,
            width: "92%",
            height: Math.round(STAGE_HEIGHT * 0.76),
            display: "flex",
            gap: 16,
            boxSizing: "border-box",
          }}
        >
          {/* Left Hero Metric + Growing Sparkline */}
          <div
            style={{
              flex: "1.12 1 0",
              minWidth: 0,
              borderRadius: 28,
              backgroundColor: palette.card,
              border: `1.5px solid ${hexToRgba(palette.accent, 0.42)}`,
              boxShadow: `0 24px 64px rgba(0,0,0,0.4), 0 0 50px ${hexToRgba(palette.accent, glowIntensity)}`,
              padding: "28px 24px",
              boxSizing: "border-box",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              overflow: "hidden",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                  fontFamily: MONO_FONT,
                  fontSize: 18,
                  fontWeight: 700,
                  color: palette.accent,
                  letterSpacing: "0.06em",
                  textTransform: "uppercase",
                }}
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    backgroundColor: palette.accent,
                  }}
                />
                {stripRichMarkers(label || "PRIMARY METRIC")}
              </div>
              <div
                style={{
                  fontSize: valueFontSize,
                  lineHeight: 1.0,
                  fontWeight: 900,
                  letterSpacing: "-0.03em",
                  color: palette.textPrimary,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {prefix}
                {formattedCurrent}
                {unit ? (
                  <span
                    style={{
                      fontSize: Math.max(24, Math.round(valueFontSize * 0.45)),
                      color: palette.accent,
                      marginLeft: 6,
                    }}
                  >
                    {unit}
                  </span>
                ) : null}
              </div>
              {sublabel ? (
                <div
                  style={{
                    opacity: sublabelOpacity,
                    fontSize: 21,
                    fontWeight: 500,
                    color: palette.textSecondary,
                  }}
                >
                  <RichText text={sublabel} accentColor={palette.accent} />
                </div>
              ) : null}
            </div>

            <svg
              width="100%"
              height={138}
              viewBox="0 0 360 128"
              preserveAspectRatio="none"
            >
              <defs>
                <linearGradient id="sparkArea" x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={palette.accent}
                    stopOpacity={0.38}
                  />
                  <stop
                    offset="100%"
                    stopColor={palette.accent}
                    stopOpacity={0.0}
                  />
                </linearGradient>
              </defs>
              <path
                d={spark.areaPath}
                fill="url(#sparkArea)"
                opacity={sparkProgress}
              />
              <path
                d={spark.linePath}
                fill="none"
                stroke={palette.accent}
                strokeWidth={5}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={spark.totalLength}
                strokeDashoffset={spark.totalLength * (1 - sparkProgress)}
              />
            </svg>
          </div>

          {/* Right Bento Stack */}
          <div
            style={{
              flex: "0.92 1 0",
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            {bentoTiles.map((tile, tIdx) => {
              const tileStart = 6 + tIdx * 6;
              const tileProg = interpolate(
                frame,
                [tileStart, tileStart + 16],
                [0, 1],
                {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                  easing: Easing.bezier(0.16, 1, 0.3, 1),
                },
              );
              const parsed = parseNumericTarget(tile.value);
              const isPureNum =
                typeof tile.value === "number" ||
                /^[-+]?\d*\.?\d+$/.test(
                  String(tile.value).replace(/,/g, "").trim(),
                );
              const displayTileVal = isPureNum
                ? (parsed.target * tileProg).toLocaleString("en-US", {
                    minimumFractionDigits: parsed.inferredDecimals,
                    maximumFractionDigits: parsed.inferredDecimals,
                  })
                : String(tile.value);

              return (
                <div
                  key={tIdx}
                  style={{
                    flex: 1,
                    opacity: interpolate(
                      frame,
                      [tileStart - 2, tileStart + 4],
                      [0, 1],
                      {
                        extrapolateLeft: "clamp",
                        extrapolateRight: "clamp",
                      },
                    ),
                    translate: `0px ${((1 - tileProg) * 16).toFixed(1)}px`,
                    borderRadius: 22,
                    backgroundColor: tile.accent
                      ? hexToRgba(palette.accent, 0.14)
                      : palette.card,
                    border: `1.5px solid ${
                      tile.accent
                        ? hexToRgba(palette.accent, 0.55)
                        : palette.borderStrong
                    }`,
                    padding: "18px 22px",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "center",
                    gap: 6,
                    overflow: "hidden",
                  }}
                >
                  <div
                    style={{
                      fontFamily: MONO_FONT,
                      fontSize: 16,
                      fontWeight: 700,
                      color: tile.accent
                        ? palette.accent
                        : palette.textSecondary,
                      textTransform: "uppercase",
                      letterSpacing: "0.06em",
                    }}
                  >
                    {tile.label}
                  </div>
                  <div
                    style={{
                      fontSize: 48,
                      lineHeight: 1.05,
                      fontWeight: 800,
                      color: palette.textPrimary,
                      fontVariantNumeric: "tabular-nums",
                    }}
                  >
                    {tile.prefix ?? ""}
                    {displayTileVal}
                    {tile.unit ? (
                      <span
                        style={{
                          fontSize: 24,
                          fontWeight: 700,
                          color: palette.accent,
                          marginLeft: 6,
                        }}
                      >
                        {tile.unit}
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    );
  }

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
          <Audio src={staticFile("library/sfx/pop.wav")} volume={0.2} />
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
          boxShadow: `0 28px 72px rgba(0, 0, 0, 0.42), 0 0 64px ${hexToRgba(palette.accent, glowIntensity)}`,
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
                    fontSize: Math.max(
                      24,
                      Math.round(Math.min(72, valueFontSize) * 0.48),
                    ),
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
                  width: `${Math.round(gaugeProgress * 100)}%`,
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
              opacity: sublabelOpacity,
              translate: `0px ${sublabelY}px`,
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
