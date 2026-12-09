import { Audio, Video } from "@remotion/media";
import React, { useMemo } from "react";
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
import { INTER_FONT, MONO_FONT } from "../fonts";
import { hexToRgba, type ResolvedPalette, STAGE_HEIGHT } from "../theme";
import type { ClipSceneData } from "../types";
import { fitWrappedText } from "../kit/utils/fitTextBlock";

const IMAGE_RE = /\.(png|jpe?g|webp|gif)(\?.*)?$/i;

function resolveMediaSrc(rawSrc: string): string {
  const trimmed = rawSrc.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return staticFile(trimmed.replace(/^\/+/, ""));
}

const MediaSurface: React.FC<{
  readonly rawSrc: string;
  readonly startAtSec?: number;
  readonly endAtSec?: number;
  readonly playbackRate?: number;
  readonly muted?: boolean;
  readonly volume?: number;
  readonly loop?: boolean;
  readonly fit?: "cover" | "contain";
}> = ({
  rawSrc,
  startAtSec,
  endAtSec,
  playbackRate = 1,
  muted = true,
  volume = 0.85,
  loop = true,
  fit = "cover",
}) => {
  const { fps } = useVideoConfig();
  const resolved = resolveMediaSrc(rawSrc);
  const isImage = IMAGE_RE.test(rawSrc.trim());

  const mediaStyle: React.CSSProperties = {
    width: "100%",
    height: "100%",
    objectFit: fit,
    display: "block",
  };

  if (isImage) {
    return <Img src={resolved} style={mediaStyle} />;
  }

  const trimBefore =
    typeof startAtSec === "number" && startAtSec > 0
      ? Math.round(startAtSec * fps)
      : undefined;
  const trimAfter =
    typeof endAtSec === "number" && endAtSec > (startAtSec ?? 0)
      ? Math.round(endAtSec * fps)
      : undefined;

  return (
    <Video
      src={resolved}
      trimBefore={trimBefore}
      trimAfter={trimAfter}
      playbackRate={playbackRate}
      muted={muted}
      volume={muted ? 0 : volume}
      loop={loop}
      style={mediaStyle}
    />
  );
};

