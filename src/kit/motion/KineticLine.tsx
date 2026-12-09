import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { useFormat, useTheme } from "./theme";
import { clamp, prog, wordFrames, type Word } from "./time";
import { EASE, STAGGER, at30 } from "./tokens";

/**
 * One line of kinetic type: words land one at a time (on the voice's word timings when given),
 * and the words wrapped in *asterisks* are the accent (colour, serif italic, or a highlighter).
 *
 *   <KineticLine text="Ideas are easy. *Shipping* is hard." words={vo.words} size="display" />
 *
 * Keep one accent per line: two accents cancel each other out.
 */
/** "ghost": the whole line is laid out faint from the start and each word darkens as it is spoken. */
export type KineticMode = "rise" | "blur" | "mask" | "pop" | "ghost";
export type AccentStyle =
  | "color"
  | "serif"
  | "serif-color"
  | "highlight"
  | "weight";

type Token = { text: string; accent: boolean };

/** "a *b c* d" → a, b(accent), c(accent), d */
export function parseAccents(text: string): Token[] {
  const out: Token[] = [];
  let inAccent = false;
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    let t = raw;
    const opens = t.startsWith("*");
    if (opens) t = t.slice(1);
    const closes = t.endsWith("*") || /\*[.,!?;:]$/.test(t);
    t = t.replace(/\*(?=[.,!?;:]?$)/, "");
    out.push({ text: t, accent: inAccent || opens });
    if (opens) inAccent = true;
    if (closes) inAccent = false;
  }
  return out;
}

