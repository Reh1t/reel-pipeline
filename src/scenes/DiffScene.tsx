import React, { useMemo } from "react";
import { Easing, interpolate, useCurrentFrame } from "remotion";
import { INTER_FONT, MONO_FONT } from "../fonts";
import { CONTENT_WIDTH, hexToRgba, STAGE_HEIGHT, THEME } from "../theme";
import type { DiffSceneData } from "../types";
import { fitMonospaceLinesFontSize } from "../utils/fitTextBlock";

type NormalizedDiffLine = {
  kind: "add" | "remove" | "context";
  code: string;
  lineNumber?: number;
};

function normalizeDiffLines(
  lines: DiffSceneData["lines"],
): NormalizedDiffLine[] {
  return lines.map((item) => {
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

export const DiffScene: React.FC<{
  readonly scene: DiffSceneData;
  readonly accent: string;
}> = ({ scene, accent }) => {
  const frame = useCurrentFrame();

  const normalized = useMemo(
    () => normalizeDiffLines(scene.lines ?? []),
    [scene.lines],
  );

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

  const cardOpacity = interpolate(frame, [0, 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const cardTranslateY = interpolate(frame, [0, 12], [24, 0], {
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
          backgroundColor: "#0B0F18",
          border: `1.5px solid ${hexToRgba(accent, 0.3)}`,
          borderRadius: 24,
          boxShadow: "0 24px 60px rgba(0, 0, 0, 0.55)",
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
            backgroundColor: THEME.surfaceElevated,
            borderBottom: `1px solid ${THEME.border}`,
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
              color: THEME.textPrimary,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {scene.filename ?? "patch.diff"}
          </div>
          <div style={{ display: "flex", gap: 10, flexShrink: 0, fontSize: 18, fontWeight: 700 }}>
            <span style={{ color: THEME.diffAddText }}>+{addCount}</span>
            <span style={{ color: THEME.diffRemoveText }}>-{removeCount}</span>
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
            const lineStart = 3 + idx * 2;
            const lineOpacity = interpolate(
              frame,
              [lineStart, lineStart + 6],
              [0, 1],
              {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              },
            );

            const isAdd = line.kind === "add";
            const isRemove = line.kind === "remove";
            const bgColor = isAdd
              ? THEME.diffAddBg
              : isRemove
                ? THEME.diffRemoveBg
                : "transparent";
            const borderColor = isAdd
              ? THEME.diffAddBorder
              : isRemove
                ? THEME.diffRemoveBorder
                : "transparent";
            const glyph = isAdd ? "+" : isRemove ? "-" : " ";
            const glyphColor = isAdd
              ? THEME.diffAddText
              : isRemove
                ? THEME.diffRemoveText
                : THEME.textMuted;
            const codeColor = isAdd
              ? "#ECFDF5"
              : isRemove
                ? "#FEF2F2"
                : THEME.textSecondary;

            return (
              <div
                key={idx}
                style={{
                  opacity: lineOpacity,
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 14,
                  padding: "7px 24px",
                  backgroundColor: bgColor,
                  borderLeft: `5px solid ${borderColor}`,
                  fontFamily: MONO_FONT,
                  fontSize: fitted.fontSize,
                  lineHeight: `${fitted.lineHeight}px`,
                }}
              >
                <span
                  style={{
                    width: 28,
                    textAlign: "right",
                    color: THEME.textMuted,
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
