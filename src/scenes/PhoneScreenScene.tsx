import { Video } from "@remotion/media";
import React from "react";
import {
  Easing,
  Img,
  interpolate,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Sfx, useDuckedVolume } from "../kit/audio/mix";
import { BrandMark, useBrand } from "../brand";
import { headlineWords } from "../kit/utils/fitTextBlock";
import { DISPLAY_FONT, INTER_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import { needsDarkText, SHADE_ALPHA, type ResolvedPalette } from "../theme";
import type { PhoneScreenSceneData } from "../types";
import { toneFor } from "./ObjectLineScene";

/**
 * A real recording or screenshot of a mobile app in a neutral phone frame (rounded slab, punch-hole
 * camera; deliberately not an iPhone). 16:9: the phone stands on one side with the headline beside it.
 * 9:16: the headline sits above a tall phone. The phone floats and the screen pushes slowly toward
 * `focus`, so the scene never holds still.
 */

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const IMAGE_RE = /\.(png|jpe?g|webp|gif)(\?.*)?$/i;
/** Screen shape of the footage (1080 x 2400, a common Android phone). */
export const PHONE_SCREEN_ASPECT = 1080 / 2400;
/** 9:16 with captions on: the captions take the headline's place above the phone (below the platforms' top bar). */
export const PHONE_CAPTION_TOP = 236;

/** The recording itself (muted unless volume > 0, ducked under the voice); also the end card's background. */
export const Screen: React.FC<{
  readonly src: string;
  readonly startAtSec?: number;
  readonly playbackRate?: number;
  readonly volume?: number;
  /** Fill the box and crop the overflow; default: the whole recording fits inside it. */
  readonly cover?: boolean;
}> = ({ src, startAtSec, playbackRate = 1, volume = 0, cover = false }) => {
  const { fps } = useVideoConfig();
  const ducked = useDuckedVolume(volume);
  const url = /^https?:\/\//i.test(src)
    ? src
    : staticFile(src.replace(/^\/+/, ""));
  const style: React.CSSProperties = {
    width: "100%",
    height: "100%",
    display: "block",
  };
  if (IMAGE_RE.test(src))
    return <Img src={url} style={{ ...style, objectFit: "cover" }} />;
  return (
    <Video
      src={url}
      muted={!(volume > 0)}
      volume={volume > 0 ? ducked : 0}
      loop
      playbackRate={playbackRate}
      trimBefore={
        startAtSec && startAtSec > 0 ? Math.round(startAtSec * fps) : undefined
      }
      // The prop, not the style: @remotion/media ignores objectFit in `style`.
      objectFit={cover ? "cover" : "contain"}
      style={style}
    />
  );
};

/**
 * A thin white outline around the number the line says (scene.callout), from the line's start to the scene's
 * end; it fades in over 6 frames (no flash, no blur). Sits in the recording's own box, so it zooms with it.
 */
// 9:16 full screen: the box already follows the crop (coverBoxes in scripts/studio/compose.mjs).
// shortcut: elsewhere it assumes the recording has its box's shape; off if its aspect differs much.
const Callout: React.FC<{ readonly scene: PhoneScreenSceneData }> = ({
  scene,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!scene.callout) return null;
  const [x, y, w, h] = scene.callout.box;
  const at = Math.round((scene.callout.atSec ?? scene.voiceLeadSec ?? 0) * fps);
  return (
    <div
      style={{
        position: "absolute",
        // 8 px of air around the number on every side.
        left: `calc(${x * 100}% - 8px)`,
        top: `calc(${y * 100}% - 8px)`,
        width: `calc(${w * 100}% + 16px)`,
        height: `calc(${h * 100}% + 16px)`,
        boxSizing: "border-box",
        border: "3px solid #FFFFFF",
        borderRadius: 8,
        opacity: interpolate(frame, [at, at + 6], [0, 1], clamp),
      }}
    />
  );
};

/**
 * The product's logo and name at the left edge, still while the footage zooms. 9:16: by default just below the
 * top 14% that Reels covers with its own interface; the studio moves it off the headline and the footage's text.
 */
const CornerBrand: React.FC<{
  readonly vertical: boolean;
  readonly at?: number;
  readonly headline: PhoneScreenSceneData["textAt"];
}> = ({ vertical, at, headline = "top" }) => {
  const brand = useBrand();
  // without the studio's brandAt (an older script), the old spot: lower when the headline has the top band
  const headlineOnTop =
    headline === "top" || (typeof headline === "number" && headline < 0.35);
  const top = at ?? (headlineOnTop ? 0.3 : 0.145);
  return (
    <div
      style={{
        position: "absolute",
        left: 65, // the Reels side margin (6%)
        top: vertical ? `${top * 100}%` : 60,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
        filter: "drop-shadow(0 2px 8px rgba(0,0,0,0.5))",
      }}
    >
      {/* A picture logo is often a square with its own background: round it like an app icon. */}
      <div
        style={
          brand.logoStyle === "color"
            ? { display: "flex", borderRadius: 26, overflow: "hidden" }
            : undefined
        }
      >
        <BrandMark size={120} />
      </div>
      {brand.logoKind === "wordmark" ? null : (
        <div
          style={{
            fontFamily: DISPLAY_FONT,
            fontWeight: 800,
            fontSize: 36,
            lineHeight: 1,
            color: "#FFFFFF",
          }}
        >
          {brand.name}
        </div>
      )}
    </div>
  );
};

/** The camera at a time of the recording: wide, then 0.4 s to each close-up, held until the next. */
const cameraAt = (
  shots: NonNullable<PhoneScreenSceneData["closeUps"]>,
  sec: number,
) =>
  shots.reduce(
    (cam, shot) => {
      const p = interpolate(sec, [shot.atSec, shot.atSec + 0.4], [0, 1], {
        easing: Easing.inOut(Easing.cubic),
        ...clamp,
      });
      return {
        x: cam.x + (shot.x - cam.x) * p,
        y: cam.y + (shot.y - cam.y) * p,
        scale: cam.scale + (shot.scale - cam.scale) * p,
      };
    },
    { x: shots[0].x, y: shots[0].y, scale: 1 },
  );

/** The recording fills the frame, headline on a soft shade at the top (scene.fullScreen). */
const FullScreen: React.FC<{
  readonly scene: PhoneScreenSceneData;
  readonly captionsOn: boolean;
}> = ({ scene, captionsOn }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const D = useSceneDurationInFrames();
  const vertical = height > width;
  const colW = height * PHONE_SCREEN_ASPECT; // 16:9: the recording as a centred column
  const colLeft = (width - colW) / 2;
  const f = scene.focus;
  const push = interpolate(
    frame,
    [0, D],
    [1, Math.min(1.6, Math.max(1, f?.scale ?? 1.05))],
    {
      easing: Easing.inOut(Easing.quad),
      ...clamp,
    },
  );
  const cam = scene.closeUps?.length
    ? cameraAt(
        scene.closeUps,
        (scene.startAtSec ?? 0) + (frame / fps) * (scene.playbackRate ?? 1),
      )
    : { x: f?.x ?? 0.5, y: f?.y ?? 0.5, scale: push };
  const words =
    vertical && captionsOn ? [] : headlineWords(scene.headline ?? "");
  const headSize = vertical ? 88 : Math.round(height * 0.075);
  const slamAt = Math.round((scene.voiceLeadSec ?? 0) * fps);
  // Where the headline sits: clear of the recording's own HUD (scoreboard, buttons).
  const at = scene.textAt ?? "top";
  const fade = vertical ? 120 : 90; // the shade fades out over the padding only, never behind the words
  const pad = vertical ? `150px 70px ${fade}px` : `60px 80px ${fade}px`;
  const shade = `rgba(0,0,0,${SHADE_ALPHA})`;
  const centre = at === "middle" ? 0.5 : typeof at === "number" ? at : null;
  const place: React.CSSProperties =
    centre !== null
      ? {
          top: `${centre * 100}%`,
          transform: "translateY(-50%)",
          padding: vertical ? "40px 70px" : "24px 80px",
          background: shade,
        }
      : at === "bottom"
        ? {
            bottom: 0,
            padding: pad.split(" ").reverse().join(" "),
            background: `linear-gradient(rgba(0,0,0,0), ${shade} ${fade}px)`,
          }
        : {
            top: 0,
            padding: pad,
            background: `linear-gradient(${shade} calc(100% - ${fade}px), rgba(0,0,0,0))`,
          };
  const screen = (
    <Screen
      src={scene.src}
      startAtSec={scene.startAtSec}
      playbackRate={scene.playbackRate}
      volume={scene.volume}
      cover={vertical}
    />
  );
  return (
    <div
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        background: "#000",
      }}
    >
      {vertical ? null : (
        // The same column, scaled to cover the frame and blurred: fills the sides with the clip's own colours.
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: colLeft,
            width: colW,
            transform: `scale(${(width / colW) * 1.15})`,
            filter: "blur(28px) brightness(0.6)",
          }}
        >
          <Screen
            src={scene.src}
            startAtSec={scene.startAtSec}
            playbackRate={scene.playbackRate}
          />
        </div>
      )}
      <div
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          left: vertical ? 0 : colLeft,
          width: vertical ? width : colW,
          transform: `scale(${cam.scale})`,
          transformOrigin: `${cam.x * 100}% ${cam.y * 100}%`,
        }}
      >
        {screen}
        <Callout scene={scene} />
      </div>
      {words.length ? (
        <div
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            ...place,
            textAlign: "center",
            fontFamily: DISPLAY_FONT,
            fontWeight: 800,
            fontSize: headSize,
            lineHeight: 1.05,
            letterSpacing: "-0.02em",
            color: "#FFFFFF",
            textShadow: "0 4px 18px rgba(0,0,0,0.55)",
          }}
        >
          {words.map((w, i) => {
            // A result call ("SIX!") slams in with the voice, all at once: scale 1.4 -> 1 over 6 frames.
            const p = scene.slam
              ? interpolate(frame, [slamAt, slamAt + 6], [0, 1], {
                  easing: Easing.out(Easing.back(1.6)),
                  ...clamp,
                })
              : interpolate(frame, [2 + i * 3, 12 + i * 3], [0, 1], {
                  easing: Easing.out(Easing.cubic),
                  ...clamp,
                });
            return (
              <span
                key={i}
                style={{
                  display: "inline-block",
                  marginRight: "0.24em",
                  opacity: p,
                  transform: `scale(${scene.slam ? 1.4 - 0.4 * p : 0.8 + 0.2 * p})`,
                }}
              >
                {w}
              </span>
            );
          })}
        </div>
      ) : null}
      {scene.brandMark ? (
        <CornerBrand
          vertical={vertical}
          at={scene.brandAt}
          headline={scene.textAt}
        />
      ) : null}
    </div>
  );
};