export const KineticLine: React.FC<{
  readonly text: string;
  /** Word timings of the voice line (seconds, relative to this Sequence). Without them words stagger evenly. */
  readonly words?: Word[];
  /** First word's frame when there are no timings. */
  readonly start?: number;
  readonly mode?: KineticMode;
  readonly accent?: AccentStyle;
  readonly size?: "hero" | "display" | "title" | "body" | number;
  readonly align?: "left" | "center" | "right";
  readonly maxWidth?: number;
  readonly color?: string;
  readonly weight?: number;
  /** Frame at which the line leaves (all words exit together, quickly). */
  readonly exitAt?: number;
  readonly lineHeight?: number;
  readonly style?: React.CSSProperties;
}> = ({
  text,
  words,
  start = 0,
  mode = "rise",
  accent = "serif-color",
  size = "display",
  align = "center",
  maxWidth,
  color,
  weight = 700,
  exitAt,
  lineHeight = 1.05,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const fmt = useFormat();
  const tokens = parseAccents(text);
  const px = typeof size === "number" ? fmt.s(size) : fmt.type[size];
  const tracking = typeof size === "number" ? "-0.03em" : fmt.tracking[size];
  const starts = wordFrames(
    words,
    tokens.length,
    fps,
    start,
    at30(fps, STAGGER.word),
  );
  const enterDur = at30(fps, mode === "pop" ? 12 : 14);
  const exit =
    exitAt === undefined ? 0 : prog(frame, exitAt, at30(fps, 8), EASE.in);

  return (
    <div
      style={{
        fontFamily: theme.display,
        fontWeight: weight,
        fontSize: px,
        lineHeight,
        letterSpacing: tracking,
        color: color ?? theme.ink,
        textAlign: align,
        maxWidth: maxWidth ?? fmt.box.w,
        textWrap: "balance",
        opacity: 1 - exit,
        transform: `translateY(${-exit * px * 0.25}px)`,
        ...style,
      }}
    >
      {tokens.map((tok, i) => {
        const p = prog(
          frame,
          starts[i],
          enterDur,
          mode === "pop" ? EASE.snap : EASE.out,
        );
        const isSerif =
          tok.accent && (accent === "serif" || accent === "serif-color");
        const accentColor =
          tok.accent &&
          (accent === "color" ||
            accent === "serif-color" ||
            accent === "weight");
        const hl =
          tok.accent && accent === "highlight"
            ? prog(frame, starts[i] + at30(fps, 4), at30(fps, 10), EASE.inOut)
            : 0;
        const wordStyle: React.CSSProperties = {
          display: "inline-block",
          marginRight: "0.24em",
          position: "relative",
          isolation: "isolate",
          fontFamily: isSerif ? theme.serif : undefined,
          fontStyle: isSerif ? "italic" : undefined,
          fontWeight: isSerif
            ? 400
            : tok.accent && accent === "weight"
              ? 800
              : undefined,
          color: accentColor ? theme.accent : undefined,
          // Serif italics read smaller than a bold grotesk at the same size.
          fontSize: isSerif ? "1.08em" : undefined,
        };
        let motion: React.CSSProperties;
        const marker =
          hl > 0 ? (
            <span
              style={{
                position: "absolute",
                left: "-0.08em",
                right: "-0.08em",
                top: "0.12em",
                bottom: "0.06em",
                background: theme.accent,
                opacity: 0.22,
                borderRadius: "0.12em",
                transformOrigin: "left center",
                transform: `scaleX(${hl})`,
                zIndex: -1,
              }}
            />
          ) : null;
        if (mode === "mask") {
          return (
            <span
              key={i}
              style={{
                ...wordStyle,
                overflow: "hidden",
                verticalAlign: "top",
                paddingBottom: "0.08em",
              }}
            >
              {marker}
              <span
                style={{
                  display: "inline-block",
                  transform: `translateY(${(1 - p) * 105}%)`,
                }}
              >
                {tok.text}
              </span>
            </span>
          );
        } else if (mode === "blur") {
          motion = {
            opacity: p,
            filter: `blur(${(1 - p) * 0.18 * px}px)`,
            transform: `translateY(${(1 - p) * 0.12 * px}px)`,
          };
        } else if (mode === "ghost") {
          motion = { opacity: interpolate(p, [0, 1], [0.22, 1]) };
        } else if (mode === "pop") {
          motion = {
            opacity: interpolate(p, [0, 0.4], [0, 1], clamp),
            transform: `scale(${interpolate(p, [0, 1], [0.6, 1])})`,
          };
        } else {
          motion = {
            opacity: p,
            transform: `translateY(${(1 - p) * 0.35 * px}px)`,
          };
        }
        return (
          <span key={i} style={{ ...wordStyle, ...motion }}>
            {marker}
            {tok.text}
          </span>
        );
      })}
    </div>
  );
};

/** Captions for a voice line, page by page (max `perPage` words), in the kit's type. Sits in the safe area. */
export const CaptionTrack: React.FC<{
  readonly words: Word[];
  readonly perPage?: number;
  readonly position?: "bottom" | "top" | "center";
  readonly size?: number;
}> = ({ words, perPage = 5, position = "bottom", size = 46 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const fmt = useFormat();
  const t = frame / fps;
  const pages: Word[][] = [];
  for (let i = 0; i < words.length; i += perPage)
    pages.push(words.slice(i, i + perPage));
  const page =
    pages.find(
      (p, i) =>
        t >= p[0].start - 0.1 &&
        (i === pages.length - 1 || t < pages[i + 1][0].start - 0.1),
    ) ?? null;
  if (!page) return null;
  const y =
    position === "top"
      ? fmt.safe.top
      : position === "center"
        ? fmt.height / 2
        : fmt.height - fmt.safe.bottom;
  return (
    <div
      style={{
        position: "absolute",
        left: fmt.safe.left,
        right: fmt.safe.right,
        top: position === "bottom" ? undefined : y,
        bottom: position === "bottom" ? fmt.safe.bottom : undefined,
        textAlign: "center",
        fontFamily: theme.display,
        fontWeight: 700,
        fontSize: fmt.s(size),
        lineHeight: 1.15,
        letterSpacing: "-0.01em",
      }}
    >
      {page.map((w, i) => (
        <span
          key={i}
          style={{
            color: t >= w.start ? theme.ink : `${theme.ink}55`,
            marginRight: "0.25em",
          }}
        >
          {w.word}
        </span>
      ))}
    </div>
  );
};
