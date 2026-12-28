// prop.icon names: our own drawn icons first, then any of Lucide's open icons (ISC licence), looked up loosely.
import * as lucide from "lucide-react";

export type IconPick =
  { own: string; lucide?: undefined } | { lucide: string; own?: undefined };

// every icon component Lucide exports, its aliases too ("Home" for House); not its helpers or the *Icon/Lucide* twins
export const LUCIDE: Record<
  string,
  React.ComponentType<Record<string, unknown>>
> = Object.fromEntries(
  Object.entries(lucide).filter(
    ([k, v]) =>
      /^[A-Z]/.test(k) &&
      k !== "Icon" &&
      !k.startsWith("Lucide") &&
      !k.endsWith("Icon") &&
      typeof v === "object" &&
      v !== null,
  ),
) as Record<string, React.ComponentType<Record<string, unknown>>>;

const pascal = (words: string[]) =>
  words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");
const wordsOf = (k: string) =>
  k.split(/(?=[A-Z0-9])/).map((w) => w.toLowerCase());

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
  if (Object.hasOwn(LUCIDE, pascal(words))) return { lucide: pascal(words) };
  // one word at a time, the last first ("mountain house" -> house): the noun usually ends the name
  for (const w of [...words].reverse()) {
    if (own.includes(w)) return { own: w };
    if (Object.hasOwn(LUCIDE, pascal([w]))) return { lucide: pascal([w]) };
  }
  // shortcut: no synonyms; the shortest icon with one of the words as a whole word ("water pump" -> GlassWater)
  const holding = Object.keys(LUCIDE)
    .filter((k) => wordsOf(k).some((w) => words.includes(w)))
    .sort((a, b) => a.length - b.length || a.localeCompare(b));
  return holding.length ? { lucide: holding[0] } : { own: "lightbulb" };
}
