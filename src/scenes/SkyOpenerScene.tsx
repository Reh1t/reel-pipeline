import React from "react";
import { Sfx } from "../kit/audio/mix";
import { BrandMark, DEMO_BRAND_NAME, useBrand } from "../brand";
import {
  Easing,
  interpolate,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  computePopScale,
  NostalgiaSticker,
  type NostalgiaStickerKind,
} from "../kit/components/Mascot";
import { DotGridCanvas, PointerCursor } from "../kit/components/MacOSChrome";
import { MediaBackdrop } from "../kit/components/MediaBackdrop";
import { DISPLAY_FONT, INTER_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import { CLOUD_OS_TOKENS, type ResolvedPalette } from "../theme";
import type { SkyOpenerSceneData } from "../types";

type StickerPlacement = {
  kind: NostalgiaStickerKind;
  xPct: number;
  yPct: number;
  rotDeg: number;
  delay: number;
  driftX: number;
  driftY: number;
};

const STICKER_COLLAGE: readonly StickerPlacement[] = [
  {
    kind: "tech-card",
    xPct: 16,
    yPct: 14,
    rotDeg: -10,
    delay: 10,
    driftX: -18,
    driftY: -12,
  },
  {
    kind: "nametag-blue",
    xPct: 13,
    yPct: 36,
    rotDeg: -12,
    delay: 14,
    driftX: -22,
    driftY: 8,
  },
  {
    kind: "folder",
    xPct: 18,
    yPct: 60,
    rotDeg: -6,
    delay: 18,
    driftX: -14,
    driftY: 14,
  },
  {
    kind: "trash",
    xPct: 11,
    yPct: 79,
    rotDeg: 7,
    delay: 22,
    driftX: -20,
    driftY: 18,
  },
  {
    kind: "retro-phone",
    xPct: 26,
    yPct: 78,
    rotDeg: -9,
    delay: 24,
    driftX: -10,
    driftY: 22,
  },
  {
    kind: "mail-badge",
    xPct: 77,
    yPct: 16,
    rotDeg: 9,
    delay: 12,
    driftX: 20,
    driftY: -14,
  },
  {
    kind: "nametag-red",
    xPct: 83,
    yPct: 40,
    rotDeg: 8,
    delay: 16,
    driftX: 22,
    driftY: 6,
  },
  {
    kind: "spark-tile",
    xPct: 82,
    yPct: 68,
    rotDeg: 11,
    delay: 20,
    driftX: 16,
    driftY: 14,
  },
  {
    kind: "crt-mac",
    xPct: 71,
    yPct: 81,
    rotDeg: -10,
    delay: 25,
    driftX: 14,
    driftY: 18,
  },
  {
    kind: "beachball",
    xPct: 64,
    yPct: 44,
    rotDeg: 0,
    delay: 27,
    driftX: 10,
    driftY: -8,
  },
];

export const SkyOpenerScene: React.FC<{
  readonly scene: SkyOpenerSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const brand = useBrand();
  const { fps, width, height } = useVideoConfig();
  const durationInFrames = useSceneDurationInFrames();

  const progress = frame / Math.max(1, durationInFrames - 1);
  const isLockup = scene.mode === "lockup";
  const showStickers = !isLockup && scene.showStickers !== false;

  // Typewriter reveal across the opening beat (`Meet acme|`)
  const typeEndFrame = Math.max(18, Math.round(durationInFrames * 0.42));
  const rawTitle =
    scene.title || `Meet ${(brand.name || DEMO_BRAND_NAME).toLowerCase()}`;
  const visibleChars = Math.round(
    interpolate(frame, [4, typeEndFrame], [0, rawTitle.length], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    }),
  );
  const visibleTitle = rawTitle.slice(0, visibleChars);
  const caretOpacity =
    Math.floor(frame / 14) % 2 === 0 || visibleChars < rawTitle.length
      ? 1
      : 0.2;

  // Sky bloom: golden warmth lifts swiftly into luminous azure sky
  const bloomFade = interpolate(frame, [0, 18], [0.85, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Clouds drift outward gently from center so center mark & typography stay crystal clear
  const cloudPart = interpolate(progress, [0.15, 0.9], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  const subtitleOpacity = interpolate(
    frame,
    [typeEndFrame, typeEndFrame + 14],
    [0, 1],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    },
  );
  const subtitleY = interpolate(
    frame,
    [typeEndFrame, typeEndFrame + 14],
    [14, 0],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    },
  );

  const titleScale = interpolate(progress, [0.45, 0.88], [1, 1.09], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  // Cursor glide + attached blue pill tooltip (scene.cursorPill)
  const cursorStart = Math.round(durationInFrames * 0.54);
  const cursorSpring = spring({
    frame: Math.max(0, frame - cursorStart),
    fps,
    config: { damping: 14, stiffness: 170 },
  });
  const showCursor =
    Boolean(scene.cursorPill) && !isLockup && frame >= cursorStart;
  // scene.cursorTo: where the cursor lands, as [x, y] fractions of the frame (default [0.56, 0.49]).
  const [toX, toY] = scene.cursorTo ?? [0.56, 0.49];
  const cursorX = interpolate(
    cursorSpring,
    [0, 1],
    [width * (toX + 0.09), width * toX],
  );
  const cursorY = interpolate(
    cursorSpring,
    [0, 1],
    [height * (toY + 0.07), height * toY],
  );

  if (isLockup) {
    return (
      <DotGridCanvas>
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 24,
            fontFamily: DISPLAY_FONT,
          }}
        >
          <BrandMark size={108} color="#0F172A" strokeWidth={3.8} />
          <div
            style={{
              display: "flex",
              alignItems: "center",
              fontSize: Math.round(Math.min(width, height) * 0.095),
              fontWeight: 500,
              letterSpacing: "-0.048em",
              color: "#0F172A",
            }}
          >
            <span>{rawTitle}</span>
            <span
              style={{
                display: "inline-block",
                width: 7,
                height: "0.9em",
                marginLeft: 8,
                borderRadius: 4,
                backgroundColor: "#0F172A",
                opacity: caretOpacity,
              }}
            />
          </div>
        </div>
      </DotGridCanvas>
    );
  }

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        background: `linear-gradient(180deg, ${CLOUD_OS_TOKENS.skyTop} 0%, #5FB8FF 52%, ${CLOUD_OS_TOKENS.skyHorizon} 100%)`,
        fontFamily: DISPLAY_FONT,
      }}
    >
      {sfxEnabled ? (
        <>
          <Sequence from={2} durationInFrames={30} layout="none">
            <Sfx src={"library/sfx/sky-chime.wav"} volume={0.68} />
          </Sequence>
          {showCursor ? (
            <Sequence
              from={cursorStart + 4}
              durationInFrames={14}
              layout="none"
            >
              <Sfx src={"library/sfx/droplet-pop.wav"} volume={0.76} />
            </Sequence>
          ) : null}
        </>
      ) : null}

      {/* Photoreal AI clouds video/image layer when generated, gracefully framing foreground typography */}
      <MediaBackdrop
        videoSrc={scene.backgroundVideo}
        imageSrc={scene.backgroundImage}
        scale={interpolate(progress, [0, 1], [1.06, 1.13])}
        translateY={interpolate(progress, [0, 1], [0, -14])}
      />
      {scene.backgroundVideo || scene.backgroundImage ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(ellipse at 50% 48%, rgba(56,163,255,0.22) 0%, rgba(14,116,214,0.34) 72%, rgba(15,23,42,0.25) 100%)",
            pointerEvents: "none",
          }}
        />
      ) : null}

      {/* Opening dawn warm bloom that lifts cleanly into daylight sky */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background:
            "radial-gradient(ellipse at 50% 62%, rgba(255,220,185,0.92) 0%, rgba(255,190,210,0.45) 45%, rgba(56,163,255,0) 78%)",
          opacity: bloomFade,
          pointerEvents: "none",
        }}
      />

      {/* Fallback parametric cloud banks (subtle framing accents if AI sky already loaded) */}
      {!(scene.backgroundVideo || scene.backgroundImage) ? (
        <svg
          width={width}
          height={height}
          viewBox="0 0 1920 1080"
          fill="none"
          style={{ position: "absolute", inset: 0, pointerEvents: "none" }}
        >
          <defs>
            <linearGradient id="cloud-bank-top" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.96" />
              <stop offset="100%" stopColor="#DCEFFF" stopOpacity="0.78" />
            </linearGradient>
          </defs>

          {/* Left cloud shelf */}
          <g
            transform={`translate(${-90 - cloudPart * 180} ${-30 - cloudPart * 28})`}
            opacity="0.9"
          >
            <ellipse
              cx="280"
              cy="240"
              rx="290"
              ry="120"
              fill="url(#cloud-bank-top)"
            />
            <ellipse
              cx="470"
              cy="285"
              rx="220"
              ry="95"
              fill="url(#cloud-bank-top)"
            />
            <ellipse
              cx="140"
              cy="320"
              rx="240"
              ry="110"
              fill="url(#cloud-bank-top)"
            />
          </g>

          {/* Right cloud shelf */}
          <g
            transform={`translate(${80 + cloudPart * 190} ${10 - cloudPart * 20})`}
            opacity="0.9"
          >
            <ellipse
              cx="1640"
              cy="230"
              rx="300"
              ry="125"
              fill="url(#cloud-bank-top)"
            />
            <ellipse
              cx="1420"
              cy="275"
              rx="210"
              ry="95"
              fill="url(#cloud-bank-top)"
            />
            <ellipse
              cx="1790"
              cy="340"
              rx="250"
              ry="115"
              fill="url(#cloud-bank-top)"
            />
          </g>

          {/* Bottom foreground fluffy horizon */}
          <g
            transform={`translate(${-cloudPart * 45} ${cloudPart * 75})`}
            opacity="0.94"
          >
            <ellipse cx="260" cy="1030" rx="380" ry="145" fill="#FFFFFF" />
            <ellipse cx="660" cy="1075" rx="340" ry="135" fill="#F1F8FF" />
            <ellipse cx="1140" cy="1080" rx="360" ry="140" fill="#FFFFFF" />
            <ellipse cx="1620" cy="1025" rx="410" ry="150" fill="#F4FAFF" />
          </g>
        </svg>
      ) : null}

      {/* Orbital nostalgic desktop stickers (supports optional JSON `stickers` override) */}
      {showStickers
        ? (scene.stickers && scene.stickers.length > 0
            ? scene.stickers.map((s, idx) => ({
                kind: (s.kind ||
                  STICKER_COLLAGE[idx % STICKER_COLLAGE.length]
                    .kind) as NostalgiaStickerKind,
                xPct:
                  s.xPct ?? STICKER_COLLAGE[idx % STICKER_COLLAGE.length].xPct,
                yPct:
                  s.yPct ?? STICKER_COLLAGE[idx % STICKER_COLLAGE.length].yPct,
                rotDeg:
                  s.rotDeg ??
                  STICKER_COLLAGE[idx % STICKER_COLLAGE.length].rotDeg,
                delay:
                  s.delay ??
                  STICKER_COLLAGE[idx % STICKER_COLLAGE.length].delay,
                driftX: STICKER_COLLAGE[idx % STICKER_COLLAGE.length].driftX,
                driftY: STICKER_COLLAGE[idx % STICKER_COLLAGE.length].driftY,
              }))
            : STICKER_COLLAGE
          ).map((st, idx) => {
            const pop = computePopScale(frame, fps, st.delay);
            const px = (st.xPct / 100) * width + st.driftX * cloudPart;
            const py = (st.yPct / 100) * height + st.driftY * cloudPart;
            const outFade = interpolate(progress, [0.68, 0.94], [1, 0.72], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            });
            return (
              <div
                key={`${st.kind}-${idx}`}
                style={{
                  position: "absolute",
                  left: px,
                  top: py,
                  transform: `translate(-50%, -50%) rotate(${st.rotDeg}deg) scale(${pop})`,
                  opacity: pop * outFade,
                  pointerEvents: "none",
                }}
              >
                <NostalgiaSticker
                  kind={st.kind}
                  spinDeg={st.kind === "beachball" ? frame * 7 : 0}
                  tag={brand.stickerTag ?? brand.name?.toLowerCase()}
                  techCard={brand.techCard}
                />
              </div>
            );
          })
        : null}

      {/* Centered brand mark + typewriter headline + Mac subtitle */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          transform: `scale(${titleScale})`,
          padding: "0 48px",
        }}
      >
        <div
          style={{
            marginBottom: 16,
            opacity: interpolate(frame, [0, 12], [0, 1], {
              extrapolateRight: "clamp",
            }),
          }}
        >
          <BrandMark size={114} color="#FFFFFF" strokeWidth={9.2} />
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#FFFFFF",
            fontSize: Math.round(Math.min(width, height) * 0.094),
            fontWeight: 500,
            letterSpacing: "-0.048em",
            lineHeight: 1.02,
            textShadow: "0 10px 34px rgba(14, 116, 214, 0.25)",
          }}
        >
          <span>{visibleTitle}</span>
          <span
            style={{
              display: "inline-block",
              width: 7,
              height: "0.88em",
              marginLeft: 9,
              borderRadius: 4,
              backgroundColor: "#FFFFFF",
              opacity: caretOpacity,
            }}
          />
        </div>

        {scene.subtitle ? (
          <div
            style={{
              marginTop: 72,
              opacity: subtitleOpacity,
              transform: `translateY(${subtitleY}px)`,
              fontFamily: INTER_FONT,
              fontSize: Math.round(Math.min(width, height) * 0.03),
              fontWeight: 400,
              letterSpacing: "-0.02em",
              color: "rgba(255,255,255,0.96)",
              textShadow: "0 4px 16px rgba(14,116,214,0.24)",
            }}
          >
            {scene.subtitle}
          </div>
        ) : null}
      </div>

      {/* Accent cursor & blue greeting pill */}
      {showCursor ? (
        <PointerCursor
          variant="accent"
          x={cursorX}
          y={cursorY}
          scale={interpolate(cursorSpring, [0, 1], [0.85, 1.05])}
          attachedPill={scene.cursorPill}
        />
      ) : null}
    </div>
  );
};
