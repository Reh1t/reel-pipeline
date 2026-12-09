import React from "react";
import { interpolate, spring } from "remotion";
import { INTER_FONT } from "../../fonts";
import { BrandMark, strokeMarkOf, StrokeMark, useBrand } from "../../brand";
import { CLOUD_OS_TOKENS } from "../../theme";

/**
 * Clean studio micro-dot canvas: light `#FAFAFC` or dark `#070709` surface.
 * Optionally overlays crisp `1px` architectural gridlines for Act 8.
 */
export const DotGridCanvas: React.FC<{
  readonly dark?: boolean;
  readonly showLines?: boolean;
  readonly dotStep?: number;
  readonly lineStep?: number;
  readonly gridAngleDeg?: number;
  readonly children?: React.ReactNode;
}> = ({
  dark = false,
  showLines = false,
  dotStep = 34,
  lineStep = 216,
  gridAngleDeg = 0,
  children,
}) => {
  const bg = dark ? "#070709" : CLOUD_OS_TOKENS.studioCanvas;
  const dotColor = dark ? "#2E3440" : CLOUD_OS_TOKENS.studioDot;
  const dotBg = `radial-gradient(circle, ${dotColor} 1.45px, transparent 1.65px)`;

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        backgroundColor: bg,
        overflow: "hidden",
        fontFamily: INTER_FONT,
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: gridAngleDeg !== 0 ? "-15%" : 0,
          backgroundImage: dotBg,
          backgroundSize: `${dotStep}px ${dotStep}px`,
          backgroundPosition: "center center",
          transform:
            gridAngleDeg !== 0 ? `rotate(${gridAngleDeg}deg)` : undefined,
        }}
      />
      {showLines ? (
        <div
          style={{
            position: "absolute",
            inset: "-15%",
            backgroundImage:
              "linear-gradient(to right, rgba(203,213,225,0.45) 1px, transparent 1px), linear-gradient(to bottom, rgba(203,213,225,0.45) 1px, transparent 1px)",
            backgroundSize: `${lineStep}px ${lineStep}px`,
            backgroundPosition: "center center",
            transform: `rotate(${gridAngleDeg}deg)`,
            pointerEvents: "none",
          }}
        />
      ) : null}
      {children}
    </div>
  );
};

/**
 * Translucent Sequoia-inspired macOS top menu bar (`1920px` full-width or fluid).
 */
export const MacOSMenuBar: React.FC<{
  readonly lightText?: boolean;
  readonly timeText?: string;
}> = ({ lightText = true, timeText = "Mon Jun 10  9:41 AM" }) => {
  const fg = lightText ? "rgba(255,255,255,0.95)" : "#0F172A";
  const barBg = lightText
    ? "rgba(15, 23, 42, 0.24)"
    : "rgba(255, 255, 255, 0.68)";
  const items = ["Finder", "File", "Edit", "View", "Go", "Window", "Help"];

  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        height: 34,
        backgroundColor: barBg,
        backdropFilter: "blur(18px)",
        borderBottom: lightText
          ? "1px solid rgba(255,255,255,0.12)"
          : "1px solid rgba(15,23,42,0.08)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 18px",
        color: fg,
        fontFamily: INTER_FONT,
        fontSize: 13.5,
        zIndex: 30,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
        {/* Clean geometric diamond-leaf OS emblem (MIT vector) */}
        <svg width="14" height="16" viewBox="0 0 14 16" fill={fg}>
          <path d="M 7 1.2 C 8.4 1.2 9.4 2.2 9.4 3.4 C 8 3.6 7 2.6 7 1.2 Z M 3.2 4.8 C 5 4.8 6 5.6 7 5.6 C 8 5.6 9.2 4.8 10.8 4.8 C 12.6 4.8 13.6 6.2 13.6 8.2 C 13.6 11.4 11.4 14.8 9.6 14.8 C 8.6 14.8 8 14.2 7 14.2 C 6 14.2 5.4 14.8 4.4 14.8 C 2.6 14.8 0.4 11.4 0.4 8.2 C 0.4 6.2 1.4 4.8 3.2 4.8 Z" />
        </svg>
        {items.map((label, i) => (
          <span
            key={label}
            style={{
              fontWeight: i === 0 ? 700 : 500,
              opacity: i === 0 ? 1 : 0.9,
              letterSpacing: "-0.01em",
            }}
          >
            {label}
          </span>
        ))}
      </div>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 14,
          fontWeight: 500,
          fontSize: 13,
        }}
      >
        {/* Wi-Fi glyph */}
        <svg width="15" height="12" viewBox="0 0 16 12" fill="none">
          <path
            d="M 1.5 3.8 C 5.2 0.8 10.8 0.8 14.5 3.8"
            stroke={fg}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M 4 6.8 C 6.4 4.8 9.6 4.8 12 6.8"
            stroke={fg}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <circle cx="8" cy="10" r="1.4" fill={fg} />
        </svg>
        {/* Spotlight search */}
        <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
          <circle cx="6" cy="6" r="4.3" stroke={fg} strokeWidth="1.6" />
          <line
            x1="9.2"
            y1="9.2"
            x2="12.5"
            y2="12.5"
            stroke={fg}
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </svg>
        <span>{timeText}</span>
      </div>
    </div>
  );
};

