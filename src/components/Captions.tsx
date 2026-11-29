import React, { useMemo } from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { INTER_FONT } from "../fonts";
import {
  CAPTION_MAX_HEIGHT,
  CAPTION_TOP,
  CONTENT_WIDTH,
  hexToRgba,
  SAFE_SIDE,
  THEME,
} from "../theme";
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
  maxWordsPerPage = 12,
): CaptionPage[] {
  const rawWords = text.trim().split(/\s+/).filter(Boolean);
  if (rawWords.length === 0) {
    return [];
  }

  // Weight word duration by character length (+ base pause weight) for natural pacing
  const weights = rawWords.map((w) => Math.max(2, w.replace(/[^a-zA-Z0-9]/g, "").length) + 2);
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  const timedWords: WordTiming[] = [];
  let cursor = 0;
  for (let i = 0; i < rawWords.length; i++) {
    const share = (weights[i] / totalWeight) * speechFrames;
    const startFrame = cursor;
    const endFrame = i === rawWords.length - 1 ? speechFrames : cursor + share;
    timedWords.push({
      word: rawWords[i],
      startFrame,
      endFrame,
    });
    cursor = endFrame;
  }

  // Keep short/medium sentences on a single page so the whole caption reads cleanly
  if (timedWords.length <= maxWordsPerPage) {
    return [
      {
        words: timedWords,
        startFrame: 0,
        endFrame: speechFrames,
      },
    ];
  }

  // Split longer narration into balanced pages that stay comfortably inside safe height
  const pageCount = Math.ceil(timedWords.length / maxWordsPerPage);
  const perPage = Math.ceil(timedWords.length / pageCount);
  const pages: CaptionPage[] = [];

  for (let i = 0; i < timedWords.length; i += perPage) {
    const slice = timedWords.slice(i, i + perPage);
    pages.push({
      words: slice,
      startFrame: slice[0].startFrame,
      endFrame: slice[slice.length - 1].endFrame,
    });
  }

  return pages;
}

export const Captions: React.FC<{
  readonly text: string;
  readonly audioDurationSeconds?: number;
  readonly accent: string;
}> = ({ text, audioDurationSeconds, accent }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const speechFrames = useMemo(() => {
    if (audioDurationSeconds && audioDurationSeconds > 0) {
      return Math.max(10, Math.min(durationInFrames, Math.round(audioDurationSeconds * fps)));
    }
    return Math.max(10, durationInFrames - Math.round(0.3 * fps));
  }, [audioDurationSeconds, durationInFrames, fps]);

  const pages = useMemo(
    () => buildCaptionPages(text, speechFrames, 10),
    [text, speechFrames],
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
        maxFontSize: 42,
        minFontSize: 22,
        lineHeightRatio: 1.38,
      }),
    [pageText],
  );

  if (!activePage) {
    return null;
  }

  const entranceOpacity = interpolate(frame, [0, 6], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  return (
    <div
      style={{
        position: "absolute",
        top: CAPTION_TOP,
        left: SAFE_SIDE,
        width: CONTENT_WIDTH,
        height: CAPTION_MAX_HEIGHT, // 1196..1492px -> centered at 1344px (70% of 1920px)
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          opacity: entranceOpacity,
          maxWidth: CONTENT_WIDTH,
          maxHeight: CAPTION_MAX_HEIGHT,
          padding: "22px 32px",
          borderRadius: 24,
          backgroundColor: "rgba(10, 14, 24, 0.86)",
          border: `1.5px solid ${hexToRgba(accent, 0.28)}`,
          boxShadow: "0 18px 48px rgba(0, 0, 0, 0.5)",
          fontFamily: INTER_FONT,
          fontSize: fitted.fontSize,
          lineHeight: `${fitted.lineHeight}px`,
          fontWeight: 700,
          textAlign: "center",
          overflowWrap: "anywhere",
          wordBreak: "break-word",
          overflow: "hidden",
        }}
      >
        {activePage.words.map((item, idx) => {
          const isCurrent =
            frame >= item.startFrame && frame <= item.endFrame;
          const isSpoken = frame > item.endFrame;

          return (
            <span
              key={`${idx}-${item.word}`}
              style={{
                color: isCurrent
                  ? accent
                  : isSpoken
                    ? THEME.textPrimary
                    : "rgba(248, 250, 252, 0.72)",
                backgroundColor: isCurrent
                  ? hexToRgba(accent, 0.16)
                  : "transparent",
                borderRadius: 8,
                padding: isCurrent ? "2px 6px" : "2px 2px",
                marginRight: idx < activePage.words.length - 1 ? 8 : 0,
                display: "inline-block",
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
