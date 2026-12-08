import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { pressAmount } from "./Cursor";
import { alpha, mixHex, useFormat, useTheme } from "./theme";
import { clamp, prog } from "./time";
import { EASE, SPRING, at30 } from "./tokens";

/**
 * Rebuilt UI: the product's interface as vector components that *move*, never a screenshot.
 * Rebuild only what the line needs (one control, one card, one number), in the product's own
 * colours and corner radius, larger than life. All sizes are px at the reference canvas.
 */

/** A card or sheet that arrives (spring) and casts a soft, layered shadow. */
export const Surface: React.FC<{
  readonly at?: number;
  readonly from?: "below" | "above" | "scale" | "none";
  readonly width?: number;
  readonly height?: number;
  readonly radius?: number;
  readonly color?: string;
  readonly padding?: number;
  readonly lift?: number; // 0 flat → 1 floating
  readonly style?: React.CSSProperties;
  readonly children?: React.ReactNode;
}> = ({
  at = 0,
  from = "below",
  width,
  height,
  radius,
  color,
  padding = 40,
  lift = 0.6,
  style,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const { s } = useFormat();
  const p =
    from === "none"
      ? 1
      : spring({ frame: frame - at, fps, config: SPRING.settle });
  const o =
    from === "none"
      ? 1
      : interpolate(frame - at, [0, at30(fps, 6)], [0, 1], clamp);
  const t =
    from === "below"
      ? `translateY(${(1 - p) * s(120)}px)`
      : from === "above"
        ? `translateY(${(p - 1) * s(120)}px)`
        : from === "scale"
          ? `scale(${0.85 + 0.15 * p})`
          : "none";
  const sh = (y: number, b: number, a: number) =>
    `0 ${s(y * lift)}px ${s(b * lift)}px rgba(15,17,22,${a})`;
  return (
    <div
      style={{
        width: width === undefined ? undefined : s(width),
        height: height === undefined ? undefined : s(height),
        borderRadius: s(radius ?? theme.radius),
        background: color ?? theme.surface,
        padding: s(padding),
        boxShadow:
          lift > 0
            ? `${sh(2, 4, 0.04)}, ${sh(12, 28, 0.06)}, ${sh(40, 80, 0.08)}`
            : undefined,
        border: `${s(1.5)}px solid ${alpha(theme.ink, 0.06)}`,
        opacity: o,
        transform: t,
        fontFamily: theme.text,
        color: theme.ink,
        boxSizing: "border-box",
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/** A button that gets pressed by a Cursor tap at `pressAt` (scale-down + darken), optionally turning "done". */
export const Button: React.FC<{
  readonly label: string;
  readonly pressAt?: number;
  /** Frame after which the label swaps to `doneLabel` (e.g. "Saved ✓"). */
  readonly doneAt?: number;
  readonly doneLabel?: string;
  readonly variant?: "accent" | "ink" | "ghost";
  readonly size?: number; // font px
  readonly style?: React.CSSProperties;
}> = ({
  label,
  pressAt,
  doneAt,
  doneLabel,
  variant = "accent",
  size = 40,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const { s } = useFormat();
  const press = pressAmount(frame, pressAt, fps);
  const done = doneAt !== undefined && frame >= doneAt;
  const swap =
    doneAt === undefined ? 0 : prog(frame, doneAt, at30(fps, 8), EASE.snap);
  const bg =
    variant === "accent"
      ? theme.accent
      : variant === "ink"
        ? theme.ink
        : "transparent";
  const fg = variant === "ghost" ? theme.ink : theme.accentInk;
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        padding: `${s(size * 0.55)}px ${s(size * 1.1)}px`,
        borderRadius: s(size * 2),
        background:
          variant === "ghost" ? undefined : mixHex(bg, "#000000", press * 0.18),
        border:
          variant === "ghost"
            ? `${s(2)}px solid ${alpha(theme.ink, 0.18)}`
            : undefined,
        color: fg,
        fontFamily: theme.display,
        fontWeight: 700,
        fontSize: s(size),
        letterSpacing: "-0.01em",
        transform: `scale(${1 - press * 0.06})`,
        overflow: "hidden",
        position: "relative",
        whiteSpace: "nowrap",
        ...style,
      }}
    >
      <span
        style={{
          display: "inline-block",
          transform: `translateY(${-swap * 120}%)`,
          opacity: 1 - swap,
        }}
      >
        {label}
      </span>
      {done || swap > 0 ? (
        <span
          style={{
            position: "absolute",
            transform: `translateY(${(1 - swap) * 120}%)`,
            opacity: swap,
          }}
        >
          {doneLabel ?? label}
        </span>
      ) : null}
    </div>
  );
};

/** An iOS-style switch that flips at `onAt` (thumb springs across, track fills with the accent). */
export const Toggle: React.FC<{
  readonly onAt?: number;
  readonly initial?: boolean;
  readonly size?: number; // track height px
  readonly color?: string;
}> = ({ onAt, initial = false, size = 72, color }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const { s } = useFormat();
  const flip =
    onAt === undefined
      ? 0
      : spring({ frame: frame - onAt, fps, config: SPRING.pop });
  const on = initial ? 1 - flip : flip;
  const h = s(size);
  const w = h * 1.65;
  const pad = h * 0.09;
  const thumb = h - pad * 2;
  const squash =
    onAt === undefined
      ? 0
      : interpolate(
          frame - onAt,
          [0, at30(fps, 4), at30(fps, 10)],
          [0, 1, 0],
          clamp,
        );
  return (
    <div
      style={{
        width: w,
        height: h,
        borderRadius: h,
        background: mixHex(theme.line, color ?? theme.accent, on),
        position: "relative",
        flexShrink: 0,
      }}
    >
      <div
        style={{
          position: "absolute",
          top: pad,
          left: pad + on * (w - thumb - pad * 2),
          width: thumb * (1 + squash * 0.25),
          height: thumb,
          borderRadius: thumb,
          background: "#FFFFFF",
          boxShadow: `0 ${s(3)}px ${s(8)}px rgba(0,0,0,0.18)`,
        }}
      />
    </div>
  );
};

/** A selectable chip (tag, mood, option) that pops into its selected state at `selectAt`. */
export const Chip: React.FC<{
  readonly label: string;
  readonly icon?: React.ReactNode;
  readonly selectAt?: number;
  readonly at?: number; // entrance frame
  readonly size?: number;
}> = ({ label, icon, selectAt, at = 0, size = 36 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const { s } = useFormat();
  const enter = spring({ frame: frame - at, fps, config: SPRING.pop });
  const sel =
    selectAt === undefined ? 0 : prog(frame, selectAt, at30(fps, 8), EASE.snap);
  const bump =
    selectAt === undefined
      ? 0
      : interpolate(
          frame - selectAt,
          [0, at30(fps, 4), at30(fps, 12)],
          [0, 1, 0],
          clamp,
        );
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: s(size * 0.35),
        padding: `${s(size * 0.45)}px ${s(size * 0.8)}px`,
        borderRadius: s(size * 2),
        background: mixHex(theme.surface, theme.accent, sel),
        color: mixHex(theme.ink, theme.accentInk, sel),
        border: `${s(2)}px solid ${mixHex(theme.line, theme.accent, sel)}`,
        fontFamily: theme.text,
        fontWeight: 600,
        fontSize: s(size),
        opacity: Math.min(1, enter * 1.5),
        transform: `scale(${(0.7 + 0.3 * enter) * (1 + bump * 0.08)})`,
        whiteSpace: "nowrap",
      }}
    >
      {icon}
      {label}
    </div>
  );
};

/** Text typed into a field, character by character, with a blinking caret. */
export const TypeField: React.FC<{
  readonly text: string;
  readonly at?: number;
  /** Characters per second. Real typing is 8–14; faster reads as a machine. */
  readonly cps?: number;
  readonly placeholder?: string;
  readonly size?: number;
  readonly width?: number;
  readonly caret?: boolean;
  readonly style?: React.CSSProperties;
}> = ({
  text,
  at = 0,
  cps = 12,
  placeholder = "",
  size = 40,
  width,
  caret = true,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const { s } = useFormat();
  const n = Math.max(
    0,
    Math.min(text.length, Math.floor(((frame - at) / fps) * cps)),
  );
  const typing = frame >= at && n < text.length;
  const blink = typing || Math.floor(frame / (fps * 0.5)) % 2 === 0;
  return (
    <div
      style={{
        width: width === undefined ? undefined : s(width),
        padding: `${s(size * 0.6)}px ${s(size * 0.7)}px`,
        borderRadius: s(size * 0.6),
        background: theme.surface,
        border: `${s(2)}px solid ${n > 0 ? theme.accent : theme.line}`,
        fontFamily: theme.text,
        fontSize: s(size),
        color: n > 0 ? theme.ink : theme.muted,
        boxSizing: "border-box",
        ...style,
      }}
    >
      {n > 0 ? text.slice(0, n) : placeholder}
      {caret ? (
        <span
          style={{
            display: "inline-block",
            width: s(3),
            height: s(size * 1.05),
            marginLeft: s(3),
            verticalAlign: "text-bottom",
            background: theme.accent,
            opacity: blink ? 1 : 0,
          }}
        />
      ) : null}
    </div>
  );
};

/** A progress ring (or donut) that fills to `value` (0–1): cycles, goals, scores. */
export const Ring: React.FC<{
  readonly value: number;
  readonly at?: number;
  readonly dur?: number; // frames at 30 fps
  readonly size?: number;
  readonly thickness?: number;
  readonly color?: string;
  readonly children?: React.ReactNode;
}> = ({
  value,
  at = 0,
  dur = 30,
  size = 420,
  thickness = 36,
  color,
  children,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const { s } = useFormat();
  const p = prog(frame, at, at30(fps, dur), EASE.inOut) * value;
  const d = s(size);
  const r = (d - s(thickness)) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div style={{ position: "relative", width: d, height: d }}>
      <svg width={d} height={d} style={{ transform: "rotate(-90deg)" }}>
        <circle
          cx={d / 2}
          cy={d / 2}
          r={r}
          fill="none"
          stroke={theme.line}
          strokeWidth={s(thickness)}
        />
        <circle
          cx={d / 2}
          cy={d / 2}
          r={r}
          fill="none"
          stroke={color ?? theme.accent}
          strokeWidth={s(thickness)}
          strokeLinecap="round"
          strokeDasharray={`${c * p} ${c}`}
        />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexDirection: "column",
        }}
      >
        {children}
      </div>
    </div>
  );
};

