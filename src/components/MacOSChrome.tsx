import React from "react";
import { interpolate, spring } from "remotion";
import { INTER_FONT } from "../fonts";
import { CLOUD_OS_TOKENS } from "../theme";

/**
 * Clean studio micro-dot canvas matching HeyClicky's `#FAFAFC` or dark `#070709` surfaces.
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
          transform: gridAngleDeg !== 0 ? `rotate(${gridAngleDeg}deg)` : undefined,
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
  const barBg = lightText ? "rgba(15, 23, 42, 0.24)" : "rgba(255, 255, 255, 0.68)";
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
      <div style={{ display: "flex", alignItems: "center", gap: 14, fontWeight: 500, fontSize: 13 }}>
        {/* Wi-Fi glyph */}
        <svg width="15" height="12" viewBox="0 0 16 12" fill="none">
          <path d="M 1.5 3.8 C 5.2 0.8 10.8 0.8 14.5 3.8" stroke={fg} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M 4 6.8 C 6.4 4.8 9.6 4.8 12 6.8" stroke={fg} strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="8" cy="10" r="1.4" fill={fg} />
        </svg>
        {/* Spotlight search */}
        <svg width="13" height="13" viewBox="0 0 14 14" fill="none">
          <circle cx="6" cy="6" r="4.3" stroke={fg} strokeWidth="1.6" />
          <line x1="9.2" y1="9.2" x2="12.5" y2="12.5" stroke={fg} strokeWidth="1.6" strokeLinecap="round" />
        </svg>
        <span>{timeText}</span>
      </div>
    </div>
  );
};

const DOCK_ICON_SPECS: readonly { bg: string; fg: string; glyph: "smile" | "compass" | "bubble" | "mail" | "grid" | "note" | "wave" | "gear" | "calc" | "doc" | "spark" | "cal" }[] = [
  { bg: "linear-gradient(180deg, #60A5FA 0%, #2563EB 100%)", fg: "#FFFFFF", glyph: "smile" },
  { bg: "linear-gradient(180deg, #38BDF8 0%, #0284C7 100%)", fg: "#FFFFFF", glyph: "compass" },
  { bg: "linear-gradient(180deg, #4ADE80 0%, #16A34A 100%)", fg: "#FFFFFF", glyph: "bubble" },
  { bg: "linear-gradient(180deg, #60A5FA 0%, #3B82F6 100%)", fg: "#FFFFFF", glyph: "mail" },
  { bg: "linear-gradient(180deg, #F8FAFC 0%, #E2E8F0 100%)", fg: "#EF4444", glyph: "cal" },
  { bg: "linear-gradient(180deg, #FDE047 0%, #F59E0B 100%)", fg: "#FFFFFF", glyph: "note" },
  { bg: "linear-gradient(180deg, #FB923C 0%, #EA580C 100%)", fg: "#FFFFFF", glyph: "wave" },
  { bg: "linear-gradient(180deg, #818CF8 0%, #4F46E5 100%)", fg: "#FFFFFF", glyph: "spark" },
  { bg: "linear-gradient(180deg, #E2E8F0 0%, #94A3B8 100%)", fg: "#1E293B", glyph: "gear" },
  { bg: "linear-gradient(180deg, #34D399 0%, #059669 100%)", fg: "#FFFFFF", glyph: "grid" },
  { bg: "linear-gradient(180deg, #38BDF8 0%, #2563EB 100%)", fg: "#FFFFFF", glyph: "doc" },
  { bg: "linear-gradient(180deg, #1E293B 0%, #0F172A 100%)", fg: "#38BDF8", glyph: "calc" },
];

/**
 * Centered macOS frosted dock with 12 app icons + folder + silver trash (`14` total items).
 */
