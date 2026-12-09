import React from "react";
import {
  Easing,
  Img,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Sfx } from "../kit/audio/mix";
import { BrandMark } from "../brand";
import { resolvePublicOrUrl } from "../kit/components/MediaBackdrop";
import { DISPLAY_FONT, INTER_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import type { ResolvedPalette } from "../theme";
import type { TypeSkySceneData } from "../types";
import { wordRevealFrames } from "../kit/utils/wordReveal";

/**
 * Hook: a painted sky (generated still, slow Ken Burns) with one question typed word by word in big
 * white type. A word written as {chip} becomes an inline glass pill with the product mark.
 * Metaphor Objects template, beat 1.
 */
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const TypeSkyScene: React.FC<{
  readonly scene: TypeSkySceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const D = useSceneDurationInFrames();
  const stage = Math.min(width / 1920, height / 1080);
  const tokens = scene.line.split(/\s+/).filter(Boolean);
  const words = tokens.map((w) => (w === "{chip}" ? (scene.chip ?? "") : w));
  const reveal = wordRevealFrames(words, scene.wordTimings, fps, D, 0.04, 0.62);
  const em = new Set(
    (scene.emphasis ?? []).map((e) =>
      e.toLowerCase().replace(/[^a-z0-9]/g, ""),
    ),
  );
  const zoom = interpolate(frame, [0, D], [1.12, 1.0], {
    easing: Easing.out(Easing.quad),
    ...clamp,
  });
  const panX = interpolate(frame, [0, D], [-40, 20], clamp);
  const fontSize = Math.max(
    88,
    Math.min(132, 132 - Math.max(0, scene.line.length - 26) * 2),
  );

  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        background:
          "linear-gradient(180deg, #5E9BE0 0%, #A9CDF0 55%, #E8D9C4 100%)",
        fontFamily: INTER_FONT,
      }}
    >
      {sfxEnabled ? (
        <Sequence from={1} durationInFrames={30} layout="none">
          <Sfx src="library/sfx/sky-chime.wav" volume={0.3} />
        </Sequence>
      ) : null}
      {scene.skyImage ? (
        <Img
          src={resolvePublicOrUrl(scene.skyImage)}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: `translateX(${panX}px) scale(${zoom})`,
          }}
        />
      ) : (
        <div
          style={{
            position: "absolute",
            inset: "-10%",
            background:
              "radial-gradient(40% 22% at 30% 30%, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0) 70%), radial-gradient(50% 20% at 72% 42%, rgba(255,255,255,0.7) 0%, rgba(255,255,255,0) 70%), radial-gradient(70% 30% at 50% 100%, rgba(150,180,120,0.7) 0%, rgba(150,180,120,0) 70%)",
            transform: `translateX(${panX}px) scale(${zoom})`,
          }}
        />
      )}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(70% 60% at 50% 50%, rgba(20,40,70,0.22) 0%, rgba(20,40,70,0) 75%)",
        }}
      />
      <div
        style={{
          position: "absolute",
          left: (width - 1920 * stage) / 2,
          top: (height - 1080 * stage) / 2,
          width: 1920,
          height: 1080,
          transform: `scale(${stage})`,
          transformOrigin: "top left",
          display: "flex",
          flexWrap: "wrap",
          alignContent: "center",
          justifyContent: "center",
          columnGap: "0.28em",
          rowGap: "0.1em",
          padding: "0 200px",
          boxSizing: "border-box",
          fontFamily: DISPLAY_FONT,
          fontSize,
          lineHeight: 1.08,
          letterSpacing: "-0.035em",
          color: "#FFFFFF",
          textAlign: "center",
          textShadow: "0 6px 40px rgba(10,30,60,0.35)",
        }}
      >
        {tokens.map((tok, i) => {
          const p = interpolate(frame, [reveal[i], reveal[i] + 9], [0, 1], {
            easing: Easing.out(Easing.cubic),
            ...clamp,
          });
          if (tok === "{chip}") {
            const pop = spring({
              frame: frame - reveal[i],
              fps,
              config: { damping: 12, stiffness: 170, mass: 0.8 },
            });
            return (
              <span
                key={i}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.22em",
                  padding: "0.08em 0.4em 0.12em 0.26em",
                  borderRadius: 999,
                  background: "rgba(255,255,255,0.82)",
                  border: "2px solid rgba(255,255,255,0.95)",
                  boxShadow: "0 18px 40px rgba(10,30,60,0.22)",
                  color: "#10243A",
                  textShadow: "none",
                  fontWeight: 700,
                  fontSize: "0.78em",
                  transform: `scale(${pop})`,
                  opacity: Math.min(1, pop * 1.5),
                }}
              >
                <BrandMark size={Math.round(fontSize * 0.9)} color="#10243A" />
                {scene.chip}
              </span>
            );
          }
          const isEm = em.has(tok.toLowerCase().replace(/[^a-z0-9]/g, ""));
          return (
            <span
              key={i}
              style={{
                display: "inline-block",
                opacity: p,
                transform: `translateY(${(1 - p) * 24}px)`,
                filter: `blur(${(1 - p) * 8}px)`,
                fontWeight: isEm ? 800 : 650,
                fontStyle: isEm ? "italic" : "normal",
              }}
            >
              {tok}
            </span>
          );
        })}
      </div>
    </div>
  );
};
