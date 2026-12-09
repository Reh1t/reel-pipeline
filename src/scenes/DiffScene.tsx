import React, { useMemo } from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { INTER_FONT, MONO_FONT } from "../fonts";
import {
  CONTENT_WIDTH,
  hexToRgba,
  type ResolvedPalette,
  STAGE_HEIGHT,
} from "../theme";
import type { DiffSceneData } from "../types";
import { fitMonospaceLinesFontSize } from "../kit/utils/fitTextBlock";

type NormalizedDiffLine = {
  kind: "add" | "remove" | "context";
  code: string;
  lineNumber?: number;
};

function normalizeDiffLines(scene: DiffSceneData): NormalizedDiffLine[] {
  if (scene.lines && scene.lines.length > 0) {
    return scene.lines.map((item) => {
      if (typeof item === "string") {
        if (item.startsWith("+")) {
          return { kind: "add", code: item.slice(1) };
        }
        if (item.startsWith("-")) {
          return { kind: "remove", code: item.slice(1) };
        }
        return {
          kind: "context",
          code: item.startsWith(" ") ? item.slice(1) : item,
        };
      }
      return {
        kind: item.type ?? "context",
        code: item.code,
        lineNumber: item.lineNumber,
      };
    });
  }

  const combined: NormalizedDiffLine[] = [];
  for (const code of scene.removed ?? []) {
    combined.push({ kind: "remove", code });
  }
  for (const code of scene.added ?? []) {
    combined.push({ kind: "add", code });
  }
  return combined;
}

export const DiffScene: React.FC<{
  readonly scene: DiffSceneData;
  readonly palette: ResolvedPalette;
}> = ({ scene, palette }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const normalized = useMemo(() => normalizeDiffLines(scene), [scene]);

  const codeColumnWidth = CONTENT_WIDTH - 130;
  const maxBodyHeight = STAGE_HEIGHT - 140;

  const fitted = useMemo(
    () =>
      fitMonospaceLinesFontSize({
        lines: normalized.map((l) => l.code || " "),
        fontFamily: MONO_FONT,
        fontWeight: "500",
        maxWidth: codeColumnWidth,
        maxHeight: maxBodyHeight,
        maxFontSize: 27,
        minFontSize: 14,
        lineHeightRatio: 1.4,
        rowPaddingY: 14,
      }),
    [normalized, codeColumnWidth, maxBodyHeight],
  );

  const cardOpacity = interpolate(frame, [0, 7], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const cardTranslateY = interpolate(frame, [0, 10], [24, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const addCount = normalized.filter((l) => l.kind === "add").length;
  const removeCount = normalized.filter((l) => l.kind === "remove").length;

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
          translate: `0px ${cardTranslateY}px`,
          width: "100%",
          maxHeight: STAGE_HEIGHT - 24,
          backgroundColor: palette.card,
          border: `1.5px solid ${hexToRgba(palette.accent, 0.34)}`,
          borderRadius: 24,
          boxShadow: palette.isLight
            ? "0 16px 34px rgba(15, 23, 42, 0.12)"
            : "0 20px 44px rgba(0, 0, 0, 0.45)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* File header */}
        <div
          style={{
            height: 60,
            padding: "0 24px",
            backgroundColor: palette.cardElevated,
            borderBottom: `1px solid ${palette.border}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
            flexShrink: 0,
            fontFamily: INTER_FONT,
          }}
        >
          <div
            style={{
              fontFamily: MONO_FONT,
              fontSize: 20,
              fontWeight: 600,
              color: palette.textPrimary,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {scene.filename ?? scene.file ?? "patch.diff"}
          </div>
          <div
            style={{
              display: "flex",
              gap: 10,
              flexShrink: 0,
              fontSize: 18,
              fontWeight: 700,
            }}
          >
            <span style={{ color: palette.diffAddText }}>+{addCount}</span>
            <span style={{ color: palette.diffRemoveText }}>
              -{removeCount}
            </span>
          </div>
        </div>

        {/* Diff lines */}
        <div
          style={{
            padding: "16px 0",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          {normalized.map((line, idx) => {
            const lineStart = 3 + idx * 3;
            const lineOpacity = interpolate(
              frame,
              [lineStart, lineStart + 6],
              [0, 1],
              {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              },
            );
            const slideX = interpolate(
              frame,
              [lineStart, lineStart + 8],
              [14, 0],
              {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
                easing: Easing.bezier(0.16, 1, 0.3, 1),
              },
            );

            const isAdd = line.kind === "add";
            const isRemove = line.kind === "remove";
            const strikeFrame = Math.max(
              16,
              Math.round(durationInFrames * 0.34),
            );
            const addGlowFrame = Math.max(
              20,
              Math.round(durationInFrames * 0.45),
            );
            const strikeProgress = isRemove
              ? interpolate(frame, [strikeFrame, strikeFrame + 8], [0, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                })
              : 0;
            const addHighlight = isAdd
              ? interpolate(frame, [addGlowFrame, addGlowFrame + 10], [0, 1], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                })
              : 0;
            const bgColor = isAdd
              ? addHighlight > 0.2
                ? hexToRgba(palette.diffAddText, 0.14 + addHighlight * 0.08)
                : palette.diffAddBg
              : isRemove
                ? palette.diffRemoveBg
                : "transparent";
            const borderColor = isAdd
              ? palette.diffAddBorder
              : isRemove
                ? palette.diffRemoveBorder
                : "transparent";
            const glyph = isAdd ? "+" : isRemove ? "-" : " ";
            const glyphColor = isAdd
              ? palette.diffAddText
              : isRemove
                ? palette.diffRemoveText
                : palette.textMuted;
            const codeColor = palette.isLight
              ? palette.textPrimary
              : isAdd
                ? "#ECFDF5"
                : isRemove
                  ? "#FEF2F2"
                  : palette.textSecondary;

            return (
              <div
                key={idx}
                style={{
                  opacity:
                    lineOpacity * (isRemove ? 1 - strikeProgress * 0.38 : 1),
                  translate: `${slideX}px 0px`,
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 14,
                  padding: "7px 24px",
                  backgroundColor: bgColor,
                  borderLeft: `${isAdd && addHighlight > 0.3 ? 7 : 5}px solid ${borderColor}`,
                  fontFamily: MONO_FONT,
                  fontSize: fitted.fontSize,
                  lineHeight: `${fitted.lineHeight}px`,
                }}
              >
                <span
                  style={{
                    width: 28,
                    textAlign: "right",
                    color: palette.textMuted,
                    flexShrink: 0,
                    userSelect: "none",
                  }}
                >
                  {line.lineNumber ?? idx + 1}
                </span>
                <span
                  style={{
                    width: 18,
                    color: glyphColor,
                    fontWeight: 700,
                    flexShrink: 0,
                  }}
                >
                  {glyph}
                </span>
                <span
                  style={{
                    color: codeColor,
                    textDecoration:
                      isRemove && strikeProgress > 0.5
                        ? "line-through"
                        : "none",
                    whiteSpace: "pre-wrap",
                    overflowWrap: "anywhere",
                    wordBreak: "break-word",
                    minWidth: 0,
                    flex: 1,
                  }}
                >
                  {line.code || " "}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
