import React from "react";
import {
  Sequence,
  Easing,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Sfx } from "../kit/audio/mix";
import { DISPLAY_FONT, INTER_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import type { ResolvedPalette } from "../theme";
import type { WordSwapSceneData } from "../types";
import { spokenFrame } from "../kit/utils/wordReveal";
import { useBrand } from "../brand";
import { toneFor } from "./ObjectLineScene";

/** A short lead-in, then one giant word that swaps through 2-4 words in a glass pill. For "X, Y and Z" claims. */
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

export const WordSwapScene: React.FC<{
  readonly scene: WordSwapSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const D = useSceneDurationInFrames();
  const stage = Math.min(width / 1920, height / 1080);
  const tone = toneFor(scene.tone, useBrand());
  const words = (scene.words ?? []).slice(0, 4);
  // Each word swaps in when the voice says it (evenly spaced when there's no voice, e.g. previews).
  const span = (D * 0.84) / Math.max(1, words.length);
  const starts: number[] = [];
  words.forEach((w, i) => {
    const even = Math.round(D * 0.08 + i * span);
    const f = spokenFrame(
      w.split(/\s+/),
      scene.wordTimings,
      fps,
      even,
      "start",
      4,
    );
    starts.push(Math.max(i ? starts[i - 1] + 8 : 0, f));
  });
  let idx = 0;
  starts.forEach((s, i) => {
    if (frame >= s) idx = i;
  });
  const local = frame - starts[idx];
  const next = starts[idx + 1] ?? Infinity;
  const inP = interpolate(local, [0, 9], [0, 1], {
    easing: Easing.out(Easing.cubic),
    ...clamp,
  });
  const outP =
    idx < words.length - 1
      ? interpolate(frame, [next - 7, next], [0, 1], clamp)
      : 0;
  const lead = interpolate(frame, [0, 12], [0, 1], clamp);
  const push = interpolate(frame, [0, D], [1, 1.07], {
    easing: Easing.inOut(Easing.quad),
    ...clamp,
  });
  const breathe = 1 + 0.015 * Math.sin((frame / 30) * 2.2);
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
        <Sequence from={1} durationInFrames={24} layout="none">
          <Sfx src="library/sfx/whoosh.wav" volume={0.3} />
        </Sequence>
      ) : null}
      <div
        style={{
          position: "absolute",
          left: (width - 1920 * stage) / 2,
          top: (height - 1080 * stage) / 2,
          width: 1920,
          height: 1080,
          transform: `scale(${stage}) translate(960px, 540px) scale(${push}) translate(-960px, -540px)`,
          transformOrigin: "top left",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `radial-gradient(900px 520px at 50% 52%, ${tone.glow} 0%, rgba(255,255,255,0) 70%)`,
          }}
        />
        <div
          style={{
            fontFamily: DISPLAY_FONT,
            fontSize: 72,
            fontWeight: 600,
            letterSpacing: "-0.02em",
            color: tone.ink,
            opacity: lead * 0.8,
            marginBottom: 40,
          }}
        >
          {scene.lead}
        </div>
        <div
          style={{
            padding: "26px 96px 38px",
            borderRadius: 120,
            background: "rgba(255,255,255,0.72)",
            border: "2px solid #fff",
            boxShadow: "0 40px 80px rgba(16,36,58,0.14), inset 0 1px 0 #fff",
            minWidth: 760,
            textAlign: "center",
            transform: `scale(${breathe})`,
          }}
        >
          <div
            style={{
              fontFamily: DISPLAY_FONT,
              fontWeight: 700,
              fontSize: 220,
              lineHeight: 1.05,
              letterSpacing: "-0.045em",
              color: tone.accent,
              opacity: inP * (1 - outP),
              transform: `translateY(${(1 - inP) * 40 - outP * 40}px)`,
              filter: `blur(${(1 - inP) * 10 + outP * 10}px)`,
            }}
          >
            {words[Math.max(0, idx)] ?? ""}
          </div>
        </div>
      </div>
    </div>
  );
};
