import React from "react";
import {
  AbsoluteFill,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { countdownAt, dotStatesAt } from "./overlayMath";
import { alpha, useFormat, useTheme } from "./theme";
import { mix, prog } from "./time";
import { EASE, SPRING, at30 } from "./tokens";

/**
 * Overlays for quiz and challenge reels over recorded gameplay (a freeze with a countdown, a label that flips
 * to the answer, a flash, a tally of dots, a box drawn around part of the picture). Every prop that says
 * "frame" is a frame of the overlay's own Sequence. Colours come from the theme unless passed in.
 */

const pop = (frame: number, at: number, fps: number) =>
  spring({ frame: frame - at, fps, config: SPRING.pop });

/** A ring that counts `from` → 0, one number per `per` frames, the arc draining inside each step. */
export const Countdown: React.FC<{
  readonly at: number;
  readonly from?: number;
  readonly per?: number;
  readonly size?: number;
  readonly color?: string;
}> = ({ at, from = 3, per = 24, size = 180, color }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const { s } = useFormat();
  const { value, p } = countdownAt(frame, at, from, per);
  const d = s(size);
  const r = d / 2 - s(8);
  const c = 2 * Math.PI * r;
  const tick =
    1 +
    0.12 *
      (1 - prog(frame - at, Math.floor((frame - at) / per) * per, 8, EASE.out));
  return (
    <div
      style={{
        position: "relative",
        width: d,
        height: d,
        transform: `scale(${pop(frame, at, fps) * (frame >= at ? tick : 1)})`,
      }}
    >
      <svg width={d} height={d} style={{ transform: "rotate(-90deg)" }}>
        <circle
          cx={d / 2}
          cy={d / 2}
          r={r}
          fill={alpha("#000000", 0.35)}
          stroke={alpha("#FFFFFF", 0.35)}
          strokeWidth={s(10)}
        />
        <circle
          cx={d / 2}
          cy={d / 2}
          r={r}
          fill="none"
          stroke={color ?? "#FFFFFF"}
          strokeWidth={s(10)}
          strokeLinecap="round"
          strokeDasharray={`${c * (value === 0 ? 0 : 1 - p)} ${c}`}
        />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "grid",
          placeItems: "center",
          fontFamily: theme.display,
          fontWeight: 800,
          fontSize: d * 0.42,
          color: color ?? "#FFFFFF",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {String(value).padStart(2, "0")}
      </div>
    </div>
  );
};

/** Two or more answer pills; the one at `answer` lights up from `revealAt`, the others fade. */
export const Choices: React.FC<{
  readonly options: readonly { label: string; color: string }[];
  readonly at: number;
  readonly answer?: number;
  readonly revealAt?: number;
  readonly size?: number;
}> = ({ options, at, answer, revealAt, size = 52 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const { s } = useFormat();
  const shown = revealAt !== undefined && frame >= revealAt;
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap", // four or more options, or long labels, wrap instead of leaving the frame
        justifyContent: "center",
        gap: s(24),
        maxWidth: s(960),
      }}
    >
      {options.map((o, i) => {
        const inP = pop(frame, at + i * 3, fps);
        const win = shown && i === answer;
        const lose = shown && i !== answer;
        const bump = win
          ? 1 + 0.15 * (1 - prog(frame, revealAt ?? 0, 12, EASE.out))
          : 1;
        return (
          <div
            key={o.label}
            style={{
              padding: `${s(14)}px ${s(36)}px`,
              borderRadius: s(16),
              background: o.color,
              color: "#FFFFFF",
              fontFamily: theme.display,
              fontWeight: 800,
              fontSize: s(size),
              letterSpacing: "0.02em",
              maxWidth: s(960),
              textAlign: "center",
              overflowWrap: "anywhere",
              opacity: lose ? 0.3 : 1,
              transform: `scale(${inP * bump})`,
              boxShadow: win ? `0 0 0 ${s(6)}px #FFFFFF` : "none",
            }}
          >
            {o.label}
          </div>
        );
      })}
    </div>
  );
};