export const ClipScene: React.FC<{
  readonly scene: ClipSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, palette, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const layout = scene.layout ?? (scene.compareSrc ? "split-video" : "phone");
  const isMuted = scene.muted ?? true;
  const playbackRate = scene.playbackRate ?? 1;
  const loop = scene.loop ?? true;

  const entrySpring = spring({
    frame,
    fps,
    config: { damping: 15, stiffness: 175 },
  });
  const opacity = interpolate(frame, [0, 5], [0.65, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const calloutFrame = 10;
  const calloutSpring = spring({
    frame: Math.max(0, frame - calloutFrame),
    fps,
    config: { damping: 14, stiffness: 190 },
  });
  const calloutOpacity = interpolate(
    frame,
    [calloutFrame, calloutFrame + 5],
    [0, 1],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    },
  );

  const phoneTitleFit = useMemo(
    () =>
      fitWrappedText({
        text: scene.title ?? "Real Clip",
        fontFamily: INTER_FONT,
        fontWeight: "900",
        maxWidth: 380,
        maxHeight: 220,
        maxFontSize: 54,
        minFontSize: 30,
        lineHeightRatio: 1.06,
        letterSpacing: "-0.025em",
      }),
    [scene.title],
  );

  if (layout === "split-video") {
    const panelHeight = scene.title
      ? Math.round(STAGE_HEIGHT * 0.77)
      : Math.round(STAGE_HEIGHT * 0.84);
    const compareSrc = scene.compareSrc?.trim() || scene.src;

    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 14,
          overflow: "hidden",
          fontFamily: INTER_FONT,
        }}
      >
        {sfxEnabled ? (
          <Sequence from={4} durationInFrames={8} layout="none">
            <Audio src={staticFile("library/sfx/pop.wav")} volume={0.18} />
          </Sequence>
        ) : null}

        {scene.title ? (
          <div
            style={{
              fontFamily: MONO_FONT,
              fontSize: 19,
              fontWeight: 700,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: palette.accent,
            }}
          >
            {scene.title}
          </div>
        ) : null}

        <div
          style={{
            position: "relative",
            width: "92%",
            height: panelHeight,
            display: "flex",
            alignItems: "stretch",
            gap: 16,
            opacity,
            boxSizing: "border-box",
          }}
        >
          {/* Left video frame */}
          <div
            style={{
              position: "relative",
              flex: "1 1 0",
              minWidth: 0,
              borderRadius: 26,
              overflow: "hidden",
              border: `1.5px solid ${palette.borderStrong}`,
              backgroundColor: "#06090F",
              boxShadow: "0 20px 48px rgba(0,0,0,0.38)",
            }}
          >
            <MediaSurface
              rawSrc={scene.src}
              startAtSec={scene.startAtSec}
              endAtSec={scene.endAtSec}
              playbackRate={playbackRate}
              muted={isMuted}
              volume={scene.volume}
              loop={loop}
              fit={scene.fit ?? "cover"}
            />
            <div
              style={{
                position: "absolute",
                inset: 0,
                background:
                  "linear-gradient(180deg, rgba(8,10,15,0.45) 0%, transparent 25%, transparent 72%, rgba(8,10,15,0.88) 100%)",
                pointerEvents: "none",
              }}
            />
            <div
              style={{
                position: "absolute",
                top: 14,
                left: 14,
                padding: "6px 12px",
                borderRadius: 999,
                backgroundColor: "rgba(15, 23, 42, 0.88)",
                border: "1px solid rgba(255,255,255,0.22)",
                color: "#E2E8F0",
                fontFamily: MONO_FONT,
                fontSize: 15,
                fontWeight: 700,
              }}
            >
              {scene.badge ?? "BEFORE"}
            </div>
            {scene.label ? (
              <div
                style={{
                  position: "absolute",
                  bottom: 16,
                  left: 16,
                  right: 16,
                  fontSize: 22,
                  fontWeight: 800,
                  color: "#F8FAFC",
                }}
              >
                {scene.label}
              </div>
            ) : null}
          </div>

          {/* Right comparison video frame */}
          <div
            style={{
              position: "relative",
              flex: "1 1 0",
              minWidth: 0,
              borderRadius: 26,
              overflow: "hidden",
              border: `2px solid ${palette.accent}`,
              backgroundColor: "#06090F",
              boxShadow: `0 22px 56px rgba(0,0,0,0.42), 0 0 38px ${hexToRgba(palette.accent, 0.22)}`,
              scale: `${0.96 + entrySpring * 0.04}`,
            }}
          >
            <MediaSurface
              rawSrc={compareSrc}
              startAtSec={scene.compareStartAtSec ?? scene.startAtSec}
              endAtSec={scene.compareEndAtSec}
              playbackRate={playbackRate}
              muted
              loop={loop}
              fit={scene.fit ?? "cover"}
            />
            <div
              style={{
                position: "absolute",
                inset: 0,
                background:
                  "linear-gradient(180deg, rgba(8,10,15,0.35) 0%, transparent 25%, transparent 72%, rgba(8,10,15,0.88) 100%)",
                pointerEvents: "none",
              }}
            />
            <div
              style={{
                position: "absolute",
                top: 14,
                left: 14,
                padding: "6px 12px",
                borderRadius: 999,
                backgroundColor: palette.accent,
                color: palette.onAccent,
                fontFamily: MONO_FONT,
                fontSize: 15,
                fontWeight: 800,
              }}
            >
              {scene.compareBadge ?? "AFTER"}
            </div>
            {scene.compareLabel ? (
              <div
                style={{
                  position: "absolute",
                  bottom: 16,
                  left: 16,
                  right: 16,
                  fontSize: 22,
                  fontWeight: 800,
                  color: "#FFFFFF",
                }}
              >
                {scene.compareLabel}
              </div>
            ) : null}
          </div>

          {/* Center VS badge */}
          <div
            style={{
              position: "absolute",
              top: "50%",
              left: "50%",
              transform: "translate(-50%, -50%)",
              width: 52,
              height: 52,
              borderRadius: "50%",
              backgroundColor: "#090D16",
              border: `2.5px solid ${palette.accent}`,
              color: "#FFFFFF",
              fontFamily: MONO_FONT,
              fontSize: 18,
              fontWeight: 900,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 10px 26px rgba(0,0,0,0.55)",
              zIndex: 5,
            }}
          >
            VS
          </div>
        </div>
      </div>
    );
  }

  if (layout === "window") {
    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          overflow: "hidden",
          fontFamily: INTER_FONT,
        }}
      >
        <div
          style={{
            opacity,
            scale: `${0.95 + entrySpring * 0.05}`,
            width: "92%",
            borderRadius: 24,
            backgroundColor: palette.isLight ? "#0F172A" : palette.card,
            border: `1.5px solid ${hexToRgba(palette.accent, 0.4)}`,
            boxShadow: "0 26px 68px rgba(0,0,0,0.45)",
            overflow: "hidden",
          }}
        >
          {/* Window chrome header */}
          <div
            style={{
              height: 54,
              padding: "0 20px",
              backgroundColor: palette.isLight
                ? "#1E293B"
                : palette.cardElevated,
              borderBottom: "1px solid rgba(255,255,255,0.1)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: "50%",
                  backgroundColor: "#EF4444",
                }}
              />
              <span
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: "50%",
                  backgroundColor: "#F59E0B",
                }}
              />
              <span
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: "50%",
                  backgroundColor: "#22C55E",
                }}
              />
            </div>
            <div
              style={{
                fontFamily: MONO_FONT,
                fontSize: 16,
                fontWeight: 600,
                color: "#CBD5E1",
              }}
            >
              {scene.title ?? "SCREEN CAPTURE"}
            </div>
            <div
              style={{
                padding: "4px 10px",
                borderRadius: 999,
                backgroundColor: hexToRgba(palette.accent, 0.2),
                color: palette.accent,
                fontFamily: MONO_FONT,
                fontSize: 14,
                fontWeight: 700,
              }}
            >
              {scene.badge ?? "CLIP"}
            </div>
          </div>

          <div
            style={{
              width: "100%",
              height: 468,
              backgroundColor: "#05070B",
              overflow: "hidden",
            }}
          >
            <MediaSurface
              rawSrc={scene.src}
              startAtSec={scene.startAtSec}
              endAtSec={scene.endAtSec}
              playbackRate={playbackRate}
              muted={isMuted}
              volume={scene.volume}
              loop={loop}
              fit={scene.fit ?? "contain"}
            />
          </div>
        </div>

        {scene.callout || scene.caption ? (
          <div
            style={{
              opacity: calloutOpacity,
              translate: `0px ${((1 - calloutSpring) * 12).toFixed(1)}px`,
              padding: "10px 20px",
              borderRadius: 999,
              backgroundColor: palette.card,
              border: `1.5px solid ${hexToRgba(palette.accent, 0.35)}`,
              color: palette.textPrimary,
              fontSize: 22,
              fontWeight: 700,
            }}
          >
            {scene.callout ?? scene.caption}
          </div>
        ) : null}
      </div>
    );
  }

  if (layout === "card") {
    return (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          overflow: "hidden",
          fontFamily: INTER_FONT,
        }}
      >
        <div
          style={{
            position: "relative",
            width: "92%",
            height: Math.round(STAGE_HEIGHT * 0.8),
            borderRadius: 28,
            overflow: "hidden",
            border: `1.5px solid ${hexToRgba(palette.accent, 0.45)}`,
            boxShadow: "0 26px 70px rgba(0,0,0,0.45)",
            backgroundColor: "#06090F",
            opacity,
            scale: `${0.95 + entrySpring * 0.05}`,
          }}
        >
          <MediaSurface
            rawSrc={scene.src}
            startAtSec={scene.startAtSec}
            endAtSec={scene.endAtSec}
            playbackRate={playbackRate}
            muted={isMuted}
            volume={scene.volume}
            loop={loop}
            fit={scene.fit ?? "cover"}
          />
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "linear-gradient(180deg, rgba(8,10,15,0.42) 0%, transparent 25%, transparent 68%, rgba(8,10,15,0.88) 100%)",
              pointerEvents: "none",
            }}
          />
          {scene.badge ? (
            <div
              style={{
                position: "absolute",
                top: 20,
                left: 20,
                padding: "8px 16px",
                borderRadius: 999,
                backgroundColor: palette.accent,
                color: palette.onAccent,
                fontFamily: MONO_FONT,
                fontSize: 16,
                fontWeight: 800,
              }}
            >
              {scene.badge}
            </div>
          ) : null}
          {scene.title || scene.caption ? (
            <div
              style={{ position: "absolute", bottom: 24, left: 26, right: 26 }}
            >
              {scene.title ? (
                <div
                  style={{ fontSize: 38, fontWeight: 900, color: "#FFFFFF" }}
                >
                  {scene.title}
                </div>
              ) : null}
              {scene.caption ? (
                <div
                  style={{
                    fontSize: 22,
                    fontWeight: 600,
                    color: "#E2E8F0",
                    marginTop: 4,
                  }}
                >
                  {scene.caption}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  // Default "phone" layout: vertical 9:16 phone frame + editorial critique column
  const hasEditorialCol = Boolean(
    scene.title || scene.callout || scene.caption || scene.label,
  );
  const phoneWidth = hasEditorialCol ? 384 : 410;
  const phoneHeight = hasEditorialCol ? 682 : 728;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
        fontFamily: INTER_FONT,
      }}
    >
      {sfxEnabled && scene.callout ? (
        <Sequence from={calloutFrame} durationInFrames={8} layout="none">
          <Audio src={staticFile("library/sfx/pop.wav")} volume={0.18} />
        </Sequence>
      ) : null}

      <div
        style={{
          width: "92%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 32,
          opacity,
          boxSizing: "border-box",
        }}
      >
        {/* Left: Floating Smartphone Viewport */}
        <div
          style={{
            position: "relative",
            width: phoneWidth,
            height: phoneHeight,
            flexShrink: 0,
            borderRadius: 40,
            padding: 10,
            backgroundColor: "#0B0F19",
            border: `2px solid ${hexToRgba(palette.accent, 0.45)}`,
            boxShadow: `0 28px 72px rgba(0,0,0,0.48), 0 0 42px ${hexToRgba(palette.accent, 0.14)}`,
            boxSizing: "border-box",
            scale: `${0.94 + entrySpring * 0.06}`,
          }}
        >
          <div
            style={{
              position: "relative",
              width: "100%",
              height: "100%",
              borderRadius: 30,
              overflow: "hidden",
              backgroundColor: "#05070B",
            }}
          >
            <MediaSurface
              rawSrc={scene.src}
              startAtSec={scene.startAtSec}
              endAtSec={scene.endAtSec}
              playbackRate={playbackRate}
              muted={isMuted}
              volume={scene.volume}
              loop={loop}
              fit={scene.fit ?? "cover"}
            />
            {/* Dynamic pill notch */}
            <div
              style={{
                position: "absolute",
                top: 12,
                left: "50%",
                transform: "translateX(-50%)",
                minWidth: 96,
                padding: "0 12px",
                height: 22,
                borderRadius: 999,
                whiteSpace: "nowrap",
                backgroundColor: "rgba(5, 7, 11, 0.85)",
                border: "1px solid rgba(255,255,255,0.1)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              <span
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: "50%",
                  backgroundColor: palette.accent,
                }}
              />
              <span
                style={{
                  fontFamily: MONO_FONT,
                  fontSize: 10,
                  fontWeight: 700,
                  color: "#E2E8F0",
                }}
              >
                {scene.badge ?? "CLIP"}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Editorial Critique & Annotation Column */}
        {hasEditorialCol ? (
          <div
            style={{
              flex: 1,
              minWidth: 0,
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              justifyContent: "center",
              gap: 18,
            }}
          >
            {scene.badge ? (
              <div
                style={{
                  padding: "7px 15px",
                  borderRadius: 999,
                  backgroundColor: hexToRgba(palette.accent, 0.18),
                  border: `1.5px solid ${hexToRgba(palette.accent, 0.55)}`,
                  color: palette.accent,
                  fontFamily: MONO_FONT,
                  fontSize: 16,
                  fontWeight: 800,
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                }}
              >
                {scene.badge}
              </div>
            ) : null}

            {scene.title ? (
              <div
                style={{
                  fontSize: phoneTitleFit.fontSize,
                  lineHeight: `${phoneTitleFit.lineHeight}px`,
                  fontWeight: 900,
                  letterSpacing: "-0.025em",
                  color: palette.textPrimary,
                }}
              >
                {scene.title}
              </div>
            ) : null}

            {scene.caption ? (
              <div
                style={{
                  fontSize: 25,
                  lineHeight: 1.35,
                  fontWeight: 500,
                  color: palette.textSecondary,
                }}
              >
                {scene.caption}
              </div>
            ) : null}

            {scene.callout ? (
              <div
                style={{
                  opacity: calloutOpacity,
                  scale: `${0.9 + calloutSpring * 0.1}`,
                  padding: "14px 18px",
                  borderRadius: 18,
                  backgroundColor: palette.card,
                  border: `1.5px solid ${hexToRgba(palette.accent, 0.5)}`,
                  boxShadow: "0 16px 36px rgba(0,0,0,0.3)",
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  maxWidth: "100%",
                }}
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: "50%",
                    backgroundColor: palette.accent,
                    flexShrink: 0,
                  }}
                />
                <span
                  style={{
                    fontFamily: MONO_FONT,
                    fontSize: 19,
                    fontWeight: 700,
                    color: palette.textPrimary,
                  }}
                >
                  {scene.callout}
                </span>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
};
