import { Audio } from "@remotion/media";
import { evolvePath } from "@remotion/paths";
import React from "react";
import {
  Easing,
  interpolate,
  Sequence,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { ClickySmileMark } from "../components/CloudMascot";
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
    ? Math.max(18, Math.round(durationInFrames * (scene.leadRatio ?? 0.42)))
    : 0;

  // Obsidian gate wipe revealing NollaFrame end card cleanly
  const wipeStart = Math.max(0, leadEndFrame - 6);
  const obsidianReveal = hasLeadLockup
    ? interpolate(frame, [wipeStart, leadEndFrame + 6], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
        easing: Easing.inOut(Easing.cubic),
      })
    : 1;

  // Brand logo Phase B local timing
  const brandFrame = Math.max(0, frame - leadEndFrame);
  const brandTotal = Math.max(24, durationInFrames - leadEndFrame);
  const strokeEnd = Math.min(24, Math.round(brandTotal * 0.42));

  const gateDraw = interpolate(brandFrame, [0, strokeEnd], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.bezier(0.22, 1, 0.36, 1),
  });

  // Color shifts cleanly from Flagship Cobalt (#2563EB) into crisp Studio White (#FFFFFF) on settle
  const colorShift = interpolate(brandFrame, [strokeEnd - 4, strokeEnd + 10], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const activeStrokeColor = mixHex("#2563EB", "#FFFFFF", colorShift);

  // Horizontal lockup expansion: centered gate slides smoothly left while `NollaFrame` glides in beside it
  const splitSpring = spring({
    frame: Math.max(0, brandFrame - strokeEnd + 6),
    fps,
    config: { damping: 15, stiffness: 190 },
  });
  const lockupReveal = interpolate(splitSpring, [0, 1], [0, 1]);

  const markSpring = spring({
    frame: Math.max(0, brandFrame - 1),
    fps,
    config: { damping: 14, stiffness: 170 },
  });
  const markScale = interpolate(markSpring, [0, 1], [0.84, 1]);

  const topEvolved = evolvePath(gateDraw, NOLLAFRAME_TOP_GATE);
  const bottomEvolved = evolvePath(gateDraw, NOLLAFRAME_BOTTOM_GATE);

  const stageScale = Math.min(width / 1920, height / 1080);
  const isCompact = width < height;
  const caretOpacity = Math.floor(frame / 14) % 2 === 0 ? 1 : 0.25;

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
            <Sequence from={3} durationInFrames={16} layout="none">
              <Audio src={staticFile("sfx/sky-chime.wav")} volume={0.22} />
            </Sequence>
          ) : null}
          <Sequence from={Math.max(0, leadEndFrame + strokeEnd - 4)} durationInFrames={24} layout="none">
            <Audio src={staticFile("sfx/nollaframe-lockup.wav")} volume={0.34} />
          </Sequence>
        </>
      ) : null}

      {/* Phase A: Clean studio dot canvas with Jet-Black `ClickySmileMark` + `Meet heyclicky|` */}
      {hasLeadLockup && frame < leadEndFrame + 8 ? (
        <div style={{ position: "absolute", inset: 0 }}>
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
              <ClickySmileMark size={112} color="#0F172A" strokeWidth={9.2} />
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
            </div>
          </DotGridCanvas>
        </div>
      ) : null}

      {/* Phase B: Obsidian `#0F172A` End Card with NollaFrame Kinetic Frame Gate & Horizontal Lockup */}
      {obsidianReveal > 0 ? (
        <div
          style={{
            position: "absolute",
            inset: 0,
            backgroundColor: "#0F172A",
            clipPath: hasLeadLockup
              ? `inset(${(1 - obsidianReveal) * 50}% 0 ${(1 - obsidianReveal) * 50}% 0)`
              : undefined,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 26,
          }}
        >
          {/* Ambient cobalt vignette glow matching Panel 06 */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              background:
                "radial-gradient(circle at 50% 48%, rgba(37,99,235,0.22) 0%, rgba(15,23,42,0) 62%)",
              pointerEvents: "none",
            }}
          />

          {scene.eyebrow ? (
            <div
              style={{
                opacity: interpolate(brandFrame, [6, 18], [0, 0.8], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                }),
                fontFamily: MONO_FONT,
                fontSize: isCompact ? 16 : 18,
                fontWeight: 600,
                letterSpacing: "0.24em",
                color: "#94A3B8",
                textTransform: "uppercase",
              }}
            >
              {scene.eyebrow}
            </div>
          ) : null}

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
            <svg width="118" height="118" viewBox="0 0 120 120" fill="none">
              <defs>
                <filter id="nolla-cobalt-bloom" x="-30%" y="-30%" width="160%" height="160%">
                  <feDropShadow dx="0" dy="0" stdDeviation="6" floodColor="#2563EB" floodOpacity="0.45" />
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

            {/* Wordmark sliding cleanly out beside mark */}
            <div
              style={{
                maxWidth: Math.round(520 * lockupReveal),
                overflow: "hidden",
                whiteSpace: "nowrap",
                opacity: lockupReveal,
                transform: `translateX(${(1 - lockupReveal) * -18}px)`,
                fontFamily: ROUNDED_FONT,
                fontSize: isCompact ? 62 : 76,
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
                opacity: interpolate(lockupReveal, [0.45, 1], [0, 0.85], {
                  extrapolateLeft: "clamp",
                  extrapolateRight: "clamp",
                }),
                fontFamily: INTER_FONT,
                fontSize: isCompact ? 20 : 22,
                fontWeight: 400,
                letterSpacing: "-0.015em",
                color: "#CBD5E1",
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
          <Audio src={staticFile("sfx/chime.wav")} volume={0.18} />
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
