import React, { createContext, useContext } from "react";
import { useVideoConfig } from "remotion";
import { DISPLAY_FONT, INTER_FONT, MONO_FONT, SERIF_FONT } from "../../fonts";
import { SAFE, TRACKING, TYPE, type Format } from "./tokens";

/** The colours and fonts every kit component reads. Build it from the product's brand kit. */
export type MotionTheme = {
  paper: string; // background
  surface: string; // cards, sheets
  ink: string; // text
  muted: string; // secondary text
  line: string; // hairlines, tracks
  accent: string; // ONE accent: the word, the active state, the CTA
  accentInk: string; // text on the accent
  radius: number; // card radius at the reference canvas
  display: string; // headline font
  text: string; // body / UI font
  serif: string; // accent words (italic)
  mono: string;
};

export const DEFAULT_THEME: MotionTheme = {
  paper: "#F7F6F3",
  surface: "#FFFFFF",
  ink: "#15171C",
  muted: "#6B6F78",
  line: "#E4E2DD",
  accent: "#3B5BFD",
  accentInk: "#FFFFFF",
  radius: 36,
  display: DISPLAY_FONT,
  text: INTER_FONT,
  serif: SERIF_FONT,
  mono: MONO_FONT,
};

const ThemeContext = createContext<MotionTheme>(DEFAULT_THEME);

export const ThemeProvider: React.FC<{
  readonly theme: Partial<MotionTheme>;
  readonly children: React.ReactNode;
}> = ({ theme, children }) => (
  <ThemeContext.Provider value={{ ...DEFAULT_THEME, ...theme }}>
    {children}
  </ThemeContext.Provider>
);

export const useTheme = (): MotionTheme => useContext(ThemeContext);

/** A theme from public/brands/<key>/brand.json (colours.{accent,ink,background}.hex). */
export function themeFromBrandKit(
  kit: {
    colors?: {
      accent?: { hex?: string };
      ink?: { hex?: string };
      background?: { hex?: string };
    };
  },
  extra: Partial<MotionTheme> = {},
): Partial<MotionTheme> {
  const ink = kit.colors?.ink?.hex;
  const paper = kit.colors?.background?.hex;
  const accent = kit.colors?.accent?.hex;
  return {
    ...(ink
      ? {
          ink,
          muted: mixHex(ink, paper ?? "#FFFFFF", 0.45),
          line: mixHex(ink, paper ?? "#FFFFFF", 0.88),
        }
      : {}),
    ...(paper ? { paper } : {}),
    ...(accent ? { accent } : {}),
    ...extra,
  };
}

/** Blend two #RRGGBB colours (t = 0 → a, 1 → b). */
export function mixHex(a: string, b: string, t: number): string {
  const p = (h: string) =>
    [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return `#${x
    .map((v, i) =>
      Math.round(v + (y[i] - v) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** #RRGGBB with an alpha (0–1) as #RRGGBBAA. */
export const alpha = (hex: string, a: number): string =>
  `${hex.slice(0, 7)}${Math.round(Math.max(0, Math.min(1, a)) * 255)
    .toString(16)
    .padStart(2, "0")}`;

/**
 * Format-aware layout: which aspect this render is, a px scaler from the reference canvas
 * (1080 wide portrait/square, 1920 wide landscape), the safe area, and the type scale.
 */
export function useFormat() {
  const { width, height } = useVideoConfig();
  const r = width / height;
  const format: Format =
    r < 0.7 ? "9:16" : r < 0.9 ? "4:5" : r < 1.2 ? "1:1" : "16:9";
  const k = format === "16:9" ? width / 1920 : width / 1080;
  const s = (px: number): number => px * k;
  const safe = SAFE[format];
  const type = TYPE[format];
  return {
    format,
    vertical: height > width,
    width,
    height,
    s,
    safe: {
      top: s(safe.top),
      bottom: s(safe.bottom),
      left: s(safe.left),
      right: s(safe.right),
    },
    /** The usable box inside the safe area. */
    box: {
      x: s(safe.left),
      y: s(safe.top),
      w: width - s(safe.left) - s(safe.right),
      h: height - s(safe.top) - s(safe.bottom),
    },
    type: Object.fromEntries(
      Object.entries(type).map(([key, v]) => [key, s(v)]),
    ) as Record<keyof typeof type, number>,
    tracking: TRACKING,
  };
}