export const MacOSDock: React.FC<{
  readonly scale?: number;
}> = ({ scale = 1 }) => {
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 11,
        padding: "10px 14px",
        borderRadius: 24,
        backgroundColor: "rgba(255, 255, 255, 0.34)",
        backdropFilter: "blur(24px)",
        border: "1px solid rgba(255, 255, 255, 0.52)",
        boxShadow: "0 18px 46px rgba(15, 23, 42, 0.22)",
        transform: `scale(${scale})`,
      }}
    >
      {DOCK_ICON_SPECS.map((icon, i) => (
        <div
          key={i}
          style={{
            width: 44,
            height: 44,
            borderRadius: 11,
            background: icon.bg,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 4px 10px rgba(15,23,42,0.18), inset 0 1px 0 rgba(255,255,255,0.45)",
          }}
        >
          <div
            style={{
              width: 18,
              height: 18,
              borderRadius: icon.glyph === "bubble" || icon.glyph === "compass" ? 9 : 4,
              border: `2.5px solid ${icon.fg}`,
              opacity: 0.92,
            }}
          />
        </div>
      ))}
      <div style={{ width: 1, height: 34, backgroundColor: "rgba(255,255,255,0.42)", margin: "0 2px" }} />
      {/* Folder */}
      <div
        style={{
          width: 44,
          height: 44,
          borderRadius: 11,
          background: "linear-gradient(180deg, #93C5FD 0%, #3B82F6 100%)",
          boxShadow: "0 4px 10px rgba(15,23,42,0.18)",
        }}
      />
      {/* Trash */}
      <div
        style={{
          width: 44,
          height: 44,
          borderRadius: 11,
          background: "linear-gradient(180deg, #F1F5F9 0%, #94A3B8 100%)",
          boxShadow: "0 4px 10px rgba(15,23,42,0.18)",
        }}
      />
    </div>
  );
};

/**
 * High-craft cursor pointer: either crisp black macOS arrow or bright blue Clicky triangle with optional pill tooltip.
 */
export const PointerCursor: React.FC<{
  readonly variant?: "macos" | "clicky-blue";
  readonly x: number;
  readonly y: number;
  readonly scale?: number;
  readonly attachedPill?: string;
}> = ({ variant = "clicky-blue", x, y, scale = 1, attachedPill }) => {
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
            <filter id="blue-cursor-shadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="4" stdDeviation="3" floodColor="#1D4ED8" floodOpacity="0.32" />
            </filter>
          </defs>
          <path
            d="M 4 4 L 28 14 L 15 18 L 10 29 Z"
            fill={CLOUD_OS_TOKENS.clickyBlue}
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
            background: "linear-gradient(180deg, #60A5FA 0%, #3B82F6 100%)",
            color: "#FFFFFF",
            fontFamily: INTER_FONT,
            fontSize: 22,
            fontWeight: 500,
            letterSpacing: "-0.02em",
            whiteSpace: "nowrap",
            boxShadow:
              "0 14px 32px rgba(37,99,235,0.34), inset 0 1px 0 rgba(255,255,255,0.5)",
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
 * Clean iMessage-style frosted bubble pill for Act 3 user prompt (`user`) or Clicky response (`reply`).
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
          ? "linear-gradient(135deg, #60A5FA 0%, #3B82F6 100%)"
          : "linear-gradient(135deg, #FEF08A 0%, #FDBA74 100%)",
        color: isUser ? "#FFFFFF" : "#111827",
        fontFamily: INTER_FONT,
        fontSize: isUser ? 22 : 20,
        fontWeight: isUser ? 500 : 600,
        letterSpacing: "-0.02em",
        lineHeight: 1.32,
        boxShadow: isUser
          ? "0 16px 34px rgba(59,130,246,0.28), inset 0 1px 0 rgba(255,255,255,0.42)"
          : "0 14px 28px rgba(249,115,22,0.22), inset 0 1px 0 rgba(255,255,255,0.65)",
        border: "1px solid rgba(255,255,255,0.5)",
      }}
    >
      {text}
    </div>
  );
};
