import type { AspectRatioPreset, SceneSurface, ThemePresetName } from "./types";

export const REEL_WIDTH = 1080;
export const REEL_HEIGHT = 1920;
export const WIDESCREEN_WIDTH = 1920;
export const WIDESCREEN_HEIGHT = 1080;
export const REEL_FPS = 30;

export function getCanvasDimensions(aspect?: AspectRatioPreset): {
  width: number;
  height: number;
} {
  if (aspect === "16:9") {
    return { width: WIDESCREEN_WIDTH, height: WIDESCREEN_HEIGHT };
  }
  return { width: REEL_WIDTH, height: REEL_HEIGHT };
}

export const CLOUD_OS_TOKENS = {
  skyTop: "#38A3FF",
  skyMid: "#57B9FF",
  skyHorizon: "#8AD4FF",
  studioCanvas: "#FAFAFC",
  studioDot: "#D4DAE3",
  studioGrid: "#E2E8F0",
  notesPaper: "#FDFFF6",
  notesHeader: "#EBECC9",
  notesMark: "#FEF08A",
  notesMuted: "#9CA3AF",
  notesInk: "#111827",
  cursorBlue: "#3B82F6",
  cursorSky: "#60A5FA",
  replyPeach: "#FDBA74",
  darkCanvas: "#08090C",
  darkPanel: "#12141A",
  outroCobalt: "#2563EB",
  outroRoyal: "#1D4ED8",
  outroObsidian: "#0F172A",
  outroSoftTint: "#EFF4FF",
} as const;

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

export type ResolvedPalette = {
  mode: SceneSurface;
  isLight: boolean;
  background: string;
  card: string;
  cardElevated: string;
  border: string;
  borderStrong: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  onAccent: string;
  captionBg: string;
  captionBorder: string;
  captionText: string;
  captionMutedText: string;
  gridLine: string;
  diffAddBg: string;
  diffAddBorder: string;
  diffAddText: string;
  diffRemoveBg: string;
  diffRemoveBorder: string;
  diffRemoveText: string;
};

type ThemePresetSpec = {
  defaultSurface: SceneSurface;
  defaultAccent: string;
  darkBg: string;
  darkCard: string;
  darkCardElevated: string;
  paperBg: string;
  lightBg: string;
};

export const THEME_PRESETS: Record<ThemePresetName, ThemePresetSpec> = {
  midnight: {
    defaultSurface: "dark",
    defaultAccent: "#38BDF8",
    darkBg: "#080A0F",
    darkCard: "#10141F",
    darkCardElevated: "#161C2B",
    paperBg: "#F4EFE6",
    lightBg: "#F8FAFC",
  },
  editorial: {
    defaultSurface: "paper",
    defaultAccent: "#EA580C",
    darkBg: "#111215",
    darkCard: "#191B20",
    darkCardElevated: "#22252C",
    paperBg: "#F4EFE6",
    lightBg: "#FAF8F5",
  },
  neon: {
    defaultSurface: "dark",
    defaultAccent: "#A855F7",
    darkBg: "#06050D",
    darkCard: "#100D1D",
    darkCardElevated: "#19142B",
    paperBg: "#F5F3FF",
    lightBg: "#F8FAFC",
  },
  emerald: {
    defaultSurface: "dark",
    defaultAccent: "#22C55E",
    darkBg: "#050A07",
    darkCard: "#0C1510",
    darkCardElevated: "#132018",
    paperBg: "#F2F5F0",
    lightBg: "#F8FAFC",
  },
  "studio-light": {
    defaultSurface: "light",
    defaultAccent: "#2563EB",
    darkBg: "#0B0F17",
    darkCard: "#121824",
    darkCardElevated: "#1B2435",
    paperBg: "#F4EFE6",
    lightBg: "#F8FAFC",
  },
};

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

function hexRgb(hex: string): [number, number, number] | null {
  const cleaned = hex.replace("#", "").trim();
  const full =
    cleaned.length === 3
      ? cleaned
          .split("")
          .map((c) => c + c)
          .join("")
      : cleaned;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ];
}

export function isLightHex(hex: string): boolean {
  const rgb = hexRgb(hex);
  if (!rgb) return false;
  const [r, g, b] = rgb;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62;
}

/** WCAG 2 relative luminance (0 black .. 1 white); unparseable colours count as black. */
function relativeLuminance(hex: string): number {
  const [r, g, b] = (hexRgb(hex) ?? [0, 0, 0]).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [relativeLuminance(a), relativeLuminance(b)].sort(
    (x, y) => y - x,
  );
  return (hi + 0.05) / (lo + 0.05);
}

/** Black shade under white text over footage: 4.5:1 even over white footage (WCAG AA, any text size). */
export const SHADE_ALPHA = 0.62;

