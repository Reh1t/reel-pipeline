import { Video } from "@remotion/media";
import React from "react";
import { Sfx } from "../kit/audio/mix";
import {
  Easing,
  Img,
  interpolate,
  Sequence,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { MascotBody } from "../kit/components/Mascot";
import {
  ChatBubblePill,
  DotGridCanvas,
  MacOSDock,
  MacOSMenuBar,
  PointerCursor,
} from "../kit/components/MacOSChrome";
import {
  MediaBackdrop,
  resolvePublicOrUrl,
} from "../kit/components/MediaBackdrop";
import { MONO_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import type { ResolvedPalette } from "../theme";
import type {
  SpatialDesktopSceneData,
  SpatialDesktopWindowSpec,
} from "../types";

const STEP_LABELS = [
  "808 Kick",
  "808 Clap",
  "808 HiHat",
  "808 Snare",
  "FLEX Bass",
];
const CREATOR_ROWS = [
  {
    name: "Riley Brown",
    handle: "@rileybrown.ai",
    niche: "AI Coding",
    fit: "98%",
  },
  {
    name: "Sabrina Ramonov",
    handle: "@sabrinaramonov",
    niche: "Automation",
    fit: "96%",
  },
  { name: "Jeff Su", handle: "@jeffsu", niche: "Productivity", fit: "95%" },
  {
    name: "Thomas Frank",
    handle: "@thomasjfrank",
    niche: "Workflows",
    fit: "94%",
  },
  {
    name: "Liam Ottley",
    handle: "@liamottley",
    niche: "AI Agents",
    fit: "93%",
  },
  {
    name: "Allie K. Miller",
    handle: "@alliekmiller",
    niche: "Applied AI",
    fit: "92%",
  },
  {
    name: "Greg Isenberg",
    handle: "@gregisenberg",
    niche: "Startup Demos",
    fit: "91%",
  },
];

const WINDOW_SLOTS = [
  {
    left: 1150,
    top: 84,
    width: 706,
    height: 406,
    focusCamX: -790,
    focusCamY: 210,
    focusScale: 1.24,
    chatSide: "left" as const,
  },
  {
    left: 64,
    top: 205,
    width: 576,
    height: 420,
    focusCamX: 860,
    focusCamY: 125,
    focusScale: 1.24,
    chatSide: "right" as const,
  },
  {
    left: 420,
    top: 615,
    width: 1080,
    height: 420,
    focusCamX: -140,
    focusCamY: -235,
    focusScale: 1.14,
    chatSide: "top-right" as const,
  },
] as const;

const TrafficLights: React.FC<{ readonly dark?: boolean }> = ({
  dark = false,
}) => (
  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
    <span
      style={{
        width: 11,
        height: 11,
        borderRadius: "50%",
        backgroundColor: "#FF5F57",
      }}
    />
    <span
      style={{
        width: 11,
        height: 11,
        borderRadius: "50%",
        backgroundColor: "#FEBC2E",
      }}
    />
    <span
      style={{
        width: 11,
        height: 11,
        borderRadius: "50%",
        backgroundColor: dark ? "#28C840" : "#28C840",
      }}
    />
  </div>
);

const DynamicWindowContent: React.FC<{
  readonly win: SpatialDesktopWindowSpec;
  readonly frame: number;
  readonly dawStepActive: boolean;
  readonly pulseRingScale: number;
  readonly previewDraw: number;
  readonly k1: number;
  readonly k2: number;
  readonly k3: number;
  readonly dawStepClickedFrame: number;
  readonly toastOpacity: number;
}> = ({
  win,
  frame,
  dawStepActive,
  pulseRingScale,
  previewDraw,
  k1,
  k2,
  k3,
  dawStepClickedFrame,
  toastOpacity,
}) => {
  const isDark = win.kind === "code" || win.kind === "daw";

  if (win.kind === "video" && win.src) {
    return (
      <div
        style={{
          position: "relative",
          flex: 1,
          backgroundColor: "#0B1120",
          overflow: "hidden",
        }}
      >
        <Video
          src={resolvePublicOrUrl(win.src)}
          muted
          loop
          objectFit="cover"
          style={{ width: "100%", height: "100%" }}
        />
        {win.badge ? (
          <div
            style={{
              position: "absolute",
              left: 16,
              bottom: 16,
              padding: "6px 12px",
              borderRadius: 999,
              backgroundColor: "rgba(15,23,42,0.78)",
              color: "#F8FAFC",
              fontSize: 12,
              fontWeight: 600,
              border: "1px solid rgba(255,255,255,0.2)",
            }}
          >
            {win.badge}
          </div>
        ) : null}
      </div>
    );
  }

  if (win.kind === "image" || (win.kind === "browser" && win.image)) {
    const imgRef = win.image || win.src || "";
    return (
      <div
        style={{
          position: "relative",
          flex: 1,
          backgroundColor: "#F8FAFC",
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {imgRef ? (
          <Img
            src={resolvePublicOrUrl(imgRef)}
            style={{ width: "100%", height: "100%", objectFit: "cover" }}
          />
        ) : null}
        {frame >= k2 ? (
          <PointerCursor
            variant="macos"
            x={interpolate(previewDraw, [0, 1], [310, 385])}
            y={interpolate(previewDraw, [0, 1], [156, 198])}
            scale={1}
          />
        ) : null}
      </div>
    );
  }

  if (win.kind === "code") {
    const lines = win.lines ?? [];
    return (
      <div
        style={{
          position: "relative",
          flex: 1,
          backgroundColor: "#0F172A",
          padding: "18px 22px",
          fontFamily: MONO_FONT,
          fontSize: 14.5,
          lineHeight: 1.65,
          color: "#E2E8F0",
          display: "flex",
          flexDirection: "column",
          gap: 6,
        }}
      >
        {lines.map((entry, idx) => {
          const item =
            typeof entry === "string" ? { code: entry, accent: false } : entry;
          return (
            <div key={idx} style={{ display: "flex", gap: 14 }}>
              <span style={{ color: "#475569", userSelect: "none", width: 22 }}>
                {idx + 1}
              </span>
              <span
                style={{
                  color: item.accent ? "var(--ui-400, #60A5FA)" : "#E2E8F0",
                  fontWeight: item.accent ? 600 : 400,
                }}
              >
                {item.code}
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  if (win.kind === "daw") {
    return (
      <div
        style={{
          position: "relative",
          flex: 1,
          backgroundColor: "#1E222A",
          padding: "18px 18px",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        {STEP_LABELS.map((track, rowIdx) => (
          <div
            key={track}
            style={{ display: "flex", alignItems: "center", gap: 12 }}
          >
            <div
              style={{
                width: 118,
                height: 36,
                borderRadius: 7,
                backgroundColor: "#2F3643",
                border: "1px solid #404959",
                display: "flex",
                alignItems: "center",
                padding: "0 12px",
                fontSize: 13,
                fontWeight: 600,
                color: rowIdx === 0 ? "#FDBA74" : "#E2E8F0",
              }}
            >
              {track}
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              {Array.from({ length: 16 }).map((_, stepIdx) => {
                const isGroupB = Math.floor(stepIdx / 4) % 2 === 1;
                const isTargetStep5 = rowIdx === 0 && stepIdx === 4;
                const defaultLit =
                  (rowIdx === 0 && (stepIdx === 0 || stepIdx === 8)) ||
                  (rowIdx === 1 && (stepIdx === 4 || stepIdx === 12)) ||
                  (rowIdx === 2 && stepIdx % 2 === 0);
                const lit = isTargetStep5 ? dawStepActive : defaultLit;
                const bg =
                  isTargetStep5 && dawStepActive
                    ? "#FFFFFF"
                    : lit
                      ? "var(--ui-400, #60A5FA)"
                      : isGroupB
                        ? "#3D4452"
                        : "#2B303B";

                return (
                  <div
                    key={stepIdx}
                    style={{
                      position: "relative",
                      width: 28,
                      height: 36,
                      borderRadius: 5,
                      backgroundColor: bg,
                      border: isTargetStep5
                        ? "2px solid #FB923C"
                        : "1px solid rgba(255,255,255,0.08)",
                      boxShadow:
                        isTargetStep5 && dawStepActive
                          ? "0 0 18px rgba(255,255,255,0.85)"
                          : undefined,
                    }}
                  >
                    {isTargetStep5 ? (
                      <>
                        <div
                          style={{
                            position: "absolute",
                            inset: -9,
                            borderRadius: 10,
                            border: "2px dashed #FB923C",
                            transform: `scale(${pulseRingScale})`,
                          }}
                        />
                        <div
                          style={{
                            position: "absolute",
                            top: -32,
                            left: "50%",
                            transform: "translateX(-50%)",
                            padding: "3px 9px",
                            borderRadius: 999,
                            backgroundColor: "#F97316",
                            color: "#FFFFFF",
                            fontSize: 11,
                            fontWeight: 700,
                            whiteSpace: "nowrap",
                            boxShadow: "0 4px 12px rgba(249,115,22,0.45)",
                          }}
                        >
                          {win.stepTarget || "kick step five"}
                        </div>
                      </>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
        {frame >= k1 && frame < k2 ? (
          <PointerCursor
            variant="accent"
            x={interpolate(frame, [k1, dawStepClickedFrame], [350, 294], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })}
            y={interpolate(frame, [k1, dawStepClickedFrame], [140, 82], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            })}
            scale={0.95}
          />
        ) : null}
      </div>
    );
  }

  // Default: "table" / structured sheet view
  const columns = win.columns ?? [
    "Metric",
    "Value",
    "Channel",
    "Owner",
    "Status",
  ];
  const rows =
    win.rows && win.rows.length > 0
      ? win.rows
      : CREATOR_ROWS.map((r) => [r.name, r.handle, r.niche, r.fit]);

  return (
    <div
      style={{
        flex: 1,
        backgroundColor: isDark ? "#0F172A" : "#FFFFFF",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {win.toast ? (
        <div
          style={{
            margin: "10px 18px 6px",
            padding: "9px 16px",
            borderRadius: 10,
            backgroundColor: "#DCFCE7",
            border: "1px solid #86EFAC",
            color: "#166534",
            fontSize: 13.5,
            fontWeight: 600,
            opacity: frame < k3 ? 0.92 : toastOpacity,
          }}
        >
          {win.toast}
        </div>
      ) : null}
      <div style={{ padding: "8px 18px", fontSize: 13.5 }}>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "44px 1.2fr 1.2fr 1fr 0.7fr",
            backgroundColor: "#F8FAFC",
            borderTop: "1px solid #E2E8F0",
            borderBottom: "1px solid #CBD5E1",
            fontWeight: 600,
            color: "#475569",
            padding: "7px 8px",
          }}
        >
          <span>#</span>
          {columns.slice(0, 4).map((col) => (
            <span key={col}>{col}</span>
          ))}
        </div>
        {rows.slice(0, 7).map((row, rIdx) => (
          <div
            key={rIdx}
            style={{
              display: "grid",
              gridTemplateColumns: "44px 1.2fr 1.2fr 1fr 0.7fr",
              borderBottom: "1px solid #F1F5F9",
              padding: "8px 8px",
              color: "#0F172A",
              backgroundColor: rIdx === 0 ? "var(--ui-50, #EFF6FF)" : "#FFFFFF",
            }}
          >
            <span style={{ color: "#94A3B8" }}>{rIdx + 1}</span>
            <span style={{ fontWeight: 500 }}>{row[0] ?? ""}</span>
            <span style={{ color: "var(--ui-600, #2563EB)" }}>
              {row[1] ?? ""}
            </span>
            <span style={{ color: "#475569" }}>{row[2] ?? ""}</span>
            <span style={{ color: "#16A34A", fontWeight: 600 }}>
              {row[3] ?? ""}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const SpatialDesktopScene: React.FC<{
  readonly scene: SpatialDesktopSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const durationInFrames = useSceneDurationInFrames();

  const k1 = Math.round(durationInFrames * 0.18);
  const k2 = Math.round(durationInFrames * 0.46);
  const k3 = Math.round(durationInFrames * 0.73);

  const smooth = Easing.inOut(Easing.cubic);
  const camX = interpolate(
    frame,
    [0, k1, k1 + 14, k2 - 6, k2 + 12, k3 - 6, k3 + 12, durationInFrames],
    [0, 0, -790, -790, 860, 860, -140, -140],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: smooth },
  );
  const camY = interpolate(
    frame,
    [0, k1, k1 + 14, k2 - 6, k2 + 12, k3 - 6, k3 + 12, durationInFrames],
    [0, 0, 210, 210, 125, 125, -235, -235],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: smooth },
  );
  const camScale = interpolate(
    frame,
    [0, k1, k1 + 14, k2 - 6, k2 + 12, k3 - 6, k3 + 12, durationInFrames],
    [0.98, 1.0, 1.24, 1.24, 1.24, 1.24, 1.14, 1.14],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: smooth },
  );

  const sequoiaOpacity = interpolate(frame, [k1 - 2, k1 + 14], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const dawStepClickedFrame = k1 + 26;
  const dawStepActive = frame >= dawStepClickedFrame;
  const pulseRingScale = 1 + 0.12 * Math.sin(frame * 0.35);

  const previewDraw = interpolate(frame, [k2 + 14, k2 + 34], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  const sheetsToastOpacity = interpolate(frame, [k3 + 16, k3 + 28], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const stageScale = Math.min(width / 1920, height / 1080);
  const customWindows =
    scene.windows && scene.windows.length > 0 ? scene.windows : null;

  // Resolve active chat texts across the 3 desktop focus beats (dynamic windows OR legacy props)
  const beat1Chat = customWindows?.[0]?.chat ?? {
    user: scene.dawUserChat || "acme, help me make music on fl studio",
    reply: scene.dawReplyChat || "on it!",
  };
  const beat2Chat = customWindows?.[1]?.chat ?? {
    user: scene.anatomyUserChat || "acme, what's this muscle called?",
    reply: scene.anatomyReplyChat || "on it!",
  };
  const beat3Chat = customWindows?.[2]?.chat ?? {
    user:
      scene.sheetsUserChat || "acme, find 10 tiktok creators for my business",
    reply: scene.sheetsReplyChat || "on it!",
  };

  return (
    <DotGridCanvas>
      {sfxEnabled ? (
        <>
          <Sequence from={k1 + 20} durationInFrames={12} layout="none">
            <Sfx src={"library/sfx/daw-kick.wav"} volume={0.74} />
          </Sequence>
          <Sequence from={k1 + 26} durationInFrames={12} layout="none">
            <Sfx src={"library/sfx/droplet-pop.wav"} volume={0.68} />
          </Sequence>
          <Sequence from={k2} durationInFrames={16} layout="none">
            <Sfx src={"library/sfx/whoosh.wav"} volume={0.68} />
          </Sequence>
          <Sequence from={k2 + 22} durationInFrames={12} layout="none">
            <Sfx src={"library/sfx/ui-tick.wav"} volume={0.72} />
          </Sequence>
          <Sequence from={k3} durationInFrames={16} layout="none">
            <Sfx src={"library/sfx/whoosh.wav"} volume={0.68} />
          </Sequence>
          <Sequence from={k3 + 18} durationInFrames={22} layout="none">
            <Sfx src={"library/sfx/sky-chime.wav"} volume={0.62} />
          </Sequence>
        </>
      ) : null}

      {/* Establishing Sequoia / AI studio wallpaper fading cleanly into dot canvas */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          opacity: sequoiaOpacity,
          background:
            "linear-gradient(135deg, #E0E7FF 0%, #C7D2FE 28%, #93C5FD 62%, #FDE68A 100%)",
          pointerEvents: "none",
        }}
      >
        <MediaBackdrop imageSrc={scene.wallpaperImage} scale={1.04} />
        {!scene.wallpaperImage ? (
          <svg
            width="100%"
            height="100%"
            viewBox="0 0 1920 1080"
            preserveAspectRatio="none"
          >
            <path
              d="M 0 620 C 420 510 880 710 1380 560 C 1640 480 1820 515 1920 545 L 1920 1080 L 0 1080 Z"
              fill="rgba(255,255,255,0.34)"
            />
            <path
              d="M 0 740 C 520 650 940 820 1440 700 C 1690 640 1840 680 1920 710 L 1920 1080 L 0 1080 Z"
              fill="rgba(167,139,250,0.22)"
            />
          </svg>
        ) : null}
      </div>

      {/* macOS menu bar on overview */}
      <div style={{ opacity: sequoiaOpacity }}>
        <MacOSMenuBar lightText={false} />
      </div>

      {/* Normalized 1920x1080 spatial camera stage */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          top: "50%",
          width: 1920,
          height: 1080,
          transform: `translate(-50%, -50%) scale(${stageScale * camScale}) translate(${camX}px, ${camY}px)`,
          transformOrigin: "center center",
        }}
      >
        {customWindows ? (
          <>
            {[1, 0, 2].map((slotOrder) => {
              const win = customWindows[slotOrder];
              if (!win) return null;
              const slot = WINDOW_SLOTS[slotOrder];
              const isDarkWin = win.kind === "code" || win.kind === "daw";

              return (
                <div
                  key={win.id || `${win.kind}-${slotOrder}`}
                  style={{
                    position: "absolute",
                    left: slot.left,
                    top: slot.top,
                    width: slot.width,
                    height: slot.height,
                    borderRadius: 18,
                    backgroundColor: isDarkWin ? "#1E222A" : "#FFFFFF",
                    border: isDarkWin
                      ? "1px solid rgba(255,255,255,0.14)"
                      : "1px solid rgba(15,23,42,0.12)",
                    boxShadow: "0 28px 72px rgba(15,23,42,0.26)",
                    overflow: "hidden",
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  <div
                    style={{
                      height: 38,
                      backgroundColor: isDarkWin ? "#282D37" : "#F1F5F9",
                      borderBottom: isDarkWin
                        ? "1px solid #373E4C"
                        : "1px solid #E2E8F0",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "0 14px",
                      flexShrink: 0,
                    }}
                  >
                    <div
                      style={{ display: "flex", alignItems: "center", gap: 10 }}
                    >
                      <TrafficLights dark={isDarkWin} />
                      <span
                        style={{
                          marginLeft: 6,
                          fontSize: 13,
                          fontWeight: 600,
                          color: isDarkWin ? "#E2E8F0" : "#334155",
                        }}
                      >
                        {win.title || "Workspace"}
                      </span>
                    </div>
                    {win.badge ? (
                      <span
                        style={{
                          fontSize: 11.5,
                          fontWeight: 600,
                          color: isDarkWin
                            ? "var(--ui-300, #93C5FD)"
                            : "var(--ui-600, #2563EB)",
                        }}
                      >
                        {win.badge}
                      </span>
                    ) : null}
                  </div>
                  <DynamicWindowContent
                    win={win}
                    frame={frame}
                    dawStepActive={dawStepActive}
                    pulseRingScale={pulseRingScale}
                    previewDraw={previewDraw}
                    k1={k1}
                    k2={k2}
                    k3={k3}
                    dawStepClickedFrame={dawStepClickedFrame}
                    toastOpacity={sheetsToastOpacity}
                  />
                </div>
              );
            })}
          </>
        ) : (
          <>
            {/* Legacy Window 1 (Mid-Left): Preview Anatomical Plate */}
            <div
              style={{
                position: "absolute",
                left: 74,
                top: 230,
                width: 590,
                height: 440,
                borderRadius: 18,
                backgroundColor: "#FFFFFF",
                border: "1px solid rgba(15,23,42,0.12)",
                boxShadow: "0 26px 65px rgba(15,23,42,0.2)",
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  height: 36,
                  backgroundColor: "#F1F5F9",
                  borderBottom: "1px solid #E2E8F0",
                  display: "flex",
                  alignItems: "center",
                  padding: "0 14px",
                  gap: 8,
                }}
              >
                <TrafficLights />
                <span
                  style={{
                    marginLeft: 10,
                    fontSize: 13,
                    fontWeight: 600,
                    color: "#334155",
                  }}
                >
                  Preview — anatomy_plate_04.png
                </span>
              </div>
              <div
                style={{
                  position: "relative",
                  height: 404,
                  background:
                    "linear-gradient(180deg, #FAF6EE 0%, #F3ECE0 100%)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <svg width="460" height="350" viewBox="0 0 460 350" fill="none">
                  <path
                    d="M 195 32 C 195 18 245 18 250 40 L 252 96 C 284 114 360 126 392 170 L 408 295 L 62 295 L 78 170 C 110 126 172 114 202 96 Z"
                    fill="#EFE6D5"
                    stroke="#475569"
                    strokeWidth="2.5"
                  />
                  <path
                    d="M 212 58 L 222 142"
                    stroke="#64748B"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 238 56 L 226 142"
                    stroke="#64748B"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 140 156 Q 190 138 224 148 Q 260 138 318 156"
                    stroke="#475569"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                  <path
                    d="M 134 176 Q 186 178 214 205"
                    stroke="#94A3B8"
                    strokeWidth="1.6"
                  />
                  <path
                    d="M 122 198 Q 180 202 214 226"
                    stroke="#94A3B8"
                    strokeWidth="1.6"
                  />
                  <path
                    d="M 326 176 Q 274 178 246 205"
                    stroke="#94A3B8"
                    strokeWidth="1.6"
                  />
                  <path
                    d="M 338 198 Q 280 202 246 226"
                    stroke="#94A3B8"
                    strokeWidth="1.6"
                  />
                  <line
                    x1="202"
                    y1="96"
                    x2={202 + 54 * Math.max(0.2, previewDraw)}
                    y2="118"
                    stroke="#EC4899"
                    strokeWidth="7"
                    strokeLinecap="round"
                    opacity="0.72"
                  />
                </svg>
                {frame >= k2 ? (
                  <PointerCursor
                    variant="macos"
                    x={interpolate(previewDraw, [0, 1], [310, 365])}
                    y={interpolate(previewDraw, [0, 1], [156, 178])}
                    scale={1}
                  />
                ) : null}
              </div>
            </div>

            {/* Legacy Window 2 (Top-Right): FL Studio DAW UI */}
            <div
              style={{
                position: "absolute",
                left: 1120,
                top: 90,
                width: 720,
                height: 410,
                borderRadius: 18,
                backgroundColor: "#1E222A",
                border: "1px solid rgba(255,255,255,0.14)",
                boxShadow: "0 28px 70px rgba(15,23,42,0.34)",
                overflow: "hidden",
                color: "#E2E8F0",
                display: "flex",
                flexDirection: "column",
              }}
            >
              <div
                style={{
                  height: 44,
                  backgroundColor: "#282D37",
                  borderBottom: "1px solid #373E4C",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "0 16px",
                  fontFamily: MONO_FONT,
                  fontSize: 13,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span style={{ color: "#FB923C", fontWeight: 700 }}>
                    {scene.dawTitle || "FL Studio"}
                  </span>
                  <span style={{ color: "#94A3B8" }}>Pattern 1</span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <span
                    style={{
                      backgroundColor: "#151820",
                      padding: "4px 10px",
                      borderRadius: 6,
                      color: "#4ADE80",
                      fontWeight: 700,
                    }}
                  >
                    130.000 BPM
                  </span>
                  <span style={{ color: "#94A3B8" }}>1:01:00</span>
                </div>
              </div>
              <DynamicWindowContent
                win={{ kind: "daw", stepTarget: scene.dawStepTarget }}
                frame={frame}
                dawStepActive={dawStepActive}
                pulseRingScale={pulseRingScale}
                previewDraw={previewDraw}
                k1={k1}
                k2={k2}
                k3={k3}
                dawStepClickedFrame={dawStepClickedFrame}
                toastOpacity={sheetsToastOpacity}
              />
            </div>

            {/* Legacy Window 3 (Bottom Center): Chrome + Google Sheets */}
            <div
              style={{
                position: "absolute",
                left: 420,
                top: 635,
                width: 1080,
                height: 495,
                borderRadius: 18,
                backgroundColor: "#FFFFFF",
                border: "1px solid rgba(15,23,42,0.12)",
                boxShadow: "0 30px 80px rgba(15,23,42,0.22)",
                overflow: "hidden",
                display: "flex",
                flexDirection: "column",
              }}
            >
              <div
                style={{
                  height: 42,
                  backgroundColor: "#E8F0FE",
                  borderBottom: "1px solid #CBD5E1",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "0 18px",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span
                    style={{
                      width: 14,
                      height: 14,
                      borderRadius: 3,
                      backgroundColor: "#16A34A",
                    }}
                  />
                  <span
                    style={{ fontSize: 14, fontWeight: 600, color: "#0F172A" }}
                  >
                    {scene.sheetsTitle || "Acme - Prospect Pipeline"}
                  </span>
                </div>
                <div
                  style={{
                    padding: "5px 12px",
                    borderRadius: 999,
                    backgroundColor: "var(--ui-50, #EFF6FF)",
                    border: "1px solid var(--ui-300, #93C5FD)",
                    color: "var(--ui-700, #1D4ED8)",
                    fontSize: 12,
                    fontWeight: 600,
                  }}
                >
                  Convert to table
                </div>
              </div>
              <DynamicWindowContent
                win={{
                  kind: "table",
                  columns: ["Creator", "Handle", "Focus", "Fit"],
                  toast:
                    scene.sheetsToast ||
                    "Your creator prospect Google Sheet is ready and open in Chrome",
                }}
                frame={frame}
                dawStepActive={dawStepActive}
                pulseRingScale={pulseRingScale}
                previewDraw={previewDraw}
                k1={k1}
                k2={k2}
                k3={k3}
                dawStepClickedFrame={dawStepClickedFrame}
                toastOpacity={sheetsToastOpacity}
              />
            </div>
          </>
        )}

        {/* Center Top Mascot + Prompt Bar anchored inside spatial desktop */}
        <div
          style={{
            position: "absolute",
            left: "50%",
            top: 392,
            transform: "translate(-50%, -50%)",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            opacity: interpolate(frame, [k1 - 4, k1 + 8], [1, 0], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
            pointerEvents: "none",
          }}
        >
          <div style={{ marginBottom: -30, zIndex: 2 }}>
            {scene.mascotImage ? (
              <Img
                src={resolvePublicOrUrl(scene.mascotImage)}
                style={{
                  width: 170,
                  height: 128,
                  objectFit: "contain",
                  filter:
                    "drop-shadow(0 12px 22px color-mix(in srgb, var(--ui-600, #2563EB) 22%, transparent))",
                }}
              />
            ) : (
              <MascotBody
                width={150}
                variant="sky"
                frame={frame}
                showPaws
                pawOffsetY={6}
              />
            )}
          </div>
          <div
            style={{
              padding: "16px 30px",
              borderRadius: 999,
              backgroundColor: "rgba(224,242,254,0.92)",
              border:
                "1.5px solid color-mix(in srgb, var(--ui-400, #60A5FA) 45%, transparent)",
              boxShadow: "0 16px 38px rgba(15,23,42,0.18)",
              fontSize: 20,
              fontWeight: 500,
              color: "#0F172A",
            }}
          >
            {scene.promptHeader || "hey, how can i help you? (^~^)"}
          </div>
        </div>
      </div>

      {/* Beat 1: Window 0 right-side chat */}
      {frame >= k1 + 4 && frame < k2 ? (
        <div
          style={{
            position: "absolute",
            right: 84,
            top: "38%",
            display: "flex",
            flexDirection: "column",
            gap: 16,
            zIndex: 40,
          }}
        >
          <ChatBubblePill
            role="user"
            text={beat1Chat.user}
            frame={frame}
            fps={fps}
            startFrame={k1 + 6}
          />
          <ChatBubblePill
            role="reply"
            text={beat1Chat.reply}
            frame={frame}
            fps={fps}
            startFrame={k1 + 20}
          />
        </div>
      ) : null}

      {/* Beat 2: Window 1 left-side chat */}
      {frame >= k2 + 4 && frame < k3 ? (
        <div
          style={{
            position: "absolute",
            left: 92,
            top: "38%",
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            gap: 16,
            zIndex: 40,
          }}
        >
          <ChatBubblePill
            role="user"
            text={beat2Chat.user}
            frame={frame}
            fps={fps}
            startFrame={k2 + 6}
          />
          <ChatBubblePill
            role="reply"
            text={beat2Chat.reply}
            frame={frame}
            fps={fps}
            startFrame={k2 + 20}
          />
        </div>
      ) : null}

      {/* Beat 3: Window 2 top-right chat */}
      {frame >= k3 + 4 ? (
        <div
          style={{
            position: "absolute",
            right: 80,
            top: "18%",
            display: "flex",
            flexDirection: "column",
            gap: 14,
            zIndex: 40,
          }}
        >
          <ChatBubblePill
            role="user"
            text={beat3Chat.user}
            frame={frame}
            fps={fps}
            startFrame={k3 + 6}
          />
          <ChatBubblePill
            role="reply"
            text={beat3Chat.reply}
            frame={frame}
            fps={fps}
            startFrame={k3 + 18}
          />
        </div>
      ) : null}

      {/* Establishing Dock pinned front-bottom on Overview */}
      <div
        style={{
          position: "absolute",
          left: "50%",
          bottom: 24,
          transform: "translateX(-50%)",
          opacity: sequoiaOpacity,
          zIndex: 35,
          pointerEvents: "none",
        }}
      >
        <MacOSDock scale={stageScale} />
      </div>
    </DotGridCanvas>
  );
};
