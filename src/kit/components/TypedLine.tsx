import React from "react";
import { Easing, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { DISPLAY_FONT } from "../../fonts";
import { useSceneDurationInFrames } from "../../sceneContext";
import type { WordTimingEntry } from "../../types";
import { wordRevealFrames } from "../utils/wordReveal";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const plain = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, "");

/** A big line beside a scene's object: each word comes in as the voice says it, the `emphasis` words in the accent. */
export const TypedLine: React.FC<{
  readonly text: string;
  readonly emphasis?: string[];
  readonly wordTimings?: WordTimingEntry[];
  readonly tone: { ink: string; accent: string };
  readonly style?: React.CSSProperties;
}> = ({ text, emphasis = [], wordTimings, tone, style }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const D = useSceneDurationInFrames();
  const words = text.split(/\s+/).filter(Boolean);
  const reveal = wordRevealFrames(words, wordTimings, fps, D);
  const strong = new Set(emphasis.map(plain));
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignContent: "center",
        columnGap: "0.26em",
        fontFamily: DISPLAY_FONT,
        fontSize: 104,
        lineHeight: 1.06,
        letterSpacing: "-0.03em",
        color: tone.ink,
        ...style,
      }}
    >
      {words.map((w, i) => {
        const p = interpolate(frame, [reveal[i], reveal[i] + 9], [0, 1], {
          easing: Easing.out(Easing.cubic),
          ...clamp,
        });
        const isStrong = strong.has(plain(w));
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              opacity: p,
              transform: `translateY(${(1 - p) * 20}px)`,
              filter: `blur(${(1 - p) * 7}px)`,
              color: isStrong ? tone.accent : tone.ink,
              fontWeight: isStrong ? 700 : 600,
            }}
          >
            {w}
          </span>
        );
      })}
    </div>
  );
};
