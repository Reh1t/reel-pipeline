import React from "react";
import {
  Easing,
  interpolate,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { useBrand } from "../brand";
import { INTER_FONT } from "../fonts";
import { Sfx } from "../kit/audio/mix";
import KEY_NAMES from "../kit/keyNames.json";
import { TypedLine } from "../kit/components/TypedLine";
import { spokenFrame } from "../kit/utils/wordReveal";
import { useSceneDurationInFrames } from "../sceneContext";
import type { ResolvedPalette } from "../theme";
import type { ShortcutSceneData } from "../types";
import { toneFor } from "./ObjectLineScene";

/** One to four keycaps that press down in order and are held, as a shortcut is, with a typed line beside them. */
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const TRAVEL = 20; // how far a key goes down
const HOLD_FRAMES = 14; // all keys stay down this long after the last one
const KEYS_WIDTH = 830;
const GAP = 34;
/** About how wide a key is drawn, so that one or two short keys can be shown bigger. */
const keyWidth = (key: string) =>
  key.length > 1 ? 104 + 40 * key.length : 200;

export const ShortcutScene: React.FC<{
  readonly scene: ShortcutSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const D = useSceneDurationInFrames();
  const stage = Math.min(width / 1920, height / 1080);
  const tone = toneFor(scene.tone, useBrand(), "sky");
  const keys = (scene.keys ?? []).slice(0, 4);
  // Each key goes down when the voice says it, else evenly over the first half.
  const presses: number[] = [];
  keys.forEach((key, i) => {
    const even = Math.round(D * (0.2 + (0.32 * i) / keys.length));
    // "Ctrl" on the key is "control" in the voice line.
    const names = KEY_NAMES.find((n) => n.includes(key.toLowerCase()));
    const said = spokenFrame(names ?? [key], scene.wordTimings, fps, even);
    presses.push(Math.max(i ? presses[i - 1] + 7 : 8, said));
  });
  const row = keys.reduce((sum, k) => sum + keyWidth(k) + GAP, -GAP);
  const size = Math.min(1.5, Math.max(1, (0.92 * KEYS_WIDTH) / row));
  const release = (presses.at(-1) ?? 0) + HOLD_FRAMES;
  const up = spring({
    frame: frame - release,
    fps,
    config: { damping: 13, stiffness: 210, mass: 0.6 },
  });
  const t = frame / fps;
  const push = interpolate(frame, [0, D], [1, 1.06], {
    easing: Easing.inOut(Easing.quad),
    ...clamp,
  });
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
      {sfxEnabled
        ? presses.map((at, i) => (
            <Sequence key={i} from={at} durationInFrames={12} layout="none">
              <Sfx src="library/sfx/key.wav" volume={0.5} />
            </Sequence>
          ))
        : null}
      <div
        style={{
          position: "absolute",
          left: (width - 1920 * stage) / 2,
          top: (height - 1080 * stage) / 2,
          width: 1920,
          height: 1080,
          transform: `scale(${stage}) translate(960px, 540px) scale(${push}) translate(-960px, -540px)`,
          transformOrigin: "top left",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: 60,
            top: 90,
            width: 900,
            height: 900,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${tone.glow} 0%, rgba(255,255,255,0) 66%)`,
          }}
        />
        {/* Long names wrap: four keys fit as two rows. */}
        <div
          style={{
            position: "absolute",
            left: 100,
            top: 0,
            bottom: 0,
            width: KEYS_WIDTH,
            display: "flex",
            flexWrap: "wrap",
            gap: `46px ${GAP}px`,
            alignContent: "center",
            justifyContent: "center",
            transform: `translateY(${Math.sin(t * 1.5) * 10}px) rotate(${-2 + Math.sin(t * 0.9) * 0.6}deg) scale(${size})`,
          }}
        >
          {keys.map((key, i) => {
            const enter = spring({
              frame: frame - i * 3,
              fps,
              config: { damping: 15, stiffness: 130 },
            });
            const down = interpolate(
              frame,
              [presses[i], presses[i] + 3],
              [0, 1],
              clamp,
            );
            const depth = TRAVEL * (1 - 0.8 * down * (1 - up));
            return (
              <div
                key={i}
                style={{
                  borderRadius: 40,
                  background: "linear-gradient(180deg, #C9D5E2, #A9B8C9)",
                  boxShadow: `0 ${18 + depth}px ${34 + depth}px rgba(16,36,58,0.2)`,
                  opacity: enter,
                  transform: `translateY(${(1 - enter) * 60}px)`,
                }}
              >
                <div
                  style={{
                    minWidth: 200,
                    height: 200,
                    padding: key.length > 1 ? "0 52px" : 0,
                    boxSizing: "border-box",
                    borderRadius: 40,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    background: "linear-gradient(180deg, #FFFFFF, #EDF2F7)",
                    // The ring says "pressed" after the key has come up again, too.
                    boxShadow: `inset 0 0 0 ${2 + 4 * down}px ${down ? tone.accent : "#fff"}`,
                    color: down > 0.5 ? tone.accent : tone.ink,
                    fontSize: key.length > 1 ? 68 : 104,
                    fontWeight: 650,
                    letterSpacing: "-0.02em",
                    whiteSpace: "nowrap",
                    transform: `translateY(${-depth}px)`,
                  }}
                >
                  {key}
                </div>
              </div>
            );
          })}
        </div>
        <TypedLine
          text={scene.line}
          emphasis={scene.emphasis}
          wordTimings={scene.wordTimings}
          tone={tone}
          style={{
            position: "absolute",
            left: 1010,
            top: 0,
            bottom: 0,
            width: 810,
          }}
        />
      </div>
    </div>
  );
};
