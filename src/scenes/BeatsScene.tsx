import { Audio } from "@remotion/media";
import React, { useMemo } from "react";
import {
  Easing,
  interpolate,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { INTER_FONT, MONO_FONT } from "../fonts";
import {
  CONTENT_WIDTH,
  hexToRgba,
  type ResolvedPalette,
  resolvePalette,
  STAGE_HEIGHT,
} from "../theme";
import type { BeatItemObject, BeatsSceneData, ThemePresetName } from "../types";
import { fitWrappedText } from "../kit/utils/fitTextBlock";
import {
  CursorPointer,
  SelectionBox,
  StampBadge,
} from "../kit/components/MotionEffects";
import { RichText, stripRichMarkers } from "../kit/components/RichText";

type ComputedBeat = {
  item: BeatItemObject;
  startFrame: number;
  endFrame: number;
};

function computeBeats(
  rawBeats: BeatsSceneData["beats"],
  speechFrames: number,
): ComputedBeat[] {
  const normalized: BeatItemObject[] = rawBeats.map((b) =>
    typeof b === "string" ? { text: b } : b,
  );
  if (normalized.length === 0) {
    return [{ item: { text: "..." }, startFrame: 0, endFrame: speechFrames }];
  }

  const weights = normalized.map((b) => {
    if (b.weight && b.weight > 0) return b.weight;
    const words = stripRichMarkers(b.text)
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;
    return Math.max(1.5, words);
  });
  const totalWeight = weights.reduce((a, b) => a + b, 0);

  const result: ComputedBeat[] = [];
  let cursor = 0;
  for (let i = 0; i < normalized.length; i++) {
    const span = (weights[i] / totalWeight) * speechFrames;
    const startFrame = Math.round(cursor);
    const endFrame =
      i === normalized.length - 1
        ? speechFrames
        : Math.max(startFrame + 8, Math.round(cursor + span));
    result.push({ item: normalized[i], startFrame, endFrame });
    cursor += span;
  }
  return result;
}

export const BeatsScene: React.FC<{
  readonly scene: BeatsSceneData;
  readonly palette: ResolvedPalette;
  readonly themeName?: ThemePresetName;
  readonly accentHex?: string;
  readonly sfxEnabled?: boolean;
}> = ({ scene, palette, themeName, accentHex, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const speechFrames = useMemo(() => {
    if (scene.audioDuration && scene.audioDuration > 0) {
      return Math.max(
        18,
        Math.min(durationInFrames, Math.round(scene.audioDuration * fps)),
      );
    }
    return Math.max(18, durationInFrames - Math.round(0.3 * fps));
  }, [scene.audioDuration, durationInFrames, fps]);

  const beats = useMemo(
    () => computeBeats(scene.beats ?? [], speechFrames),
    [scene.beats, speechFrames],
  );

  let activeIndex = beats.findIndex(
    (b) => frame >= b.startFrame && frame < b.endFrame,
  );
  if (activeIndex < 0) {
    activeIndex = beats.length - 1;
  }
  const active = beats[activeIndex];
  const localFrame = Math.max(0, frame - active.startFrame);

  const flippedSurface =
    scene.flipSurface && activeIndex % 2 === 1
      ? palette.isLight
        ? "dark"
        : "paper"
      : undefined;

  const beatPalette = useMemo(() => {
    const surfaceOverride = active.item.surface ?? flippedSurface;
    if (!surfaceOverride) return palette;
    return resolvePalette({
      theme: themeName,
      accent: accentHex,
      surface: surfaceOverride,
    });
  }, [active.item.surface, flippedSurface, palette, themeName, accentHex]);

  const cleanText = stripRichMarkers(active.item.text);
  const isCode = active.item.style === "code";
  const isPill = active.item.style === "pill";
  const isSelection = active.item.style === "selection";

  const fitted = useMemo(
    () =>
      fitWrappedText({
        text: cleanText,
        fontFamily: isCode ? MONO_FONT : INTER_FONT,
        fontWeight: isCode ? "600" : "800",
        maxWidth:
          isSelection || isPill ? CONTENT_WIDTH - 140 : CONTENT_WIDTH - 64,
        maxHeight: active.item.sub ? STAGE_HEIGHT - 280 : STAGE_HEIGHT - 180,
        maxFontSize: isCode ? 56 : 104,
        minFontSize: 34,
        lineHeightRatio: 1.12,
        letterSpacing: "-0.025em",
      }),
    [cleanText, isCode, isSelection, isPill, active.item.sub],
  );

  const subFitted = useMemo(
    () =>
      active.item.sub
        ? fitWrappedText({
            text: stripRichMarkers(active.item.sub),
            fontFamily: INTER_FONT,
            fontWeight: "500",
            maxWidth: CONTENT_WIDTH - 96,
            maxHeight: 120,
            maxFontSize: 34,
            minFontSize: 20,
            lineHeightRatio: 1.32,
          })
        : null,
    [active.item.sub],
  );

  const popSpring = spring({
    frame: localFrame,
    fps,
    config: { damping: 12, stiffness: 220, mass: 0.65 },
  });
  const beatOpacity = interpolate(localFrame, [0, 3], [0.88, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const beatTranslateY = interpolate(popSpring, [0, 1], [34, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const cursorX = interpolate(localFrame, [0, 12], [680, 560], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });
  const cursorY = interpolate(localFrame, [0, 12], [580, 445], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.16, 1, 0.3, 1),
  });

  const cardSurfaceActive = Boolean(active.item.surface || flippedSurface);

  const headlineNode = (
    <div
      style={{
        fontFamily: isCode ? MONO_FONT : INTER_FONT,
        fontSize: fitted.fontSize,
        lineHeight: `${fitted.lineHeight}px`,
        fontWeight: isCode ? 600 : 800,
        letterSpacing: "-0.025em",
        color: beatPalette.textPrimary,
        textAlign: "center",
        overflowWrap: "anywhere",
        wordBreak: "break-word",
        maxWidth: "100%",
      }}
    >
      <RichText
        text={active.item.text}
        accentColor={beatPalette.accent}
        baseFont={isCode ? MONO_FONT : INTER_FONT}
      />
    </div>
  );

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "relative",
          width: cardSurfaceActive ? "92%" : "100%",
          height: cardSurfaceActive ? "86%" : "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 24,
          padding: cardSurfaceActive ? "36px 28px" : "20px 16px",
          borderRadius: cardSurfaceActive ? 32 : 0,
          backgroundColor: cardSurfaceActive
            ? beatPalette.background
            : "transparent",
          border: cardSurfaceActive
            ? `1.5px solid ${beatPalette.borderStrong}`
            : "none",
          boxShadow: cardSurfaceActive
            ? "0 24px 64px rgba(0, 0, 0, 0.36)"
            : "none",
          boxSizing: "border-box",
          overflow: "hidden",
        }}
      >
        {sfxEnabled
          ? beats.map((b, idx) =>
              idx > 0 ? (
                <Sequence
                  key={`beat-sfx-${idx}`}
                  from={b.startFrame}
                  durationInFrames={10}
                  layout="none"
                >
                  <Audio
                    src={staticFile(
                      b.item.stamp
                        ? "library/sfx/stamp.wav"
                        : "library/sfx/pop.wav",
                    )}
                    volume={b.item.stamp ? 0.24 : 0.18}
                  />
                </Sequence>
              ) : null,
            )
          : null}

        {/* Beat index indicator dots */}
        <div
          style={{
            position: "absolute",
            top: 22,
            display: "flex",
            gap: 8,
            opacity: 0.75,
          }}
        >
          {beats.map((_, i) => (
            <div
              key={i}
              style={{
                width: i === activeIndex ? 26 : 8,
                height: 8,
                borderRadius: 999,
                backgroundColor:
                  i === activeIndex
                    ? beatPalette.accent
                    : beatPalette.borderStrong,
              }}
            />
          ))}
        </div>

        <div
          style={{
            opacity: beatOpacity,
            translate: `0px ${beatTranslateY}px`,
            scale: `${0.88 + popSpring * 0.12}`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 22,
            maxWidth: "100%",
          }}
        >
          {isSelection ? (
            <SelectionBox
              key={`sel-${activeIndex}`}
              accent={beatPalette.accent}
              tag={`beat 0${activeIndex + 1}`}
              delayFrames={0}
            >
              {headlineNode}
            </SelectionBox>
          ) : isPill ? (
            <div
              style={{
                padding: "26px 42px",
                borderRadius: 999,
                backgroundColor: hexToRgba(beatPalette.accent, 0.15),
                border: `2px solid ${beatPalette.accent}`,
                boxShadow: `0 18px 46px ${hexToRgba(beatPalette.accent, 0.18)}`,
                maxWidth: "100%",
              }}
            >
              {headlineNode}
            </div>
          ) : (
            headlineNode
          )}

          {active.item.sub && subFitted ? (
            <div
              style={{
                fontFamily: INTER_FONT,
                fontSize: subFitted.fontSize,
                lineHeight: `${subFitted.lineHeight}px`,
                fontWeight: 500,
                color: beatPalette.textSecondary,
                textAlign: "center",
                maxWidth: CONTENT_WIDTH - 96,
                overflowWrap: "anywhere",
              }}
            >
              <RichText
                text={active.item.sub}
                accentColor={beatPalette.accent}
              />
            </div>
          ) : null}

          {active.item.stamp ? (
            <StampBadge
              key={`stamp-${activeIndex}`}
              text={active.item.stamp}
              color={
                beatPalette.mode === "accent" ? "#FFFFFF" : beatPalette.accent
              }
              delayFrames={4}
            />
          ) : null}
        </div>

        {isSelection ? (
          <CursorPointer
            x={cursorX}
            y={cursorY}
            clicking={localFrame >= 10 && localFrame <= 18}
            clickProgress={(localFrame - 10) / 8}
            accent={beatPalette.accent}
          />
        ) : null}
      </div>
    </div>
  );
};