type DockAppKind =
  | "finder"
  | "launchpad"
  | "safari"
  | "messages"
  | "mail"
  | "photos"
  | "calendar"
  | "notes"
  | "terminal"
  | "music"
  | "settings"
  | "brand";

const DOCK_APPS: readonly { kind: DockAppKind; label: string; bg: string }[] = [
  {
    kind: "finder",
    label: "Finder",
    bg: "linear-gradient(180deg, #67C3FF 0%, #1D75F2 100%)",
  },
  {
    kind: "launchpad",
    label: "Launchpad",
    bg: "linear-gradient(180deg, #F8FAFC 0%, #CBD5E1 100%)",
  },
  {
    kind: "safari",
    label: "Safari",
    bg: "linear-gradient(180deg, #4FB6FF 0%, #1A67E8 100%)",
  },
  {
    kind: "messages",
    label: "Messages",
    bg: "linear-gradient(180deg, #6BF07A 0%, #1DB954 100%)",
  },
  {
    kind: "mail",
    label: "Mail",
    bg: "linear-gradient(180deg, #60B8FF 0%, #2563EB 100%)",
  },
  { kind: "photos", label: "Photos", bg: "#FFFFFF" },
  { kind: "calendar", label: "Calendar", bg: "#FFFFFF" },
  { kind: "notes", label: "Notes", bg: "#FFFFFF" },
  {
    kind: "terminal",
    label: "Terminal",
    bg: "linear-gradient(180deg, #27272A 0%, #09090B 100%)",
  },
  {
    kind: "music",
    label: "Music",
    bg: "linear-gradient(180deg, #FF5E6C 0%, #E11D48 100%)",
  },
  {
    kind: "settings",
    label: "Settings",
    bg: "linear-gradient(180deg, #D4DCE6 0%, #7E8A9A 100%)",
  },
  {
    kind: "brand",
    label: "Product",
    bg: "linear-gradient(180deg, #60A5FA 0%, #2563EB 100%)",
  },
];

