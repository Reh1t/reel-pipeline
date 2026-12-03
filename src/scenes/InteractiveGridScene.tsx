import { Audio } from "@remotion/media";
import React from "react";
import {
  Easing,
  interpolate,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { DotGridCanvas, PointerCursor } from "../components/MacOSChrome";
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
  const { width, height } = useVideoConfig();
  const durationInFrames = useSceneDurationInFrames();

  const stageScale = Math.min(width / 1920, height / 1080);

  // Entire grid + floating OS widgets settle cleanly from `-5.5°` playful tilt into crisp `0.0°` level
  const straightenEnd = Math.min(28, Math.round(durationInFrames * 0.28));
  const settleAngle = interpolate(frame, [0, straightenEnd], [-5.5, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  const triplets = scene.triplets;
  const slice = Math.max(12, Math.floor(durationInFrames / 3));
  const activeIdx = Math.min(2, Math.floor(frame / slice));
  const localFrame = frame - activeIdx * slice;
  const localProgress = localFrame / Math.max(1, slice - 1);

  const { prefix, noun } = splitPhrase(triplets[activeIdx] || "your buddy.");

  // Triplet-specific micro-interactions
  const appsFill = interpolate(localProgress, [0.15, 0.72], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.inOut(Easing.cubic),
  });
  const workflowCursor = interpolate(localProgress, [0.1, 0.85], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const buddyBoxOpen = interpolate(localProgress, [0.12, 0.65], [0.4, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.back(1.4)),
  });

  return (
    <DotGridCanvas showLines lineStep={216} gridAngleDeg={settleAngle}>
      {sfxEnabled
        ? [0, 1, 2].map((i) => (
            <Sequence key={i} from={i * slice + 2} durationInFrames={10} layout="none">
              <Audio src={staticFile("sfx/ui-tick.wav")} volume={0.3} />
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
            background: "linear-gradient(180deg, #60A5FA 0%, #3B82F6 100%)",
            boxShadow: "0 18px 36px rgba(59,130,246,0.24)",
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
                backgroundColor: i === 1 ? "rgba(255,255,255,0.28)" : "rgba(255,255,255,0.14)",
                border: "1px solid rgba(255,255,255,0.35)",
              }}
            />
          ))}
        </div>

        {/* 2. Top-center: Segmented cursor/layers/sliders toggle pill */}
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
          {["Select", "Layers", "Tune"].map((t, i) => (
            <div
              key={t}
              style={{
                padding: "9px 20px",
                borderRadius: 999,
                backgroundColor: i === 1 ? "#3B82F6" : "transparent",
                color: i === 1 ? "#FFFFFF" : "#64748B",
                fontSize: 15,
                fontWeight: 600,
              }}
            >
              {t}
            </div>
          ))}
        </div>

        {/* 3. Top-right: 60% blue range slider + collapsed accordion */}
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
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, fontWeight: 600, color: "#475569" }}>
            <span>Focus Context</span>
            <span style={{ color: "#2563EB" }}>60%</span>
          </div>
          <div style={{ position: "relative", height: 10, borderRadius: 999, backgroundColor: "#E2E8F0" }}>
            <div style={{ width: "60%", height: "100%", borderRadius: 999, backgroundColor: "#3B82F6" }} />
            <div
              style={{
                position: "absolute",
                left: "60%",
                top: "50%",
                width: 20,
                height: 20,
                borderRadius: "50%",
                backgroundColor: "#FFFFFF",
                border: "3px solid #3B82F6",
                transform: "translate(-50%, -50%)",
              }}
            />
          </div>
          <div style={{ height: 26, borderRadius: 8, backgroundColor: "#F8FAFC", border: "1px solid #E2E8F0" }} />
        </div>

        {/* 4. Lower-left: Minimal April calendar card */}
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
          <div style={{ fontSize: 14, fontWeight: 700, color: "#0F172A", marginBottom: 10 }}>
            April
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6 }}>
            {Array.from({ length: 15 }).map((_, i) => (
              <div
                key={i}
                style={{
                  height: 24,
                  borderRadius: 6,
                  backgroundColor: i === 8 ? "#3B82F6" : "#F1F5F9",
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
          {["#1D4ED8", "#60A5FA", "#E2E8F0"].map((clr) => (
            <div key={clr} style={{ width: 32, height: 32, borderRadius: "50%", backgroundColor: clr }} />
          ))}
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
            { offset: 12, w: 120, color: "#93C5FD" },
            { offset: 54, w: 155, color: "#3B82F6" },
            { offset: 28, w: 132, color: "#1D4ED8" },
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

        {/* CENTER INTERACTIVE WORD SHOWCASE */}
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
          <div style={{ display: "inline-flex", alignItems: "center", gap: 22, position: "relative" }}>
            {prefix ? <span>{prefix}</span> : null}

            {/* Triplet 1: Outline stroke filled L->R cleanly */}
            {activeIdx === 0 ? (
              <span style={{ position: "relative", display: "inline-block" }}>
                <span
                  style={{
                    color: "transparent",
                    WebkitTextStroke: "2.5px #38BDF8",
                  }}
                >
                  {noun}
                </span>
                <span
                  style={{
                    position: "absolute",
                    inset: 0,
                    color: "#0F172A",
                    clipPath: `inset(0 ${(1 - appsFill) * 100}% 0 0)`,
                  }}
                >
                  {noun}
                </span>
                <PointerCursor
                  variant="clicky-blue"
                  x={interpolate(appsFill, [0, 1], [-10, 220])}
                  y={64}
                  scale={0.95}
                />
              </span>
            ) : null}

            {/* Triplet 2: Sweeping highlight cursor across `workflow.` */}
            {activeIdx === 1 ? (
              <span style={{ position: "relative", display: "inline-block" }}>
                <span>{noun}</span>
                <PointerCursor
                  variant="clicky-blue"
                  x={interpolate(workflowCursor, [0, 1], [15, 360])}
                  y={52}
                  scale={1.0}
                />
              </span>
            ) : null}

            {/* Triplet 3: Bounding blue selection marquee with corner resize handles on `buddy.` */}
            {activeIdx === 2 ? (
              <span
                style={{
                  position: "relative",
                  display: "inline-block",
                  padding: "4px 18px 8px",
                  borderRadius: 14,
                  backgroundColor: `rgba(59, 130, 246, ${0.14 * buddyBoxOpen})`,
                  border: "2.5px solid #3B82F6",
                }}
              >
                <span>{noun}</span>
                {/* 4 crisp corner handles */}
                {[
                  { top: -6, left: -6 },
                  { top: -6, right: -6 },
                  { bottom: -6, left: -6 },
                  { bottom: -6, right: -6 },
                ].map((pos, idx) => (
                  <span
                    key={idx}
                    style={{
                      position: "absolute",
                      width: 11,
                      height: 11,
                      backgroundColor: "#FFFFFF",
                      border: "2.5px solid #3B82F6",
                      borderRadius: 2,
                      ...pos,
                    }}
                  />
                ))}
                <PointerCursor
                  variant="clicky-blue"
                  x={290}
                  y={84}
                  scale={1.0}
                />
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </DotGridCanvas>
  );
};
