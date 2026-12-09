import React from "react";
import { interpolate, spring } from "remotion";
import { type BrandMascot, useBrand } from "../../brand";
import { INTER_FONT, MONO_FONT } from "../../fonts";

export type MascotPaletteId =
  | "sky"
  | "peaches"
  | "meadow"
  | "sunbeam"
  | "twilight"
  | "apricot"
  | "petal"
  | "bluebell"
  | "sherbet"
  | "moonbeam";

export const MASCOT_PALETTES: Record<
  MascotPaletteId,
  { top: string; bottom: string; rim: string; cheek: string }
> = {
  sky: { top: "#8AE0FF", bottom: "#389BFF", rim: "#D9F5FF", cheek: "#A7E9FF" },
  peaches: {
    top: "#FFD1DC",
    bottom: "#FF8FAB",
    rim: "#FFE8EE",
    cheek: "#FFC2D4",
  },
  meadow: {
    top: "#A7F3D0",
    bottom: "#34D399",
    rim: "#ECFDF5",
    cheek: "#6EE7B7",
  },
  sunbeam: {
    top: "#FEF08A",
    bottom: "#FACC15",
    rim: "#FEFCE8",
    cheek: "#FDE047",
  },
  twilight: {
    top: "#C4B5FD",
    bottom: "#8B5CF6",
    rim: "#EDE9FE",
    cheek: "#DDD6FE",
  },
  apricot: {
    top: "#FED7AA",
    bottom: "#FB923C",
    rim: "#FFF7ED",
    cheek: "#FDBA74",
  },
  petal: {
    top: "#FBCFE8",
    bottom: "#F472B6",
    rim: "#FDF2F8",
    cheek: "#F9A8D4",
  },
  bluebell: {
    top: "#BFDBFE",
    bottom: "#60A5FA",
    rim: "#EFF6FF",
    cheek: "#93C5FD",
  },
  sherbet: {
    top: "#FCE7F3",
    bottom: "#FB7185",
    rim: "#FFF1F2",
    cheek: "#FDA4AF",
  },
  moonbeam: {
    top: "#CBD5E1",
    bottom: "#64748B",
    rim: "#F8FAFC",
    cheek: "#94A3B8",
  },
};

/** The default mascot: a faceless glass orb (palette gradient, rim, highlight). */
export const GLASS_ORB_MASCOT: BrandMascot = {
  viewBox: "0 0 220 160",
  aspect: 0.72,
  body: "M 48 84 A 62 62 0 1 1 172 84 A 62 62 0 1 1 48 84 Z",
  highlight: [92, 50, 30, 11],
};

/**
 * The brand's mascot (script.brand.mascot, see src/brand.tsx), or the glass orb. Eyes blink on a
 * 78-frame cycle; paws appear only when the scene asks and the mascot has them.
 */
