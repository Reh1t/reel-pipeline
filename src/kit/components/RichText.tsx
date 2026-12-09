import React from "react";
import { INTER_FONT, SERIF_FONT } from "../../fonts";

export type RichSegment = {
  text: string;
  kind: "plain" | "italic" | "bold";
};

/** Parse `*italic serif*` and `**accent bold**` inline emphasis markers. */
export function parseRichText(input: string): RichSegment[] {
  const segments: RichSegment[] = [];
  const regex = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({
        text: input.slice(lastIndex, match.index),
        kind: "plain",
      });
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      segments.push({ text: token.slice(2, -2), kind: "bold" });
    } else if (token.startsWith("*") && token.endsWith("*")) {
      segments.push({ text: token.slice(1, -1), kind: "italic" });
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < input.length) {
    segments.push({ text: input.slice(lastIndex), kind: "plain" });
  }

  return segments.length > 0 ? segments : [{ text: input, kind: "plain" }];
}

export function stripRichMarkers(input: string): string {
  return input.replace(/\*\*([^*]+)\*\*/g, "$1").replace(/\*([^*]+)\*/g, "$1");
}

export const RichText: React.FC<{
  readonly text: string;
  readonly accentColor: string;
  readonly italicColor?: string;
  readonly baseFont?: string;
}> = ({ text, accentColor, italicColor, baseFont = INTER_FONT }) => {
  const segments = parseRichText(text);

  return (
    <>
      {segments.map((seg, idx) => {
        if (seg.kind === "italic") {
          return (
            <span
              key={idx}
              style={{
                fontFamily: SERIF_FONT,
                fontStyle: "italic",
                fontWeight: 400,
                fontSize: "1.12em",
                color: italicColor ?? accentColor,
                paddingRight: "0.06em",
              }}
            >
              {seg.text}
            </span>
          );
        }
        if (seg.kind === "bold") {
          return (
            <span
              key={idx}
              style={{
                fontFamily: baseFont,
                color: accentColor,
                fontWeight: 800,
              }}
            >
              {seg.text}
            </span>
          );
        }
        return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
      })}
    </>
  );
};