/**
 * A phone, drawn (not a photo): rounded body, screen, dynamic-island notch. Children are the
 * rebuilt screen. Use it as a *place* the camera moves into, not as a frame around a screenshot.
 */
export const Phone: React.FC<{
  readonly width?: number;
  readonly screen?: string;
  readonly body?: string;
  readonly children?: React.ReactNode;
  readonly style?: React.CSSProperties;
}> = ({ width = 620, screen, body = "#0E0F12", children, style }) => {
  const theme = useTheme();
  const { s } = useFormat();
  const w = s(width);
  const h = w * 2.08;
  const bezel = w * 0.035;
  return (
    <div
      style={{
        width: w,
        height: h,
        borderRadius: w * 0.15,
        background: body,
        padding: bezel,
        boxSizing: "border-box",
        position: "relative",
        boxShadow: `0 ${s(40)}px ${s(90)}px rgba(10,12,18,0.28), inset 0 0 0 ${s(2)}px rgba(255,255,255,0.08)`,
        ...style,
      }}
    >
      <div
        style={{
          width: "100%",
          height: "100%",
          borderRadius: w * 0.12,
          background: screen ?? theme.paper,
          overflow: "hidden",
          position: "relative",
        }}
      >
        {children}
        <div
          style={{
            position: "absolute",
            top: w * 0.03,
            left: "50%",
            width: w * 0.3,
            height: w * 0.085,
            marginLeft: -w * 0.15,
            borderRadius: w,
            background: body,
          }}
        />
      </div>
    </div>
  );
};
