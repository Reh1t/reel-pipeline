import React from "react";
import {
  Easing,
  Freeze,
  Img,
  interpolate,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Sfx } from "../kit/audio/mix";
import { BrandMark, useBrand } from "../brand";
import { DISPLAY_FONT, INTER_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import { needsDarkText, type ResolvedPalette } from "../theme";
import type { EndCardSceneData } from "../types";
import { toneFor } from "./ObjectLineScene";
import { Screen } from "./PhoneScreenScene";

/** Official badge artwork (not in git: public/brands/stores/ is ignored). Google Play: play.google.com/intl/en_us/badges (PNG, padding trimmed); App Store: developer.apple.com/app-store/marketing/guidelines (SVG). */
export const STORE_BADGE_FILES = {
  "google-play": "brands/stores/google-play.png",
  "app-store": "brands/stores/app-store.svg",
} as const;
const BADGE_ASPECT = { "google-play": 3.357, "app-store": 2.992 } as const;

/**
 * Light end card: the product mark and name arrive on a soft glow, then the tagline, then one call
 * to action. Replaces the dark logo-draw outro for the Metaphor Objects template.
 */

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const EndCardScene: React.FC<{
  readonly scene: EndCardSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const D = useSceneDurationInFrames();
  const brand = useBrand();
  // Portrait frames get a portrait stage (1080 x 1920) so the card fills a 9:16 frame; landscape is unchanged.
  const [SW, SH] = height > width ? [1080, 1920] : [1920, 1080];
  const stage = Math.min(width / SW, height / SH);
  const tone = toneFor(scene.tone, brand);
  const wordmark = brand.logoKind === "wordmark" && Boolean(brand.logo);
  const stores = scene.stores ?? [];
  const name = scene.name || brand.name || "";
  const letters = Array.from(name);

  const mark = spring({
    frame: frame - 2,
    fps,
    config: { damping: 14, stiffness: 110, mass: 0.9 },
  });
  const glow = interpolate(frame, [0, 26], [0.25, 1], clamp);
  const tagAt = Math.round(D * (scene.cta ? 0.32 : 0.2));
  const ctaAt = Math.round(D * 0.5);
  const tag = interpolate(frame, [tagAt, tagAt + 14], [0, 1], {
    easing: Easing.out(Easing.cubic),
    ...clamp,
  });
  const cta = spring({
    frame: frame - ctaAt,
    fps,
    config: { damping: 13, stiffness: 150, mass: 0.8 },
  });
  const shine = interpolate(
    frame,
    [ctaAt + 14, ctaAt + 38],
    [-120, 320],
    clamp,
  );
  const drift = interpolate(
    frame,
    [0, scene.cta ? Math.round(D * 0.6) : D],
    [0, -34],
    clamp,
  );
  // A steady push and a typed tagline keep the card alive the whole time (no still frame over ~1 s).
  const settle = scene.cta ? Math.round(D * 0.6) : D;
  const push = interpolate(frame, [0, settle], [0.96, 1.05], {
    easing: Easing.inOut(Easing.quad),
    ...clamp,
  });
  const tagWords = (scene.tagline ?? "").split(/\s+/).filter(Boolean);
  const tagEnd = scene.cta ? ctaAt - 4 : Math.round(D * 0.72);
  const tagStep = (tagEnd - tagAt) / Math.max(1, tagWords.length);
  const sweep = interpolate(frame, [0, settle], [-30, 130], clamp);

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
      {scene.over ? (
        // The last clip's last frame holds under the card, blurred, behind a white veil (playing on runs into menus).
        <>
          <div
            style={{
              position: "absolute",
              inset: 0,
              transform: "scale(1.12)",
              filter: "blur(22px) saturate(0.85)",
            }}
          >
            <Freeze frame={0}>
              <Screen
                src={scene.over.src}
                startAtSec={scene.over.atSec}
                cover={height > width}
              />
            </Freeze>
          </div>
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "rgba(255,255,255,0.74)",
            }}
          />
        </>
      ) : null}
      {sfxEnabled ? (
        <>
          <Sequence from={2} durationInFrames={30} layout="none">
            <Sfx src="library/sfx/sky-chime.wav" volume={0.32} />
          </Sequence>
          {scene.cta ? (
            <Sequence from={ctaAt} durationInFrames={14} layout="none">
              <Sfx src="library/sfx/pop.wav" volume={0.4} />
            </Sequence>
          ) : null}
        </>
      ) : null}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `linear-gradient(105deg, rgba(255,255,255,0) ${sweep - 18}%, rgba(255,255,255,0.55) ${sweep}%, rgba(255,255,255,0) ${sweep + 18}%)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(1100px 620px at 50% 108%, ${tone.glow} 0%, rgba(255,255,255,0) 70%), radial-gradient(700px 420px at 50% 40%, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0) 72%)`,
          opacity: glow,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: (width - SW * stage) / 2,
          top: (height - SH * stage) / 2,
          width: SW,
          height: SH,
          transform: `scale(${stage}) translate(${SW / 2}px, ${SH / 2}px) scale(${push}) translate(-${SW / 2}px, -${SH / 2}px)`,
          transformOrigin: "top left",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            transform: `translateY(${drift}px)`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 26,
              opacity: mark,
              transform: `scale(${interpolate(mark, [0, 1], [0.9, 1])})`,
            }}
          >
            <BrandMark size={wordmark ? 380 : 150} color={tone.ink} />
            {wordmark ? null : (
              <div
                style={{
                  display: "flex",
                  fontFamily: DISPLAY_FONT,
                  fontWeight: 700,
                  fontSize: 132,
                  letterSpacing: "-0.04em",
                  color: tone.ink,
                  lineHeight: 1,
                }}
              >
                {letters.map((c, i) => {
                  const p = interpolate(
                    frame,
                    [6 + i * 2, 18 + i * 2],
                    [0, 1],
                    { easing: Easing.out(Easing.cubic), ...clamp },
                  );
                  return (
                    <span
                      key={i}
                      style={{
                        display: "inline-block",
                        opacity: p,
                        filter: `blur(${(1 - p) * 9}px)`,
                        transform: `translateY(${(1 - p) * 16}px)`,
                      }}
                    >
                      {c === " " ? "\u00A0" : c}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
          {scene.tagline ? (
            <div
              style={{
                marginTop: scene.cta ? 34 : 40,
                fontFamily: scene.cta ? INTER_FONT : DISPLAY_FONT,
                // An opening title states the promise, so its tagline reads big; a closer leaves room for the button.
                fontSize: scene.cta ? 44 : 60,
                fontWeight: scene.cta ? 500 : 600,
                color: tone.ink,
                opacity: tag > 0 ? 0.82 : 0,
                transform: `translateY(${(1 - tag) * 14}px)`,
                letterSpacing: "-0.01em",
                // Portrait: wrap inside the frame.
                ...(SW === 1080
                  ? {
                      maxWidth: 920,
                      textAlign: "center" as const,
                      lineHeight: 1.3,
                    }
                  : {}),
              }}
            >
              {tagWords.map((w, i) => {
                const p = interpolate(
                  frame,
                  [tagAt + i * tagStep, tagAt + i * tagStep + 8],
                  [0, 1],
                  { easing: Easing.out(Easing.cubic), ...clamp },
                );
                return (
                  <span
                    key={i}
                    style={{
                      display: "inline-block",
                      marginRight: "0.28em",
                      opacity: p,
                      filter: `blur(${(1 - p) * 6}px)`,
                      transform: `translateY(${(1 - p) * 12}px)`,
                    }}
                  >
                    {w}
                  </span>
                );
              })}
            </div>
          ) : null}
          {scene.cta ? (
            <div
              style={{
                position: "relative",
                overflow: "hidden",
                marginTop: 58,
                padding: "22px 54px",
                borderRadius: 999,
                background: `linear-gradient(180deg, ${tone.accent} 0%, ${tone.accent}E6 100%)`,
                boxShadow: `0 18px 36px ${tone.accent}55, inset 0 1px 0 rgba(255,255,255,0.45)`,
                color: needsDarkText(tone.accent) ? "#090D16" : "#FFFFFF",
                fontSize: 38,
                fontWeight: 600,
                letterSpacing: "-0.01em",
                opacity: cta,
                transform: `translateY(${interpolate(cta, [0, 1], [26, 0])}px) scale(${interpolate(cta, [0, 1], [0.94, 1])})`,
              }}
            >
              {scene.cta}
              <span
                style={{
                  position: "absolute",
                  top: 0,
                  bottom: 0,
                  left: shine,
                  width: 90,
                  background:
                    "linear-gradient(100deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.45) 50%, rgba(255,255,255,0) 100%)",
                  transform: "skewX(-18deg)",
                }}
              />
            </div>
          ) : null}
          {stores.length ? (
            <div
              style={{
                display: "flex",
                gap: 28,
                marginTop: 44,
                opacity: cta,
                transform: `translateY(${interpolate(cta, [0, 1], [20, 0])}px)`,
              }}
            >
              {stores.map((s) => (
                <Img
                  key={s}
                  src={staticFile(STORE_BADGE_FILES[s])}
                  style={{
                    height: 92,
                    width: Math.round(92 * BADGE_ASPECT[s]),
                  }}
                />
              ))}
            </div>
          ) : null}
          {scene.url ? (
            <div
              style={{
                marginTop: 26,
                fontSize: 30,
                fontWeight: 500,
                color: tone.ink,
                opacity: tag * 0.55,
              }}
            >
              {scene.url}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};