const DockAppGlyph: React.FC<{ readonly kind: DockAppKind }> = ({ kind }) => {
  switch (kind) {
    case "finder":
      return (
        <svg width="46" height="46" viewBox="0 0 46 46">
          <path d="M 0 0 H 24 C 21 15 21 28 24 46 H 0 Z" fill="#3B9EFF" />
          <path d="M 24 0 H 46 V 46 H 24 C 21 28 21 15 24 0 Z" fill="#E6F4FF" />
          <line
            x1="15"
            y1="14"
            x2="15"
            y2="20"
            stroke="#0F172A"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <line
            x1="31"
            y1="14"
            x2="31"
            y2="20"
            stroke="#0F172A"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M 24 12 L 21 24 L 25 24"
            fill="none"
            stroke="#0F172A"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M 13 29 Q 23 36 33 29"
            fill="none"
            stroke="#0F172A"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );
    case "launchpad":
      return (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, 8px)",
            gap: 3,
          }}
        >
          {[
            "#EF4444",
            "#F59E0B",
            "#10B981",
            "#3B82F6",
            "#8B5CF6",
            "#EC4899",
            "#06B6D4",
            "#84CC16",
            "#F97316",
          ].map((c) => (
            <div
              key={c}
              style={{
                width: 8,
                height: 8,
                borderRadius: 2.2,
                backgroundColor: c,
              }}
            />
          ))}
        </div>
      );
    case "safari":
      return (
        <svg width="36" height="36" viewBox="0 0 36 36">
          <circle
            cx="18"
            cy="18"
            r="15"
            fill="#1E7DF2"
            stroke="#FFFFFF"
            strokeWidth="2"
          />
          <polygon points="24,10 19,20 12,26 16,16" fill="#EF4444" />
          <polygon points="12,26 19,20 16,16" fill="#FFFFFF" />
          <circle cx="18" cy="18" r="1.8" fill="#CBD5E1" />
        </svg>
      );
    case "messages":
      return (
        <svg width="30" height="30" viewBox="0 0 32 32" fill="#FFFFFF">
          <path d="M 16 4 C 8.8 4 3 8.8 3 14.8 C 3 18.2 4.8 21.2 7.8 23.2 L 6 28.5 L 11.8 25.4 C 13.1 25.8 14.5 26 16 26 C 23.2 26 29 21 29 14.8 C 29 8.8 23.2 4 16 4 Z" />
        </svg>
      );
    case "mail":
      return (
        <svg width="30" height="24" viewBox="0 0 30 24" fill="none">
          <rect x="2" y="3" width="26" height="18" rx="3.5" fill="#FFFFFF" />
          <path
            d="M 3 4 L 15 14 L 27 4"
            stroke="#2563EB"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    case "photos":
      return (
        <svg width="34" height="34" viewBox="0 0 36 36">
          {[
            { deg: 0, clr: "#F97316" },
            { deg: 45, clr: "#FACC15" },
            { deg: 90, clr: "#84CC16" },
            { deg: 135, clr: "#10B981" },
            { deg: 180, clr: "#06B6D4" },
            { deg: 225, clr: "#3B82F6" },
            { deg: 270, clr: "#8B5CF6" },
            { deg: 315, clr: "#EC4899" },
          ].map((p) => (
            <ellipse
              key={p.deg}
              cx="18"
              cy="10"
              rx="4.2"
              ry="7.5"
              fill={p.clr}
              opacity="0.88"
              transform={`rotate(${p.deg} 18 18)`}
            />
          ))}
        </svg>
      );
    case "calendar":
      return (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              height: 13,
              backgroundColor: "#EF4444",
              color: "#FFFFFF",
              fontSize: 8.5,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              letterSpacing: "0.06em",
            }}
          >
            DEC
          </div>
          <div
            style={{
              flex: 1,
              color: "#0F172A",
              fontSize: 21,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              lineHeight: 1,
            }}
          >
            4
          </div>
        </div>
      );
    case "notes":
      return (
        <div
          style={{
            width: "100%",
            height: "100%",
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              height: 13,
              backgroundColor: "#FACC15",
              borderBottom: "1px dashed #CA8A04",
            }}
          />
          <div
            style={{
              flex: 1,
              padding: "5px 7px",
              display: "flex",
              flexDirection: "column",
              gap: 4,
            }}
          >
            <div
              style={{ height: 2, backgroundColor: "#CBD5E1", borderRadius: 1 }}
            />
            <div
              style={{ height: 2, backgroundColor: "#CBD5E1", borderRadius: 1 }}
            />
            <div
              style={{
                height: 2,
                width: "70%",
                backgroundColor: "#CBD5E1",
                borderRadius: 1,
              }}
            />
          </div>
        </div>
      );
    case "terminal":
      return (
        <div
          style={{
            color: "#4ADE80",
            fontFamily: "monospace",
            fontSize: 16,
            fontWeight: 800,
            letterSpacing: "-0.06em",
          }}
        >
          &gt;_
        </div>
      );
    case "music":
      return (
        <svg width="26" height="26" viewBox="0 0 26 26" fill="#FFFFFF">
          <path d="M 10 18.5 A 3 3 0 1 1 7 15.5 V 6.5 L 21 4 V 16.5 A 3 3 0 1 1 18 13.5 V 8.2 L 10 9.6 Z" />
        </svg>
      );
    case "settings":
      return (
        <svg width="30" height="30" viewBox="0 0 30 30" fill="none">
          <circle
            cx="15"
            cy="15"
            r="7"
            stroke="#334155"
            strokeWidth="4.2"
            strokeDasharray="3.2 2.4"
          />
          <circle
            cx="15"
            cy="15"
            r="4"
            fill="#F1F5F9"
            stroke="#475569"
            strokeWidth="1.6"
          />
        </svg>
      );
    case "brand":
      // Drawn by MacOSDock from the brand (logo, stroke mark or initial).
      return null;
  }
};

