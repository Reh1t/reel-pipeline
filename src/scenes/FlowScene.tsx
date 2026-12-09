import { Audio } from "@remotion/media";
import { evolvePath } from "@remotion/paths";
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
import type { FlowSceneData, FlowStepObject } from "../types";
import { fitWrappedText } from "../kit/utils/fitTextBlock";

function normalizeFlowSteps(scene: FlowSceneData): FlowStepObject[] {
  const raw = scene.steps ?? scene.nodes ?? scene.boxes ?? [];
  return raw.map((entry) =>
    typeof entry === "string" ? { label: entry } : entry,
  );
}

const VerticalArrow: React.FC<{
  readonly progress: number;
  readonly accent: string;
  readonly height: number;
}> = ({ progress, accent, height }) => {
  const lineEndY = Math.max(12, height - 10);
  const linePath = `M 18 2 L 18 ${lineEndY}`;
  const evolved = evolvePath(progress, linePath);

  return (
    <svg
      width={36}
      height={height}
      viewBox={`0 0 36 ${height}`}
      style={{ flexShrink: 0, opacity: progress > 0.03 ? 1 : 0 }}
    >
      <path
        d={linePath}
        fill="none"
        stroke={accent}
        strokeWidth={3.5}
        strokeLinecap="round"
        strokeDasharray={evolved.strokeDasharray}
        strokeDashoffset={evolved.strokeDashoffset}
      />
      <path
        d={`M 9 ${height - 14} L 18 ${height - 3} L 27 ${height - 14}`}
        fill="none"
        stroke={accent}
        strokeWidth={3.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={progress > 0.65 ? (progress - 0.65) / 0.35 : 0}
      />
    </svg>
  );
};

export const FlowScene: React.FC<{
  readonly scene: FlowSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, palette, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const steps = useMemo(() => normalizeFlowSteps(scene), [scene]);
  const title = scene.title?.trim();

  const titleFit = useMemo(
    () =>
      title
        ? fitWrappedText({
            text: title,
            fontFamily: INTER_FONT,
            fontWeight: "800",
            maxWidth: CONTENT_WIDTH - 40,
            maxHeight: 96,
            maxFontSize: 40,
            minFontSize: 20,
            lineHeightRatio: 1.18,
          })
        : null,
    [title],
  );

  const count = Math.max(1, steps.length);
  const titleReserve = titleFit
    ? titleFit.lineCount * titleFit.lineHeight + 20
    : 0;
  const availableHeight = STAGE_HEIGHT - 36 - titleReserve;
  const arrowHeight = count <= 3 ? 40 : count === 4 ? 32 : 24;
  const totalArrowHeight = Math.max(0, count - 1) * arrowHeight;
  const maxBoxHeight = Math.max(
    64,
    Math.floor((availableHeight - totalArrowHeight - (count - 1) * 8) / count),
  );

  const labelFontSize = Math.max(
    20,
    Math.min(34, Math.floor(maxBoxHeight * 0.32)),
  );
  const detailFontSize = Math.max(
    15,
    Math.min(22, Math.floor(labelFontSize * 0.68)),
  );
  const boxPaddingY = Math.max(
    10,
    Math.min(24, Math.floor(maxBoxHeight * 0.16)),
  );

  const stepLayouts = useMemo(
    () =>
      steps.map((step) => {
        const innerBoxHeight = Math.max(36, maxBoxHeight - boxPaddingY * 2);
        const detailFit = step.detail
          ? fitWrappedText({
              text: step.detail,
              fontFamily: INTER_FONT,
              fontWeight: "500",
              maxWidth: CONTENT_WIDTH - 150,
              maxHeight: Math.max(24, Math.floor(innerBoxHeight * 0.44)),
              maxFontSize: detailFontSize,
              minFontSize: 14,
              lineHeightRatio: 1.25,
            })
          : null;
        const detailReserve = detailFit
          ? detailFit.lineCount * detailFit.lineHeight + 6
          : 0;
        const labelFit = fitWrappedText({
          text: step.label,
          fontFamily: INTER_FONT,
          fontWeight: "700",
          maxWidth: CONTENT_WIDTH - 150,
          maxHeight: Math.max(24, innerBoxHeight - detailReserve),
          maxFontSize: labelFontSize,
          minFontSize: 14,
          lineHeightRatio: 1.2,
        });
        return { labelFit, detailFit };
      }),
    [steps, maxBoxHeight, boxPaddingY, detailFontSize, labelFontSize],
  );

  // Sequential step stagger tied to active narration duration
  const speechFrames = Math.max(24, durationInFrames - Math.round(0.3 * fps));
  const stepSpacing = Math.max(
    6,
    Math.min(14, Math.floor((speechFrames * 0.65) / count)),
  );
  const activeStepIdx = Math.min(
    count - 1,
    Math.max(0, Math.floor(frame / stepSpacing)),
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
        gap: 8,
        fontFamily: INTER_FONT,
        overflow: "hidden",
      }}
    >
      {sfxEnabled
        ? steps.map((_, idx) =>
            idx > 0 ? (
              <Sequence
                key={`flow-sfx-${idx}`}
                from={idx * stepSpacing}
                durationInFrames={8}
                layout="none"
              >
                <Audio src={staticFile("library/sfx/pop.wav")} volume={0.15} />
              </Sequence>
            ) : null,
          )
        : null}

      {title && titleFit ? (
        <div
          style={{
            fontSize: titleFit.fontSize,
            lineHeight: `${titleFit.lineHeight}px`,
            fontWeight: 800,
            color: palette.textPrimary,
            marginBottom: 12,
            textAlign: "center",
            maxWidth: CONTENT_WIDTH - 40,
            overflowWrap: "anywhere",
            wordBreak: "break-word",
          }}
        >
          {title}
        </div>
      ) : null}

      {steps.map((step, idx) => {
        const boxStart = idx * stepSpacing;
        const boxSpring = spring({
          frame: Math.max(0, frame - boxStart),
          fps,
          config: { damping: 14, stiffness: 170 },
        });
        const boxOpacity = interpolate(
          frame,
          [boxStart, boxStart + 6],
          [0, 1],
          {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          },
        );
        const arrowProgress = interpolate(
          frame,
          [boxStart + 3, boxStart + Math.max(8, stepSpacing)],
          [0, 1],
          {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
            easing: Easing.bezier(0.16, 1, 0.3, 1),
          },
        );

        const isCurrent = idx === activeStepIdx;
        const isAccented =
          step.accent ?? (isCurrent || idx === steps.length - 1);
        const { labelFit, detailFit } = stepLayouts[idx];

        return (
          <React.Fragment key={`${idx}-${step.label}`}>
            <div
              style={{
                opacity: boxOpacity,
                scale: `${0.92 + boxSpring * 0.08}`,
                width: "100%",
                maxWidth: CONTENT_WIDTH - 40,
                maxHeight: maxBoxHeight,
                padding: `${boxPaddingY}px 28px`,
                borderRadius: 20,
                backgroundColor: isAccented
                  ? hexToRgba(palette.accent, isCurrent ? 0.2 : 0.13)
                  : palette.card,
                border: `1.5px solid ${
                  isAccented ? palette.accent : palette.borderStrong
                }`,
                boxShadow: isCurrent
                  ? `0 18px 42px ${hexToRgba(palette.accent, 0.2)}`
                  : "0 14px 34px rgba(0, 0, 0, 0.28)",
                display: "flex",
                alignItems: "center",
                gap: 18,
                boxSizing: "border-box",
                overflow: "hidden",
              }}
            >
              {/* Step index badge */}
              <div
                style={{
                  width: Math.max(34, labelFit.fontSize + 12),
                  height: Math.max(34, labelFit.fontSize + 12),
                  borderRadius: 12,
                  backgroundColor: isAccented
                    ? palette.accent
                    : hexToRgba(palette.accent, 0.16),
                  color: isAccented ? palette.onAccent : palette.accent,
                  fontSize: Math.max(16, Math.round(labelFit.fontSize * 0.72)),
                  fontWeight: 800,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                {idx + 1}
              </div>

              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                  minWidth: 0,
                  flex: 1,
                }}
              >
                <div
                  style={{
                    fontSize: labelFit.fontSize,
                    lineHeight: `${labelFit.lineHeight}px`,
                    fontWeight: 700,
                    color: palette.textPrimary,
                    overflowWrap: "anywhere",
                    wordBreak: "break-word",
                  }}
                >
                  {step.label}
                </div>
                {step.detail && detailFit ? (
                  <div
                    style={{
                      fontSize: detailFit.fontSize,
                      lineHeight: `${detailFit.lineHeight}px`,
                      fontWeight: 500,
                      color: palette.textSecondary,
                      overflowWrap: "anywhere",
                      wordBreak: "break-word",
                    }}
                  >
                    {step.detail}
                  </div>
                ) : null}
              </div>
            </div>

            {idx < steps.length - 1 ? (
              <VerticalArrow
                progress={arrowProgress}
                accent={palette.accent}
                height={arrowHeight}
              />
            ) : null}
          </React.Fragment>
        );
      })}
    </div>
  );
};
