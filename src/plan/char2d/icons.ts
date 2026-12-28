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

/**
 * An icon for a name a writer gives: "solar panel", "Solar-Panel", "SolarPanel" all find SolarPanel.
 * A name that fits no icon gets the lightbulb rather than a wrong picture.
 */
export function resolveIcon(name: unknown, own: readonly string[]): IconPick {
  const all =
    typeof name === "string"
      ? name
          .replace(/([a-z0-9])([A-Z])/g, "$1 $2") // "SolarPanel", "solarPanel" keep their word breaks
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .filter(Boolean)
      : [];
  if (!all.some((w) => /[a-z]/.test(w))) return { own: "lightbulb" }; // a bare number names no object
  // 1. the whole name, with or without its separators ("wi-fi" -> Wifi, "clock 3" -> Clock3)
  for (const key of [all.join("-"), all.join("")])
    if (own.includes(key)) return { own: key };
  for (const key of [pascal(all), pascal([all.join("")])])
    if (Object.hasOwn(LUCIDE, key)) return mine(key, own);
  const named = all.filter((w) => !/^\d+$/.test(w));
  const words = named.filter((w) => w.length > 2); // "a", "to", "up" name nothing alone (but count in step 2)
  // 2. an icon named by all the words, short ones too, any order ("up arrow" -> ArrowUp); the shortest wins
  const every = Object.keys(LUCIDE)
    .filter(
      (k) => named.length > 1 && named.every((w) => wordsOf(k).includes(w)),
    )
    .sort((a, b) => a.length - b.length || a.localeCompare(b));
  if (every.length) return mine(every[0], own);
  // 3. one of our drawn icons, then 4. a one-word Lucide icon, the first word first ("rocket ship" -> Rocket)
  const ours = words.find((w) => own.includes(w));
  if (ours) return { own: ours };
  const one = words.find((w) => Object.hasOwn(LUCIDE, pascal([w])));
  if (one) return mine(pascal([one]), own);
  // 5. nothing fits: the lightbulb, never a guess from one shared word ("right arrow" was ArrowUp)
  return { own: "lightbulb" };
}

// a Lucide alias of an icon we draw ourselves ("home" is Lucide's House) uses ours, so one film has one house style
function mine(key: string, own: readonly string[]): IconPick {
  const same = own.find((o) => LUCIDE[pascal(o.split("-"))] === LUCIDE[key]);
  return same ? { own: same } : { lucide: key };
}
