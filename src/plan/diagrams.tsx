import { measureText } from "@remotion/layout-utils";
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { INTER_FONT } from "../fonts";
import { FONT_FACES } from "../fontManifest";
import { EASE, prog } from "../kit/motion";
import {
  boxGap,
  diagramArea,
  fitSize,
  staggerStarts,
  strings,
} from "./diagramMath";
import { isRtl, scriptFont, uncoveredChars } from "./karaoke";

/**
 * Explainer diagrams (dynamic studio plan point 17): flat strokes that draw on and parts that appear in turn,
 * in `ink` and `accent` only, so the same diagram reads on white paper and on a dark backdrop.
 * Each block gets its params already over the defaults in src/plan/blocks.json (blocks.tsx does that).
 */
export type DiagramProps = {
  p: Record<string, unknown> & { ink: string; accent: string };
  raw: Record<string, unknown>; // the layer's params as written: data blocks never show a default number for a bad one
  durationInFrames: number;
};

/** The font stack for a label: the vendored script font first for Urdu or Arabic, Inter for the rest. */
const fontsFor = (text: string) => {
  const script = scriptFont(text);
  return script ? [script, INTER_FONT] : [INTER_FONT];
};

/** A label's width in Inter (or its script font) at `size`; a letter of a script no vendored font has fails loudly. */
export function textWidth(text: string, size: number, weight: number) {
  const fonts = fontsFor(text);
  const missing = uncoveredChars(text, fonts, FONT_FACES);
  // as caption.karaoke: Latin letters and symbols may fall back to a system font, other scripts and emoji fail
  const fatal = missing.filter((c) =>
    /\p{Extended_Pictographic}|[^\P{L}\p{Script=Latin}]/u.test(c),
  );
  if (fatal.length)
    throw new Error(`diagram label: no vendored font has ${fatal.join(" ")}`);
  return measureText({
    text,
    fontFamily: fonts.map((f) => `"${f}"`).join(", "),
    fontSize: size,
    fontWeight: String(weight),
    letterSpacing: "-0.01em",
  }).width;
}

export const DRAW = 14; // frames a stroke takes to draw on
export const FADE = 8;

/** One shared stage: an SVG for the strokes under absolutely placed labels, both in frame pixels. */
export const Stage: React.FC<{
  svg: React.ReactNode;
  children?: React.ReactNode;
}> = ({ svg, children }) => {
  const { width, height } = useVideoConfig();
  return (
    <AbsoluteFill style={{ fontFamily: INTER_FONT }}>
      <svg
        width={width}
        height={height}
        style={{ position: "absolute", overflow: "visible" }}
      >
        {svg}
      </svg>
      {children}
    </AbsoluteFill>
  );
};

/** A path that draws itself on from frame `at`. */
export const Stroke: React.FC<{
  d: string;
  at: number;
  color: string;
  w: number;
  fill?: string;
}> = ({ d, at, color, w, fill = "none" }) => {
  const t = prog(useCurrentFrame(), at, DRAW, EASE.inOut);
  return (
    <path
      d={d}
      pathLength={1}
      strokeDasharray="1 1"
      strokeDashoffset={1 - t}
      stroke={color}
      strokeWidth={w}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill={fill}
      opacity={t > 0 ? 1 : 0}
    />
  );
};

/** Text centred on (x, y) that rises in from frame `at`. */
export const Label: React.FC<{
  x: number;
  y: number;
  at: number;
  size: number;
  color: string;
  maxWidth: number;
  weight?: number;
  align?: "center" | "left";
  /** Which part of the text sits on y, as a translateY share: -50 its middle, -100 its bottom, 0 its top. */
  anchor?: number;
  /** Keep to one line: shrink to fit (down to 75%), then cut with an ellipsis. Never spills out of its box. */
  oneLine?: boolean;
  /** Wrap to at most this many lines, cutting the rest with an ellipsis. */
  maxLines?: number;
  children: React.ReactNode;
}> = ({
  x,
  y,
  at,
  size,
  color,
  maxWidth,
  weight = 700,
  align = "center",
  anchor = -50,
  oneLine = false,
  maxLines,
  children,
}) => {
  const t = prog(useCurrentFrame(), at, FADE, EASE.out);
  const text = typeof children === "string" ? children : "";
  const width = textWidth(text, size, weight); // also the glyph check
  const fontSize = oneLine && text ? fitSize(width, maxWidth, size) : size;
  return (
    <div
      dir={isRtl(text) ? "rtl" : undefined}
      style={{
        fontFamily: fontsFor(text)
          .map((f) => `"${f}"`)
          .join(", "),
        position: "absolute",
        left: align === "center" ? x - maxWidth / 2 : x,
        top: y,
        width: maxWidth,
        transform: `translateY(calc(${anchor}% + ${(1 - t) * size * 0.3}px))`,
        opacity: t,
        color,
        fontSize,
        fontWeight: weight,
        lineHeight: 1.1,
        ...(maxLines && {
          display: "-webkit-box",
          WebkitBoxOrient: "vertical",
          WebkitLineClamp: maxLines,
          overflow: "hidden",
        }),
        ...(oneLine && {
          whiteSpace: "nowrap",
          overflow: "hidden",
          textOverflow: "ellipsis",
        }),
        textAlign: align === "left" ? "start" : "center",
        letterSpacing: "-0.01em",
      }}
    >
      {children}
    </div>
  );
};

