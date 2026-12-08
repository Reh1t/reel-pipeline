import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { useTheme } from "./theme";
import { mix, prog } from "./time";
import { EASE, at30 } from "./tokens";

/**
 * A number that counts to its value (tabular digits, so the width never jitters).
 * Use real values only: the number on screen is a claim.
 */
export const Counter: React.FC<{
  readonly to: number;
  readonly from?: number;
  readonly start?: number;
  /** Frames at 30 fps (scaled to the fps). */
  readonly dur?: number;
  readonly decimals?: number;
  readonly prefix?: string;
  readonly suffix?: string;
  readonly size?: number;
  readonly color?: string;
  readonly weight?: number;
  readonly style?: React.CSSProperties;
}> = ({
  to,
  from = 0,
  start = 0,
  dur = 28,
  decimals = 0,
  prefix = "",
  suffix = "",
  size,
  color,
  weight = 700,
  style,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const theme = useTheme();
  const p = prog(frame, start, at30(fps, dur), EASE.out);
  const v = mix(p, from, to);
  const shown = v.toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return (
    <span
      style={{
        fontFamily: theme.display,
        fontWeight: weight,
        fontSize: size,
        color: color ?? theme.ink,
        fontVariantNumeric: "tabular-nums",
        letterSpacing: "-0.04em",
        ...style,
      }}
    >
      {prefix}
      {shown}
      {suffix}
    </span>
  );
};
