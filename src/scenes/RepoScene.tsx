import { measureText } from "@remotion/layout-utils";
import React, { useMemo } from "react";
import { Easing, interpolate, useCurrentFrame } from "remotion";
import { INTER_FONT, MONO_FONT } from "../fonts";
import { CONTENT_WIDTH, hexToRgba, STAGE_HEIGHT, THEME } from "../theme";
import type { RepoSceneData } from "../types";

type NormalizedRepoItem = {
  label: string;
  depth: number;
  kind: "dir" | "file";
  note?: string;
  highlight: boolean;
};

function normalizeRepoItems(scene: RepoSceneData): NormalizedRepoItem[] {
  const raw = scene.items ?? scene.files ?? scene.tree ?? [];
  return raw.map((entry) => {
    if (typeof entry === "string") {
      const cleaned = entry.replace(/^\/+/, "");
      const isDir = cleaned.endsWith("/");
      const withoutTrailing = isDir ? cleaned.slice(0, -1) : cleaned;
      const parts = withoutTrailing.split("/").filter(Boolean);
      const depth = Math.max(0, parts.length - 1);
      const leaf = parts[parts.length - 1] ?? cleaned;
      return {
        label: isDir ? `${leaf}/` : leaf,
        depth,
        kind: isDir ? "dir" : "file",
        highlight: false,
      };
    }

    const cleaned = entry.path.replace(/^\/+/, "");
    const isDir = entry.kind === "dir" || cleaned.endsWith("/");
    const withoutTrailing = isDir ? cleaned.slice(0, -1) : cleaned;
    const parts = withoutTrailing.split("/").filter(Boolean);
    const depth = Math.max(0, parts.length - 1);
    const leaf = parts[parts.length - 1] ?? cleaned;

    return {
      label: isDir ? `${leaf}/` : leaf,
      depth,
      kind: isDir ? "dir" : "file",
      note: entry.note,
      highlight: Boolean(entry.highlight),
    };
  });
}

const FolderIcon: React.FC<{ readonly color: string; readonly size: number }> = ({
  color,
  size,
}) => (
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
  readonly accent: string;
}> = ({ scene, accent }) => {
  const frame = useCurrentFrame();

  const repoName = (scene.repo ?? scene.name ?? scene.title ?? "repository").trim();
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
          CONTENT_WIDTH - 96 - indent - size - 16 - (item.note ? noteMaxW + 24 : 0),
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

  const cardOpacity = interpolate(frame, [0, 8], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const cardTranslateY = interpolate(frame, [0, 12], [24, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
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
          translate: `0px ${cardTranslateY}px`,
          width: "100%",
          maxHeight: STAGE_HEIGHT - 24,
          backgroundColor: THEME.surface,
          border: `1.5px solid ${hexToRgba(accent, 0.32)}`,
          borderRadius: 24,
          boxShadow: "0 24px 60px rgba(0, 0, 0, 0.55)",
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
              display: "flex",
              alignItems: "center",
              gap: 12,
              minWidth: 0,
              flex: 1,
            }}
          >
            <FolderIcon color={accent} size={26} />
            <span
              style={{
                fontFamily: MONO_FONT,
                fontSize: 23,
                fontWeight: 700,
                color: THEME.textPrimary,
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
              backgroundColor: hexToRgba(accent, 0.14),
              border: `1px solid ${hexToRgba(accent, 0.4)}`,
              color: accent,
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
            const opacity = interpolate(frame, [start, start + 7], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            const translateX = interpolate(frame, [start, start + 8], [18, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
              easing: Easing.bezier(0.16, 1, 0.3, 1),
            });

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
                    ? hexToRgba(accent, 0.14)
                    : "rgba(255, 255, 255, 0.025)",
                  border: item.highlight
                    ? `1px solid ${hexToRgba(accent, 0.42)}`
                    : "1px solid rgba(255, 255, 255, 0.05)",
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
                      <FolderIcon color={accent} size={fontSize + 2} />
                    ) : (
                      <FileIcon
                        color={item.highlight ? accent : THEME.textSecondary}
                        size={fontSize}
                      />
                    )}
                  </div>
                  <span
                    style={{
                      fontFamily: MONO_FONT,
                      fontSize,
                      fontWeight: item.kind === "dir" || item.highlight ? 700 : 500,
                      color: item.highlight
                        ? THEME.textPrimary
                        : item.kind === "dir"
                          ? "#E2E8F0"
                          : THEME.textSecondary,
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
                      color: item.highlight ? accent : THEME.textMuted,
                      backgroundColor: "rgba(255, 255, 255, 0.04)",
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
    </div>
  );
};