/**
 * Centered macOS Sequoia frosted dock with authentic OS app icons + Downloads folder + Trash.
 */
export const MacOSDock: React.FC<{
  readonly scale?: number;
}> = ({ scale = 1 }) => {
  const brand = useBrand();
  const dockMark = strokeMarkOf(brand);
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 11,
        padding: "10px 14px",
        borderRadius: 24,
        backgroundColor: "rgba(255, 255, 255, 0.36)",
        backdropFilter: "blur(24px)",
        border: "1px solid rgba(255, 255, 255, 0.56)",
        boxShadow: "0 18px 46px rgba(15, 23, 42, 0.24)",
        transform: `scale(${scale})`,
      }}
    >
      {DOCK_APPS.map((app) => (
        <div
          key={app.kind}
          style={{
            width: 46,
            height: 46,
            borderRadius: 11,
            background:
              app.kind === "brand" && brand.dockBg ? brand.dockBg : app.bg,
            overflow: "hidden",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow:
              "0 5px 12px rgba(15,23,42,0.2), inset 0 1px 0 rgba(255,255,255,0.45)",
          }}
        >
          {app.kind !== "brand" ? (
            <DockAppGlyph kind={app.kind} />
          ) : !brand.logo && dockMark ? (
            <StrokeMark
              mark={dockMark}
              size={28}
              height={16}
              color="#FFFFFF"
              strokeWidth={10}
            />
          ) : (
            <BrandMark size={44} color="#FFFFFF" />
          )}
        </div>
      ))}
      <div
        style={{
          width: 1,
          height: 34,
          backgroundColor: "rgba(255,255,255,0.48)",
          margin: "0 2px",
        }}
      />
      {/* macOS Downloads Folder */}
      <svg width="46" height="46" viewBox="0 0 46 46">
        <path
          d="M 4 12 C 4 9.5 6 8 8.5 8 H 17 L 21 12 H 39.5 C 41.5 12 43 13.5 43 15.5 V 36.5 C 43 39 41 41 38.5 41 H 7.5 C 5 41 3 39 3 36.5 Z"
          fill="#60A5FA"
        />
        <rect x="3" y="15" width="40" height="25" rx="4" fill="#93C5FD" />
        <path
          d="M 23 20 V 31 M 19 27 L 23 31 L 27 27"
          stroke="#1D4ED8"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
      </svg>
      {/* macOS Silver Mesh Trash */}
      <svg width="44" height="46" viewBox="0 0 44 46">
        <path
          d="M 9 11 L 12 39 C 12.2 40.5 13.5 41.5 15 41.5 H 29 C 30.5 41.5 31.8 40.5 32 39 L 35 11 Z"
          fill="#E2E8F0"
          stroke="#94A3B8"
          strokeWidth="1.5"
        />
        <ellipse
          cx="22"
          cy="11"
          rx="13.5"
          ry="3.2"
          fill="#F8FAFC"
          stroke="#94A3B8"
          strokeWidth="1.5"
        />
        <line
          x1="16"
          y1="16"
          x2="17"
          y2="37"
          stroke="#94A3B8"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <line
          x1="22"
          y1="16"
          x2="22"
          y2="37"
          stroke="#94A3B8"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <line
          x1="28"
          y1="16"
          x2="27"
          y2="37"
          stroke="#94A3B8"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
};

/**
 * High-craft cursor pointer: either crisp black macOS arrow or the accent-blue triangle with optional pill tooltip.
 */
