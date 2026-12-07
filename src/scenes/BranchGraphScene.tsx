import { getLength } from "@remotion/paths";
import React from "react";
import { Easing, interpolate, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { Sfx } from "../audio/mix";
import { DotGridCanvas } from "../components/MacOSChrome";
import { INTER_FONT, MONO_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import type { ResolvedPalette } from "../theme";
import type { BranchGraphSceneData } from "../types";

/**
 * A version graph that draws itself: the trunk, then one branch per agent forking off (no copy),
 * some landing back on the trunk, a caption pill, and an optional rewind arrow to an earlier point.
 * Proves branching / versioning / revert claims.
 */

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const BRANCH_COLORS = ["#8B5CF6", "#F59E0B", "#10B981", "#EC4899"];
const LANES = [-170, 170, -320];

function draw(path: string, progress: number) {
  const len = getLength(path);
  return { strokeDasharray: `${len} ${len}`, strokeDashoffset: len * (1 - progress) };
}

export const BranchGraphScene: React.FC<{
  readonly scene: BranchGraphSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const D = useSceneDurationInFrames();
  const stage = Math.min(width / 1920, height / 1080);
  const f = (x: number) => Math.round(D * x);
  const baseZoom = Math.min(1.4, Math.max(1, scene.zoom ?? 1));
  // With a zoom set (metaphor videos), the camera keeps pushing in slowly so the finished graph never sits still.
  const zoom = scene.zoom !== undefined ? baseZoom * interpolate(frame, [0, D], [1, 1.05], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : baseZoom;
  const accent = "var(--ui-500, #3B82F6)";
  const alive = scene.zoom !== undefined;

  const branches = scene.branches.slice(0, 3); // a 4th lane would collide with the caption
  const y0 = 560;
  const x0 = 240;
  const x1 = 1680;
  const forkX = 560;
  const landX = 1300;
  const trunk = `M ${x0} ${y0} L ${x1} ${y0}`;
  const trunkP = interpolate(frame, [f(0.02), f(0.3)], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
  const trunkCommits = [x0 + 40, forkX - 120, forkX, 860, 1100, landX, 1520];

  const tBranch = (i: number) => f(0.2) + i * f(0.06);
  const tLand = f(0.6);
  const tCaption = f(0.62);
  const tRewind = f(0.74);

  const rewind = scene.rewindLabel ? interpolate(frame, [tRewind, tRewind + f(0.12)], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) }) : 0;
  const captionIn = interpolate(frame, [tCaption, tCaption + 10], [0, 1], { ...clamp, easing: Easing.out(Easing.back(1.4)) });
  const rewindTargetX = trunkCommits[1];
  // Rewind arc runs under the lowest lane (y0 + 170 and its label) to the earlier commit.
  const rewindPath = `M ${x1 - 40} ${y0 + 40} C ${x1 - 160} ${y0 + 380}, ${rewindTargetX - 40} ${y0 + 380}, ${rewindTargetX} ${y0 + 34}`;

  return (
    <DotGridCanvas>
      {sfxEnabled ? (
        <>
          <Sequence from={1} durationInFrames={16} layout="none">
            <Sfx src="sfx/whoosh.wav" volume={0.3} />
          </Sequence>
          {branches.map((b, i) => (
            <Sequence key={b.name} from={tBranch(i)} durationInFrames={12} layout="none">
              <Sfx src="sfx/ui-tick.wav" volume={0.6} />
            </Sequence>
          ))}
          <Sequence from={tCaption} durationInFrames={14} layout="none">
            <Sfx src="sfx/pop.wav" volume={0.55} />
          </Sequence>
          {scene.rewindLabel ? (
            <Sequence from={tRewind} durationInFrames={20} layout="none">
              <Sfx src="sfx/macro-pull.wav" volume={0.05} />
            </Sequence>
          ) : null}
        </>
      ) : null}

      <div
        style={{
          position: "absolute",
          left: (width - 1920 * stage) / 2,
          top: (height - 1080 * stage) / 2,
          width: 1920,
          height: 1080,
          transform: `scale(${stage})${zoom !== 1 ? ` translate(960px, 600px) scale(${zoom}) translate(-960px, -600px)` : ""}`,
          transformOrigin: "0 0",
          fontFamily: INTER_FONT,
        }}
      >
        {scene.title ? (
          <div
            style={{
              position: "absolute",
              top: 120,
              width: "100%",
              textAlign: "center",
              fontSize: 54,
              fontWeight: 700,
              letterSpacing: "-0.03em",
              color: "#0F172A",
              opacity: interpolate(frame, [0, 10], [0, 1], clamp),
            }}
          >
            {scene.title}
          </div>
        ) : null}

        <svg width={1920} height={1080} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
          <path d={trunk} stroke={accent} strokeWidth={10} strokeLinecap="round" fill="none" style={draw(trunk, trunkP)} />
          {trunkCommits.map((x, i) => {
            const on = (x - x0) / (x1 - x0) <= trunkP;
            return <circle key={x} cx={x} cy={y0} r={on ? 15 : 0} fill="#FFFFFF" stroke={accent} strokeWidth={7} opacity={i === 0 || on ? 1 : 0} />;
          })}

          {alive && trunkP >= 1
            ? [0, 0.5].map((off) => {
                // Data pulses running along the live trunk once it is drawn.
                const span = x1 - x0;
                const x = x0 + ((((frame - f(0.3)) * 16) / span + off) % 1) * span;
                return <circle key={off} cx={x} cy={y0} r={11} fill={accent} opacity={0.9} style={{ filter: "drop-shadow(0 0 10px rgba(59,130,246,0.85))" }} />;
              })
            : null}

          {branches.map((b, i) => {
            const lane = y0 + LANES[i];
            const color = b.color || BRANCH_COLORS[i % BRANCH_COLORS.length];
            const endX = b.land ? landX : x1 - 120;
            const out = `M ${forkX} ${y0} C ${forkX + 90} ${y0}, ${forkX + 70} ${lane}, ${forkX + 190} ${lane} L ${b.land ? landX - 190 : endX} ${lane}`;
            const back = `M ${landX - 190} ${lane} C ${landX - 70} ${lane}, ${landX - 90} ${y0}, ${landX} ${y0}`;
            const p = interpolate(frame, [tBranch(i), tBranch(i) + f(0.2)], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) });
            const pl = b.land ? interpolate(frame, [tLand + i * 3, tLand + i * 3 + f(0.1)], [0, 1], { ...clamp, easing: Easing.inOut(Easing.cubic) }) : 0;
            const c1 = forkX + 330;
            const c2 = (b.land ? landX - 190 : endX) - 60;
            const labelIn = interpolate(frame, [tBranch(i) + 6, tBranch(i) + 14], [0, 1], clamp);
            return (
              <g key={b.name}>
                <path d={out} stroke={color} strokeWidth={8} strokeLinecap="round" fill="none" style={draw(out, p)} />
                {b.land ? <path d={back} stroke={color} strokeWidth={8} strokeLinecap="round" fill="none" style={draw(back, pl)} /> : null}
                {[c1, c2].map((x, k) => (
                  <circle key={x} cx={x} cy={lane} r={p > 0.5 + k * 0.4 ? 13 : 0} fill="#FFFFFF" stroke={color} strokeWidth={6} />
                ))}
                <foreignObject x={forkX + 210} y={lane + (LANES[i] < 0 ? -66 : 18)} width={640} height={54} opacity={labelIn}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 27 }}>
                    <span style={{ fontFamily: MONO_FONT, fontWeight: 700, color, background: "#FFFFFF", border: `2px solid ${color}`, borderRadius: 999, padding: "3px 14px" }}>
                      {b.name}
                    </span>
                    {b.label ? <span style={{ color: "#475569" }}>{b.label}</span> : null}
                    {b.land && pl > 0.9 ? <span style={{ color: "#16A34A", fontWeight: 700 }}>✓ landed</span> : null}
                  </div>
                </foreignObject>
              </g>
            );
          })}

          <foreignObject x={x0 - 20} y={y0 + 30} width={260} height={44}>
            <span style={{ fontFamily: MONO_FONT, fontSize: 26, fontWeight: 700, color: "#334155" }}>{scene.trunk || "main"}</span>
          </foreignObject>

          {scene.rewindLabel ? (
            <g opacity={rewind > 0 ? 1 : 0}>
              {/* The arrow travels right → left, so reveal it through a clip growing leftwards. */}
              <clipPath id="rewind-clip">
                <rect x={x1 + 20 - rewind * (x1 + 40 - rewindTargetX)} y={0} width={x1} height={1080} />
              </clipPath>
              <path d={rewindPath} stroke="#0F172A" strokeWidth={5} strokeDasharray="14 12" strokeDashoffset={alive ? -frame * 1.6 : 0} fill="none" opacity={0.85} clipPath="url(#rewind-clip)" />
              <circle cx={rewindTargetX} cy={y0} r={26 * rewind * (alive ? 1 + 0.12 * Math.sin(frame / 5) : 1)} fill="none" stroke="#0F172A" strokeWidth={4} opacity={rewind} />
            </g>
          ) : null}
        </svg>

        {scene.rewindLabel ? (
          <div
            style={{
              position: "absolute",
              left: (rewindTargetX + x1) / 2 - 260,
              top: y0 + 314,
              width: 520,
              textAlign: "center",
              fontSize: 28,
              fontWeight: 600,
              color: "#0F172A",
              opacity: interpolate(rewind, [0.6, 1], [0, 1], clamp),
            }}
          >
            ↺ {scene.rewindLabel}
          </div>
        ) : null}

        {scene.caption ? (
          <div
            style={{
              position: "absolute",
              left: 960 - 260,
              top: scene.rewindLabel ? 950 : 860,
              width: 520,
              display: "flex",
              justifyContent: "center",
              opacity: captionIn,
              transform: `scale(${0.8 + 0.2 * captionIn})`,
            }}
          >
            <span
              style={{
                fontSize: 30,
                fontWeight: 700,
                color: "#FFFFFF",
                background: accent,
                borderRadius: 999,
                padding: "12px 30px",
                boxShadow: "0 18px 40px rgba(15,23,42,0.18)",
              }}
            >
              {scene.caption}
            </span>
          </div>
        ) : null}
      </div>
    </DotGridCanvas>
  );
};