/** A box with bold caps text; from `revealAt` it flips (a quick squash) to `revealText` in `revealColor`. */
export const LabelBox: React.FC<{
  readonly text: string;
  readonly at?: number;
  readonly revealAt?: number;
  readonly revealText?: string;
  readonly revealColor?: string;
  readonly color?: string;
  readonly size?: number;
}> = ({
  text,
  at = 0,
  revealAt,
  revealText,
  revealColor,
  color,
  size = 64,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const { s } = useFormat();
  const flipping = revealAt !== undefined && revealText !== undefined;
  const flip = flipping ? prog(frame, revealAt - 4, 8, EASE.inOut) : 0;
  const after = flipping && frame >= revealAt;
  const squash = flipping ? 1 - Math.sin(flip * Math.PI) * 0.9 : 1;
  return (
    <div
      style={{
        padding: `${s(16)}px ${s(40)}px`,
        borderRadius: s(14),
        background: after
          ? (revealColor ?? theme.accent)
          : (color ?? theme.ink),
        color: "#FFFFFF",
        fontFamily: theme.display,
        fontWeight: 800,
        fontSize: s(size),
        textTransform: "uppercase",
        letterSpacing: "0.03em",
        maxWidth: s(960), // long questions or answers wrap inside the portrait frame
        textAlign: "center",
        overflowWrap: "anywhere",
        transform: `scale(${pop(frame, at, fps)}) scaleY(${squash})`,
        boxShadow: `0 ${s(10)}px ${s(30)}px ${alpha("#000000", 0.35)}`,
      }}
    >
      {after ? revealText : text}
    </div>
  );
};

/** A full-frame colour flash at `at`: sharp on, soft off. */
export const TintFlash: React.FC<{
  readonly at: number;
  readonly color: string;
  readonly dur?: number;
  readonly strength?: number;
}> = ({ at, color, dur = 14, strength = 0.45 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < at) return null;
  const o = strength * (1 - prog(frame, at + 1, at30(fps, dur), EASE.out));
  return (
    <AbsoluteFill
      style={{ background: color, opacity: o, pointerEvents: "none" }}
    />
  );
};

/** A row of `count` dots that fill as results land (hit / miss colours), with an optional label. */
export const DotTracker: React.FC<{
  readonly count: number;
  readonly results: readonly { at: number; state: "hit" | "miss" }[];
  readonly label?: string;
  readonly hitColor: string;
  readonly missColor: string;
  readonly size?: number;
  readonly at?: number;
}> = ({ count, results, label, hitColor, missColor, size = 34, at = 0 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const { s } = useFormat();
  const states = dotStatesAt(results, frame, count);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: s(14),
        padding: `${s(12)}px ${s(22)}px`,
        borderRadius: s(40),
        background: alpha("#000000", 0.55),
        transform: `scale(${pop(frame, at, fps)})`,
      }}
    >
      {label ? (
        <span
          style={{
            color: "#FFFFFF",
            fontFamily: theme.display,
            fontWeight: 800,
            fontSize: s(size * 0.9),
            marginRight: s(6),
          }}
        >
          {label}
        </span>
      ) : null}
      {states.map((st, i) => {
        const landed = results[i]?.at ?? 0;
        const grow =
          st === "empty"
            ? 1
            : 1 + 0.5 * (1 - prog(frame, landed, 10, EASE.out));
        return (
          <div
            key={i}
            style={{
              width: s(size),
              height: s(size),
              borderRadius: "50%",
              background:
                st === "hit"
                  ? hitColor
                  : st === "miss"
                    ? missColor
                    : "transparent",
              border: `${s(4)}px solid ${st === "empty" ? alpha("#FFFFFF", 0.7) : "transparent"}`,
              transform: `scale(${grow})`,
            }}
          />
        );
      })}
    </div>
  );
};

/** A rounded box (or circle) drawn around a region at `at`, its stroke tracing on; positions in composition px. */
export const UiCallout: React.FC<{
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly at: number;
  readonly color: string;
  readonly shape?: "box" | "circle";
  readonly thickness?: number;
  readonly dur?: number;
}> = ({ x, y, w, h, at, color, shape = "box", thickness = 8, dur = 12 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { s } = useFormat();
  const p = prog(frame, at, at30(fps, dur), EASE.out);
  if (p <= 0) return null;
  const t = s(thickness);
  const rx = shape === "circle" ? Math.min(w, h) / 2 : s(18);
  return (
    <svg
      style={{
        position: "absolute",
        left: x - t,
        top: y - t,
        overflow: "visible",
        pointerEvents: "none",
      }}
      width={w + 2 * t}
      height={h + 2 * t}
    >
      <rect
        x={t}
        y={t}
        width={w}
        height={h}
        rx={shape === "circle" ? w / 2 : rx}
        ry={shape === "circle" ? h / 2 : rx}
        fill="none"
        stroke={color}
        strokeWidth={t}
        pathLength={1} // exact for any shape, so the traced outline always closes
        strokeDasharray={`${p} 1`}
        style={{
          transform: `scale(${mix(p, 1.15, 1)})`,
          transformOrigin: "center",
          transformBox: "fill-box",
        }}
      />
    </svg>
  );
};