export const box = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h - r} Q${x + w},${y + h} ${x + w - r},${y + h} H${x + r} Q${x},${y + h} ${x},${y + h - r} V${y + r} Q${x},${y} ${x + r},${y} Z`;

/** An arrow from (x1, y1) to (x2, y2): shaft and head as one stroke, so it draws in the direction it points. */
export const arrow = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  head: number,
) => {
  const a = Math.atan2(y2 - y1, x2 - x1);
  head = Math.min(head, Math.hypot(x2 - x1, y2 - y1) * 0.6); // a short shaft keeps a head shorter than itself
  const hx = (s: number) => x2 - head * Math.cos(a + s);
  const hy = (s: number) => y2 - head * Math.sin(a + s);
  return `M${x1},${y1} L${x2},${y2} M${hx(0.5)},${hy(0.5)} L${x2},${y2} L${hx(-0.5)},${hy(-0.5)}`;
};

/** Steps in boxes joined by arrows: down the frame in 9:16 and 1:1 (and in 16:9 past 3 steps, which would not fit across), else across. */
export const Flow: React.FC<DiagramProps> = ({ p, durationInFrames }) => {
  const { width, height, fps } = useVideoConfig();
  const A = diagramArea(width, height);
  const steps = strings(p.steps, ["Idea", "Plan", "Video"], 5);
  const n = steps.length;
  const starts = staggerStarts(n, durationInFrames, fps);
  const down = height >= width * 0.9 || n > 3;
  const span = down ? A.bottom - A.top : A.right - A.left;
  // room for an arrow, less when many steps need the space for one-line boxes
  const gap = boxGap(span, n, A.label * 1.4, A.label * 0.5, A.label * 1.6);
  const size = (span - gap * (n - 1)) / n;
  const bw = down ? Math.min(A.right - A.left, width * 0.6) : size;
  const bh = down ? Math.min(size, A.label * 2.6) : A.label * 3;
  const pitch = down ? bh + gap : size + gap;
  const used = pitch * n - gap;
  const origin = (down ? A.top : A.left) + (span - used) / 2;
  const cy = (A.top + A.bottom) / 2;
  const pos = (i: number) =>
    down
      ? { x: (width - bw) / 2, y: origin + i * pitch }
      : { x: origin + i * pitch, y: cy - bh / 2 };
  const stroke = A.label * 0.07;
  return (
    <Stage
      svg={steps.map((_, i) => {
        const { x, y } = pos(i);
        const next = pos(i + 1);
        const pad = gap * 0.18;
        return (
          <g key={i}>
            <Stroke
              d={box(x, y, bw, bh, A.label * 0.4)}
              at={starts[i]}
              color={p.ink}
              w={stroke}
            />
            {i < n - 1 ? (
              <Stroke
                d={
                  down
                    ? arrow(
                        x + bw / 2,
                        y + bh + pad,
                        x + bw / 2,
                        next.y - pad,
                        A.label * 0.4,
                      )
                    : arrow(x + bw + pad, cy, next.x - pad, cy, A.label * 0.4)
                }
                at={starts[i] + DRAW * 0.6}
                color={p.accent}
                w={stroke}
              />
            ) : null}
          </g>
        );
      })}
    >
      {steps.map((s, i) => {
        const { x, y } = pos(i);
        return (
          <Label
            key={i}
            x={x + bw / 2}
            y={y + bh / 2}
            at={starts[i] + DRAW * 0.5}
            size={A.label}
            color={p.ink}
            maxWidth={bw - A.label * 0.6}
            oneLine
          >
            {s}
          </Label>
        );
      })}
    </Stage>
  );
};

/** Numbered steps down the frame, each circle drawing on, the line to the next growing after it. */
export const Process: React.FC<DiagramProps> = ({ p, durationInFrames }) => {
  const { width, height, fps } = useVideoConfig();
  const A = diagramArea(width, height);
  const steps = strings(
    p.steps,
    ["Write the idea", "Approve the plan", "Render"],
    5,
  );
  const n = steps.length;
  const starts = staggerStarts(n, durationInFrames, fps);
  const rowH = Math.min(A.label * 3, (A.bottom - A.top) / n);
  const top = A.top + (A.bottom - A.top - rowH * n) / 2;
  const r = A.label * 0.62;
  const cx = A.left + r;
  const w = A.label * 0.07;
  const cyOf = (i: number) => top + rowH * (i + 0.5);
  return (
    <Stage
      svg={steps.map((_, i) => (
        <g key={i}>
          <Stroke
            d={`M${cx},${cyOf(i) - r} a${r},${r} 0 1 1 0,${2 * r} a${r},${r} 0 1 1 0,${-2 * r}`}
            at={starts[i]}
            color={p.ink}
            w={w}
          />
          {i < n - 1 ? (
            <Stroke
              d={`M${cx},${cyOf(i) + r * 1.25} V${cyOf(i + 1) - r * 1.25}`}
              at={starts[i] + DRAW}
              color={p.accent}
              w={w}
            />
          ) : null}
        </g>
      ))}
    >
      {steps.map((s, i) => (
        <React.Fragment key={i}>
          <Label
            x={cx}
            y={cyOf(i)}
            at={starts[i] + 4}
            size={A.label * 0.9}
            weight={800}
            color={p.ink}
            maxWidth={r * 2}
          >
            {i + 1}
          </Label>
          <Label
            x={cx + r * 1.7}
            y={cyOf(i)}
            at={starts[i] + 8}
            size={A.label}
            color={p.ink}
            maxWidth={A.right - cx - r * 1.7}
            align="left"
            oneLine
          >
            {s}
          </Label>
        </React.Fragment>
      ))}
    </Stage>
  );
};