export const PhoneScreenScene: React.FC<{
  readonly scene: PhoneScreenSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
  /** Captions are shown; in 9:16 they replace the headline (the voice line says it). */
  readonly captionsOn?: boolean;
}> = ({ scene, sfxEnabled = true, captionsOn = false }) =>
  scene.fullScreen ? (
    <FullScreen scene={scene} captionsOn={captionsOn} />
  ) : (
    <PhoneFrame scene={scene} sfxEnabled={sfxEnabled} captionsOn={captionsOn} />
  );

const PhoneFrame: React.FC<{
  readonly scene: PhoneScreenSceneData;
  readonly sfxEnabled: boolean;
  readonly captionsOn: boolean;
}> = ({ scene, sfxEnabled, captionsOn }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const D = useSceneDurationInFrames();
  const brand = useBrand();
  const tone = toneFor(brand.ink ? "brand" : "mist", brand);
  const vertical = height > width;

  // Phone size: tall in 9:16 (headline above), most of the height in 16:9 (headline beside).
  const phoneH = vertical
    ? Math.round(height * 0.6)
    : Math.round(height * 0.86);
  const bezel = Math.round(phoneH * 0.016);
  const screenH = phoneH - bezel * 2;
  const screenW = Math.round(screenH * PHONE_SCREEN_ASPECT);
  const phoneW = screenW + bezel * 2;
  const radius = Math.round(phoneW * 0.13);
  const side = scene.side ?? "right";
  const textW = vertical ? width - 160 : Math.round(width * 0.42);
  const phoneLeft = vertical
    ? (width - phoneW) / 2
    : side === "right"
      ? Math.round(width * 0.62 - phoneW / 2)
      : Math.round(width * 0.3 - phoneW / 2);
  const phoneTop = vertical
    ? Math.round(height * 0.29)
    : Math.round((height - phoneH) / 2);
  const textLeft = vertical
    ? 80
    : side === "right"
      ? Math.round(width * 0.08)
      : Math.round(width * 0.52);

  const enter = spring({
    frame: frame - 1,
    fps,
    config: { damping: 16, stiffness: 120, mass: 0.9 },
  });
  const float = Math.sin((frame / fps) * 1.3) * (vertical ? 7 : 6);
  const tilt = interpolate(
    frame,
    [0, D],
    [side === "right" ? -1.2 : 1.2, 0],
    clamp,
  );
  const f = scene.focus;
  const zoom = interpolate(
    frame,
    [Math.round(D * 0.18), D],
    [1, Math.min(1.6, Math.max(1, f?.scale ?? 1.06))],
    { easing: Easing.inOut(Easing.quad), ...clamp },
  );
  const words =
    vertical && captionsOn ? [] : headlineWords(scene.headline ?? "");
  const subIn = interpolate(
    frame,
    [8 + words.length * 3, 22 + words.length * 3],
    [0, 1],
    { easing: Easing.out(Easing.cubic), ...clamp },
  );
  const chip = spring({
    frame: frame - 14,
    fps,
    config: { damping: 13, stiffness: 160 },
  });
  const headSize = vertical ? 76 : Math.round(height * 0.068);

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
        <Sequence from={1} durationInFrames={20} layout="none">
          <Sfx src="library/sfx/blur-swipe.wav" volume={0.22} />
        </Sequence>
      ) : null}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(${Math.round(width * 0.5)}px ${Math.round(height * 0.55)}px at ${((phoneLeft + phoneW / 2) / width) * 100}% 62%, ${tone.glow} 0%, rgba(255,255,255,0) 72%)`,
        }}
      />
      {words.length ? (
        <div
          style={{
            position: "absolute",
            left: textLeft,
            top: vertical ? Math.round(height * 0.12) : 0,
            height: vertical ? Math.round(height * 0.15) : height,
            width: textW,
            display: "flex",
            flexDirection: "column",
            justifyContent: vertical ? "flex-end" : "center",
            alignItems: vertical ? "center" : "flex-start",
            textAlign: vertical ? "center" : "left",
          }}
        >
          <div
            style={{
              fontFamily: DISPLAY_FONT,
              fontWeight: 700,
              fontSize: headSize,
              lineHeight: 1.08,
              letterSpacing: "-0.03em",
              color: tone.ink,
            }}
          >
            {words.map((w, i) => {
              const p = interpolate(frame, [4 + i * 3, 16 + i * 3], [0, 1], {
                easing: Easing.out(Easing.cubic),
                ...clamp,
              });
              return (
                <span
                  key={i}
                  style={{
                    display: "inline-block",
                    marginRight: "0.26em",
                    opacity: p,
                    filter: `blur(${(1 - p) * 8}px)`,
                    transform: `translateY(${(1 - p) * 18}px)`,
                  }}
                >
                  {w}
                </span>
              );
            })}
          </div>
          {scene.sub ? (
            <div
              style={{
                marginTop: 22,
                fontSize: Math.round(headSize * 0.42),
                fontWeight: 500,
                lineHeight: 1.35,
                color: tone.ink,
                opacity: subIn * 0.72,
                transform: `translateY(${(1 - subIn) * 10}px)`,
              }}
            >
              {scene.sub}
            </div>
          ) : null}
        </div>
      ) : null}
      <div
        style={{
          position: "absolute",
          left: phoneLeft,
          top: phoneTop,
          width: phoneW,
          height: phoneH,
          opacity: interpolate(enter, [0, 1], [0, 1]),
          transform: `translateY(${interpolate(enter, [0, 1], [70, 0]) + float}px) rotate(${tilt}deg)`,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            borderRadius: radius,
            background:
              "linear-gradient(160deg, #2A2D34 0%, #111317 55%, #1C1F25 100%)",
            boxShadow: `0 ${Math.round(phoneH * 0.05)}px ${Math.round(phoneH * 0.09)}px rgba(13,22,40,0.28), 0 ${Math.round(phoneH * 0.012)}px ${Math.round(phoneH * 0.02)}px rgba(13,22,40,0.22), inset 0 0 0 2px rgba(255,255,255,0.08)`,
          }}
        />
        {/* Side buttons: power and volume on the right edge. */}
        <div
          style={{
            position: "absolute",
            right: -4,
            top: phoneH * 0.2,
            width: 5,
            height: phoneH * 0.08,
            borderRadius: 3,
            background: "#1A1D22",
          }}
        />
        <div
          style={{
            position: "absolute",
            right: -4,
            top: phoneH * 0.31,
            width: 5,
            height: phoneH * 0.13,
            borderRadius: 3,
            background: "#1A1D22",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: bezel,
            top: bezel,
            width: screenW,
            height: screenH,
            borderRadius: radius - bezel,
            overflow: "hidden",
            background: "#000",
          }}
        >
          <div
            style={{
              width: "100%",
              height: "100%",
              transform: `scale(${zoom})`,
              transformOrigin: `${(f?.x ?? 0.5) * 100}% ${(f?.y ?? 0.4) * 100}%`,
            }}
          >
            <Screen
              src={scene.src}
              startAtSec={scene.startAtSec}
              playbackRate={scene.playbackRate}
              volume={scene.volume}
            />
            <Callout scene={scene} />
          </div>
          {/* Punch-hole camera, drawn over the status bar. */}
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: Math.round(screenH * 0.014),
              width: Math.round(screenW * 0.034),
              height: Math.round(screenW * 0.034),
              marginLeft: -Math.round(screenW * 0.017),
              borderRadius: "50%",
              background: "#0B0C0F",
              boxShadow: "inset 0 0 0 2px #1F2329",
            }}
          />
        </div>
        {scene.chip ? (
          <div
            style={{
              position: "absolute",
              top: Math.round(phoneH * 0.06),
              [side === "right" || vertical ? "left" : "right"]: -Math.round(
                phoneW * 0.22,
              ),
              padding: `${Math.round(phoneH * 0.012)}px ${Math.round(phoneH * 0.024)}px`,
              borderRadius: 999,
              background: tone.accent,
              color: needsDarkText(tone.accent) ? "#090D16" : "#FFFFFF",
              fontFamily: DISPLAY_FONT,
              fontWeight: 700,
              fontSize: Math.round(phoneH * 0.03),
              whiteSpace: "nowrap",
              boxShadow: `0 12px 28px ${tone.accent}55`,
              opacity: chip,
              transform: `scale(${interpolate(chip, [0, 1], [0.8, 1])})`,
            }}
          >
            {scene.chip}
          </div>
        ) : null}
      </div>
    </div>
  );
};
