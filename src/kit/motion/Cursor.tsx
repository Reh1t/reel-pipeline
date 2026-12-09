import React from "react";
import { interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { alpha, useFormat, useTheme } from "./theme";
import { clamp, prog } from "./time";
import { EASE, at30 } from "./tokens";

/**
 * A pointer (desktop) or a touch (phone) that travels between waypoints and taps.
 * Interactions sell "what you can do": the viewer watches someone like them do it.
 *
 *   <Cursor kind="touch" path={[{ frame: 0, x: 900, y: 1500 }, { frame: 18, x: 540, y: 1220, tap: true }]} />
 *
 * Coordinates are in the composition's px. Pair `tap` frames with `pressAt` on the Button/Chip.
 */
export type Waypoint = { frame: number; x: number; y: number; tap?: boolean };

/** How pressed something is at `frame` for a tap at `tapFrame` (0 → 1 → 0 over ~8 frames). */
export function pressAmount(
  frame: number,
  tapFrame: number | undefined,
  fps: number,
): number {
  if (tapFrame === undefined) return 0;
  const d = at30(fps, 4);
  return interpolate(
    frame,
    [tapFrame - d, tapFrame, tapFrame + d * 1.5],
    [0, 1, 0],
    clamp,
  );
}

export const Cursor: React.FC<{
  readonly path: Waypoint[];
  readonly kind?: "pointer" | "touch";
  readonly size?: number;
  /** Fade in before the first waypoint and out after the last (frames at 30 fps). */
  readonly fade?: number;
}> = ({ path, kind = "touch", size = 64, fade = 6 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const fmt = useFormat();
  if (path.length === 0) return null;
  const frames = path.map((p) => p.frame);
  const pick = (key: "x" | "y") =>
    path.length === 1
      ? path[0][key]
      : interpolate(
          frame,
          frames,
          path.map((p) => p[key]),
          { ...clamp, easing: EASE.inOut },
        );
  const x = pick("x");
  const y = pick("y");
  const f = at30(fps, fade);
  const first = frames[0];
  const last = frames[frames.length - 1];
  const opacity = Math.min(
    prog(frame, first - f, f, EASE.out),
    1 - prog(frame, last + at30(fps, 10), f, EASE.in),
  );
  const taps = path.filter((p) => p.tap).map((p) => p.frame);
  const press = Math.max(0, ...taps.map((t) => pressAmount(frame, t, fps)));
  const px = fmt.s(size);

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        opacity,
      }}
    >
      {taps.map((t, i) => {
        const r = prog(frame, t, at30(fps, 18), EASE.out);
        if (frame < t || r >= 1) return null;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x - px,
              top: y - px,
              width: px * 2,
              height: px * 2,
              borderRadius: "50%",
              border: `${fmt.s(3)}px solid ${alpha(theme.accent, 0.6)}`,
              background: alpha(theme.accent, 0.12),
              transform: `scale(${0.3 + r * 1.2})`,
              opacity: 1 - r,
            }}
          />
        );
      })}
      {kind === "touch" ? (
        <div
          style={{
            position: "absolute",
            left: x - px / 2,
            top: y - px / 2,
            width: px,
            height: px,
            borderRadius: "50%",
            background: "rgba(255,255,255,0.55)",
            border: `${fmt.s(2)}px solid rgba(255,255,255,0.9)`,
            boxShadow: `0 ${fmt.s(8)}px ${fmt.s(24)}px rgba(0,0,0,0.18)`,
            backdropFilter: "blur(2px)",
            transform: `scale(${1 - press * 0.22})`,
          }}
        />
      ) : (
        <svg
          width={px}
          height={px}
          viewBox="0 0 24 24"
          style={{
            position: "absolute",
            left: x - px * 0.18,
            top: y - px * 0.1,
            transform: `scale(${1 - press * 0.15})`,
            transformOrigin: "18% 10%",
            filter: `drop-shadow(0 ${fmt.s(4)}px ${fmt.s(6)}px rgba(0,0,0,0.25))`,
          }}
        >
          <path
            d="M5 2.5 L5 19 L9.3 15 L12.2 21.5 L15 20.3 L12.2 13.9 L18 13.6 Z"
            fill="#111"
            stroke="#fff"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </div>
  );
};
