import React from "react";
import {
  Easing,
  Sequence,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Sfx } from "../kit/audio/mix";
import { DISPLAY_FONT, INTER_FONT, MONO_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import type { ResolvedPalette } from "../theme";
import type { FileMeterSceneData } from "../types";
import { spokenFrame, wordRevealFrames } from "../kit/utils/wordReveal";
import { LIGHT_TONES } from "./ObjectLineScene";

/**
 * A number that grows while another holds still: a glass file card whose size counts up to the real
 * figure ("48.6 GB") while a second meter ("On disk") stays at its value ("Zero bytes").
 * Proves storage, quota and cost claims with the product's own numbers. Typed line on the left.
 */
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** "48.6 GB" → { value: 48.6, decimals: 1, before: "", after: " GB" }; null when there's no number. */
function parseAmount(s: string) {
  const m = /^(.*?)(\d[\d,]*(?:\.(\d+))?)(.*)$/.exec(s);
  if (!m) return null;
  return {
    before: m[1],
    value: Number(m[2].replace(/,/g, "")),
    decimals: m[3]?.length ?? 0,
    after: m[4],
    grouped: m[2].includes(","),
  };
}

function countTo(s: string, p: number) {
  const a = parseAmount(s);
  if (!a) return s;
  const v = a.value * p;
  const txt = a.grouped
    ? Math.round(v).toLocaleString("en-US")
    : v.toFixed(a.decimals);
  return `${a.before}${txt}${a.after}`;
}

const FileIcon: React.FC<{ kind: string; color: string }> = ({
  kind,
  color,
}) => (
  <div
    style={{
      position: "relative",
      width: 150,
      height: 180,
      borderRadius: 26,
      background: "linear-gradient(160deg, #FFFFFF 0%, #E4EEF7 100%)",
      border: "2px solid #fff",
      boxShadow: "0 18px 40px rgba(16,36,58,0.16)",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      flex: "none",
    }}
  >
    <div
      style={{
        position: "absolute",
        right: 0,
        top: 0,
        width: 46,
        height: 46,
        borderTopRightRadius: 26,
        borderBottomLeftRadius: 18,
        background: "rgba(16,36,58,0.06)",
      }}
    />
    {kind === "video" ? (
      <div
        style={{
          width: 84,
          height: 60,
          borderRadius: 14,
          background: color,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div
          style={{
            width: 0,
            height: 0,
            borderTop: "15px solid transparent",
            borderBottom: "15px solid transparent",
            borderLeft: "24px solid #fff",
            marginLeft: 6,
          }}
        />
      </div>
    ) : kind === "folder" ? (
      <div style={{ position: "relative", width: 96, height: 70 }}>
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: 42,
            height: 18,
            borderRadius: "8px 8px 0 0",
            background: color,
            opacity: 0.75,
          }}
        />
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 12,
            width: 96,
            height: 58,
            borderRadius: 10,
            background: color,
          }}
        />
      </div>
    ) : (
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {[80, 64, 72].map((w, i) => (
          <div
            key={i}
            style={{
              width: w,
              height: 10,
              borderRadius: 5,
              background: color,
              opacity: 0.8 - i * 0.18,
            }}
          />
        ))}
      </div>
    )}
  </div>
);

