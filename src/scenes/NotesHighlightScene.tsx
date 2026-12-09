import React from "react";
import { Sfx } from "../kit/audio/mix";
import {
  Easing,
  interpolate,
  Sequence,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { DotGridCanvas } from "../kit/components/MacOSChrome";
import { DISPLAY_FONT, INTER_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import type { ResolvedPalette } from "../theme";
import type { NotesHighlightSceneData } from "../types";

export const NotesHighlightScene: React.FC<{
  readonly scene: NotesHighlightSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const durationInFrames = useSceneDurationInFrames();

  // Dramatic optical macro-to-window pull-out
  const pullEnd = Math.max(16, Math.round(durationInFrames * 0.34));
  const macroPull = interpolate(frame, [0, pullEnd], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const cardScale = interpolate(macroPull, [0, 1], [2.45, 1.0]);
  const cardTranslateY = interpolate(macroPull, [0, 1], [85, 0]);
  const chromeOpacity = interpolate(macroPull, [0.15, 0.85], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // Left-to-right marker highlight sweep on `highlightLine`
  const sweepStart = Math.max(10, Math.round(durationInFrames * 0.38));
  const sweepEnd = Math.min(
    durationInFrames - 6,
    Math.round(durationInFrames * 0.72),
  );
  const sweepProgress = interpolate(frame, [sweepStart, sweepEnd], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });

  const stageScale = Math.min(width / 1920, height / 1080);
  const needle = scene.highlightLine.trim().toLowerCase();

  // Opt-in (scene.focusPush): after the sweep, push toward the highlighted line and dim the rest,
  // so the second half of the beat is not a 4.7 s still (the gold master's one flaw).
  const focus = scene.focusPush === true;
  const targetIdx = scene.lines.findIndex(
    (l) => needle.length > 0 && l.toLowerCase().includes(needle),
  );
  const pushProgress = focus
    ? interpolate(
        frame,
        [Math.round(pullEnd * 0.6), durationInFrames],
        [0, 1],
        {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
          easing: Easing.inOut(Easing.sin),
        },
      )
    : 0;
  const pushScale = interpolate(pushProgress, [0, 1], [1, 1.7]);
  const pushOriginY =
    targetIdx >= 0 ? 14 + (78 * (targetIdx + 0.5)) / scene.lines.length : 50;
  const dimOthers = focus
    ? interpolate(frame, [sweepEnd - 4, sweepEnd + 14], [1, 0.28], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: Easing.out(Easing.cubic),
      })
    : 1;

  return (
    <DotGridCanvas>
      {sfxEnabled ? (
        <>
          <Sequence from={3} durationInFrames={16} layout="none">
            <Sfx src={"library/sfx/whoosh.wav"} volume={0.62} />
          </Sequence>
          <Sequence
            from={Math.max(0, sweepStart - 2)}
            durationInFrames={22}
            layout="none"
          >
            <Sfx src={"library/sfx/marker-zip.wav"} volume={0.78} />
          </Sequence>
        </>
      ) : null}

      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {/* Simulated Apple macOS Notes card */}
        <div
          style={{
            width: 720,
            maxHeight: 920,
            borderRadius: 22,
            backgroundColor: "#FFFFFF",
            border: "1px solid rgba(15,23,42,0.1)",
            boxShadow: `0 34px 86px rgba(15, 23, 42, ${0.06 + 0.12 * chromeOpacity})`,
            transform: focus
              ? `scale(${stageScale * cardScale}) translateY(${cardTranslateY}px) scale(${pushScale})`
              : `scale(${stageScale * cardScale}) translateY(${cardTranslateY}px)`,
            transformOrigin: focus
              ? `center ${48 + (pushOriginY - 48) * pushProgress}%`
              : "center 48%",
            overflow: "hidden",
            display: "flex",
            flexDirection: "column",
          }}
        >
          {/* Warm cream Notes title bar */}
          <div
            style={{
              height: 46,
              background: "linear-gradient(180deg, #F5F5DC 0%, #EBECC9 100%)",
              borderBottom: "1px solid rgba(180,175,130,0.35)",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              padding: "0 18px",
              opacity: chromeOpacity,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: "50%",
                  backgroundColor: "#FF5F57",
                }}
              />
              <span
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: "50%",
                  backgroundColor: "#FEBC2E",
                }}
              />
              <span
                style={{
                  width: 12,
                  height: 12,
                  borderRadius: "50%",
                  backgroundColor: "#28C840",
                }}
              />
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div
                style={{
                  width: 18,
                  height: 20,
                  borderRadius: 4,
                  backgroundColor: "#FACC15",
                  border: "1px solid rgba(202,138,4,0.35)",
                }}
              />
              <span
                style={{
                  fontFamily: INTER_FONT,
                  fontSize: 15,
                  fontWeight: 600,
                  color: "#4B5563",
                  letterSpacing: "-0.02em",
                }}
              >
                {scene.windowTitle || "notes"}
              </span>
            </div>
            <div style={{ width: 48 }} />
          </div>

          {/* Notes paper copy */}
          <div
            style={{
              padding: "36px 46px 44px",
              display: "flex",
              flexDirection: "column",
              gap: 13,
              fontFamily: DISPLAY_FONT,
              fontSize: 22.5,
              lineHeight: 1.44,
              letterSpacing: "-0.028em",
              fontWeight: 400,
            }}
          >
            {scene.lines.map((line, idx) => {
              const isTarget =
                needle.length > 0 && line.toLowerCase().includes(needle);
              if (!isTarget) {
                return (
                  <div
                    key={idx}
                    style={{ color: "#9CA3AF", opacity: dimOthers }}
                  >
                    {line}
                  </div>
                );
              }

              return (
                <div
                  key={idx}
                  style={{ position: "relative", display: "inline-block" }}
                >
                  {/* Muted unhighlighted base layer */}
                  <span style={{ color: "#9CA3AF" }}>{line}</span>

                  {/* Animated yellow marker stroke + crisp black ink overlay clipped L->R */}
                  <span
                    style={{
                      position: "absolute",
                      inset: 0,
                      clipPath: `inset(-2px ${(1 - sweepProgress) * 100}% -2px -4px)`,
                      color: "#111827",
                      fontWeight: 500,
                    }}
                  >
                    <span
                      style={{
                        background:
                          "linear-gradient(90deg, rgba(254,240,138,0.95) 0%, rgba(253,224,71,0.92) 100%)",
                        borderRadius: 5,
                        padding: "1px 4px",
                        marginLeft: -4,
                        boxDecorationBreak: "clone",
                      }}
                    >
                      {line}
                    </span>
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </DotGridCanvas>
  );
};
