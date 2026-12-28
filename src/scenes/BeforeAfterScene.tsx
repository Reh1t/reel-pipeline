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
import { DISPLAY_FONT, INTER_FONT } from "../fonts";
import { Sfx } from "../kit/audio/mix";
import { spokenFrame } from "../kit/utils/wordReveal";
import { useSceneDurationInFrames } from "../sceneContext";
import { needsDarkText, type ResolvedPalette } from "../theme";
import type { BeforeAfterSceneData } from "../types";
import { toneFor, type ToneColors } from "./ObjectLineScene";

/** Two lists side by side; then the long one folds into the short one, which takes the middle with the claim under it. */
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const CARD_WIDTH = 820;
const LIST_HEIGHT = 640;
const plain = (w: string) => w.toLowerCase().replace(/[^a-z0-9]/g, "");

const Card: React.FC<{
  readonly label: string;
  readonly items: string[];
  readonly count: boolean;
  readonly good: boolean;
  readonly tone: ToneColors;
  /** 0-1 for each row as it comes in. */
  readonly rowIn: (i: number) => number;
  readonly style: React.CSSProperties;
}> = ({ label, items, count, good, tone, rowIn, style }) => {
  const rowHeight = Math.min(good ? 104 : 92, LIST_HEIGHT / items.length);
  const longest = Math.max(...items.map((x) => x.length));
  const mark = rowHeight * 0.54;
  const fontSize = Math.min(
    good ? 54 : 48,
    rowHeight * 0.66,
    (CARD_WIDTH - 180) / (0.68 * longest), // the longest item, in wide letters
  );
  return (
    <div
      style={{
        position: "absolute",
        left: 960 - CARD_WIDTH / 2,
        width: CARD_WIDTH,
        boxSizing: "border-box",
        padding: "36px 50px 32px",
        borderRadius: 44,
        background: good ? "rgba(255,255,255,0.94)" : "rgba(255,255,255,0.62)",
        border: "2px solid #fff",
        boxShadow: `0 34px 70px rgba(16,36,58,${good ? 0.18 : 0.1})`,
        color: tone.ink,
        ...style,
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          height: 60,
          marginBottom: 12,
          fontSize: 32,
          fontWeight: 700,
          letterSpacing: "0.06em",
          textTransform: "uppercase",
          color: good ? tone.accent : tone.ink,
          opacity: good ? 1 : 0.6,
        }}
      >
        <span>{label}</span>
        {count ? (
          <span style={{ fontSize: 56, letterSpacing: "-0.02em" }}>
            {items.length}
          </span>
        ) : null}
      </div>
      {items.map((item, i) => {
        const p = rowIn(i);
        return (
          <div
            key={i}
            style={{
              height: rowHeight,
              display: "flex",
              alignItems: "center",
              gap: 24,
              fontSize,
              fontWeight: good ? 650 : 500,
              whiteSpace: "nowrap",
              opacity: p * (good ? 1 : 0.7),
              transform: `translateX(${(1 - p) * (good ? 30 : -30)}px)`,
            }}
          >
            <div
              style={{
                width: mark,
                height: good ? mark : 5,
                flexShrink: 0,
                borderRadius: good ? mark * 0.3 : 3,
                background: good ? tone.accent : tone.ink,
                opacity: good ? 1 : 0.35,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: needsDarkText(tone.accent) ? "#090D16" : "#fff",
                fontSize: mark * 0.6,
                fontWeight: 800,
              }}
            >
              {good ? "✓" : ""}
            </div>
            {item}
          </div>
        );
      })}
    </div>
  );
};

export const BeforeAfterScene: React.FC<{
  readonly scene: BeforeAfterSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const D = useSceneDurationInFrames();
  const stage = Math.min(width / 1920, height / 1080);
  const tone = toneFor(scene.tone, useBrand());
  const before = (scene.before ?? []).slice(0, 12);
  const after = (scene.after ?? []).slice(0, 5);
  const emphasis = scene.emphasis ?? [];
  const strong = new Set(emphasis.map(plain));

  // The lists become one on the claim's stressed word, but never before both can be read.
  const said = spokenFrame(emphasis, scene.wordTimings, fps, D * 0.56);
  const turn = Math.round(Math.min(D * 0.7, Math.max(D * 0.48, said)));
  const merge = spring({
    frame: frame - turn,
    fps,
    config: { damping: 18, stiffness: 95 },
  });
  const rowIn = (start: number, end: number, n: number) => (i: number) =>
    spring({
      frame: frame - D * (start + ((end - start) * i) / n),
      fps,
      config: { damping: 16, stiffness: 160 },
    });
  const enter = (delay: number) =>
    spring({
      frame: frame - delay,
      fps,
      config: { damping: 15, stiffness: 120 },
    });
  const claim = interpolate(frame, [turn + 7, turn + 19], [0, 1], {
    easing: Easing.out(Easing.cubic),
    ...clamp,
  });
  const t = frame / fps;
  const push = interpolate(frame, [0, D], [1, 1.05], {
    easing: Easing.inOut(Easing.quad),
    ...clamp,
  });
  const float = Math.sin(t * 1.5) * 8;
  const apart = 465 * (1 - merge); // each card's distance from the middle
  const inLeft = enter(0);
  const inRight = enter(D * 0.2);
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
        <Sequence from={turn} durationInFrames={24} layout="none">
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
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            background: `radial-gradient(1000px 560px at 50% 46%, ${tone.glow} 0%, rgba(255,255,255,0) 70%)`,
          }}
        />
        <Card
          label={scene.beforeLabel ?? "Before"}
          items={before}
          count={before.length !== after.length}
          good={false}
          tone={tone}
          rowIn={rowIn(0.04, 0.24, before.length)}
          style={{
            top: "50%",
            opacity: inLeft * (1 - Math.min(1, merge) ** 2),
            transform: `translate(${-apart}px, calc(-50% + ${float - 120 * merge}px)) scale(${1 - 0.25 * merge}, ${1 - 0.55 * merge})`,
          }}
        />
        <Card
          label={scene.afterLabel ?? "After"}
          items={after}
          count={before.length !== after.length}
          good
          tone={tone}
          rowIn={rowIn(0.24, 0.4, after.length)}
          style={{
            top: "50%",
            opacity: inRight,
            transform: `translate(${apart}px, calc(-50% + ${-float - 120 * merge}px)) scale(${1 + 0.06 * merge})`,
          }}
        />
        <div
          style={{
            position: "absolute",
            left: 120,
            right: 120,
            bottom: 170,
            textAlign: "center",
            fontFamily: DISPLAY_FONT,
            fontSize: Math.min(104, 1680 / (0.56 * scene.line.length)),
            whiteSpace: "nowrap",
            fontWeight: 600,
            lineHeight: 1.05,
            letterSpacing: "-0.03em",
            color: tone.ink,
            opacity: claim,
            transform: `translateY(${(1 - claim) * 30}px)`,
            filter: `blur(${(1 - claim) * 7}px)`,
          }}
        >
          {scene.line.split(/\s+/).map((w, i) => (
            <span
              key={i}
              style={
                strong.has(plain(w))
                  ? { color: tone.accent, fontWeight: 700 }
                  : undefined
              }
            >
              {i ? " " : ""}
              {w}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};