export const FileMeterScene: React.FC<{
  readonly scene: FileMeterSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const D = useSceneDurationInFrames();
  const stage = Math.min(width / 1920, height / 1080);
  const tone =
    LIGHT_TONES[scene.tone as keyof typeof LIGHT_TONES] ?? LIGHT_TONES.sky;
  const t = frame / fps;
  const words = scene.line.split(/\s+/).filter(Boolean);
  const reveal = wordRevealFrames(words, scene.wordTimings, fps, D);
  const em = new Set(
    (scene.emphasis ?? []).map((e) =>
      e.toLowerCase().replace(/[^a-z0-9]/g, ""),
    ),
  );
  const push = interpolate(frame, [0, D], [1, 1.06], {
    easing: Easing.inOut(Easing.quad),
    ...clamp,
  });
  const cardIn = spring({
    frame,
    fps,
    config: { damping: 15, stiffness: 120 },
  });
  // The size counts up from the first frame and lands as the voice says the number; the held value
  // pops when the voice says it ("Zero").
  const countStart = 2;
  const sizeWord = parseAmount(scene.file.size)?.value.toString() ?? "";
  const countEnd = Math.max(
    countStart + 12,
    spokenFrame(
      [sizeWord],
      scene.wordTimings,
      fps,
      Math.round(D * 0.45),
      "end",
    ),
  );
  const holdAt = spokenFrame(
    (scene.holdValue ?? "Zero bytes").split(/\s+/).slice(0, 1),
    scene.wordTimings,
    fps,
    countEnd + 6,
  );
  const p = interpolate(frame, [countStart, countEnd], [0, 1], {
    easing: Easing.out(Easing.cubic),
    ...clamp,
  });
  const holdPop = spring({
    frame: frame - holdAt,
    fps,
    config: { damping: 10, stiffness: 180, mass: 0.7 },
  });
  const others = (scene.files ?? []).slice(0, 3);
  const sizeLabel = scene.sizeLabel ?? "Size";
  const holdLabel = scene.holdLabel ?? "On disk";
  const holdValue = scene.holdValue ?? "Zero bytes";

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
        <>
          <Sequence from={1} durationInFrames={24} layout="none">
            <Sfx src="library/sfx/ui-tick.wav" volume={0.3} />
          </Sequence>
          <Sequence from={holdAt} durationInFrames={24} layout="none">
            <Sfx src="library/sfx/pop.wav" volume={0.28} />
          </Sequence>
        </>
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
            left: 820,
            top: 60,
            width: 1100,
            height: 960,
            borderRadius: "50%",
            background: `radial-gradient(circle, ${tone.glow} 0%, rgba(255,255,255,0) 66%)`,
          }}
        />

        {/* typed line */}
        <div
          style={{
            position: "absolute",
            left: 130,
            top: 0,
            bottom: 0,
            width: 760,
            display: "flex",
            flexWrap: "wrap",
            alignContent: "center",
            columnGap: "0.26em",
            fontFamily: DISPLAY_FONT,
            fontSize: 100,
            lineHeight: 1.06,
            letterSpacing: "-0.03em",
            color: tone.ink,
          }}
        >
          {words.map((w, i) => {
            const q = interpolate(frame, [reveal[i], reveal[i] + 9], [0, 1], {
              easing: Easing.out(Easing.cubic),
              ...clamp,
            });
            const isEm = em.has(w.toLowerCase().replace(/[^a-z0-9]/g, ""));
            return (
              <span
                key={i}
                style={{
                  display: "inline-block",
                  opacity: q,
                  transform: `translateY(${(1 - q) * 20}px)`,
                  filter: `blur(${(1 - q) * 7}px)`,
                  color: isEm ? tone.accent : tone.ink,
                  fontWeight: isEm ? 700 : 600,
                }}
              >
                {w}
              </span>
            );
          })}
        </div>

        {/* other files, stacked behind */}
        {others.map((f, i) => {
          const k = spring({
            frame: frame - 6 - i * 5,
            fps,
            config: { damping: 16, stiffness: 110 },
          });
          const spot = [
            { x: 1290, y: 150 },
            { x: 1400, y: 860 },
            { x: 960, y: 880 },
          ][i];
          const y = spot.y + Math.sin(t * 1.1 + i * 1.7) * 8;
          return (
            <div
              key={i}
              style={{
                position: "absolute",
                left: spot.x,
                top: y,
                opacity: 0.85 * k,
                transform: `translateX(${(1 - k) * 60}px) rotate(${3 - i * 2}deg)`,
                display: "flex",
                alignItems: "center",
                gap: 16,
                padding: "18px 26px",
                borderRadius: 24,
                background: "rgba(255,255,255,0.7)",
                border: "2px solid #fff",
                boxShadow: "0 16px 36px rgba(16,36,58,0.1)",
                whiteSpace: "nowrap",
              }}
            >
              <div
                style={{
                  width: 26,
                  height: 30,
                  borderRadius: 7,
                  background: tone.accent,
                  opacity: 0.75,
                }}
              />
              <div style={{ fontSize: 30, fontWeight: 600, color: tone.ink }}>
                {f.name}
              </div>
              <div
                style={{ fontSize: 26, fontWeight: 600, color: tone.accent }}
              >
                {f.size}
              </div>
            </div>
          );
        })}

        {/* main file card */}
        <div
          style={{
            position: "absolute",
            left: 940,
            top: 280,
            width: 760,
            padding: "46px 54px",
            borderRadius: 48,
            background: "rgba(255,255,255,0.88)",
            border: "2px solid #fff",
            boxShadow: "0 40px 80px rgba(16,36,58,0.18)",
            opacity: cardIn,
            transform: `translateY(${(1 - cardIn) * 50 + Math.sin(t * 1.4) * 9}px) rotate(${-1.2 + Math.sin(t * 0.8) * 0.5}deg)`,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 34 }}>
            <FileIcon kind={scene.file.kind ?? "doc"} color={tone.accent} />
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontFamily: MONO_FONT,
                  fontSize: 30,
                  color: tone.ink,
                  opacity: 0.75,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                  maxWidth: 460,
                }}
              >
                {scene.file.name}
              </div>
              <div
                style={{
                  fontFamily: DISPLAY_FONT,
                  fontSize: 88,
                  fontWeight: 700,
                  letterSpacing: "-0.03em",
                  color: tone.ink,
                  fontVariantNumeric: "tabular-nums",
                  lineHeight: 1.05,
                  whiteSpace: "nowrap",
                }}
              >
                {countTo(scene.file.size, p)}
              </div>
            </div>
          </div>
          {[
            {
              label: sizeLabel,
              value: countTo(scene.file.size, p),
              fill: p,
              hold: false,
            },
            { label: holdLabel, value: holdValue, fill: 0, hold: true },
          ].map((row, i) => (
            <div key={i} style={{ marginTop: i ? 26 : 44 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "baseline",
                  fontSize: 32,
                  fontWeight: 600,
                  color: tone.ink,
                  marginBottom: 12,
                }}
              >
                <span style={{ opacity: 0.7 }}>{row.label}</span>
                {row.hold ? (
                  <span
                    style={{
                      padding: "4px 18px",
                      borderRadius: 999,
                      background: holdPop > 0.05 ? tone.accent : "transparent",
                      color: holdPop > 0.05 ? "#fff" : tone.ink,
                      fontWeight: 700,
                      transform: `scale(${1 + 0.12 * Math.min(1, holdPop) * Math.max(0, 1 - (frame - holdAt) / 20)})`,
                      display: "inline-block",
                    }}
                  >
                    {row.value}
                  </span>
                ) : (
                  <span style={{ fontVariantNumeric: "tabular-nums" }}>
                    {row.value}
                  </span>
                )}
              </div>
              <div
                style={{
                  height: 22,
                  borderRadius: 11,
                  background: "rgba(16,36,58,0.08)",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    width: `${row.fill * 100}%`,
                    height: "100%",
                    borderRadius: 11,
                    background: `linear-gradient(90deg, ${tone.accent}, #7CC4F0)`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
