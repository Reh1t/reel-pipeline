import React from "react";
import {
  Easing,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { INTER_FONT, MONO_FONT } from "../../fonts";
import { hexToRgba } from "../../theme";

export const SelectionBox: React.FC<{
  readonly children: React.ReactNode;
  readonly accent: string;
  readonly tag?: string;
  readonly padding?: string;
  readonly delayFrames?: number;
}> = ({ children, accent, tag, padding = "22px 32px", delayFrames = 2 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const localFrame = Math.max(0, frame - delayFrames);

  const boxSpring = spring({
    frame: localFrame,
    fps,
    config: { damping: 15, stiffness: 180, mass: 0.7 },
  });
  const handleScale = interpolate(localFrame, [2, 10], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const handleSize = 14;
  const half = -(handleSize / 2);

  return (
    <div
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        padding,
        border: `2.5px solid ${accent}`,
        backgroundColor: hexToRgba(accent, 0.08),
        scale: `${0.9 + boxSpring * 0.1}`,
        maxWidth: "100%",
        boxSizing: "border-box",
      }}
    >
      {tag ? (
        <div
          style={{
            position: "absolute",
            top: -32,
            left: -2,
            padding: "4px 12px",
            backgroundColor: accent,
            color: "#090D16",
            fontFamily: MONO_FONT,
            fontSize: 15,
            fontWeight: 700,
            borderRadius: "6px 6px 6px 0",
            opacity: handleScale,
          }}
        >
          {tag}
        </div>
      ) : null}

      {[
        { top: half, left: half },
        { top: half, right: half },
        { bottom: half, left: half },
        { bottom: half, right: half },
      ].map((pos, idx) => (
        <div
          key={idx}
          style={{
            position: "absolute",
            width: handleSize,
            height: handleSize,
            backgroundColor: "#FFFFFF",
            border: `2.5px solid ${accent}`,
            borderRadius: 3,
            scale: `${handleScale}`,
            ...pos,
          }}
        />
      ))}

      {children}
    </div>
  );
};

export const CursorPointer: React.FC<{
  readonly x: number;
  readonly y: number;
  readonly clicking?: boolean;
  readonly clickProgress?: number;
  readonly accent: string;
  readonly opacity?: number;
}> = ({ x, y, clicking = false, clickProgress = 0, accent, opacity = 1 }) => {
  const pressScale = clicking
    ? 1 - Math.sin(Math.min(1, Math.max(0, clickProgress)) * Math.PI) * 0.2
    : 1;
  const rippleScale = 0.4 + clickProgress * 2.1;
  const rippleOpacity = clicking ? Math.max(0, 1 - clickProgress) * 0.7 : 0;

  return (
    <div
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        translate: `${x}px ${y}px`,
        opacity,
        pointerEvents: "none",
        zIndex: 20,
      }}
    >
      {clicking && clickProgress > 0 && clickProgress < 1 ? (
        <div
          style={{
            position: "absolute",
            left: -18,
            top: -18,
            width: 36,
            height: 36,
            borderRadius: "50%",
            border: `3px solid ${accent}`,
            scale: `${rippleScale}`,
            opacity: rippleOpacity,
          }}
        />
      ) : null}

      <svg
        width={42}
        height={42}
        viewBox="0 0 32 32"
        style={{
          scale: `${pressScale}`,
          filter: "drop-shadow(0 6px 14px rgba(0,0,0,0.45))",
        }}
      >
        <path
          d="M5 3L25 14.5L15.8 17.2L12.5 26.5L5 3Z"
          fill="#FFFFFF"
          stroke="#090D16"
          strokeWidth={2.2}
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

export const StampBadge: React.FC<{
  readonly text: string;
  readonly color?: string;
  readonly delayFrames?: number;
  readonly rotateDeg?: number;
}> = ({ text, color = "#EF4444", delayFrames = 10, rotateDeg = -8 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const localFrame = Math.max(0, frame - delayFrames);

  if (frame < delayFrames) {
    return null;
  }

  const s = spring({
    frame: localFrame,
    fps,
    config: { damping: 11, stiffness: 220, mass: 0.7 },
  });
  const stampScale = interpolate(s, [0, 1], [2.1, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const opacity = interpolate(localFrame, [0, 4], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "10px 24px",
        borderRadius: 12,
        border: `3.5px solid ${color}`,
        outline: `2px solid ${hexToRgba(color, 0.35)}`,
        outlineOffset: 4,
        backgroundColor: hexToRgba(color, 0.12),
        color,
        fontFamily: INTER_FONT,
        fontSize: 28,
        fontWeight: 900,
        letterSpacing: "0.1em",
        textTransform: "uppercase",
        rotate: `${rotateDeg}deg`,
        scale: `${stampScale}`,
        opacity,
      }}
    >
      {text}
    </div>
  );
};
