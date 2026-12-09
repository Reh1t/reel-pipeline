import { measureText } from "@remotion/layout-utils";
import { Audio } from "@remotion/media";
import React, { useMemo } from "react";
import {
  Easing,
  interpolate,
  Sequence,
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
import type { RepoSceneData } from "../types";
import { CursorPointer } from "../kit/components/MotionEffects";

type NormalizedRepoItem = {
  label: string;
  depth: number;
  kind: "dir" | "file";
  note?: string;
  highlight: boolean;
};

function normalizeRepoItems(scene: RepoSceneData): NormalizedRepoItem[] {
  const raw = scene.items ?? scene.files ?? scene.tree ?? [];
  const highlights = new Set(
    (Array.isArray(scene.highlight)
      ? scene.highlight
      : scene.highlight
        ? [scene.highlight]
        : []
    ).map((h) => h.replace(/^\/+|\/+$/g, "")),
  );

  const declaredDirs = new Set<string>();
  for (const entry of raw) {
    const rawPath = typeof entry === "string" ? entry : entry.path;
    const cleaned = rawPath.replace(/^\/+/, "");
    const isDir =
      (typeof entry !== "string" && entry.kind === "dir") ||
      cleaned.endsWith("/");
    if (isDir) {
      declaredDirs.add(cleaned.replace(/\/+$/, ""));
    }
  }

  return raw.map((entry) => {
    const rawPath = typeof entry === "string" ? entry : entry.path;
    const cleaned = rawPath.replace(/^\/+/, "");
    const isDir =
      (typeof entry !== "string" && entry.kind === "dir") ||
      cleaned.endsWith("/");
    const withoutTrailing = isDir ? cleaned.slice(0, -1) : cleaned;
    const parts = withoutTrailing.split("/").filter(Boolean);
    const parentPrefix = parts.slice(0, -1).join("/");
    const hasParentDir =
      parentPrefix.length > 0 && declaredDirs.has(parentPrefix);
    const depth = hasParentDir ? Math.max(0, parts.length - 1) : 0;
    const leaf = parts[parts.length - 1] ?? cleaned;
    const displayBase = hasParentDir ? leaf : withoutTrailing;
    const isHighlighted =
      (typeof entry !== "string" && Boolean(entry.highlight)) ||
      highlights.has(withoutTrailing) ||
      highlights.has(leaf);

    return {
      label: isDir ? `${displayBase}/` : displayBase,
      depth,
      kind: isDir ? "dir" : "file",
      note: typeof entry === "string" ? undefined : entry.note,
      highlight: isHighlighted,
    };
  });
}

const FolderIcon: React.FC<{
  readonly color: string;
  readonly size: number;
}> = ({ color, size }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path
      d="M3 6.5A2.5 2.5 0 0 1 5.5 4h4.17a2.5 2.5 0 0 1 1.77.73l1.06 1.06c.33.33.77.51 1.24.51H18.5A2.5 2.5 0 0 1 21 8.8v8.7A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5v-11Z"
      fill={color}
      fillOpacity={0.22}
      stroke={color}
      strokeWidth={1.8}
    />
  </svg>
);

const FileIcon: React.FC<{ readonly color: string; readonly size: number }> = ({
  color,
  size,
}) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <path
      d="M6.5 3.5h7.17L18.5 8.33V19a1.5 1.5 0 0 1-1.5 1.5h-10.5A1.5 1.5 0 0 1 5 19V5a1.5 1.5 0 0 1 1.5-1.5Z"
      stroke={color}
      strokeWidth={1.8}
    />
    <path d="M13.5 3.5V8.5h5" stroke={color} strokeWidth={1.8} />
  </svg>
);

