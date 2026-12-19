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
import { needsDarkText, type ResolvedPalette } from "../theme";
import type { ChecklistSceneData } from "../types";
import { wordRevealFrames } from "../kit/utils/wordReveal";
import { useBrand } from "../brand";
import { toneFor } from "./ObjectLineScene";

/** A glass card of 2-5 rows that tick on one by one, with a typed line beside it. */
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const ChecklistScene: React.FC<{
  readonly scene: ChecklistSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const D = useSceneDurationInFrames();
  const stage = Math.min(width / 1920, height / 1080);
  const tone = toneFor(scene.tone, useBrand(), "paper");
  const rows = (scene.rows ?? []).slice(0, 5);
  const words = scene.line.split(/\s+/).filter(Boolean);
  const reveal = wordRevealFrames(words, scene.wordTimings, fps, D);
  const em = new Set(
    (scene.emphasis ?? []).map((e) =>
      e.toLowerCase().replace(/[^a-z0-9]/g, ""),
    ),
  );
  const cardIn = spring({
    frame,
    fps,
    config: { damping: 15, stiffness: 120 },
  });
  const t = frame / fps;
  const push = interpolate(frame, [0, D], [1, 1.06], {
    easing: Easing.inOut(Easing.quad),
    ...clamp,
  });
  const floatY = Math.sin(t * 1.5) * 10;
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
          <Sfx src="library/sfx/ui-tick.wav" volume={0.35} />
        </Sequence>
      ) : null}
      <div
        style={{
          position: "absolute",
          left: (width - 1920 * stage) / 2,
          top: (height - 1080 * stage) / 2,
          width: 1920,
          height: 1080,
          transform: `scale(${stage}) translate(960px, 540px) scale(${push}) translate(-960px, -540px)`,
          transformOrigin: "top left",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 80,
            top: 140,
            width: 900,
            height: 800,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${tone.glow} 0%, rgba(255,255,255,0) 66%)`,
          }}
        />
        <div
          style={{
            position: "absolute",
            left: 1000,
            top: 0,
            bottom: 0,
            width: 820,
            display: "flex",
            flexWrap: "wrap",
            alignContent: "center",
            columnGap: "0.26em",
            fontFamily: DISPLAY_FONT,
            fontSize: 104,
            lineHeight: 1.06,
            letterSpacing: "-0.03em",
            color: tone.ink,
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
        <div
          style={{
            position: "absolute",
            left: 110,
            top: 150,
            width: 860,
            padding: "44px 50px",
            borderRadius: 44,
            background: "rgba(255,255,255,0.86)",
            border: "2px solid #fff",
            boxShadow: "0 34px 70px rgba(16,36,58,0.16)",
            opacity: cardIn,
            transform: `translateY(${(1 - cardIn) * 40 + floatY}px) rotate(${-1.5 + Math.sin(t * 0.9) * 0.6}deg)`,
          }}
        >
          {scene.title ? (
            <div
              style={{
                fontSize: 30,
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                color: tone.accent,
                marginBottom: 22,
              }}
            >
              {scene.title}
            </div>
          ) : null}
          {rows.map((r, i) => {
            const at =
              Math.round(D * 0.18) +
              Math.round(((D * 0.5) / Math.max(1, rows.length)) * i);
            const k = spring({
              frame: frame - at,
              fps,
              config: { damping: 11, stiffness: 190, mass: 0.7 },
            });
            return (
              <div
                key={i}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 26,
                  padding: "20px 0",
                  borderTop: i ? "2px solid rgba(16,36,58,0.07)" : "none",
                }}
              >
                <div
                  style={{
                    width: 62,
                    height: 62,
                    borderRadius: 18,
                    background: k > 0.5 ? tone.accent : "rgba(16,36,58,0.08)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: needsDarkText(tone.accent) ? "#090D16" : "#fff",
                    fontSize: 36,
                    fontWeight: 800,
                    transform: `scale(${0.9 + 0.2 * Math.min(1, k)})`,
                  }}
                >
                  {k > 0.5 ? "✓" : ""}
                </div>
                <div style={{ fontSize: 54, fontWeight: 600, color: tone.ink }}>
                  {r}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
