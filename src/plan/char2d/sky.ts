/** bg.sky presets and the glow rule, kept free of React so `node --test` runs them (scripts/plan/char2d.test.mjs). */

/**
 * top, bottom, and what an unset `stars` (-1), `body` ("") and `glow` ("") mean for the preset: no stars in
 * daylight; a glow behind the figures on the darker skies, so a dark silhouette still reads against them.
 */
export const SKIES: Record<string, [string, string, number, string, string]> = {
  dusk: ["#1C1A3A", "#E59A63", 60, "moon", "#F0A060"],
  night: ["#05060F", "#252A4A", 120, "moon", "#6470B8"],
  dawn: ["#3B3F6B", "#F2C6A0", 12, "sun", "#F7D2A8"],
  day: ["#7FB2E5", "#E8F1F8", 0, "sun", "none"],
};

const OFF = new Set(["none", "off", "false", "no", "0"]);

/**
 * The glow colour, or "none": false, 0, null or an off word turns it off; unset or blank is the preset's glow; any
 * other string is a CSS colour used as written (as `top`, `bottom` and `ground` are), unless `isColour` rejects it
 * (the layer passes CSS.supports), then the preset: an unknown word must not paint a black halo.
 */
export const skyGlow = (
  glow: unknown,
  preset: string,
  isColour: (c: string) => boolean = () => true,
): string => {
  if (glow === false || glow === 0 || glow === null) return "none";
  const g = typeof glow === "string" ? glow.trim() : "";
  if (OFF.has(g.toLowerCase())) return "none";
  return g && isColour(g) ? g : preset;
};

/** bg.sky's params: the defaulted ones, but `glow` as the plan wrote it (the defaults step turns false into ""). */
export const skyParams = (
  defaulted: Record<string, unknown>,
  raw: Record<string, unknown>,
): Record<string, unknown> =>
  Object.hasOwn(raw, "glow") ? { ...defaulted, glow: raw.glow } : defaulted;