export const RepoScene: React.FC<{
  readonly scene: RepoSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, palette, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  const repoName = (
    scene.repo ??
    scene.root ??
    scene.name ??
    scene.title ??
    "repository"
  ).trim();
  const branch = (scene.branch ?? "main").trim();
  const items = useMemo(() => normalizeRepoItems(scene), [scene]);

  const { fontSize, rowPaddingY, rowGap } = useMemo(() => {
    const availableBodyHeight = STAGE_HEIGHT - 140;
    for (let size = 26; size >= 13; size -= 1) {
      const padY = size >= 22 ? 10 : size >= 18 ? 7 : 5;
      const gap = size >= 22 ? 8 : size >= 18 ? 6 : 4;
      const lineHeight = Math.round(size * 1.32);
      const noteSize = Math.max(13, size - 5);
      const noteLineHeight = Math.round(noteSize * 1.3);
      let totalHeight = 0;

      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const noteMaxW = item.note ? 240 : 0;
        const indent = Math.min(item.depth, 5) * 28;
        const labelMaxW = Math.max(
          160,
          CONTENT_WIDTH -
            96 -
            indent -
            size -
            16 -
            (item.note ? noteMaxW + 24 : 0),
        );
        const labelW = measureText({
          text: item.label || " ",
          fontFamily: MONO_FONT,
          fontSize: size,
          fontWeight: item.kind === "dir" || item.highlight ? "700" : "500",
        }).width;
        const labelLines = Math.max(1, Math.ceil(labelW / labelMaxW));

        let noteLines = 0;
        if (item.note) {
          const noteW = measureText({
            text: item.note,
            fontFamily: INTER_FONT,
            fontSize: noteSize,
            fontWeight: "600",
          }).width;
          noteLines = Math.max(1, Math.ceil(noteW / (noteMaxW - 20)));
        }

        const innerH = Math.max(
          labelLines * lineHeight,
          item.note ? noteLines * noteLineHeight + 8 : 0,
        );
        totalHeight += innerH + padY * 2 + (i > 0 ? gap : 0);
      }

      if (totalHeight <= availableBodyHeight) {
        return { fontSize: size, rowPaddingY: padY, rowGap: gap };
      }
    }

    return { fontSize: 13, rowPaddingY: 4, rowGap: 4 };
  }, [items]);

  const highlightIndices = useMemo(
    () =>
      items
        .map((item, idx) => (item.highlight ? idx : -1))
        .filter((idx) => idx >= 0),
    [items],
  );
  const highlightIdx = highlightIndices[0] ?? -1;

  const rowPitch = Math.round(fontSize * 1.32) + rowPaddingY * 2 + rowGap;
  const approxCardTop = Math.max(
    60,
    Math.round((STAGE_HEIGHT - (68 + 40 + items.length * rowPitch)) / 2),
  );
  const yForRow = (rowIdx: number) => approxCardTop + 98 + rowIdx * rowPitch;

  const stopFrames = useMemo(() => {
    if (highlightIndices.length === 0) return [];
    if (highlightIndices.length === 1) {
      return [Math.min(30, Math.max(16, Math.round(durationInFrames * 0.34)))];
    }
    const first = Math.max(14, Math.round(durationInFrames * 0.22));
    const last = Math.max(first + 14, Math.round(durationInFrames * 0.78));
    return highlightIndices.map((_, stopIdx) =>
      Math.round(
        first +
          ((last - first) * stopIdx) / Math.max(1, highlightIndices.length - 1),
      ),
    );
  }, [highlightIndices, durationInFrames]);

  let cursorX = 760;
  let cursorY = STAGE_HEIGHT - 120;
  if (highlightIndices.length > 0 && stopFrames.length > 0) {
    if (frame <= stopFrames[0]) {
      cursorX = interpolate(frame, [6, stopFrames[0]], [760, 290], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: Easing.bezier(0.16, 1, 0.3, 1),
      });
      cursorY = interpolate(
        frame,
        [6, stopFrames[0]],
        [STAGE_HEIGHT - 120, yForRow(highlightIndices[0])],
        {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: Easing.bezier(0.16, 1, 0.3, 1),
        },
      );
    } else {
      cursorX = 290;
      cursorY = yForRow(highlightIndices[highlightIndices.length - 1]);
      for (let s = 1; s < stopFrames.length; s++) {
        const moveStart = stopFrames[s - 1] + 6;
        const moveEnd = stopFrames[s];
        if (frame <= moveEnd) {
          cursorY = interpolate(
            frame,
            [moveStart, moveEnd],
            [yForRow(highlightIndices[s - 1]), yForRow(highlightIndices[s])],
            {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: Easing.bezier(0.16, 1, 0.3, 1),
            },
          );
          break;
        }
      }
    }
  }

  const activeClickStop = stopFrames.find(
    (sf) => frame >= sf && frame <= sf + 10,
  );

  const cardOpacity = interpolate(frame, [0, 7], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const cardTranslateY = interpolate(frame, [0, 10], [24, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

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
      {sfxEnabled && stopFrames.length > 0
        ? stopFrames.map((sf, sIdx) => (
            <Sequence key={sIdx} from={sf} durationInFrames={8} layout="none">
              <Audio src={staticFile("library/sfx/click.wav")} volume={0.18} />
            </Sequence>
          ))
        : null}

      <div
        style={{
          opacity: cardOpacity,
          translate: `0px ${cardTranslateY}px`,
          width: "100%",
          maxHeight: STAGE_HEIGHT - 24,
          backgroundColor: palette.card,
          border: `1.5px solid ${hexToRgba(palette.accent, 0.35)}`,
          borderRadius: 24,
          boxShadow: palette.isLight
            ? "0 16px 34px rgba(15, 23, 42, 0.12)"
            : "0 20px 44px rgba(0, 0, 0, 0.45)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Repo Header */}
        <div
          style={{
            height: 68,
            padding: "0 26px",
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
              display: "flex",
              alignItems: "center",
              gap: 12,
              minWidth: 0,
              flex: 1,
            }}
          >
            <FolderIcon color={palette.accent} size={26} />
            <span
              style={{
                fontFamily: MONO_FONT,
                fontSize: 23,
                fontWeight: 700,
                color: palette.textPrimary,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
            >
              {repoName}
            </span>
          </div>
          <div
            style={{
              padding: "6px 14px",
              borderRadius: 999,
              backgroundColor: hexToRgba(palette.accent, 0.14),
              border: `1px solid ${hexToRgba(palette.accent, 0.4)}`,
              color: palette.accent,
              fontFamily: MONO_FONT,
              fontSize: 17,
              fontWeight: 600,
              flexShrink: 0,
            }}
          >
            {branch}
          </div>
        </div>

        {/* File Tree */}
        <div
          style={{
            padding: "20px 24px",
            display: "flex",
            flexDirection: "column",
            gap: rowGap,
            overflow: "hidden",
          }}
        >
          {items.map((item, idx) => {
            const start = 3 + idx * 3;
            const opacity = interpolate(frame, [start, start + 6], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            const translateX = interpolate(frame, [start, start + 8], [18, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: Easing.bezier(0.16, 1, 0.3, 1),
            });

            const hlPosition = highlightIndices.indexOf(idx);
            const itemClickFrame =
              hlPosition >= 0 ? (stopFrames[hlPosition] ?? 16) : 16;
            const activeHighlight = item.highlight && frame >= itemClickFrame;

            return (
              <div
                key={`${idx}-${item.label}`}
                style={{
                  opacity,
                  translate: `${translateX}px 0px`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 14,
                  padding: `${rowPaddingY}px 16px`,
                  paddingLeft: 16 + Math.min(item.depth, 5) * 28,
                  borderRadius: 12,
                  backgroundColor: item.highlight
                    ? hexToRgba(palette.accent, activeHighlight ? 0.2 : 0.12)
                    : palette.cardElevated,
                  border: item.highlight
                    ? `1.5px solid ${hexToRgba(palette.accent, activeHighlight ? 0.85 : 0.45)}`
                    : `1px solid ${palette.border}`,
                  minWidth: 0,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    minWidth: 0,
                    flex: 1,
                  }}
                >
                  <div style={{ flexShrink: 0 }}>
                    {item.kind === "dir" ? (
                      <FolderIcon color={palette.accent} size={fontSize + 2} />
                    ) : (
                      <FileIcon
                        color={
                          item.highlight
                            ? palette.accent
                            : palette.textSecondary
                        }
                        size={fontSize}
                      />
                    )}
                  </div>
                  <span
                    style={{
                      fontFamily: MONO_FONT,
                      fontSize,
                      fontWeight:
                        item.kind === "dir" || item.highlight ? 700 : 500,
                      color: item.highlight
                        ? palette.textPrimary
                        : item.kind === "dir"
                          ? palette.textPrimary
                          : palette.textSecondary,
                      overflowWrap: "anywhere",
                      wordBreak: "break-word",
                      minWidth: 0,
                    }}
                  >
                    {item.label}
                  </span>
                </div>

                {item.note ? (
                  <span
                    style={{
                      fontFamily: INTER_FONT,
                      fontSize: Math.max(13, fontSize - 5),
                      lineHeight: 1.3,
                      fontWeight: 600,
                      color: item.highlight
                        ? palette.accent
                        : palette.textMuted,
                      backgroundColor: palette.border,
                      padding: "4px 10px",
                      borderRadius: 8,
                      maxWidth: 240,
                      textAlign: "right",
                      whiteSpace: "normal",
                      overflowWrap: "anywhere",
                      wordBreak: "break-word",
                      flexShrink: 0,
                    }}
                  >
                    {item.note}
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {highlightIdx >= 0 ? (
        <CursorPointer
          x={cursorX}
          y={cursorY}
          clicking={activeClickStop !== undefined}
          clickProgress={
            activeClickStop !== undefined ? (frame - activeClickStop) / 10 : 0
          }
          accent={palette.accent}
          opacity={interpolate(frame, [6, 10], [0, 1], {
            extrapolateLeft: "clamp",
            extrapolateRight: "clamp",
          })}
        />
      ) : null}
    </div>
  );
};