/** Text on this fill should be dark: white falls under WCAG's 3:1 for large text (button and chip labels are large and bold). */
export function needsDarkText(fill: string): boolean {
  return contrastRatio("#FFFFFF", fill) < 3;
}

export function resolvePalette(options: {
  theme?: ThemePresetName;
  accent?: string;
  surface?: SceneSurface;
}): ResolvedPalette {
  const preset =
    THEME_PRESETS[options.theme ?? "midnight"] ?? THEME_PRESETS.midnight;
  const baseAccent = options.accent?.trim() || preset.defaultAccent;
  const mode = options.surface ?? preset.defaultSurface;
  const onAccent = needsDarkText(baseAccent) ? "#090D16" : "#F8FAFC";

  if (mode === "accent") {
    const lightAccent = needsDarkText(baseAccent);
    const ink = lightAccent ? "#0B0F17" : "#FFFFFF";
    const subInk = lightAccent
      ? "rgba(11,15,23,0.75)"
      : "rgba(255,255,255,0.82)";
    const contrastAccent = lightAccent ? "#0B0F17" : "#FFFFFF";
    return {
      mode,
      isLight: lightAccent,
      background: baseAccent,
      card: lightAccent ? "rgba(255,255,255,0.78)" : "rgba(10,14,22,0.72)",
      cardElevated: lightAccent
        ? "rgba(255,255,255,0.92)"
        : "rgba(15,20,32,0.88)",
      border: lightAccent ? "rgba(15,23,42,0.16)" : "rgba(255,255,255,0.22)",
      borderStrong: lightAccent
        ? "rgba(15,23,42,0.3)"
        : "rgba(255,255,255,0.36)",
      textPrimary: ink,
      textSecondary: subInk,
      textMuted: lightAccent ? "rgba(11,15,23,0.58)" : "rgba(255,255,255,0.65)",
      accent: contrastAccent,
      onAccent: baseAccent,
      captionBg: "rgba(9, 13, 22, 0.86)",
      captionBorder: "rgba(255, 255, 255, 0.25)",
      captionText: "#F8FAFC",
      captionMutedText: "rgba(248, 250, 252, 0.72)",
      gridLine: lightAccent ? "rgba(15,23,42,0.06)" : "rgba(255,255,255,0.08)",
      diffAddBg: "rgba(34, 197, 94, 0.18)",
      diffAddBorder: "#16A34A",
      diffAddText: "#DCFCE7",
      diffRemoveBg: "rgba(239, 68, 68, 0.18)",
      diffRemoveBorder: "#DC2626",
      diffRemoveText: "#FEE2E2",
    };
  }

  if (mode === "light" || mode === "paper") {
    const bg = mode === "paper" ? preset.paperBg : preset.lightBg;
    return {
      mode,
      isLight: true,
      background: bg,
      card: "#FFFFFF",
      cardElevated: mode === "paper" ? "#EFE8DB" : "#F1F5F9",
      border: "rgba(15, 23, 42, 0.11)",
      borderStrong: "rgba(15, 23, 42, 0.20)",
      textPrimary: "#0F172A",
      textSecondary: "#475569",
      textMuted: "#64748B",
      accent: baseAccent,
      onAccent,
      captionBg: "rgba(15, 23, 42, 0.90)",
      captionBorder: hexToRgba(baseAccent, 0.35),
      captionText: "#F8FAFC",
      captionMutedText: "rgba(248, 250, 252, 0.72)",
      gridLine: "rgba(15, 23, 42, 0.045)",
      diffAddBg: "rgba(22, 163, 74, 0.12)",
      diffAddBorder: "#16A34A",
      diffAddText: "#15803D",
      diffRemoveBg: "rgba(220, 38, 38, 0.12)",
      diffRemoveBorder: "#DC2626",
      diffRemoveText: "#B91C1C",
    };
  }

  return {
    mode: "dark",
    isLight: false,
    background: preset.darkBg,
    card: preset.darkCard,
    cardElevated: preset.darkCardElevated,
    border: "rgba(255, 255, 255, 0.10)",
    borderStrong: "rgba(255, 255, 255, 0.18)",
    textPrimary: "#F8FAFC",
    textSecondary: "#94A3B8",
    textMuted: "#64748B",
    accent: baseAccent,
    onAccent,
    captionBg: "rgba(10, 14, 24, 0.88)",
    captionBorder: hexToRgba(baseAccent, 0.3),
    captionText: "#F8FAFC",
    captionMutedText: "rgba(248, 250, 252, 0.72)",
    gridLine: "rgba(255, 255, 255, 0.035)",
    diffAddBg: THEME.diffAddBg,
    diffAddBorder: THEME.diffAddBorder,
    diffAddText: THEME.diffAddText,
    diffRemoveBg: THEME.diffRemoveBg,
    diffRemoveBorder: THEME.diffRemoveBorder,
    diffRemoveText: THEME.diffRemoveText,
  };
}
