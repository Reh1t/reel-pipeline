import React from "react";
import { Sfx } from "../kit/audio/mix";
import {
  Easing,
  interpolate,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { MediaBackdrop } from "../kit/components/MediaBackdrop";
import { DISPLAY_FONT, INTER_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import { CLOUD_OS_TOKENS, type ResolvedPalette } from "../theme";
import type { SkyRailMilestone, SkyRailSceneData } from "../types";

const MilestoneIcon: React.FC<{
  readonly kind: SkyRailMilestone["icon"];
  readonly color?: string;
}> = ({ kind = "target", color = "#F59E0B" }) => {
  return (
    <div
      style={{
        width: 78,
        height: 78,
        borderRadius: 22,
        backgroundColor: color,
        border: "1.5px solid rgba(255,255,255,0.75)",
        boxShadow: `0 14px 28px ${color}55`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      {kind === "target" ? (
        <svg width="42" height="42" viewBox="0 0 42 42" fill="none">
          <circle cx="21" cy="21" r="14" stroke="#FFFFFF" strokeWidth="3.2" />
          <circle cx="21" cy="21" r="8" stroke="#FFFFFF" strokeWidth="3.2" />
          <circle cx="21" cy="21" r="3" fill="#FFFFFF" />
        </svg>
      ) : kind === "click" ? (
        <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
          <path
            d="M 10 8 L 30 18 L 19 22 L 15 32 Z"
            fill="#FFFFFF"
            stroke="#FFFFFF"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <line
            x1="25"
            y1="8"
            x2="29"
            y2="4"
            stroke="#FFFFFF"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
          <path
            d="M 11 11 H 18 C 18 8 22 8 22 11 H 29 V 18 C 32 18 32 22 29 22 V 29 H 22 C 22 26 18 26 18 29 H 11 V 22 C 8 22 8 18 11 18 Z"
            fill="#FFFFFF"
          />
        </svg>
      )}
    </div>
  );
};

export const SkyRailScene: React.FC<{
  readonly scene: SkyRailSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const durationInFrames = useSceneDurationInFrames();

  const items =
    scene.items.length > 0
      ? scene.items
      : [
          {
            title: "Remember their purpose",
            subtitle: "Each assistant remembers the job you created it to do.",
          },
        ];

  const sliceFrames = Math.max(12, Math.floor(durationInFrames / items.length));
  const activeIdx = Math.min(items.length - 1, Math.floor(frame / sliceFrames));
  const localFrame = frame - activeIdx * sliceFrames;

  const enterSpring = spring({
    frame: localFrame,
    fps,
    config: { damping: 14, stiffness: 200, mass: 0.75 },
  });
  const cardX = interpolate(enterSpring, [0, 1], [120, 0]);
  const cardScale = interpolate(enterSpring, [0, 1], [0.92, 1]);
  const cardOpacity = interpolate(localFrame, [0, 7], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Gentle cloud drift across horizon
  const driftX = interpolate(frame, [0, durationInFrames], [0, -140], {
    easing: Easing.linear,
  });
  const activeItem = items[activeIdx];
  const stageScale = Math.min(width / 1920, height / 1080);
  const hasBgMedia = Boolean(scene.backgroundVideo || scene.backgroundImage);

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        background: `linear-gradient(180deg, ${CLOUD_OS_TOKENS.skyTop} 0%, #58B7FF 52%, ${CLOUD_OS_TOKENS.skyHorizon} 100%)`,
        fontFamily: INTER_FONT,
      }}
    >
      <MediaBackdrop
        videoSrc={scene.backgroundVideo}
        imageSrc={scene.backgroundImage}
        scale={1.08}
        translateX={driftX * 0.35}
      />
      {hasBgMedia ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "radial-gradient(ellipse at 50% 50%, rgba(14,116,214,0.22) 0%, rgba(14,116,214,0.44) 100%)",
            pointerEvents: "none",
          }}
        />
      ) : null}

      {sfxEnabled
        ? items.map((_, i) => (
            <Sequence
              key={i}
              from={i * sliceFrames}
              durationInFrames={20}
              layout="none"
            >
              <Sfx src={"library/sfx/sky-chime.wav"} volume={0.62} />
            </Sequence>
          ))
        : null}

      {/* Fallback atmospheric cloud banks when no photoreal cloud video/still is set */}
      {!hasBgMedia ? (
        <svg
          width="100%"
          height="100%"
          viewBox="0 0 1920 1080"
          preserveAspectRatio="none"
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            filter: "blur(18px)",
          }}
        >
          <g transform={`translate(${driftX} 0)`} opacity="0.86">
            <circle cx="240" cy="210" r="140" fill="#FFFFFF" />
            <circle cx="380" cy="240" r="120" fill="#EFF7FF" />
            <circle cx="150" cy="260" r="110" fill="#FFFFFF" />
            <circle cx="940" cy="180" r="130" fill="#FFFFFF" />
            <circle cx="1070" cy="210" r="105" fill="#EFF7FF" />
            <circle cx="820" cy="215" r="95" fill="#F8FBFF" />
            <circle cx="1620" cy="230" r="150" fill="#FFFFFF" />
            <circle cx="1480" cy="265" r="115" fill="#EFF7FF" />
            <circle cx="1760" cy="275" r="120" fill="#FFFFFF" />

            <circle cx="380" cy="950" r="175" fill="#FFFFFF" />
            <circle cx="560" cy="980" r="150" fill="#EEF7FF" />
            <circle cx="1080" cy="990" r="190" fill="#FFFFFF" />
            <circle cx="1270" cy="960" r="155" fill="#EFF7FF" />
            <circle cx="1700" cy="940" r="185" fill="#FFFFFF" />
          </g>
        </svg>
      ) : null}

      {/* Center vertical `1.5px` scrubber hairline spanning top to bottom */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: 0,
          bottom: 0,
          width: 1.5,
          backgroundColor: "rgba(255,255,255,0.82)",
          transform: "translateX(-50%)",
        }}
      />

      {/* Centered frosted glass milestone capsule + white node dot anchored directly on top edge */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            position: "relative",
            width: Math.min(1090, width * 0.84),
            minHeight: 184,
            borderRadius: 36,
            padding: "28px 38px",
            boxSizing: "border-box",
            backgroundColor: "rgba(255, 255, 255, 0.22)",
            backdropFilter: "blur(26px)",
            border: "1.5px solid rgba(255, 255, 255, 0.78)",
            boxShadow:
              "0 28px 64px rgba(14, 116, 214, 0.24), inset 0 2px 0 rgba(255,255,255,0.65)",
            display: "flex",
            alignItems: "center",
            gap: 28,
            transform: `translateX(${cardX}px) scale(${cardScale * Math.max(0.85, stageScale)})`,
            opacity: cardOpacity,
          }}
        >
          {/* Node dot sitting dead on the vertical hairline top junction */}
          <div
            style={{
              position: "absolute",
              left: "50%",
              top: -6,
              width: 11,
              height: 11,
              borderRadius: "50%",
              backgroundColor: "#FFFFFF",
              boxShadow: "0 0 14px rgba(255,255,255,0.9)",
              transform: "translateX(-50%)",
            }}
          />

          <MilestoneIcon kind={activeItem.icon} color={activeItem.color} />

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                fontFamily: DISPLAY_FONT,
                fontSize: 44,
                fontWeight: 600,
                letterSpacing: "-0.038em",
                color: "#FFFFFF",
                lineHeight: 1.08,
                textShadow: "0 2px 10px rgba(14,116,214,0.22)",
              }}
            >
              {activeItem.title}
            </div>
            <div
              style={{
                fontSize: 23,
                fontWeight: 400,
                letterSpacing: "-0.018em",
                color: "rgba(255,255,255,0.94)",
                lineHeight: 1.3,
              }}
            >
              {activeItem.subtitle}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
