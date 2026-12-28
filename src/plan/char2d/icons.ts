// prop.icon names: our own drawn icons first, then any of Lucide's ~2,200 open icons (ISC licence), looked up loosely.
import { icons } from "lucide-react";

export type IconPick =
  { own: string; lucide?: undefined } | { lucide: string; own?: undefined };

const pascal = (words: string[]) =>
  words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");

/** An icon for any name a writer gives: "solar panel", "Solar-Panel" and "solar_panel" all find SolarPanel. */
export function resolveIcon(name: unknown, own: readonly string[]): IconPick {
  const words =
    typeof name === "string"
      ? name
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter(Boolean)
      : [];
  if (!words.length) return { own: "lightbulb" };
  const joined = words.join("-");
  if (own.includes(joined)) return { own: joined };
  if (Object.hasOwn(icons, pascal(words))) return { lucide: pascal(words) };
  // one word at a time, the last first ("mountain house" -> house): the noun usually ends the name
  for (const w of [...words].reverse()) {
    if (own.includes(w)) return { own: w };
    if (Object.hasOwn(icons, pascal([w]))) return { lucide: pascal([w]) };
  }
  // shortcut: no synonyms ("pump" -> the shortest icon holding "water"); a writer should use the real icon names
  const holding = Object.keys(icons)
    .filter((k) =>
      words.some((w) => w.length > 2 && k.toLowerCase().includes(w)),
    )
    .sort((a, b) => a.length - b.length || a.localeCompare(b));
  return holding.length ? { lucide: holding[0] } : { own: "lightbulb" };
}

/** Lucide's icons as plain names ("solar-panel"), for a writer's catalog. */
export const lucideNames = (): string[] =>
  Object.keys(icons).map((k) =>
    k.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase(),
  );
