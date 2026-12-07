import { evolvePath } from "@remotion/paths";
import React from "react";
import { Sfx } from "../audio/mix";
import {
  Easing,
  interpolate,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { BrandMark } from "../brand";
import { DotGridCanvas } from "../components/MacOSChrome";
import { DISPLAY_FONT, INTER_FONT, MONO_FONT, ROUNDED_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import {
  CONTENT_WIDTH,
  hexToRgba,
  type ResolvedPalette,
  STAGE_HEIGHT,
} from "../theme";
import type { LogoDrawSceneData } from "../types";

// Clean architectural geometric "R" path inside 200x200 viewBox
const DEFAULT_MONOGRAM_PATH =
  "M 52 166 L 52 34 L 116 34 C 142 34 156 50 156 72 C 156 92 142 106 118 108 L 52 108 M 106 108 L 154 166";

// NollaFrame Brand Kit (`brand-kit/brand-tokens.json`) synchronized Kinetic Frame Gate paths (`120x120`)
const NOLLAFRAME_TOP_GATE = "M 20 74 L 29.5 36 C 32.2 25.2 41.5 20 53 20 L 85 20";
const NOLLAFRAME_BOTTOM_GATE = "M 100 46 L 90.5 84 C 87.8 94.8 78.5 100 67 100 L 35 100";

function mixHex(a: string, b: string, t: number): string {
  const c = Math.max(0, Math.min(1, t));
  const pa = [parseInt(a.slice(1, 3), 16), parseInt(a.slice(3, 5), 16), parseInt(a.slice(5, 7), 16)];
  const pb = [parseInt(b.slice(1, 3), 16), parseInt(b.slice(3, 5), 16), parseInt(b.slice(5, 7), 16)];
  const hex = pa
    .map((v, i) => Math.round(v + (pb[i] - v) * c).toString(16).padStart(2, "0"))
    .join("");
  return `#${hex}`;
}

const NollaFrameOutro: React.FC<{
  readonly scene: LogoDrawSceneData;
  readonly sfxEnabled: boolean;
}> = ({ scene, sfxEnabled }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const durationInFrames = useSceneDurationInFrames();

  const hasLeadLockup = Boolean(scene.leadTitle?.trim());
  const leadEndFrame = hasLeadLockup
    ? Math.max(18, Math.round(durationInFrames * (scene.leadRatio ?? 0.34)))
    : 0;

  // Smooth studio-to-obsidian radial curtain reveal
  const wipeStart = Math.max(0, leadEndFrame - 6);
  const obsidianReveal = hasLeadLockup
    ? interpolate(frame, [wipeStart, leadEndFrame + 10], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: Easing.bezier(0.22, 1, 0.36, 1),
      })
    : 1;

  // Unhurried, purposeful ~2.2s brand animation followed by confident studio hold
  const brandFrame = Math.max(0, frame - leadEndFrame);
  const brandTotal = Math.max(48, durationInFrames - leadEndFrame);
  const strokeEnd = Math.min(54, Math.max(36, Math.round(brandTotal * 0.44)));

  const gateDraw = interpolate(brandFrame, [0, strokeEnd], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });

  // Color shifts cleanly from Flagship Cobalt (#2563EB) into crisp Studio White (#FFFFFF) as gate completes
  const colorShift = interpolate(brandFrame, [strokeEnd - 10, strokeEnd + 14], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const activeStrokeColor = mixHex(scene.accent ?? "#2563EB", "#FFFFFF", colorShift);

  // Horizontal lockup expansion: gate glides smoothly left while `NollaFrame` slides cleanly into place
  const splitSpring = spring({
    frame: Math.max(0, brandFrame - Math.round(strokeEnd * 0.65)),
    fps,
    config: { damping: 16, stiffness: 120, mass: 0.9 },
  });
  const lockupReveal = interpolate(splitSpring, [0, 1], [0, 1]);

  const markSpring = spring({
    frame: Math.max(0, brandFrame - 1),
    fps,
    config: { damping: 15, stiffness: 130 },
  });
  const markScale = interpolate(markSpring, [0, 1], [0.84, 1]);

  const topEvolved = evolvePath(gateDraw, NOLLAFRAME_TOP_GATE);
  const bottomEvolved = evolvePath(gateDraw, NOLLAFRAME_BOTTOM_GATE);

  // Product mark (scene.markPaths): outlines draw in, then the fill arrives with the colour shift.
  const markPaths = scene.markPaths?.length ? scene.markPaths : null;
  const markViewBox = scene.markViewBox ?? "0 0 120 120";
  const markVbW = Number(markViewBox.split(/\s+/)[2]) || 120;
  const markEvolved = markPaths ? markPaths.map((d) => evolvePath(gateDraw, d)) : [];
  const accent = scene.accent ?? "#2563EB";
  const endBg = scene.endBg ?? "#0F172A";

  const stageScale = Math.min(width / 1920, height / 1080);
  const isCompact = width < height;
  const caretOpacity = Math.floor(frame / 14) % 2 === 0 ? 1 : 0.25;
  const creditText =
    scene.eyebrow ||
    (scene.leadTitle
      ? `${scene.leadTitle}  ·  ${scene.creditPrefix || "ANIMATED BY"}`
      : "ANIMATED BY NOLLAFRAME");

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
      }}
    >
      {sfxEnabled ? (
        <>
          {hasLeadLockup ? (
            <Sequence from={2} durationInFrames={22} layout="none">
              <Sfx src={"sfx/sky-chime.wav"} volume={0.68} />
            </Sequence>
          ) : null}
          <Sequence
            from={Math.max(0, leadEndFrame + Math.round(strokeEnd * 0.65))}
            durationInFrames={36}
            layout="none"
          >
            <Sfx src={"sfx/nollaframe-lockup.wav"} volume={0.82} />
          </Sequence>
        </>
      ) : null}

      {/* Phase A: Combined `Meet heyclicky|` + Clear `Made by NollaFrame` Subheading */}
      {hasLeadLockup && frame < leadEndFrame + 12 ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            transform: `scale(${interpolate(obsidianReveal, [0, 1], [1, 0.94])}) translateY(${interpolate(obsidianReveal, [0, 1], [0, -28])}px)`,
          }}
        >
          <DotGridCanvas>
            <div
              style={{
                width: "100%",
                height: "100%",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 22,
                fontFamily: DISPLAY_FONT,
              }}
            >
              <BrandMark size={112} color="#0F172A" strokeWidth={9.2} />
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  fontSize: Math.round(Math.min(width, height) * 0.092),
                  fontWeight: 500,
                  letterSpacing: "-0.048em",
                  color: "#0F172A",
                }}
              >
                <span>{scene.leadTitle}</span>
                <span
                  style={{
                    display: "inline-block",
                    width: 7,
                    height: "0.9em",
                    marginLeft: 13,
                    borderRadius: 4,
                    backgroundColor: "#0F172A",
                    opacity: caretOpacity,
                  }}
                />
              </div>

              {/* Bold, crystal-clear co-credit subheading right under the big Meet heyclicky heading */}
              <div
                style={{
                  marginTop: 10,
                  opacity: interpolate(frame, [4, 14], [0, 1], {
                    extrapolateLeft: "clamp",
                    extrapolateRight: "clamp",
                  }),
                  transform: `translateY(${interpolate(frame, [4, 14], [12, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}px)`,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 12,
                  padding: "10px 22px",
                  borderRadius: 999,
                  backgroundColor: "rgba(255,255,255,0.92)",
                  border: `1.5px solid ${hexToRgba(accent, 0.22)}`,
                  boxShadow: `0 12px 30px ${hexToRgba(accent, 0.1)}`,
                  fontFamily: INTER_FONT,
                  fontSize: Math.round(Math.min(width, height) * 0.026),
                  fontWeight: 600,
                  letterSpacing: "-0.02em",
                  color: "#1E293B",
                }}
              >
                {markPaths ? (
                  <svg width="26" height="24" viewBox={markViewBox} fill="none">
                    {markPaths.map((d) => (
                      <path key={d} d={d} fill={accent} />
                    ))}
                  </svg>
                ) : (
                  <svg width="24" height="24" viewBox="0 0 120 120" fill="none">
                    <path d={NOLLAFRAME_TOP_GATE} stroke="#2563EB" strokeWidth={15} strokeLinecap="round" strokeLinejoin="round" />
                    <path d={NOLLAFRAME_BOTTOM_GATE} stroke="#2563EB" strokeWidth={15} strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
                <span>{scene.leadSubheading || `Made by ${scene.title || "NollaFrame"}`}</span>
              </div>
            </div>
          </DotGridCanvas>
        </div>
      ) : null}

      {/* Phase B: Unified Co-Branded Obsidian End Card (`Meet heyclicky · Animated by NollaFrame`) */}
      {obsidianReveal > 0 ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: endBg,
            clipPath: hasLeadLockup
              ? `inset(${(1 - obsidianReveal) * 50}% 0 ${(1 - obsidianReveal) * 50}% 0)`
              : undefined,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 28,
          }}
        >
          {/* Ambient cobalt vignette glow matching Panel 06 */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                `radial-gradient(circle at 50% 48%, ${hexToRgba(accent, 0.28)} 0%, ${hexToRgba(endBg, 0)} 64%)`,
              pointerEvents: "none",
            }}
          />

          {/* Co-branded top glass pill tying the product straight into NollaFrame */}
          <div
            style={{
              opacity: interpolate(brandFrame, [8, 26], [0, 1], {
                extrapolateLeft: "clamp",
                extrapolateRight: "clamp",
              }),
              transform: `translateY(${interpolate(brandFrame, [8, 26], [14, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}px)`,
              display: "inline-flex",
              alignItems: "center",
              gap: 12,
              padding: "9px 20px",
              borderRadius: 999,
              backgroundColor: hexToRgba(accent, 0.16),
              border: `1px solid ${scene.accent ? hexToRgba(accent, 0.34) : "rgba(96,165,250,0.34)"}`,
              fontFamily: MONO_FONT,
              fontSize: isCompact ? 15 : 17,
              fontWeight: 600,
              letterSpacing: "0.18em",
              color: "#CBD5E1",
              textTransform: "uppercase",
            }}
          >
            {hasLeadLockup ? <BrandMark size={26} color={scene.accent ? "#FFFFFF" : "#60A5FA"} strokeWidth={8} /> : null}
            <span>{creditText}</span>
          </div>

          {/* Horizontal Animated Brand Lockup */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transform: `scale(${markScale * Math.max(0.75, stageScale)})`,
              gap: Math.round(28 * lockupReveal),
            }}
          >
            {/* Synchronized Two-Stroke Kinetic Frame Gate (`120x120` viewBox, strokeWidth 12) */}
            {markPaths ? (
              <svg width="124" height="124" viewBox={markViewBox} fill="none" overflow="visible">
                <defs>
                  <filter id="brand-mark-bloom" x="-30%" y="-30%" width="160%" height="160%">
                    <feDropShadow dx="0" dy="0" stdDeviation={markVbW * 0.05} floodColor={accent} floodOpacity="0.55" />
                  </filter>
                </defs>
                <g filter="url(#brand-mark-bloom)">
                  {markPaths.map((d, k) => (
                    <path
                      key={d}
                      d={d}
                      fill="#FFFFFF"
                      fillOpacity={colorShift}
                      stroke={activeStrokeColor}
                      strokeWidth={markVbW * 0.035}
                      strokeLinejoin="round"
                      strokeDasharray={markEvolved[k].strokeDasharray}
                      strokeDashoffset={markEvolved[k].strokeDashoffset}
                    />
                  ))}
                </g>
              </svg>
            ) : (
              <svg width="124" height="124" viewBox="0 0 120 120" fill="none">
                <defs>
                  <filter id="nolla-cobalt-bloom" x="-30%" y="-30%" width="160%" height="160%">
                    <feDropShadow dx="0" dy="0" stdDeviation="7" floodColor="#2563EB" floodOpacity="0.55" />
                  </filter>
                </defs>
                <g filter="url(#nolla-cobalt-bloom)">
                  <path
                    d={NOLLAFRAME_TOP_GATE}
                    stroke={activeStrokeColor}
                    strokeWidth={12}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={topEvolved.strokeDasharray}
                    strokeDashoffset={topEvolved.strokeDashoffset}
                  />
                  <path
                    d={NOLLAFRAME_BOTTOM_GATE}
                    stroke={activeStrokeColor}
                    strokeWidth={12}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeDasharray={bottomEvolved.strokeDasharray}
                    strokeDashoffset={bottomEvolved.strokeDashoffset}
                  />
                </g>
              </svg>
            )}

            {/* Wordmark sliding cleanly out beside mark */}
            <div
              style={{
                maxWidth: Math.round(540 * lockupReveal),
                overflow: "hidden",
                whiteSpace: "nowrap",
                opacity: lockupReveal,
                transform: `translateX(${(1 - lockupReveal) * -22}px)`,
                fontFamily: scene.wordmarkFont === "display" ? DISPLAY_FONT : ROUNDED_FONT,
                fontSize: isCompact ? 64 : 80,
                fontWeight: 700,
                letterSpacing: "-0.025em",
                color: "#FFFFFF",
                lineHeight: 1.0,
              }}
            >
              {scene.title || "NollaFrame"}
            </div>
          </div>

          {scene.subtitle ? (
            <div
              style={{
                opacity: interpolate(lockupReveal, [0.45, 1], [0, 0.88], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                }),
                fontFamily: INTER_FONT,
                fontSize: isCompact ? 20 : 23,
                fontWeight: 400,
                letterSpacing: "-0.015em",
                color: "#94A3B8",
                textAlign: "center",
              }}
            >
              {scene.subtitle}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export const LogoDrawScene: React.FC<{
  readonly scene: LogoDrawSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, palette, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  if (scene.variant === "nollaframe") {
    return <NollaFrameOutro scene={scene} sfxEnabled={sfxEnabled} />;
  }

  const drawEnd = Math.max(20, Math.round(durationInFrames * 0.56));
  const drawProgress = interpolate(frame, [2, drawEnd], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });

  const fillOpacity = interpolate(frame, [drawEnd - 4, drawEnd + 10], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const titleSpring = spring({
    frame: Math.max(0, frame - drawEnd + 4),
    fps,
    config: { damping: 14, stiffness: 180 },
  });

  const svgPath = scene.svgPath?.trim() || DEFAULT_MONOGRAM_PATH;
  const evolved = evolvePath(drawProgress, svgPath);

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: INTER_FONT,
        overflow: "hidden",
      }}
    >
      {sfxEnabled ? (
        <Sequence from={drawEnd} durationInFrames={14} layout="none">
          <Sfx src={"sfx/chime.wav"} volume={0.18} />
        </Sequence>
      ) : null}

      <div
        style={{
          width: "92%",
          height: Math.round(STAGE_HEIGHT * 0.72),
          borderRadius: 30,
          backgroundColor: palette.isLight ? palette.card : "#FFFFFF",
          border: `1.5px solid ${hexToRgba(palette.accent, 0.3)}`,
          boxShadow: "0 26px 70px rgba(0,0,0,0.36)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 22,
          padding: "40px 36px",
          boxSizing: "border-box",
          overflow: "hidden",
        }}
      >
        {/* Vector trace -> gradient fill */}
        <div
          style={{
            position: "relative",
            width: 220,
            height: 220,
            borderRadius: 48,
            background: `linear-gradient(135deg, rgba(248,250,252,1) 0%, ${hexToRgba(palette.accent, 0.14)} 100%)`,
            border: `2px solid ${hexToRgba(palette.accent, 0.25)}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <svg width={180} height={180} viewBox="0 0 200 200">
            <defs>
              <linearGradient id="logoGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor={palette.accent} />
                <stop offset="100%" stopColor="#6366F1" />
              </linearGradient>
            </defs>

            {scene.monogram && !scene.svgPath ? (
              <>
                <rect
                  x={24}
                  y={24}
                  width={152}
                  height={152}
                  rx={36}
                  fill="url(#logoGrad)"
                  opacity={fillOpacity}
                />
                {fillOpacity > 0.1 ? (
                  <text
                    x="100"
                    y="124"
                    textAnchor="middle"
                    fill="#FFFFFF"
                    fontFamily={INTER_FONT}
                    fontWeight="900"
                    fontSize="88"
                    opacity={fillOpacity}
                  >
                    {scene.monogram.slice(0, 2).toUpperCase()}
                  </text>
                ) : null}
              </>
            ) : null}

            {(!scene.monogram || scene.svgPath) && (
              <path
                d={svgPath}
                fill="none"
                stroke="url(#logoGrad)"
                strokeWidth={18}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={evolved.strokeDasharray}
                strokeDashoffset={evolved.strokeDashoffset}
              />
            )}

            {scene.monogram && !scene.svgPath && fillOpacity < 0.95 ? (
              <path
                d={svgPath}
                fill="none"
                stroke="url(#logoGrad)"
                strokeWidth={14}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity={1 - fillOpacity * 0.9}
                strokeDasharray={evolved.strokeDasharray}
                strokeDashoffset={evolved.strokeDashoffset}
              />
            ) : null}
          </svg>
        </div>

        <div
          style={{
            opacity: fillOpacity,
            scale: `${0.92 + titleSpring * 0.08}`,
            fontSize: 52,
            fontWeight: 900,
            letterSpacing: "-0.025em",
            color: "#0F172A",
            textAlign: "center",
            maxWidth: CONTENT_WIDTH - 100,
          }}
        >
          {scene.title}
        </div>

        {scene.subtitle ? (
          <div
            style={{
              opacity: fillOpacity,
              fontFamily: MONO_FONT,
              fontSize: 22,
              fontWeight: 600,
              color: palette.accent,
              textAlign: "center",
            }}
          >
            {scene.subtitle}
          </div>
        ) : null}
      </div>
    </div>
  );
};