export const MascotBody: React.FC<{
  readonly width?: number;
  readonly variant?: MascotPaletteId;
  readonly frame?: number;
  readonly showPaws?: boolean;
  readonly pawOffsetY?: number;
}> = ({
  width = 210,
  variant = "sky",
  frame = 0,
  showPaws = true,
  pawOffsetY = 0,
}) => {
  const m = useBrand().mascot ?? GLASS_ORB_MASCOT;
  const viewBox = m.viewBox ?? "0 0 220 160";
  const [, , vbW, vbH] = viewBox
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  const height = Math.round(width * (m.aspect ?? 0.72));
  const colors = MASCOT_PALETTES[variant] ?? MASCOT_PALETTES.sky;
  const blinkCycle = frame % 78;
  const isBlinking = blinkCycle >= 68 && blinkCycle <= 73;
  const eyeScaleY = isBlinking ? 0.18 : 1;
  const [px, py] = m.eyePivot ?? [(vbW || 220) / 2, (vbH || 160) / 2];
  const gradId = `mascot-grad-${variant}-${width}`;

  return (
    <div
      style={{
        position: "relative",
        width,
        height,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <svg
        width={width}
        height={height}
        viewBox={viewBox}
        fill="none"
        style={{ overflow: "visible" }}
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={colors.top} />
            <stop offset="55%" stopColor={colors.top} stopOpacity={0.94} />
            <stop offset="100%" stopColor={colors.bottom} />
          </linearGradient>
          <filter
            id={`${gradId}-glow`}
            x="-15%"
            y="-15%"
            width="130%"
            height="135%"
          >
            <feDropShadow
              dx="0"
              dy="8"
              stdDeviation="8"
              floodColor={colors.bottom}
              floodOpacity="0.28"
            />
          </filter>
        </defs>

        {/* Silhouette */}
        <path
          d={m.body}
          fill={`url(#${gradId})`}
          stroke={colors.rim}
          strokeWidth={2.5}
          filter={`url(#${gradId}-glow)`}
        />

        {m.highlight ? (
          <ellipse
            cx={m.highlight[0]}
            cy={m.highlight[1]}
            rx={m.highlight[2]}
            ry={m.highlight[3]}
            fill="rgba(255,255,255,0.28)"
          />
        ) : null}

        {m.eyes?.length ? (
          <g
            transform={`translate(${px} ${py}) scale(1 ${eyeScaleY}) translate(${-px} ${-py})`}
          >
            {m.eyes.map((d) => (
              <path
                key={d}
                d={d}
                stroke="#FFFFFF"
                strokeWidth="5.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
          </g>
        ) : null}
        {m.mouth ? (
          <path
            d={m.mouth}
            stroke="rgba(255,255,255,0.9)"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : null}

        {showPaws && m.paws?.length ? (
          <g transform={`translate(0 ${pawOffsetY})`}>
            {m.paws.map(([cx, cy, rx, ry]) => (
              <ellipse
                key={`${cx}-${cy}`}
                cx={cx}
                cy={cy}
                rx={rx}
                ry={ry}
                fill={colors.top}
                stroke={colors.rim}
                strokeWidth="2"
              />
            ))}
          </g>
        ) : null}
      </svg>
    </div>
  );
};

export type PuffPalId =
  "blue" | "sunny" | "sprout" | "poppy" | "ember" | "peppy" | "indie" | "coco";

const PUFF_PAL_STYLE: Record<
  PuffPalId,
  { hair: string; skin: string; eye: string; accent: string }
> = {
  blue: { hair: "#FACC15", skin: "#FDE7D4", eye: "#3B82F6", accent: "#60A5FA" },
  sunny: {
    hair: "#FDE047",
    skin: "#FEEAD8",
    eye: "#10B981",
    accent: "#34D399",
  },
  sprout: {
    hair: "#1E293B",
    skin: "#FCE5D2",
    eye: "#22C55E",
    accent: "#4ADE80",
  },
  poppy: {
    hair: "#FB923C",
    skin: "#FFEAD9",
    eye: "#F43F5E",
    accent: "#FB7185",
  },
  ember: {
    hair: "#7C2D12",
    skin: "#FADAC1",
    eye: "#EF4444",
    accent: "#F87171",
  },
  peppy: {
    hair: "#EC4899",
    skin: "#FCE5D6",
    eye: "#8B5CF6",
    accent: "#A78BFA",
  },
  indie: {
    hair: "#3B82F6",
    skin: "#FDE8D6",
    eye: "#6366F1",
    accent: "#818CF8",
  },
  coco: { hair: "#451A03", skin: "#E7BA97", eye: "#0EA5E9", accent: "#38BDF8" },
};

/**
 * Crisp MIT original oversized-eye cartoon character head for Act 6 customizer & animated pops.
 */
export const PuffPalHead: React.FC<{
  readonly pal: PuffPalId;
  readonly size?: number;
}> = ({ pal, size = 84 }) => {
  const c = PUFF_PAL_STYLE[pal];
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none">
      {/* Hair back bun/tufts */}
      <circle cx="24" cy="36" r="17" fill={c.hair} />
      <circle cx="76" cy="36" r="17" fill={c.hair} />
      {/* Round head */}
      <circle
        cx="50"
        cy="52"
        r="35"
        fill={c.skin}
        stroke="#0F172A"
        strokeWidth="2.5"
      />
      {/* Top hair crown */}
      <path
        d="M 15 48 C 16 24 34 14 50 14 C 66 14 84 24 85 48 C 74 37 64 34 50 37 C 36 34 26 37 15 48 Z"
        fill={c.hair}
        stroke="#0F172A"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      {/* Hair bow / headband dot */}
      <circle cx="50" cy="22" r="6" fill={c.accent} />
      {/* Giant expressive cartoon eyes */}
      <g>
        <ellipse
          cx="36"
          cy="56"
          rx="10"
          ry="11.5"
          fill="#FFFFFF"
          stroke="#0F172A"
          strokeWidth="2"
        />
        <ellipse cx="37" cy="56" rx="7" ry="8.5" fill={c.eye} />
        <circle cx="37" cy="57" r="4" fill="#0F172A" />
        <circle cx="34" cy="52" r="2.6" fill="#FFFFFF" />

        <ellipse
          cx="64"
          cy="56"
          rx="10"
          ry="11.5"
          fill="#FFFFFF"
          stroke="#0F172A"
          strokeWidth="2"
        />
        <ellipse cx="63" cy="56" rx="7" ry="8.5" fill={c.eye} />
        <circle cx="63" cy="57" r="4" fill="#0F172A" />
        <circle cx="66" cy="52" r="2.6" fill="#FFFFFF" />
      </g>
      {/* Rosy cheeks + happy tiny grin */}
      <ellipse cx="25" cy="67" rx="4.2" ry="2.2" fill="#FDA4AF" opacity="0.7" />
      <ellipse cx="75" cy="67" rx="4.2" ry="2.2" fill="#FDA4AF" opacity="0.7" />
      <path
        d="M 45 71 Q 50 76 55 71"
        stroke="#0F172A"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
};

export type NostalgiaStickerKind =
  | "nametag-blue"
  | "nametag-red"
  | "folder"
  | "beachball"
  | "trash"
  | "retro-phone"
  | "crt-mac"
  | "mail-badge"
  | "spark-tile"
  | "tech-card";

/**
 * Self-contained MIT vector nostalgia ephemera tiles orbiting the Act 1 sky canvas.
 */
export const NostalgiaSticker: React.FC<{
  readonly kind: NostalgiaStickerKind;
  readonly spinDeg?: number;
  /** Name-tag text (default "acme", the demo brand). */
  readonly tag?: string;
  /** Tech-card lines (default ["WE HAVE", "TECHNOLOGY"]). */
  readonly techCard?: readonly [string, string];
}> = ({
  kind,
  spinDeg = 0,
  tag = "acme",
  techCard = ["WE HAVE", "TECHNOLOGY"],
}) => {
  switch (kind) {
    case "nametag-blue":
    case "nametag-red": {
      const topColor = kind === "nametag-blue" ? "#1D4ED8" : "#DC2626";
      return (
        <div
          style={{
            width: 146,
            borderRadius: 12,
            overflow: "hidden",
            backgroundColor: "#FFFFFF",
            border: `2px solid ${topColor}`,
            boxShadow: "0 12px 26px rgba(15,23,42,0.18)",
            fontFamily: INTER_FONT,
          }}
        >
          <div
            style={{
              backgroundColor: topColor,
              color: "#FFFFFF",
              padding: "5px 8px 4px",
              textAlign: "center",
              lineHeight: 1.05,
            }}
          >
            <div
              style={{ fontSize: 13, fontWeight: 800, letterSpacing: "0.06em" }}
            >
              HELLO
            </div>
            <div style={{ fontSize: 8.5, fontWeight: 500, opacity: 0.92 }}>
              my name is
            </div>
          </div>
          <div
            style={{
              padding: "10px 8px 12px",
              textAlign: "center",
              fontSize: 17,
              fontWeight: 700,
              letterSpacing: "-0.03em",
              color: "#0F172A",
            }}
          >
            {tag}
          </div>
        </div>
      );
    }

    case "folder":
      return (
        <svg width="96" height="82" viewBox="0 0 96 82" fill="none">
          <defs>
            <linearGradient id="mac-folder" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#93C5FD" />
              <stop offset="100%" stopColor="#3B82F6" />
            </linearGradient>
          </defs>
          <path
            d="M 8 18 C 8 12 12 8 18 8 L 36 8 L 44 16 L 80 16 C 85 16 88 20 88 26 L 88 68 C 88 73 84 76 79 76 L 17 76 C 12 76 8 72 8 67 Z"
            fill="url(#mac-folder)"
            stroke="rgba(255,255,255,0.65)"
            strokeWidth="2"
          />
          <rect
            x="8"
            y="25"
            width="80"
            height="4"
            fill="rgba(255,255,255,0.35)"
          />
        </svg>
      );

    case "beachball":
      return (
        <svg
          width="54"
          height="54"
          viewBox="0 0 64 64"
          style={{ transform: `rotate(${spinDeg}deg)` }}
        >
          <circle
            cx="32"
            cy="32"
            r="28"
            fill="#FFFFFF"
            stroke="rgba(15,23,42,0.18)"
            strokeWidth="2"
          />
          <path d="M 32 32 L 32 4 A 28 28 0 0 1 56 18 Z" fill="#EF4444" />
          <path d="M 32 32 L 56 18 A 28 28 0 0 1 56 46 Z" fill="#F97316" />
          <path d="M 32 32 L 56 46 A 28 28 0 0 1 32 60 Z" fill="#FACC15" />
          <path d="M 32 32 L 32 60 A 28 28 0 0 1 8 46 Z" fill="#22C55E" />
          <path d="M 32 32 L 8 46 A 28 28 0 0 1 8 18 Z" fill="#3B82F6" />
          <path d="M 32 32 L 8 18 A 28 28 0 0 1 32 4 Z" fill="#A855F7" />
          <circle cx="32" cy="32" r="28" fill="url(#bb-gloss)" opacity="0.45" />
          <defs>
            <radialGradient id="bb-gloss" cx="34%" cy="28%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="70%" stopColor="rgba(255,255,255,0)" />
            </radialGradient>
          </defs>
        </svg>
      );

    case "trash":
      return (
        <svg width="78" height="92" viewBox="0 0 78 92" fill="none">
          <defs>
            <linearGradient id="trash-metal" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#CBD5E1" />
              <stop offset="35%" stopColor="#F8FAFC" />
              <stop offset="70%" stopColor="#94A3B8" />
              <stop offset="100%" stopColor="#CBD5E1" />
            </linearGradient>
          </defs>
          <path
            d="M 14 18 L 64 18 L 58 84 L 20 84 Z"
            fill="url(#trash-metal)"
            stroke="#64748B"
            strokeWidth="2"
          />
          <ellipse
            cx="39"
            cy="18"
            rx="25"
            ry="6"
            fill="#E2E8F0"
            stroke="#64748B"
            strokeWidth="2"
          />
          <line
            x1="27"
            y1="28"
            x2="29"
            y2="76"
            stroke="#94A3B8"
            strokeWidth="2"
          />
          <line
            x1="39"
            y1="28"
            x2="39"
            y2="76"
            stroke="#94A3B8"
            strokeWidth="2"
          />
          <line
            x1="51"
            y1="28"
            x2="49"
            y2="76"
            stroke="#94A3B8"
            strokeWidth="2"
          />
        </svg>
      );

    case "retro-phone":
      return (
        <svg width="58" height="106" viewBox="0 0 58 106" fill="none">
          <rect
            x="6"
            y="4"
            width="46"
            height="98"
            rx="14"
            fill="#1E293B"
            stroke="#94A3B8"
            strokeWidth="2.5"
          />
          <rect x="13" y="18" width="32" height="24" rx="4" fill="#84CC16" />
          <path
            d="M 18 32 L 26 24 L 38 30"
            stroke="#1E293B"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <rect x="16" y="48" width="26" height="7" rx="3" fill="#475569" />
          {[0, 1, 2].map((r) =>
            [0, 1, 2].map((c) => (
              <rect
                key={`${r}-${c}`}
                x={14 + c * 11}
                y={62 + r * 10}
                width="8"
                height="6"
                rx="2"
                fill="#CBD5E1"
              />
            )),
          )}
        </svg>
      );

    case "crt-mac":
      return (
        <svg width="88" height="96" viewBox="0 0 88 96" fill="none">
          <rect
            x="10"
            y="8"
            width="68"
            height="72"
            rx="10"
            fill="#F1E8D6"
            stroke="#C2B59B"
            strokeWidth="2.5"
          />
          <rect x="18" y="16" width="52" height="38" rx="6" fill="#0F172A" />
          <path
            d="M 33 33 Q 38 26 43 33 M 47 33 Q 52 26 57 33 M 41 42 Q 45 46 49 42"
            stroke="#38BDF8"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <rect x="44" y="62" width="22" height="4" rx="2" fill="#94A3B8" />
          <rect x="16" y="80" width="56" height="9" rx="3" fill="#DED3BE" />
        </svg>
      );

    case "mail-badge":
      return (
        <div
          style={{
            width: 84,
            height: 84,
            borderRadius: 20,
            background: "linear-gradient(145deg, #60A5FA 0%, #2563EB 100%)",
            border: "2px solid rgba(255,255,255,0.7)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 4,
            boxShadow: "0 12px 24px rgba(37,99,235,0.28)",
          }}
        >
          <svg width="44" height="32" viewBox="0 0 44 32" fill="none">
            <rect x="2" y="2" width="40" height="28" rx="4" fill="#FFFFFF" />
            <path
              d="M 3 5 L 22 18 L 41 5"
              stroke="#2563EB"
              strokeWidth="2.5"
              strokeLinejoin="round"
            />
          </svg>
          <span
            style={{
              fontFamily: INTER_FONT,
              fontSize: 9,
              fontWeight: 700,
              color: "#FFFFFF",
              letterSpacing: "0.02em",
            }}
          >
            NEW MAIL
          </span>
        </div>
      );

    case "spark-tile":
      return (
        <div
          style={{
            width: 78,
            height: 78,
            borderRadius: 18,
            background: "linear-gradient(135deg, #FEF08A 0%, #F59E0B 100%)",
            border: "2px solid #FFFFFF",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 14px 28px rgba(245,158,11,0.34)",
          }}
        >
          <svg width="42" height="42" viewBox="0 0 42 42" fill="none">
            <path
              d="M 24 4 L 10 23 H 21 L 17 38 L 32 19 H 21 Z"
              fill="#FFFFFF"
              stroke="#B45309"
              strokeWidth="2"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );

    case "tech-card":
    default:
      return (
        <div
          style={{
            width: 122,
            borderRadius: 10,
            padding: "8px 10px",
            backgroundColor: "#E0F2FE",
            border: "2px solid #38BDF8",
            boxShadow: "0 12px 24px rgba(14,165,233,0.2)",
            fontFamily: MONO_FONT,
            textAlign: "center",
          }}
        >
          <div
            style={{
              fontSize: 9,
              fontWeight: 700,
              color: "#0369A1",
              letterSpacing: "0.04em",
            }}
          >
            {techCard[0]}
          </div>
          <div style={{ fontSize: 13, fontWeight: 800, color: "#0F172A" }}>
            {techCard[1]}
          </div>
          <div
            style={{
              marginTop: 4,
              height: 4,
              borderRadius: 2,
              background: "linear-gradient(90deg, #38BDF8, #6366F1)",
            }}
          />
        </div>
      );
  }
};

/** Helper to compute bouncy spring pop scale cleanly per staggered badge. */
export function computePopScale(
  frame: number,
  fps: number,
  startFrame: number,
): number {
  const s = spring({
    frame: Math.max(0, frame - startFrame),
    fps,
    config: { damping: 12, stiffness: 220, mass: 0.7 },
  });
  return frame < startFrame ? 0 : interpolate(s, [0, 1], [0.25, 1]);
}
