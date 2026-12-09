import React from "react";
import { Sfx } from "../kit/audio/mix";
import {
  Easing,
  Img,
  interpolate,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { MascotBody, type MascotPaletteId } from "../kit/components/Mascot";
import { DotGridCanvas, PointerCursor } from "../kit/components/MacOSChrome";
import {
  MediaBackdrop,
  resolvePublicOrUrl,
} from "../kit/components/MediaBackdrop";
import { INTER_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import type { ResolvedPalette } from "../theme";
import type { MascotOrbSceneData } from "../types";

export const MascotOrbScene: React.FC<{
  readonly scene: MascotOrbSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const durationInFrames = useSceneDurationInFrames();

  const progress = frame / Math.max(1, durationInFrames - 1);
  const orbTriggerFrac = scene.orbProgressStart ?? 0.68;
  const orbStartFrame = Math.round(durationInFrames * orbTriggerFrac);

  const mascotSpring = spring({
    frame: Math.max(0, frame - 2),
    fps,
    config: { damping: 13, stiffness: 190 },
  });
  const mascotY = interpolate(mascotSpring, [0, 1], [54, 0]);

  const pillSpring = spring({
    frame: Math.max(0, frame - 5),
    fps,
    config: { damping: 16, stiffness: 200 },
  });

  // Dual pointer motion converging near the right third of the capsule
  const ptrMove = interpolate(progress, [0.16, 0.66], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const macPtrX = interpolate(ptrMove, [0, 1], [width * 0.44, width * 0.56]);
  const macPtrY = interpolate(ptrMove, [0, 1], [height * 0.68, height * 0.585]);
  const bluePtrX = interpolate(ptrMove, [0, 1], [width * 0.72, width * 0.61]);
  const bluePtrY = interpolate(ptrMove, [0, 1], [height * 0.7, height * 0.595]);

  // Dramatic 3D liquid-glass refractive orb zoom expansion
  const orbProgress = interpolate(
    frame,
    [orbStartFrame, durationInFrames - 1],
    [0, 1],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.inOut(Easing.cubic),
    },
  );
  const orbActive = frame >= orbStartFrame;
  const orbSize = orbActive
    ? interpolate(orbProgress, [0, 1], [90, Math.hypot(width, height) * 1.15])
    : 0;
  const orbOpacity = orbActive
    ? interpolate(orbProgress, [0, 0.12, 0.9, 1], [0, 0.96, 1, 1])
    : 0;

  const hasBgMedia = Boolean(scene.backgroundVideo || scene.backgroundImage);
  const hasOrbMedia = Boolean(scene.orbVideo);

  return (
    <DotGridCanvas>
      <MediaBackdrop
        videoSrc={scene.backgroundVideo}
        imageSrc={scene.backgroundImage}
        opacity={hasBgMedia ? 0.42 : 0}
        scale={interpolate(progress, [0, 1], [1.03, 1.1])}
      />
      {sfxEnabled ? (
        <>
          <Sequence from={3} durationInFrames={14} layout="none">
            <Sfx src={"library/sfx/droplet-pop.wav"} volume={0.72} />
          </Sequence>
          <Sequence
            from={Math.max(0, orbStartFrame - 3)}
            durationInFrames={26}
            layout="none"
          >
            <Sfx src={"library/sfx/lens-swell.wav"} volume={0.82} />
          </Sequence>
        </>
      ) : null}

      {/* Centered mascot resting over the frosted input capsule */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          transform: `scale(${interpolate(orbProgress, [0, 1], [1, 1.08])})`,
        }}
      >
        <div
          style={{
            marginBottom: -40,
            zIndex: 4,
            transform: `translateY(${mascotY}px) scale(${interpolate(mascotSpring, [0, 1], [0.85, 1])})`,
          }}
        >
          {scene.mascotImage ? (
            <Img
              src={resolvePublicOrUrl(scene.mascotImage)}
              style={
                scene.mascotCutout
                  ? {
                      width: 360,
                      height: 270,
                      objectFit: "contain",
                      filter:
                        "drop-shadow(0 18px 30px color-mix(in srgb, var(--ui-600, #2563EB) 22%, transparent))",
                    }
                  : {
                      width: 280,
                      height: 210,
                      objectFit: "cover",
                      borderRadius: 999,
                      boxShadow:
                        "0 20px 44px color-mix(in srgb, var(--ui-600, #2563EB) 28%, transparent)",
                      border: "2px solid rgba(255,255,255,0.85)",
                    }
              }
            />
          ) : (
            <MascotBody
              width={315}
              variant={(scene.mascotVariant as MascotPaletteId) || "sky"}
              frame={frame}
              showPaws
              pawOffsetY={12}
            />
          )}
        </div>

        <div
          style={{
            width: Math.min(610, width * 0.68),
            height: 86,
            borderRadius: 43,
            background:
              "linear-gradient(180deg, rgba(232,244,255,0.96) 0%, rgba(162,212,255,0.88) 100%)",
            backdropFilter: "blur(18px)",
            border:
              "1.5px solid color-mix(in srgb, var(--ui-400, #60A5FA) 48%, transparent)",
            boxShadow:
              "0 24px 52px color-mix(in srgb, var(--ui-500, #3B82F6) 16%, transparent), inset 0 2px 0 rgba(255,255,255,0.92)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "0 32px",
            transform: `scale(${interpolate(pillSpring, [0, 1], [0.88, 1])})`,
            zIndex: 3,
          }}
        >
          <span
            style={{
              fontFamily: INTER_FONT,
              fontSize: Math.round(Math.min(width, height) * 0.026),
              fontWeight: 500,
              letterSpacing: "-0.025em",
              color: "#0F172A",
            }}
          >
            {scene.promptText}
          </span>
        </div>
      </div>

      {/* Dual pointers hovering below prompt rim */}
      <PointerCursor variant="macos" x={macPtrX} y={macPtrY} scale={1.15} />
      <PointerCursor variant="accent" x={bluePtrX} y={bluePtrY} scale={1.1} />

      {/* 3D liquid glass lens orb portal expansion */}
      {orbActive ? (
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: "50%",
            width: orbSize,
            height: orbSize,
            transform: `translate(-50%, -50%) rotate(${orbProgress * 18}deg)`,
            borderRadius: "50%",
            opacity: orbOpacity,
            background:
              "radial-gradient(circle at 34% 30%, rgba(255,255,255,0.88) 0%, rgba(186,230,253,0.52) 28%, rgba(59,130,246,0.42) 66%, rgba(29,78,216,0.68) 100%)",
            backdropFilter: "blur(8px)",
            border: "3px solid rgba(255,255,255,0.85)",
            boxShadow:
              "0 0 80px color-mix(in srgb, var(--ui-400, #60A5FA) 65%, transparent), inset 0 0 60px rgba(255,255,255,0.75)",
            overflow: "hidden",
            pointerEvents: "none",
            zIndex: 55,
          }}
        >
          {/* Inner caustic arc ribbons + optional photoreal LTX glass video refraction */}
          {hasOrbMedia ? (
            <MediaBackdrop
              videoSrc={scene.orbVideo}
              opacity={0.78}
              scale={1.1}
            />
          ) : null}
          <div
            style={{
              position: "absolute",
              inset: "12%",
              borderRadius: "50%",
              background:
                "conic-gradient(from 40deg, rgba(255,255,255,0.42), rgba(56,189,248,0.18), rgba(255,255,255,0.48), rgba(37,99,235,0.22), rgba(255,255,255,0.42))",
              opacity: 0.72,
            }}
          />
        </div>
      ) : null}
    </DotGridCanvas>
  );
};