export const PointerCursor: React.FC<{
  readonly variant?: "macos" | "accent";
  readonly x: number;
  readonly y: number;
  readonly scale?: number;
  readonly attachedPill?: string;
}> = ({ variant = "accent", x, y, scale = 1, attachedPill }) => {
  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        transform: `scale(${scale})`,
        transformOrigin: "top left",
        pointerEvents: "none",
        zIndex: 45,
      }}
    >
      {variant === "macos" ? (
        <svg width="26" height="30" viewBox="0 0 26 30" fill="none">
          <path
            d="M 3 2 L 22 17 L 13 18.5 L 17.5 27 L 13.5 29 L 9 20 L 3 24 Z"
            fill="#0F172A"
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <svg width="30" height="30" viewBox="0 0 32 32" fill="none">
          <defs>
            <filter
              id="blue-cursor-shadow"
              x="-20%"
              y="-20%"
              width="140%"
              height="140%"
            >
              <feDropShadow
                dx="0"
                dy="4"
                stdDeviation="3"
                floodColor="#1D4ED8"
                floodOpacity="0.32"
                style={{ floodColor: "var(--ui-700, #1D4ED8)" }}
              />
            </filter>
          </defs>
          <path
            d="M 4 4 L 28 14 L 15 18 L 10 29 Z"
            fill={CLOUD_OS_TOKENS.cursorBlue}
            style={{ fill: "var(--ui-500, #3B82F6)" }}
            stroke="#FFFFFF"
            strokeWidth="2.2"
            strokeLinejoin="round"
            filter="url(#blue-cursor-shadow)"
          />
        </svg>
      )}
      {attachedPill ? (
        <div
          style={{
            marginTop: 4,
            marginLeft: 18,
            padding: "11px 22px",
            borderRadius: 999,
            background:
              "linear-gradient(180deg, var(--ui-400, #60A5FA) 0%, var(--ui-500, #3B82F6) 100%)",
            color: "#FFFFFF",
            fontFamily: INTER_FONT,
            fontSize: 22,
            fontWeight: 500,
            letterSpacing: "-0.02em",
            whiteSpace: "nowrap",
            boxShadow:
              "0 14px 32px color-mix(in srgb, var(--ui-600, #2563EB) 34%, transparent), inset 0 1px 0 rgba(255,255,255,0.5)",
            border: "1px solid rgba(255,255,255,0.45)",
          }}
        >
          {attachedPill}
        </div>
      ) : null}
    </div>
  );
};

/**
 * Clean iMessage-style frosted bubble pill for Act 3 user prompt (`user`) or assistant response (`reply`).
 */
export const ChatBubblePill: React.FC<{
  readonly role: "user" | "reply";
  readonly text: string;
  readonly frame: number;
  readonly fps: number;
  readonly startFrame: number;
}> = ({ role, text, frame, fps, startFrame }) => {
  const s = spring({
    frame: Math.max(0, frame - startFrame),
    fps,
    config: { damping: 14, stiffness: 210 },
  });
  const opacity = frame < startFrame ? 0 : interpolate(s, [0, 1], [0, 1]);
  const translateY = frame < startFrame ? 14 : interpolate(s, [0, 1], [14, 0]);
  const scale = frame < startFrame ? 0.92 : interpolate(s, [0, 1], [0.92, 1]);

  const isUser = role === "user";
  return (
    <div
      style={{
        opacity,
        transform: `translateY(${translateY}px) scale(${scale})`,
        alignSelf: isUser ? "flex-end" : "flex-start",
        maxWidth: 460,
        padding: isUser ? "16px 24px" : "13px 22px",
        borderRadius: isUser ? "24px 24px 6px 24px" : "24px 24px 24px 6px",
        background: isUser
          ? "linear-gradient(135deg, var(--ui-400, #60A5FA) 0%, var(--ui-500, #3B82F6) 100%)"
          : "linear-gradient(135deg, #FEF08A 0%, #FDBA74 100%)",
        color: isUser ? "#FFFFFF" : "#111827",
        fontFamily: INTER_FONT,
        fontSize: isUser ? 22 : 20,
        fontWeight: isUser ? 500 : 600,
        letterSpacing: "-0.02em",
        lineHeight: 1.32,
        boxShadow: isUser
          ? "0 16px 34px color-mix(in srgb, var(--ui-500, #3B82F6) 28%, transparent), inset 0 1px 0 rgba(255,255,255,0.42)"
          : "0 14px 28px rgba(249,115,22,0.22), inset 0 1px 0 rgba(255,255,255,0.65)",
        border: "1px solid rgba(255,255,255,0.5)",
      }}
    >
      {text}
    </div>
  );
};
