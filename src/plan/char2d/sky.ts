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

/** The glow colour, or "none": a hex colour as given, an off word turns it off, anything else the preset's glow. */
export const skyGlow = (glow: string, preset: string): string => {
  const g = glow.trim().toLowerCase();
  if (OFF.has(g)) return "none";
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/.test(g) ? g : preset;
};
