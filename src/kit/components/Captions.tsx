import React, { useMemo } from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { INTER_FONT } from "../../fonts";
import {
  CAPTION_MAX_HEIGHT,
  CAPTION_TOP,
  CONTENT_WIDTH,
  hexToRgba,
  type ResolvedPalette,
  SAFE_SIDE,
} from "../../theme";
import type { CaptionStyle, WordTimingEntry } from "../../types";
import { fitWrappedText } from "../utils/fitTextBlock";

type WordTiming = {
  word: string;
  startFrame: number;
  endFrame: number;
};

type CaptionPage = {
  words: WordTiming[];
  startFrame: number;
  endFrame: number;
};

function buildCaptionPages(
  text: string,
  speechFrames: number,
  fps: number,
  maxWordsPerPage = 10,
  wordTimings?: WordTimingEntry[],
): CaptionPage[] {
  let timedWords: WordTiming[] = [];

  if (wordTimings && wordTimings.length > 0) {
    timedWords = wordTimings
      .filter((entry) => entry && entry.word.trim().length > 0)
      .map((entry) => {
        const startFrame = Math.max(0, entry.start * fps);
        const endFrame = Math.max(startFrame + 1, entry.end * fps);
        return {
          word: entry.word.trim(),
          startFrame,
          endFrame,
        };
      });
  }

  if (timedWords.length === 0) {
    const rawWords = text.trim().split(/\s+/).filter(Boolean);
    if (rawWords.length === 0) {
      return [];
    }

    const weights = rawWords.map(
      (w) => Math.max(2, w.replace(/[^a-zA-Z0-9]/g, "").length) + 2,
    );
    const totalWeight = weights.reduce((a, b) => a + b, 0);

    let cursor = 0;
    for (let i = 0; i < rawWords.length; i++) {
      const share = (weights[i] / totalWeight) * speechFrames;
      const startFrame = cursor;
      const endFrame =
        i === rawWords.length - 1 ? speechFrames : cursor + share;
      timedWords.push({
        word: rawWords[i],
        startFrame,
        endFrame,
      });
      cursor = endFrame;
    }
  }

  if (timedWords.length <= maxWordsPerPage) {
    return [
      {
        words: timedWords,
        startFrame: 0,
        endFrame: Math.max(
          speechFrames,
          timedWords[timedWords.length - 1].endFrame,
        ),
      },
    ];
  }

  const pageCount = Math.ceil(timedWords.length / maxWordsPerPage);
  const perPage = Math.ceil(timedWords.length / pageCount);
  const pages: CaptionPage[] = [];

  for (let i = 0; i < timedWords.length; i += perPage) {
    const slice = timedWords.slice(i, i + perPage);
    pages.push({
      words: slice,
      startFrame: i === 0 ? 0 : slice[0].startFrame,
      endFrame: slice[slice.length - 1].endFrame,
    });
  }

  // Close inter-page gaps cleanly so breath pauses never jump to the final page
  for (let i = 0; i < pages.length - 1; i++) {
    pages[i].endFrame = Math.max(
      pages[i].endFrame,
      pages[i + 1].startFrame - 0.001,
    );
  }
  pages[pages.length - 1].endFrame = Math.max(
    pages[pages.length - 1].endFrame,
    speechFrames,
  );

  return pages;
}

