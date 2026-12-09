import React from "react";
import {
  Easing,
  interpolate,
  Sequence,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Sfx } from "../kit/audio/mix";
import { useBrand, BrandMark } from "../brand";
import { DotGridCanvas, PointerCursor } from "../kit/components/MacOSChrome";
import { INTER_FONT } from "../fonts";
import { useSceneDurationInFrames } from "../sceneContext";
import type { ResolvedPalette } from "../theme";
import type { FinderInfoSceneData } from "../types";

/**
 * A Finder window on a product's drive: the cursor right-clicks one item, opens Get Info, and a
 * marker sweeps the info row that proves the claim (e.g. "Zero bytes on disk").
 * Proves file/storage claims with the macOS UI viewers already trust.
 */

const ease = Easing.inOut(Easing.cubic);
const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

const FolderIcon: React.FC<{
  readonly size: number;
  readonly file?: boolean;
}> = ({ size, file }) =>
  file ? (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <path
        d="M7 3h12l7 7v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"
        fill="#F3F4F6"
        stroke="#C7CBD1"
      />
      <path d="M19 3v7h7" fill="#E5E7EB" stroke="#C7CBD1" />
      <rect x="10" y="17" width="12" height="7" rx="1.5" fill="#94A3B8" />
    </svg>
  ) : (
    <svg width={size} height={size} viewBox="0 0 32 32">
      <path
        d="M2 8.5A2.5 2.5 0 0 1 4.5 6H12l3 3h12.5A2.5 2.5 0 0 1 30 11.5V25a2.5 2.5 0 0 1-2.5 2.5h-23A2.5 2.5 0 0 1 2 25z"
        fill="#5AB2F7"
      />
      <path
        d="M2 12.5A2.5 2.5 0 0 1 4.5 10h23a2.5 2.5 0 0 1 2.5 2.5V25a2.5 2.5 0 0 1-2.5 2.5h-23A2.5 2.5 0 0 1 2 25z"
        fill="#8FD0FF"
      />
    </svg>
  );

const DriveIcon: React.FC<{
  readonly size: number;
  readonly color: string;
}> = ({ size, color }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <rect
      x="3"
      y="7"
      width="18"
      height="10"
      rx="2.5"
      stroke={color}
      strokeWidth="1.8"
    />
    <circle cx="16.5" cy="12" r="1.3" fill={color} />
  </svg>
);

