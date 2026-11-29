export const REEL_WIDTH = 1080;
export const REEL_HEIGHT = 1920;
export const REEL_FPS = 30;

// Safe zone boundaries for vertical social UI (top 12% = 230.4px, bottom 15% = 288px)
export const SAFE_TOP = 240;
export const SAFE_BOTTOM = 296;
export const SAFE_SIDE = 80;
export const CONTENT_WIDTH = REEL_WIDTH - SAFE_SIDE * 2; // 920px

// Non-overlapping vertical bands inside the safe zone
export const HEADER_TOP = SAFE_TOP; // 240px
export const HEADER_HEIGHT = 82; // 240..322px

export const STAGE_TOP = 342;
export const STAGE_HEIGHT = 830; // 342..1172px

// Captions centered at 70% of 1920px (1344px), strictly above 1632px (85%)
export const CAPTION_CENTER_Y = Math.round(REEL_HEIGHT * 0.7); // 1344px
export const CAPTION_TOP = 1196;
export const CAPTION_MAX_HEIGHT = 296; // 1196..1492px, center = 1344px, < 1632px (bottom 15%)

export const THEME = {
  background: "#080A0F",
  surface: "#10141F",
  surfaceElevated: "#161C2B",
  border: "rgba(255, 255, 255, 0.10)",
  borderStrong: "rgba(255, 255, 255, 0.18)",
  textPrimary: "#F8FAFC",
  textSecondary: "#94A3B8",
  textMuted: "#64748B",
  defaultAccent: "#38BDF8",
  diffAddBg: "rgba(34, 197, 94, 0.14)",
  diffAddBorder: "#22C55E",
  diffAddText: "#86EFAC",
  diffRemoveBg: "rgba(239, 68, 68, 0.14)",
  diffRemoveBorder: "#EF4444",
  diffRemoveText: "#FCA5A5",
} as const;

export function hexToRgba(hex: string, alpha: number): string {
  const cleaned = hex.replace("#", "").trim();
  const full =
    cleaned.length === 3
      ? cleaned
          .split("")
          .map((c) => c + c)
          .join("")
      : cleaned;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return `rgba(56, 189, 248, ${alpha})`;
  }
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
