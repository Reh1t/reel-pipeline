import { noise2D } from "@remotion/noise";
import { Circle, Rect, Triangle } from "@remotion/shapes";
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { MONO_FONT } from "../../fonts";
import { hexToRgba, type ResolvedPalette } from "../../theme";
import type { BackdropStyle } from "../../types";

const AMBIENT_CODE = [
  "const render = await bundle()",
  "spring({ damping: 14 })",
  "[i * 2 for i in range(8)]",
  "interpolate(frame, [0, 30])",
  "wav.shape[-1] / sr",
  "export const Reel = () =>",
];

export const ReelBackdrop: React.FC<{
  readonly palette: ResolvedPalette;
  readonly backdropStyle?: BackdropStyle;
}> = ({ palette, backdropStyle = "grid" }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: palette.background,
        overflow: "hidden",
      }}
    >
      {/* Pattern layer with gentle continuous drift so frames stay alive */}
      {backdropStyle === "dots" ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage: `radial-gradient(${palette.borderStrong} 1.5px, transparent 1.5px)`,
            backgroundSize: "36px 36px",
            backgroundPosition: `${((frame * 0.35) % 36).toFixed(1)}px ${((frame * 0.25) % 36).toFixed(1)}px`,
            maskImage:
              "radial-gradient(ellipse 88% 78% at 50% 45%, black 30%, transparent 100%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 88% 78% at 50% 45%, black 30%, transparent 100%)",
          }}
        />
      ) : backdropStyle !== "clean" ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundImage: `linear-gradient(to right, ${palette.gridLine} 1px, transparent 1px), linear-gradient(to bottom, ${palette.gridLine} 1px, transparent 1px)`,
            backgroundSize: "72px 72px",
            backgroundPosition: `${((frame * 0.45) % 72).toFixed(1)}px ${((frame * 0.32) % 72).toFixed(1)}px`,
            maskImage:
              "radial-gradient(ellipse 88% 78% at 50% 45%, black 35%, transparent 100%)",
            WebkitMaskImage:
              "radial-gradient(ellipse 88% 78% at 50% 45%, black 35%, transparent 100%)",
          }}
        />
      ) : null}

      {/* Floating geometric shapes (Deb92wnISDm / editorial style) */}
      {backdropStyle === "shapes" ? (
        <>
          <div
            style={{
              position: "absolute",
              left: 110,
              top: 390,
              translate: `${noise2D("s1x", t * 0.35, 0) * 18}px ${noise2D("s1y", 0, t * 0.35) * 24}px`,
              rotate: `${frame * 0.5}deg`,
              opacity: palette.isLight ? 0.25 : 0.18,
            }}
          >
            <Circle radius={26} fill={palette.accent} />
          </div>
          <div
            style={{
              position: "absolute",
              right: 120,
              top: 440,
              translate: `${noise2D("s2x", t * 0.3, 1) * 20}px ${noise2D("s2y", 1, t * 0.3) * 20}px`,
              rotate: `${-frame * 0.6}deg`,
              opacity: palette.isLight ? 0.22 : 0.16,
            }}
          >
            <Rect
              width={46}
              height={46}
              cornerRadius={10}
              fill={palette.accent}
            />
          </div>
          <div
            style={{
              position: "absolute",
              left: 160,
              top: 1030,
              translate: `${noise2D("s3x", t * 0.28, 2) * 16}px ${noise2D("s3y", 2, t * 0.28) * 18}px`,
              rotate: `${frame * 0.45}deg`,
              opacity: palette.isLight ? 0.22 : 0.16,
            }}
          >
            <Triangle length={52} direction="up" fill={palette.accent} />
          </div>
          <div
            style={{
              position: "absolute",
              right: 145,
              top: 1010,
              translate: `${noise2D("s4x", t * 0.32, 3) * 18}px ${noise2D("s4y", 3, t * 0.32) * 18}px`,
              opacity: palette.isLight ? 0.22 : 0.14,
            }}
          >
            <Circle
              radius={22}
              fill="transparent"
              stroke={palette.accent}
              strokeWidth={6}
            />
          </div>
        </>
      ) : null}

      {/* Floating ambient code tokens (DfUueC_J5xs style) */}
      {backdropStyle === "code" ? (
        <>
          {AMBIENT_CODE.map((snippet, idx) => {
            const xBase = idx % 2 === 0 ? 74 : 620;
            const yBase = 360 + Math.floor(idx / 2) * 265;
            const dx = noise2D(`cx-${idx}`, t * 0.22, idx) * 20;
            const dy = noise2D(`cy-${idx}`, idx, t * 0.22) * 18;
            return (
              <div
                key={idx}
                style={{
                  position: "absolute",
                  left: xBase,
                  top: yBase,
                  translate: `${dx}px ${dy}px`,
                  fontFamily: MONO_FONT,
                  fontSize: 17,
                  fontWeight: 500,
                  color: palette.textMuted,
                  opacity: palette.isLight ? 0.32 : 0.24,
                  padding: "6px 12px",
                  borderRadius: 8,
                  border: `1px solid ${palette.border}`,
                  backgroundColor: palette.isLight
                    ? "rgba(255,255,255,0.45)"
                    : "rgba(255,255,255,0.02)",
                  pointerEvents: "none",
                }}
              >
                {snippet}
              </div>
            );
          })}
        </>
      ) : null}

      {/* Ambient radial glow */}
      {palette.mode !== "accent" ? (
        <div
          style={{
            position: "absolute",
            top: 200,
            left: "50%",
            width: 960,
            height: 680,
            marginLeft: -480,
            borderRadius: "50%",
            scale: `${1 + Math.sin(t * 1.4) * 0.045}`,
            background: `radial-gradient(circle, ${hexToRgba(palette.accent, palette.isLight ? 0.1 : 0.14)} 0%, ${hexToRgba(palette.accent, 0.025)} 45%, transparent 72%)`,
            filter: "blur(24px)",
          }}
        />
      ) : null}
    </AbsoluteFill>
  );
};