export const FinderInfoScene: React.FC<{
  readonly scene: FinderInfoSceneData;
  readonly palette: ResolvedPalette;
  readonly sfxEnabled?: boolean;
}> = ({ scene, sfxEnabled = true }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const D = useSceneDurationInFrames();
  const brand = useBrand();
  const stage = Math.min(width / 1920, height / 1080);

  const drive = scene.drive || brand.name || "Drive";
  const items = scene.items.slice(0, 7);
  const targetIdx = Math.max(
    0,
    items.findIndex((i) => i.name === scene.target),
  );
  const rows = [
    [
      "Kind",
      scene.info.kind ??
        (items[targetIdx]?.kind === "file" ? "Document" : "Folder"),
    ],
    ["Size", scene.info.size],
    ["On disk", scene.info.onDisk],
    ["Where", scene.info.where ?? drive],
    ...(scene.info.extra ?? []),
  ].filter(([, v]) => v) as [string, string][];
  const hiKey = scene.highlight ?? "On disk";

  // Timeline (fractions of the scene): window in → cursor to row → menu → Get Info → highlight.
  const f = (x: number) => Math.round(D * x);
  const tIn = f(0.16);
  const tCursor0 = f(0.18);
  const tRightClick = f(0.32);
  const tMenuClick = f(0.42);
  const tPanel = tMenuClick + 2;
  const tSweep0 = f(0.6);
  const tSweep1 = Math.min(D - 4, f(0.78));

  const winIn = interpolate(frame, [0, tIn], [0, 1], {
    ...clamp,
    easing: Easing.out(Easing.cubic),
  });
  const menuOpen = interpolate(
    frame,
    [tRightClick, tRightClick + 5, tMenuClick, tMenuClick + 4],
    [0, 1, 1, 0],
    clamp,
  );
  const panelIn = interpolate(
    frame,
    [tPanel, tPanel + Math.round(fps * 0.45)],
    [0, 1],
    { ...clamp, easing: Easing.out(Easing.back(1.1)) },
  );
  const sweep = interpolate(frame, [tSweep0, tSweep1], [0, 1], {
    ...clamp,
    easing: ease,
  });
  const push = interpolate(frame, [tSweep0 - 6, D], [0, 1], {
    ...clamp,
    easing: Easing.inOut(Easing.sin),
  });

  // Layout in 1920×1080 stage units.
  const win = { x: 200, y: 200, w: 1060, h: 640 };
  const rowH = 58;
  const listTop = win.y + 52 + 44;
  const targetY = listTop + rowH * targetIdx + rowH / 2;
  const panel = { x: 1110, y: 150, w: 500, h: 600 };

  // Cursor path: from lower right to the target row, then to "Get Info" in the menu, then away.
  const menu = { x: 560, y: targetY + 10 };
  const cx = interpolate(
    frame,
    [
      tCursor0,
      tRightClick - 4,
      tRightClick + 6,
      tMenuClick - 2,
      tMenuClick + 14,
    ],
    [1400, 520, 520, menu.x + 60, menu.x + 120],
    { ...clamp, easing: ease },
  );
  const cy = interpolate(
    frame,
    [
      tCursor0,
      tRightClick - 4,
      tRightClick + 6,
      tMenuClick - 2,
      tMenuClick + 14,
    ],
    [900, targetY, targetY, menu.y + 22 + 36 * 2, menu.y + 260],
    { ...clamp, easing: ease },
  );
  const cursorOn = frame >= tCursor0 && frame < tPanel + 16;

  const zoom = 1.14 + 0.72 * push;
  const hiRow = rows.findIndex(([k]) => k === hiKey);
  const originY = panel.y + 190 + 58 * Math.max(0, hiRow);
  // Camera: frame the window + panel at first, then bring the highlighted row toward the centre.
  const focusX = 905 + (panel.x + panel.w / 2 - 905) * push;
  const focusY = 500 + (originY - 500) * push;
  const camX = 960 - zoom * focusX;
  const camY = 540 + 20 * push - zoom * focusY;
  const accent = "var(--ui-500, #3B82F6)";

  return (
    <DotGridCanvas>
      {sfxEnabled ? (
        <>
          <Sequence from={2} durationInFrames={16} layout="none">
            <Sfx src="library/sfx/whoosh.wav" volume={0.5} />
          </Sequence>
          <Sequence from={tRightClick} durationInFrames={8} layout="none">
            <Sfx src="library/sfx/click.wav" volume={0.7} />
          </Sequence>
          <Sequence from={tMenuClick} durationInFrames={8} layout="none">
            <Sfx src="library/sfx/click.wav" volume={0.7} />
          </Sequence>
          <Sequence from={tPanel} durationInFrames={14} layout="none">
            <Sfx src="library/sfx/pop.wav" volume={0.6} />
          </Sequence>
          <Sequence
            from={Math.max(0, tSweep0 - 2)}
            durationInFrames={22}
            layout="none"
          >
            <Sfx src="library/sfx/marker-zip.wav" volume={0.72} />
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
          transform: `scale(${stage}) translate(${camX}px, ${camY}px) scale(${zoom})`,
          transformOrigin: "0 0",
          fontFamily: INTER_FONT,
        }}
      >
        {/* Finder window */}
        <div
          style={{
            position: "absolute",
            left: win.x,
            top: win.y,
            width: win.w,
            height: win.h,
            borderRadius: 18,
            background: "#FFFFFF",
            border: "1px solid rgba(15,23,42,0.12)",
            boxShadow: "0 40px 90px rgba(15,23,42,0.18)",
            overflow: "hidden",
            opacity: winIn,
            transform: `translateY(${(1 - winIn) * 60}px) scale(${0.94 + 0.06 * winIn})`,
            display: "flex",
          }}
        >
          {/* Sidebar */}
          <div
            style={{
              width: 250,
              background: "#F3F4F6",
              borderRight: "1px solid #E5E7EB",
              padding: "18px 14px",
            }}
          >
            <div style={{ display: "flex", gap: 8, marginBottom: 26 }}>
              {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => (
                <span
                  key={c}
                  style={{
                    width: 13,
                    height: 13,
                    borderRadius: 7,
                    background: c,
                  }}
                />
              ))}
            </div>
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: "#9CA3AF",
                margin: "0 0 8px 8px",
              }}
            >
              Favorites
            </div>
            {(
              scene.sidebar ?? ["Recents", "Desktop", "Documents", "Downloads"]
            ).map((s) => (
              <div
                key={s}
                style={{ fontSize: 17, color: "#374151", padding: "7px 10px" }}
              >
                {s}
              </div>
            ))}
            <div
              style={{
                fontSize: 13,
                fontWeight: 600,
                color: "#9CA3AF",
                margin: "20px 0 8px 8px",
              }}
            >
              Locations
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                fontSize: 17,
                fontWeight: 600,
                color: "#111827",
                padding: "8px 10px",
                borderRadius: 8,
                background: "rgba(15,23,42,0.08)",
              }}
            >
              {brand.logo ? (
                <BrandMark size={34} color="#111827" />
              ) : (
                <DriveIcon size={22} color="#111827" />
              )}
              {drive}
            </div>
          </div>

          {/* List */}
          <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
            <div
              style={{
                height: 52,
                display: "flex",
                alignItems: "center",
                padding: "0 22px",
                gap: 14,
                borderBottom: "1px solid #EEF0F3",
              }}
            >
              <span style={{ color: "#9CA3AF", fontSize: 20 }}>‹ ›</span>
              <span style={{ fontSize: 18, fontWeight: 700, color: "#111827" }}>
                {scene.windowTitle ?? drive}
              </span>
            </div>
            <div
              style={{
                height: 44,
                display: "flex",
                alignItems: "center",
                padding: "0 22px",
                fontSize: 13,
                color: "#9CA3AF",
                borderBottom: "1px solid #EEF0F3",
              }}
            >
              <span style={{ flex: 1 }}>Name</span>
              <span style={{ width: 150, textAlign: "right" }}>Size</span>
              <span style={{ width: 170, textAlign: "right" }}>On disk</span>
            </div>
            {items.map((it, i) => {
              const appear = interpolate(
                frame,
                [tIn * 0.5 + i * 2, tIn * 0.5 + i * 2 + 8],
                [0, 1],
                clamp,
              );
              const selected = i === targetIdx && frame >= tRightClick;
              return (
                <div
                  key={it.name}
                  style={{
                    height: rowH,
                    display: "flex",
                    alignItems: "center",
                    padding: "0 22px",
                    gap: 14,
                    fontSize: 21,
                    color: selected ? "#FFFFFF" : "#111827",
                    background: selected
                      ? accent
                      : i % 2
                        ? "#FAFAFB"
                        : "#FFFFFF",
                    borderRadius: selected ? 8 : 0,
                    margin: selected ? "0 8px" : 0,
                    opacity: appear,
                  }}
                >
                  <FolderIcon size={28} file={it.kind === "file"} />
                  <span style={{ flex: 1, fontWeight: 500 }}>{it.name}</span>
                  <span
                    style={{ width: 150, textAlign: "right", opacity: 0.85 }}
                  >
                    {it.size}
                  </span>
                  <span
                    style={{ width: 170, textAlign: "right", opacity: 0.85 }}
                  >
                    {it.onDisk ?? "Zero bytes"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Context menu */}
        {menuOpen > 0.01 ? (
          <div
            style={{
              position: "absolute",
              left: menu.x,
              top: menu.y,
              width: 230,
              padding: 6,
              borderRadius: 10,
              background: "rgba(255,255,255,0.96)",
              border: "1px solid rgba(15,23,42,0.12)",
              boxShadow: "0 18px 40px rgba(15,23,42,0.2)",
              opacity: menuOpen,
              fontSize: 16,
              color: "#111827",
            }}
          >
            {[
              "Open",
              "Open in New Tab",
              "Get Info",
              "Rename",
              "Duplicate",
              "Copy",
            ].map((m) => (
              <div
                key={m}
                style={{
                  padding: "7px 12px",
                  borderRadius: 6,
                  background:
                    m === "Get Info" && frame >= tMenuClick - 8
                      ? accent
                      : "transparent",
                  color:
                    m === "Get Info" && frame >= tMenuClick - 8
                      ? "#FFFFFF"
                      : "#111827",
                }}
              >
                {m}
              </div>
            ))}
          </div>
        ) : null}

        {/* Get Info panel */}
        {panelIn > 0.001 ? (
          <div
            style={{
              position: "absolute",
              left: panel.x,
              top: panel.y,
              width: panel.w,
              borderRadius: 18,
              background: "#FFFFFF",
              border: "1px solid rgba(15,23,42,0.12)",
              boxShadow: "0 44px 100px rgba(15,23,42,0.24)",
              opacity: Math.min(1, panelIn * 1.4),
              transform: `translateX(${(1 - panelIn) * 80}px) scale(${0.9 + 0.1 * panelIn})`,
              overflow: "hidden",
            }}
          >
            <div
              style={{
                height: 44,
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "0 16px",
                borderBottom: "1px solid #EEF0F3",
              }}
            >
              {["#FF5F57", "#FEBC2E", "#28C840"].map((c) => (
                <span
                  key={c}
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 6,
                    background: c,
                  }}
                />
              ))}
              <span
                style={{
                  marginLeft: 12,
                  fontSize: 15,
                  fontWeight: 600,
                  color: "#6B7280",
                }}
              >
                {items[targetIdx]?.name} Info
              </span>
            </div>
            <div
              style={{
                display: "flex",
                gap: 16,
                alignItems: "center",
                padding: "22px 24px 18px",
              }}
            >
              <FolderIcon size={64} file={items[targetIdx]?.kind === "file"} />
              <div>
                <div
                  style={{ fontSize: 24, fontWeight: 700, color: "#111827" }}
                >
                  {items[targetIdx]?.name}
                </div>
                <div style={{ fontSize: 17, color: "#6B7280" }}>
                  {items[targetIdx]?.size}
                </div>
              </div>
            </div>
            <div style={{ padding: "4px 24px 26px" }}>
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 700,
                  color: "#9CA3AF",
                  margin: "4px 0 6px",
                }}
              >
                General
              </div>
              {rows.map(([k, v], i) => {
                const rowIn = interpolate(
                  frame,
                  [tPanel + 4 + i * 3, tPanel + 12 + i * 3],
                  [0, 1],
                  clamp,
                );
                const isHi = k === hiKey;
                return (
                  <div
                    key={k}
                    style={{
                      display: "flex",
                      gap: 14,
                      padding: "10px 0",
                      borderTop: i ? "1px solid #F1F2F4" : "none",
                      opacity: rowIn,
                      fontSize: 18,
                    }}
                  >
                    <span
                      style={{
                        width: 92,
                        color: "#6B7280",
                        textAlign: "right",
                        flexShrink: 0,
                      }}
                    >
                      {k}:
                    </span>
                    <span
                      style={{
                        position: "relative",
                        color: "#111827",
                        fontWeight: isHi ? 600 : 400,
                      }}
                    >
                      {isHi ? (
                        <span
                          style={{
                            position: "absolute",
                            inset: "-3px -6px",
                            borderRadius: 6,
                            background:
                              "linear-gradient(90deg, rgba(254,240,138,0.95), rgba(253,224,71,0.92))",
                            clipPath: `inset(0 ${(1 - sweep) * 100}% 0 0)`,
                          }}
                        />
                      ) : null}
                      <span style={{ position: "relative" }}>{v}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      {cursorOn ? (
        <PointerCursor
          variant="macos"
          x={(width - 1920 * stage) / 2 + (camX + zoom * cx) * stage}
          y={(height - 1080 * stage) / 2 + (camY + zoom * cy) * stage}
          scale={stage * 1.4}
        />
      ) : null}
    </DotGridCanvas>
  );
};
