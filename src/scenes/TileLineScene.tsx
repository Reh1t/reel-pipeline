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
import type { TileLineSceneData } from "../types";
import { wordRevealFrames } from "../kit/utils/wordReveal";
import { LIGHT_TONES } from "./ObjectLineScene";

/**
 * A big centred line typed word by word, with glass tiles (file names, sizes, states) drifting around it.
 * The tiles carry the product's own nouns. Light backgrounds only (Metaphor Objects template).
 */

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
// Fixed slots around the line (1920x1080 stage): x, y, rotation, drift phase.
const SLOTS = [
  { x: 110, y: 90, r: -6, p: 0.0 },
  { x: 1250, y: 80, r: 5, p: 1.3 },
  { x: 80, y: 770, r: 4, p: 2.1 },
  { x: 1340, y: 780, r: -5, p: 0.7 },
  { x: 700, y: 60, r: 2, p: 2.9 },
  { x: 740, y: 880, r: -3, p: 1.9 },
];

export const TileLineScene: React.FC<{
  readonly scene: TileLineSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const D = useSceneDurationInFrames();
  const stage = Math.min(width / 1920, height / 1080);
  const tone =
    LIGHT_TONES[scene.tone as keyof typeof LIGHT_TONES] ?? LIGHT_TONES.paper;
  const t = frame / fps;
  const words = scene.line.split(/\s+/).filter(Boolean);
  const reveal = wordRevealFrames(words, scene.wordTimings, fps, D);
  const emphasis = new Set(
    (scene.emphasis ?? []).map((e) =>
      e.toLowerCase().replace(/[^a-z0-9]/g, ""),
    ),
  );
  const tiles = (scene.tiles ?? []).slice(0, SLOTS.length);
  const fontSize = Math.max(
    84,
    Math.min(150, 150 - Math.max(0, scene.line.length - 16) * 3),
  );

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
          <Sfx src="library/sfx/droplet-pop.wav" volume={0.3} />
        </Sequence>
      ) : null}
      <div
        style={{
          position: "absolute",
          left: (width - 1920 * stage) / 2,
          top: (height - 1080 * stage) / 2,
          width: 1920,
          height: 1080,
          transform: `scale(${stage})`,
          transformOrigin: "top left",
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `radial-gradient(900px 520px at 50% 50%, ${tone.glow} 0%, rgba(255,255,255,0) 70%)`,
          }}
        />
        {tiles.map((tile, i) => {
          const s = SLOTS[i];
          const at = Math.round(D * 0.12) + i * 5;
          const e = spring({
            frame: frame - at,
            fps,
            config: { damping: 14, stiffness: 120, mass: 0.9 },
          });
          const dy = Math.sin(t * 1.3 + s.p) * 12;
          const dx = Math.cos(t * 0.9 + s.p) * 8;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: s.x,
                top: s.y,
                display: "flex",
                alignItems: "center",
                gap: 16,
                padding: "24px 38px",
                borderRadius: 26,
                background: "rgba(255,255,255,0.82)",
                border: "2px solid rgba(255,255,255,0.95)",
                boxShadow:
                  "0 22px 44px rgba(16,36,58,0.13), inset 0 1px 0 #fff",
                color: tone.ink,
                opacity: e,
                transform: `translate(${dx}px, ${dy + (1 - e) * 40}px) rotate(${s.r}deg) scale(${0.9 + 0.1 * e})`,
              }}
            >
              <div
                style={{
                  width: 50,
                  height: 40,
                  borderRadius: 10,
                  background: `linear-gradient(180deg, ${tone.accent}CC, ${tone.accent})`,
                  boxShadow: "inset 0 1px 0 rgba(255,255,255,0.5)",
                }}
              />
              <div style={{ fontSize: 46, fontWeight: 650 }}>{tile.name}</div>
              {tile.note ? (
                <div
                  style={{ fontSize: 38, fontWeight: 600, color: tone.accent }}
                >
                  {tile.note}
                </div>
              ) : null}
            </div>
          );
        })}
        <div
          style={{
            position: "absolute",
            left: 160,
            right: 160,
            top: 0,
            bottom: 0,
            display: "flex",
            flexWrap: "wrap",
            alignContent: "center",
            justifyContent: "center",
            columnGap: "0.26em",
            rowGap: "0.04em",
            fontFamily: DISPLAY_FONT,
            fontSize,
            lineHeight: 1.04,
            letterSpacing: "-0.035em",
            textAlign: "center",
            color: tone.ink,
          }}
        >
          {words.map((w, i) => {
            const p = interpolate(frame, [reveal[i], reveal[i] + 9], [0, 1], {
              easing: Easing.out(Easing.cubic),
              ...clamp,
            });
            const em = emphasis.has(w.toLowerCase().replace(/[^a-z0-9]/g, ""));
            return (
              <span
                key={i}
                style={{
                  display: "inline-block",
                  opacity: p,
                  transform: `translateY(${(1 - p) * 22}px)`,
                  filter: `blur(${(1 - p) * 8}px)`,
                  color: em ? tone.accent : tone.ink,
                  fontWeight: em ? 700 : 600,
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
