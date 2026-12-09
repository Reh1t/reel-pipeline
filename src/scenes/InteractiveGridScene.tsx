import { CameraMotionBlur } from "@remotion/motion-blur";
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
import { DotGridCanvas, PointerCursor } from "../kit/components/MacOSChrome";
import { DISPLAY_FONT, INTER_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import type { ResolvedPalette } from "../theme";
import type { InteractiveGridSceneData } from "../types";

/** Split `"your apps."` -> `{ prefix: "your", noun: "apps." }` cleanly. */
function splitPhrase(raw: string): { prefix: string; noun: string } {
  const parts = raw.trim().split(/\s+/);
  if (parts.length <= 1) return { prefix: "", noun: raw.trim() };
  const noun = parts[parts.length - 1];
  const prefix = parts.slice(0, -1).join(" ");
  return { prefix, noun };
}

export const InteractiveGridScene: React.FC<{
  readonly scene: InteractiveGridSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const durationInFrames = useSceneDurationInFrames();

  const stageScale = Math.min(width / 1920, height / 1080);

  // Entire grid + floating OS widgets settle cleanly from `-5.5°` playful tilt into crisp `0.0°` level
  const straightenEnd = Math.min(24, Math.round(durationInFrames * 0.24));
  const settleAngle = interpolate(frame, [0, straightenEnd], [-5.5, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  // Resolve stationary left prefix + vertically scrolling right-side words cleanly
  const triplets = scene.triplets ?? [
    "your code.",
    "your launch.",
    "your team.",
  ];
  const prefix =
    scene.prefix !== undefined
      ? scene.prefix.trim()
      : splitPhrase(triplets[0] || "your code.").prefix;
  const words =
    scene.rollingWords && scene.rollingWords.length > 0
      ? scene.rollingWords
      : triplets.map((item) => splitPhrase(item).noun || item);

  const count = Math.max(1, words.length);
  const fallbackSlice = Math.max(18, Math.floor(durationInFrames / count));

  // Derive beat start frames from forced word timings when available so vertical scroll snaps right on the spoken word
  const beatStarts: number[] = [0];
  for (let i = 1; i < count; i += 1) {
    const cleanNeedle = words[i].toLowerCase().replace(/[^a-z0-9]/g, "");
    const match = scene.wordTimings?.find((wt) => {
      const cleanedWord = wt.word.toLowerCase().replace(/[^a-z0-9]/g, "");
      return cleanedWord === cleanNeedle || cleanedWord.startsWith(cleanNeedle);
    });
    const prevStart = beatStarts[i - 1];
    const targetFrame = match
      ? Math.max(prevStart + 10, Math.round(match.start * fps) - 2)
      : i * fallbackSlice;
    beatStarts.push(Math.min(durationInFrames - 10, targetFrame));
  }

  // Smooth cumulative vertical drum scroll position (`0 -> 1 -> 2 ...`) so left word stays locked stationary
  const rollDuration = 11;
  let scrollIndex = 0;
  let rollVelocity = 0;
  for (let i = 1; i < count; i += 1) {
    const startF = Math.max(0, beatStarts[i] - 3);
    const stepSpring = spring({
      frame: Math.max(0, frame - startF),
      fps,
      config: { damping: 14, stiffness: 230, mass: 0.68 },
    });
    const clamped = interpolate(
      frame,
      [startF, startF + rollDuration],
      [0, 1],
      {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      },
    );
    const delta = 0.25 * clamped + 0.75 * stepSpring;
    scrollIndex += delta;
    if (frame >= startF && frame <= startF + rollDuration) {
      rollVelocity = Math.max(rollVelocity, 1 - Math.abs(delta - 0.5) * 1.4);
    }
  }

  let activeIdx = 0;
  for (let i = 1; i < count; i += 1) {
    if (frame >= beatStarts[i]) activeIdx = i;
  }
  const activeStart = beatStarts[activeIdx];
  const activeEnd =
    activeIdx + 1 < count ? beatStarts[activeIdx + 1] : durationInFrames;
  const localFrame = frame - activeStart;
  const localProgress = localFrame / Math.max(1, activeEnd - activeStart - 1);

  // Per-word interactive highlight progressions
  const fillProg = interpolate(localProgress, [0.16, 0.72], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const sweepProg = interpolate(localProgress, [0.14, 0.82], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const boxOpen = interpolate(localProgress, [0.16, 0.65], [0.4, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.back(1.4)),
  });

  const slotHeight = 192;
  const rowStep = 172;
  const longestWord = words.reduce(
    (a, b) => (a.length >= b.length ? a : b),
    "",
  );
  const slotWidth = Math.max(540, Math.min(880, longestWord.length * 64 + 140));

  const tabs = scene.widgets?.tabs ?? ["Select", "Layers", "Tune"];
  const sliderLabel = scene.widgets?.sliderLabel ?? "Focus Context";
  const sliderValue = scene.widgets?.sliderValue ?? "60%";
  const calendarTitle = scene.widgets?.calendarTitle ?? "April";
  const sliderPct = parseInt(sliderValue, 10) || 60;

  return (
    <DotGridCanvas showLines lineStep={216} gridAngleDeg={settleAngle}>
      {sfxEnabled
        ? words.map((_, i) => (
            <Sequence
              key={i}
              from={Math.max(0, i === 0 ? 2 : beatStarts[i] - 2)}
              durationInFrames={12}
              layout="none"
            >
              <Sfx
                src={
                  i === 0 ? "library/sfx/pop.wav" : "library/sfx/ui-tick.wav"
                }
                volume={0.76}
              />
            </Sequence>
          ))
        : null}

      {/* Normalized 1920x1080 architectural stage rotating gracefully to 0.0° */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: 1920,
          height: 1080,
          transform: `translate(-50%, -50%) scale(${stageScale}) rotate(${settleAngle}deg)`,
          fontFamily: INTER_FONT,
        }}
      >
        {/* 1. Upper-left: Vertical sky-blue quick tool capsule */}
        <div
          style={{
            position: "absolute",
            left: 165,
            top: 150,
            width: 82,
            padding: "16px 0",
            borderRadius: 42,
            background:
              "linear-gradient(180deg, var(--ui-400, #60A5FA) 0%, var(--ui-500, #3B82F6) 100%)",
            boxShadow:
              "0 18px 36px color-mix(in srgb, var(--ui-500, #3B82F6) 24%, transparent)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 16,
          }}
        >
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              style={{
                width: 44,
                height: 44,
                borderRadius: 14,
                backgroundColor:
                  i === activeIdx % 3
                    ? "rgba(255,255,255,0.34)"
                    : "rgba(255,255,255,0.14)",
                border: "1px solid rgba(255,255,255,0.35)",
              }}
            />
          ))}
        </div>

        {/* 2. Top-center: Segmented toggle pill */}
        <div
          style={{
            position: "absolute",
            left: 840,
            top: 112,
            padding: 8,
            borderRadius: 999,
            backgroundColor: "#FFFFFF",
            border: "1px solid #E2E8F0",
            boxShadow: "0 14px 32px rgba(15,23,42,0.08)",
            display: "flex",
            gap: 8,
          }}
        >
          {tabs.map((t, i) => (
            <div
              key={t}
              style={{
                padding: "9px 20px",
                borderRadius: 999,
                backgroundColor:
                  i === activeIdx % tabs.length
                    ? "var(--ui-500, #3B82F6)"
                    : "transparent",
                color: i === activeIdx % tabs.length ? "#FFFFFF" : "#64748B",
                fontSize: 15,
                fontWeight: 600,
              }}
            >
              {t}
            </div>
          ))}
        </div>

        {/* 3. Top-right: Range slider card */}
        <div
          style={{
            position: "absolute",
            right: 175,
            top: 160,
            width: 260,
            padding: "18px 20px",
            borderRadius: 20,
            backgroundColor: "#FFFFFF",
            border: "1px solid #E2E8F0",
            boxShadow: "0 16px 38px rgba(15,23,42,0.08)",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 13.5,
              fontWeight: 600,
              color: "#475569",
            }}
          >
            <span>{sliderLabel}</span>
            <span style={{ color: "var(--ui-600, #2563EB)" }}>
              {sliderValue}
            </span>
          </div>
          <div
            style={{
              position: "relative",
              height: 10,
              borderRadius: 999,
              backgroundColor: "#E2E8F0",
            }}
          >
            <div
              style={{
                width: `${Math.min(100, Math.max(15, sliderPct))}%`,
                height: "100%",
                borderRadius: 999,
                backgroundColor: "var(--ui-500, #3B82F6)",
              }}
            />
            <div
              style={{
                position: "absolute",
                left: `${Math.min(100, Math.max(15, sliderPct))}%`,
                top: "50%",
                width: 20,
                height: 20,
                borderRadius: "50%",
                backgroundColor: "#FFFFFF",
                border: "3px solid var(--ui-500, #3B82F6)",
                transform: "translate(-50%, -50%)",
              }}
            />
          </div>
          <div
            style={{
              height: 26,
              borderRadius: 8,
              backgroundColor: "#F8FAFC",
              border: "1px solid #E2E8F0",
            }}
          />
        </div>

        {/* 4. Lower-left: Calendar card */}
        <div
          style={{
            position: "absolute",
            left: 155,
            bottom: 145,
            width: 230,
            padding: "16px 18px",
            borderRadius: 20,
            backgroundColor: "#FFFFFF",
            border: "1px solid #E2E8F0",
            boxShadow: "0 18px 40px rgba(15,23,42,0.08)",
          }}
        >
          <div
            style={{
              fontSize: 14,
              fontWeight: 700,
              color: "#0F172A",
              marginBottom: 10,
            }}
          >
            {calendarTitle}
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(5, 1fr)",
              gap: 6,
            }}
          >
            {Array.from({ length: 15 }).map((_, i) => (
              <div
                key={i}
                style={{
                  height: 24,
                  borderRadius: 6,
                  backgroundColor:
                    i === 8 ? "var(--ui-500, #3B82F6)" : "#F1F5F9",
                  color: i === 8 ? "#FFFFFF" : "#64748B",
                  fontSize: 11,
                  fontWeight: 600,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {i + 10}
              </div>
            ))}
          </div>
        </div>

        {/* 5. Bottom-center: 3-step gradient swatches pill */}
        <div
          style={{
            position: "absolute",
            left: 860,
            bottom: 118,
            padding: "12px 16px",
            borderRadius: 999,
            backgroundColor: "#FFFFFF",
            border: "1px solid #E2E8F0",
            boxShadow: "0 14px 32px rgba(15,23,42,0.08)",
            display: "flex",
            gap: 10,
          }}
        >
          {["var(--ui-700, #1D4ED8)", "var(--ui-400, #60A5FA)", "#E2E8F0"].map(
            (clr) => (
              <div
                key={clr}
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: "50%",
                  backgroundColor: clr,
                }}
              />
            ),
          )}
        </div>

        {/* 6. Bottom-right: Multi-track blue timeline editor preview */}
        <div
          style={{
            position: "absolute",
            right: 165,
            bottom: 148,
            width: 280,
            padding: "16px 18px",
            borderRadius: 20,
            backgroundColor: "#FFFFFF",
            border: "1px solid #E2E8F0",
            boxShadow: "0 18px 42px rgba(15,23,42,0.08)",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          {[
            { offset: 12, w: 120, color: "var(--ui-300, #93C5FD)" },
            { offset: 54, w: 155, color: "var(--ui-500, #3B82F6)" },
            { offset: 28, w: 132, color: "var(--ui-700, #1D4ED8)" },
          ].map((bar, idx) => (
            <div
              key={idx}
              style={{
                height: 16,
                borderRadius: 8,
                backgroundColor: "#F1F5F9",
                position: "relative",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  position: "absolute",
                  left: bar.offset,
                  top: 0,
                  bottom: 0,
                  width: bar.w,
                  borderRadius: 8,
                  backgroundColor: bar.color,
                }}
              />
            </div>
          ))}
        </div>

        {/* CENTER STATIONARY PREFIX + VERTICAL SLOT-DRUM WORD ROLLER */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: DISPLAY_FONT,
            fontSize: 112,
            fontWeight: 500,
            letterSpacing: "-0.052em",
            color: "#0F172A",
          }}
        >
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 26,
              position: "relative",
            }}
          >
            {prefix ? (
              <span style={{ flexShrink: 0, lineHeight: 1.05 }}>{prefix}</span>
            ) : null}

            {/* Masked vertical slot barrel: outgoing word rises upward while next word snaps cleanly into center */}
            <div
              style={{
                position: "relative",
                width: slotWidth,
                height: slotHeight,
                overflow: "hidden",
                paddingLeft: 18,
                paddingRight: 28,
                marginLeft: -18,
                WebkitMaskImage:
                  "linear-gradient(180deg, transparent 0%, #000000 12%, #000000 88%, transparent 100%)",
                maskImage:
                  "linear-gradient(180deg, transparent 0%, #000000 12%, #000000 88%, transparent 100%)",
              }}
            >
              <CameraMotionBlur
                shutterAngle={rollVelocity > 0.05 ? 160 : 0}
                samples={rollVelocity > 0.05 ? 4 : 1}
              >
                <div
                  style={{
                    position: "relative",
                    width: "100%",
                    height: slotHeight,
                  }}
                >
                  {words.map((word, idx) => {
                    const yOffset = (idx - scrollIndex) * rowStep;
                    const mode = idx % 3;
                    const dist = Math.abs(idx - scrollIndex);
                    const rowOpacity = interpolate(
                      dist,
                      [0, 0.82, 1.15],
                      [1, 0.35, 0],
                      {
                        extrapolateLeft: "clamp",
                        extrapolateRight: "clamp",
                      },
                    );
                    if (rowOpacity <= 0.01) return null;

                    return (
                      <div
                        key={`${word}-${idx}`}
                        style={{
                          position: "absolute",
                          left: 16,
                          top: 0,
                          height: slotHeight,
                          display: "flex",
                          alignItems: "center",
                          transform: `translateY(${yOffset.toFixed(2)}px)`,
                          opacity: rowOpacity,
                          whiteSpace: "nowrap",
                        }}
                      >
                        {mode === 0 ? (
                          <span
                            style={{
                              position: "relative",
                              display: "inline-block",
                            }}
                          >
                            <span
                              style={{
                                color: "transparent",
                                WebkitTextStroke: "2.5px #38BDF8",
                              }}
                            >
                              {word}
                            </span>
                            <span
                              style={{
                                position: "absolute",
                                inset: 0,
                                color: "#0F172A",
                                clipPath: `inset(0 ${(1 - (idx === activeIdx ? fillProg : 1)) * 100}% 0 0)`,
                              }}
                            >
                              {word}
                            </span>
                            {idx === activeIdx && dist < 0.35 ? null : null}
                          </span>
                        ) : mode === 1 ? (
                          <span
                            style={{
                              position: "relative",
                              display: "inline-block",
                            }}
                          >
                            <span
                              style={{
                                position: "relative",
                                zIndex: 1,
                              }}
                            >
                              {word}
                            </span>
                            <span
                              style={{
                                position: "absolute",
                                left: -8,
                                bottom: 10,
                                height: 22,
                                width: `${(idx === activeIdx ? sweepProg : 1) * 100}%`,
                                backgroundColor:
                                  "color-mix(in srgb, var(--ui-500, #3B82F6) 16%, transparent)",
                                borderRadius: 8,
                                zIndex: 0,
                              }}
                            />
                          </span>
                        ) : (
                          <span
                            style={{
                              position: "relative",
                              display: "inline-block",
                              padding: "2px 18px 6px",
                              borderRadius: 14,
                              backgroundColor: `color-mix(in srgb, var(--ui-500, #3B82F6) ${14 * (idx === activeIdx ? boxOpen : 1)}%, transparent)`,
                              border: "2.5px solid var(--ui-500, #3B82F6)",
                            }}
                          >
                            <span>{word}</span>
                            {[
                              { top: -6, left: -6 },
                              { top: -6, right: -6 },
                              { bottom: -6, left: -6 },
                              { bottom: -6, right: -6 },
                            ].map((pos, cornerIdx) => (
                              <span
                                key={cornerIdx}
                                style={{
                                  position: "absolute",
                                  width: 11,
                                  height: 11,
                                  backgroundColor: "#FFFFFF",
                                  border: "2.5px solid var(--ui-500, #3B82F6)",
                                  borderRadius: 2,
                                  ...pos,
                                }}
                              />
                            ))}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </CameraMotionBlur>
            </div>

            {/* Unmasked active interactive pointer layered cleanly over settled word */}
            {(() => {
              const activeWord = words[activeIdx] || "team.";
              const activeDist = Math.abs(activeIdx - scrollIndex);
              if (activeDist >= 0.38) return null;
              const mode = activeIdx % 3;
              const prefixOffset = prefix ? prefix.length * 54 + 42 : 16;
              const cursorX =
                prefixOffset +
                (mode === 0
                  ? interpolate(
                      fillProg,
                      [0, 1],
                      [-8, Math.min(340, activeWord.length * 46)],
                    )
                  : mode === 1
                    ? interpolate(
                        sweepProg,
                        [0, 1],
                        [18, Math.min(460, activeWord.length * 48)],
                      )
                    : Math.min(440, activeWord.length * 50 + 22));
              const cursorY = mode === 0 ? 118 : mode === 1 ? 108 : 134;
              return (
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    pointerEvents: "none",
                    zIndex: 12,
                  }}
                >
                  <PointerCursor
                    variant="accent"
                    x={cursorX}
                    y={cursorY}
                    scale={1.0}
                  />
                </div>
              );
            })()}
          </div>
        </div>
      </div>
    </DotGridCanvas>
  );
};