export const Captions: React.FC<{
  readonly text: string;
  readonly audioDurationSeconds?: number;
  readonly wordTimings?: WordTimingEntry[];
  readonly palette: ResolvedPalette;
  readonly captionStyle?: CaptionStyle;
  /** Opt-in: move the caption box (default CAPTION_TOP, the platform-safe slot). */
  readonly top?: number;
}> = ({
  text,
  audioDurationSeconds,
  wordTimings,
  palette,
  captionStyle = "pill",
  top = CAPTION_TOP,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const speechFrames = useMemo(() => {
    if (audioDurationSeconds && audioDurationSeconds > 0) {
      return Math.max(
        10,
        Math.min(durationInFrames, Math.round(audioDurationSeconds * fps)),
      );
    }
    return Math.max(10, durationInFrames - Math.round(0.3 * fps));
  }, [audioDurationSeconds, durationInFrames, fps]);

  const maxWords = captionStyle === "minimal" ? 8 : 10;
  const pages = useMemo(
    () => buildCaptionPages(text, speechFrames, fps, maxWords, wordTimings),
    [text, speechFrames, fps, maxWords, wordTimings],
  );

  const activePage =
    pages.length > 0
      ? (pages.find((p) => frame >= p.startFrame && frame <= p.endFrame) ??
        pages[pages.length - 1])
      : null;

  const pageText = activePage
    ? activePage.words.map((w) => w.word).join(" ")
    : "";

  const fitted = useMemo(
    () =>
      fitWrappedText({
        text: pageText || " ",
        fontFamily: INTER_FONT,
        fontWeight: "700",
        maxWidth: CONTENT_WIDTH - 160,
        maxHeight: CAPTION_MAX_HEIGHT - 64,
        maxFontSize: captionStyle === "minimal" ? 46 : 42,
        minFontSize: 22,
        lineHeightRatio: 1.38,
      }),
    [pageText, captionStyle],
  );

  if (!activePage) {
    return null;
  }

  const entranceOpacity = interpolate(frame, [0, 5], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const isMinimal = captionStyle === "minimal";
  const isKinetic = captionStyle === "kinetic";
  const isBlock = captionStyle === "block";

  return (
    <div
      style={{
        position: "absolute",
        top,
        left: SAFE_SIDE,
        width: CONTENT_WIDTH,
        height: CAPTION_MAX_HEIGHT, // 1196..1492px -> centered at 1344px (70% of 1920px)
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        pointerEvents: "none",
        zIndex: 10,
      }}
    >
      <div
        style={{
          opacity: entranceOpacity,
          maxWidth: CONTENT_WIDTH,
          maxHeight: CAPTION_MAX_HEIGHT,
          padding: isMinimal
            ? "12px 24px"
            : isBlock
              ? "20px 30px"
              : "22px 32px",
          borderRadius: 24,
          backgroundColor: isMinimal
            ? "transparent"
            : isBlock
              ? "rgba(9, 13, 22, 0.88)"
              : palette.captionBg,
          border: isMinimal
            ? "none"
            : isBlock
              ? "1.5px solid rgba(255, 255, 255, 0.16)"
              : `1.5px solid ${palette.captionBorder}`,
          boxShadow: isMinimal ? "none" : "0 18px 48px rgba(0, 0, 0, 0.42)",
          fontFamily: INTER_FONT,
          fontSize: fitted.fontSize,
          lineHeight: `${fitted.lineHeight}px`,
          fontWeight: isMinimal || isBlock ? 900 : 700,
          textTransform: isBlock ? "uppercase" : undefined,
          letterSpacing: isBlock ? "-0.015em" : undefined,
          textAlign: "center",
          overflowWrap: "anywhere",
          wordBreak: "break-word",
          overflow: "hidden",
          textShadow: isMinimal
            ? palette.isLight
              ? "0 2px 12px rgba(255, 255, 255, 0.85)"
              : "0 4px 18px rgba(0, 0, 0, 0.9)"
            : undefined,
        }}
      >
        {activePage.words.map((item, idx) => {
          const isCurrent = frame >= item.startFrame && frame <= item.endFrame;
          const isSpoken = frame > item.endFrame;

          const activeColor = isBlock
            ? "#FACC15"
            : palette.mode === "accent"
              ? "#FDE047"
              : palette.accent;
          const baseTextColor = isBlock
            ? "#FFFFFF"
            : isMinimal
              ? palette.textPrimary
              : palette.captionText;
          const pendingColor = isBlock
            ? "rgba(255, 255, 255, 0.56)"
            : isMinimal
              ? palette.isLight
                ? "rgba(15, 23, 42, 0.42)"
                : "rgba(248, 250, 252, 0.52)"
              : palette.captionMutedText;

          const wordScale =
            (isKinetic || isBlock) && isCurrent
              ? interpolate(
                  frame,
                  [
                    item.startFrame,
                    Math.min(item.endFrame, item.startFrame + 4),
                  ],
                  [isBlock ? 1.09 : 1.14, isBlock ? 1.02 : 1.04],
                  { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
                )
              : 1;

          return (
            <span
              key={`${idx}-${item.word}`}
              style={{
                color:
                  isBlock && isCurrent
                    ? "#090D16"
                    : isCurrent
                      ? activeColor
                      : isSpoken
                        ? baseTextColor
                        : pendingColor,
                backgroundColor:
                  isBlock && isCurrent
                    ? activeColor
                    : isCurrent && !isMinimal
                      ? hexToRgba(activeColor, 0.18)
                      : "transparent",
                borderRadius: isBlock ? 10 : 8,
                padding:
                  isBlock && isCurrent
                    ? "2px 10px"
                    : isCurrent && !isMinimal
                      ? "2px 6px"
                      : "2px 2px",
                marginRight: idx < activePage.words.length - 1 ? 8 : 0,
                display: "inline-block",
                scale: `${wordScale}`,
              }}
            >
              {item.word}
            </span>
          );
        })}
      </div>
    </div>
  );
};
