import React from "react";
import {
  Sequence,
  Easing,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Sfx } from "../kit/audio/mix";
import { DISPLAY_FONT, INTER_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import type { ResolvedPalette } from "../theme";
import type { OrbAgentsSceneData } from "../types";
import { wordRevealFrames } from "../kit/utils/wordReveal";
import { LIGHT_TONES } from "./ObjectLineScene";

/** A glass orb (the product) with labelled chips orbiting it (agents, machines, sandboxes) and one typed line under it. */
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const OrbAgentsScene: React.FC<{
  readonly scene: OrbAgentsSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const D = useSceneDurationInFrames();
  const stage = Math.min(width / 1920, height / 1080);
  const tone =
    LIGHT_TONES[scene.tone as keyof typeof LIGHT_TONES] ?? LIGHT_TONES.sky;
  const t = frame / fps;
  const push = interpolate(frame, [0, D], [1, 1.05], clamp);
  const items = (scene.items ?? []).slice(0, 6);
  const words = scene.line.split(/\s+/).filter(Boolean);
  const reveal = wordRevealFrames(words, scene.wordTimings, fps, D);
  const em = new Set(
    (scene.emphasis ?? []).map((e) =>
      e.toLowerCase().replace(/[^a-z0-9]/g, ""),
    ),
  );
  const orbIn = spring({
    frame,
    fps,
    config: { damping: 13, stiffness: 110, mass: 0.9 },
  });
  const cx = 960;
  const cy = 400;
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
          <Sfx src="library/sfx/sky-chime.wav" volume={0.3} />
        </Sequence>
      ) : null}
      <div
        style={{
          position: "absolute",
          left: (width - 1920 * stage) / 2,
          top: (height - 1080 * stage) / 2,
          width: 1920,
          height: 1080,
          transform: `scale(${stage}) translate(960px, 486px) scale(${push}) translate(-960px, -486px)`,
          transformOrigin: "top left",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: cx - 520,
            top: cy - 330,
            width: 1040,
            height: 660,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${tone.glow} 0%, rgba(255,255,255,0) 68%)`,
          }}
        />
        <div
          style={{
            position: "absolute",
            left: cx - 640,
            top: cy - 170,
            width: 1280,
            height: 340,
            borderRadius: "50%",
            border: `2px dashed ${tone.accent}33`,
            transform: "rotateX(0deg)",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: cx - 190,
            top: cy - 190,
            width: 380,
            height: 380,
            borderRadius: "50%",
            background:
              "radial-gradient(circle at 32% 26%, #FFFFFF 0%, #CFE6F6 36%, #6FB1E2 100%)",
            boxShadow:
              "inset -22px -30px 60px rgba(30,90,150,0.30), 0 40px 60px rgba(16,36,58,0.18)",
            transform: `scale(${interpolate(orbIn, [0, 1], [0.7, 1]) * (1 + 0.02 * Math.sin(t * 2))})`,
            opacity: orbIn,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: DISPLAY_FONT,
            fontWeight: 700,
            fontSize: 66,
            color: tone.ink,
            letterSpacing: "-0.03em",
          }}
        >
          {scene.center ?? ""}
        </div>
        {items.map((it, i) => {
          const a = t * 0.5 + (i / items.length) * Math.PI * 2;
          const x = cx + Math.cos(a) * 600;
          const y = cy + Math.sin(a) * 150;
          const depth = (Math.sin(a) + 1) / 2;
          const at = Math.round(D * 0.1) + i * 4;
          const e = spring({
            frame: frame - at,
            fps,
            config: { damping: 14, stiffness: 130 },
          });
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: x,
                top: y,
                transform: `translate(-50%, -50%) scale(${(0.82 + depth * 0.3) * e})`,
                opacity: e * (0.7 + depth * 0.3),
                zIndex: Math.round(depth * 10),
                padding: "20px 38px",
                borderRadius: 999,
                background: "rgba(255,255,255,0.88)",
                border: "2px solid #fff",
                boxShadow: "0 16px 34px rgba(16,36,58,0.14)",
                fontSize: 50,
                fontWeight: 650,
                color: tone.ink,
                whiteSpace: "nowrap",
              }}
            >
              <span
                style={{
                  display: "inline-block",
                  width: 20,
                  height: 20,
                  borderRadius: "50%",
                  background: tone.accent,
                  marginRight: 16,
                }}
              />
              {it}
            </div>
          );
        })}
        <div
          style={{
            position: "absolute",
            left: 160,
            right: 160,
            top: 740,
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "center",
            columnGap: "0.26em",
            fontFamily: DISPLAY_FONT,
            fontSize: 112,
            lineHeight: 1.05,
            letterSpacing: "-0.03em",
            color: tone.ink,
            textAlign: "center",
          }}
        >
          {words.map((w, i) => {
            const p = interpolate(frame, [reveal[i], reveal[i] + 9], [0, 1], {
              easing: Easing.out(Easing.cubic),
              ...clamp,
            });
            const isEm = em.has(w.toLowerCase().replace(/[^a-z0-9]/g, ""));
            return (
              <span
                key={i}
                style={{
                  display: "inline-block",
                  opacity: p,
                  transform: `translateY(${(1 - p) * 20}px)`,
                  filter: `blur(${(1 - p) * 7}px)`,
                  color: isEm ? tone.accent : tone.ink,
                  fontWeight: isEm ? 700 : 600,
                }}
              >
                {w}
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
};
