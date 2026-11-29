import React from "react";
import { AbsoluteFill } from "remotion";
import { hexToRgba, THEME } from "../theme";

export const ReelBackdrop: React.FC<{ readonly accent: string }> = ({
  accent,
}) => {
  return (
    <AbsoluteFill
      style={{
        backgroundColor: THEME.background,
        overflow: "hidden",
      }}
    >
      {/* Subtle architectural grid */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)",
          backgroundSize: "72px 72px",
          maskImage:
            "radial-gradient(ellipse 85% 75% at 50% 45%, black 35%, transparent 100%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 85% 75% at 50% 45%, black 35%, transparent 100%)",
        }}
      />

      {/* Top-center ambient accent glow */}
      <div
        style={{
          position: "absolute",
          top: 180,
          left: "50%",
          width: 960,
          height: 680,
          marginLeft: -480,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${hexToRgba(accent, 0.14)} 0%, ${hexToRgba(accent, 0.03)} 45%, transparent 72%)`,
          filter: "blur(24px)",
        }}
      />

      {/* Lower subtle accent glow near caption band */}
      <div
        style={{
          position: "absolute",
          top: 1080,
          left: "50%",
          width: 820,
          height: 460,
          marginLeft: -410,
          borderRadius: "50%",
          background: `radial-gradient(circle, ${hexToRgba(accent, 0.07)} 0%, transparent 70%)`,
          filter: "blur(32px)",
        }}
      />
    </AbsoluteFill>
  );
};
