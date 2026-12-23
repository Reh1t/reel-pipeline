import React from "react";
import {
  Sequence,
  Easing,
  Img,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Sfx } from "../kit/audio/mix";
import { resolvePublicOrUrl } from "../kit/components/MediaBackdrop";
import { DISPLAY_FONT, INTER_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import type { ResolvedPalette } from "../theme";
import type { ObjectLineSceneData } from "../types";
import { wordRevealFrames } from "../kit/utils/wordReveal";

/**
 * One clay-glass object that stands for one idea, with one short line typed in time with the voice.
 * Light backgrounds only. The object is a generated still (cut out by assets.py); the type is code.
 * Template: "Metaphor Objects" (docs/METAPHOR_OBJECTS_TEMPLATE.md).
 */

export const LIGHT_TONES = {
  mist: {
    bg: "linear-gradient(180deg, #F8FAFD 0%, #E6EDF5 100%)",
    ink: "#10243A",
    accent: "#2A86C8",
    glow: "rgba(122,182,232,0.38)",
  },
  sky: {
    bg: "linear-gradient(180deg, #E9F5FB 0%, #C6E4F2 100%)",
    ink: "#0E2B40",
    accent: "#1B79B8",
    glow: "rgba(90,170,225,0.40)",
  },
  paper: {
    bg: "linear-gradient(180deg, #F6F6F4 0%, #E8E8E5 100%)",
    ink: "#17212B",
    accent: "#2A6FB0",
    glow: "rgba(150,170,195,0.35)",
  },
} as const;

export type ToneColors = {
  bg: string;
  ink: string;
  accent: string;
  glow: string;
};

/** A light tone by name; "brand" builds one from the brand kit (opt-in), else mist. */
export function toneFor(
  name: string | undefined,
  brand?: { ink?: string; paper?: string; uiAccent?: string },
  fallback: keyof typeof LIGHT_TONES = "mist",
): ToneColors {
  if (name === "brand" && brand?.ink) {
    const paper = brand.paper || "#F7F7FA";
    const accent = brand.uiAccent || LIGHT_TONES.mist.accent;
    return {
      bg: `linear-gradient(180deg, ${paper} 0%, ${mixHex(paper, accent, 0.1)} 100%)`,
      ink: brand.ink,
      accent,
      glow: `${accent}40`,
    };
  }
  return LIGHT_TONES[name as keyof typeof LIGHT_TONES] ?? LIGHT_TONES[fallback];
}

function mixHex(a: string, b: string, t: number): string {
  const p = (h: string) =>
    [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x
    .map((v, i) =>
      Math.round(v + (y[i] - v) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const ObjectLineScene: React.FC<{
  readonly scene: ObjectLineSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const D = useSceneDurationInFrames();
  const stage = Math.min(width / 1920, height / 1080);
  const tone =
    LIGHT_TONES[scene.tone as keyof typeof LIGHT_TONES] ?? LIGHT_TONES.mist;
  const layout = scene.layout ?? "right";
  const motion = scene.motion ?? "float";
  const t = frame / fps;

  const lines = scene.lines.length ? scene.lines : [scene.say];
  const flat = lines.flatMap((l, li) =>
    l
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => ({ w, li })),
  );
  const reveal = wordRevealFrames(
    flat.map((x) => x.w),
    scene.wordTimings,
    fps,
    D,
  );
  const emphasis = new Set(
    (scene.emphasis ?? []).map((e) =>
      e.toLowerCase().replace(/[^a-z0-9]/g, ""),
    ),
  );
  const longest = Math.max(...lines.map((l) => l.length));
  const fontSize = Math.max(
    60,
    Math.min(104, 104 - Math.max(0, longest - 14) * 2),
  );

  const enter = spring({
    frame,
    fps,
    config: { damping: 15, stiffness: 120, mass: 0.9 },
  });
  const objScale = interpolate(enter, [0, 1], [0.86, 1]);
  const objOpacity = interpolate(frame, [0, 10], [0, 1], clamp);
  const floatY =
    motion === "float"
      ? Math.sin(t * 1.6) * 14
      : motion === "tilt"
        ? Math.sin(t * 1.2) * 8
        : 0;
  const rot =
    motion === "swing"
      ? Math.sin(t * 1.9) * 7
      : motion === "tilt"
        ? Math.sin(t * 0.9) * 3.2
        : Math.sin(t * 1.1) * 1.6;
  const breathe = motion === "tilt" ? 1 + 0.025 * Math.sin(t * 1.3) : 1;
  const push = interpolate(frame, [0, D], [1, 1.035], {
    easing: Easing.inOut(Easing.quad),
    ...clamp,
  });

  const objBox =
    layout === "center"
      ? { left: 580, top: 40, size: 700 }
      : layout === "left"
        ? { left: 120, top: 150, size: 780 }
        : { left: 1020, top: 150, size: 780 };
  const textBox =
    layout === "center"
      ? { left: 160, top: 770, width: 1600, align: "center" as const }
      : layout === "left"
        ? { left: 1000, top: 0, width: 800, align: "left" as const }
        : { left: 120, top: 0, width: 800, align: "left" as const };

  const hasObject = Boolean(scene.objectImage);
  const shadowScale = 1 - floatY / 140;

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        background: tone.bg,
        fontFamily: INTER_FONT,
      }}
    >
      {sfxEnabled ? (
        <Sequence from={1} durationInFrames={24} layout="none">
          <Sfx src="library/sfx/lens-swell.wav" volume={0.32} />
        </Sequence>
      ) : null}
      <div
        style={{
          position: "absolute",
          left: (width - 1920 * stage) / 2,
          top: (height - 1080 * stage) / 2,
          width: 1920,
          height: 1080,
          transform: `scale(${stage * push})`,
          transformOrigin: "top left",
        }}
      >
        {/* soft glow behind the object */}
        <div
          style={{
            position: "absolute",
            left: objBox.left - 120,
            top: objBox.top - 80,
            width: objBox.size + 240,
            height: objBox.size + 240,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${tone.glow} 0%, rgba(255,255,255,0) 66%)`,
          }}
        />
        {/* contact shadow */}
        <div
          style={{
            position: "absolute",
            left: objBox.left + objBox.size * 0.2,
            top: objBox.top + objBox.size * 0.93,
            width: objBox.size * 0.6,
            height: 44,
            borderRadius: "50%",
            background:
              "radial-gradient(ellipse, rgba(16,36,58,0.26) 0%, rgba(16,36,58,0) 70%)",
            filter: "blur(8px)",
            opacity: objOpacity * 0.9,
            transform: `scale(${shadowScale}, ${shadowScale})`,
          }}
        />
        {/* the object */}
        <div
          style={{
            position: "absolute",
            left: objBox.left,
            top: objBox.top,
            width: objBox.size,
            height: objBox.size,
            opacity: objOpacity,
            transform: `translateY(${floatY + interpolate(enter, [0, 1], [46, 0])}px) rotate(${rot}deg) scale(${objScale * breathe})`,
            transformOrigin: motion === "swing" ? "50% 4%" : "50% 55%",
          }}
        >
          {hasObject ? (
            <Img
              src={resolvePublicOrUrl(scene.objectImage as string)}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "contain",
                filter: "drop-shadow(0 26px 36px rgba(16,36,58,0.20))",
              }}
            />
          ) : scene.previewNote ? (
            <div
              style={{
                position: "absolute",
                inset: "12%",
                borderRadius: "34%",
                border: "4px dashed currentColor",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                textAlign: "center",
                padding: 40,
                color: tone.ink,
                opacity: 0.7,
                fontSize: 34,
                lineHeight: 1.3,
                fontWeight: 600,
              }}
            >
              3D object goes here. It is made after you approve.
            </div>
          ) : (
            <div
              style={{
                position: "absolute",
                inset: "12%",
                borderRadius: "34%",
                background:
                  "radial-gradient(circle at 32% 26%, #FFFFFF 0%, #CFE6F6 38%, #86BDE6 100%)",
                boxShadow:
                  "inset -18px -24px 46px rgba(40,100,160,0.28), 0 26px 40px rgba(16,36,58,0.18)",
                display: "flex",
                alignItems: "flex-end",
                justifyContent: "center",
                paddingBottom: 34,
                color: "rgba(16,36,58,0.5)",
                fontSize: 24,
                fontWeight: 600,
              }}
            >
              object renders after approval
            </div>
          )}
        </div>
        {/* the line */}
        <div
          style={{
            position: "absolute",
            left: textBox.left,
            top: layout === "center" ? textBox.top : 0,
            bottom: layout === "center" ? undefined : 0,
            width: textBox.width,
            display: "flex",
            flexDirection: "column",
            justifyContent: layout === "center" ? "flex-start" : "center",
            alignItems: textBox.align === "center" ? "center" : "flex-start",
            textAlign: textBox.align,
            color: tone.ink,
            fontFamily: DISPLAY_FONT,
            fontSize,
            lineHeight: 1.06,
            letterSpacing: "-0.03em",
          }}
        >
          {lines.map((line, li) => (
            <div
              key={li}
              style={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent:
                  textBox.align === "center" ? "center" : "flex-start",
                columnGap: "0.26em",
              }}
            >
              {flat.map((x, wi) => {
                if (x.li !== li) return null;
                const at = reveal[wi];
                const p = interpolate(frame, [at, at + 9], [0, 1], {
                  easing: Easing.out(Easing.cubic),
                  ...clamp,
                });
                const em = emphasis.has(
                  x.w.toLowerCase().replace(/[^a-z0-9]/g, ""),
                );
                return (
                  <span
                    key={wi}
                    style={{
                      display: "inline-block",
                      opacity: p,
                      transform: `translateY(${(1 - p) * 20}px)`,
                      filter: `blur(${(1 - p) * 7}px)`,
                      color: em ? tone.accent : tone.ink,
                      fontWeight: em ? 700 : 600,
                    }}
                  >
                    {x.w}
                  </span>
                );
              })}
            </div>
          ))}
          {scene.caption ? (
            <div
              style={{
                marginTop: 30,
                alignSelf: textBox.align === "center" ? "center" : "flex-start",
                padding: "10px 22px",
                borderRadius: 999,
                background: "rgba(255,255,255,0.78)",
                border: "1.5px solid rgba(255,255,255,0.95)",
                boxShadow: "0 10px 26px rgba(16,36,58,0.10)",
                fontFamily: INTER_FONT,
                fontSize: 28,
                fontWeight: 600,
                letterSpacing: 0,
                color: tone.ink,
                opacity: interpolate(
                  frame,
                  [Math.round(D * 0.55), Math.round(D * 0.55) + 10],
                  [0, 1],
                  clamp,
                ),
              }}
            >
              {scene.caption}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
