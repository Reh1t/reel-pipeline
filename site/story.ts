import { researchText, unsourcedNumbers } from "../scripts/studio/numbers.mjs";
import type { ResolvedVideoScript } from "../src/types";

/** What a visitor fills in, in the order the form shows it. */
export type Story = {
  name: string;
  hook: string;
  line1: string;
  object1: string;
  line2: string;
  object2: string;
  tagline: string;
  cta: string;
  sky: string;
  facts: string;
};

/** Library files the form offers, by file name. scripts/build-site.mjs copies the library folders they are in. */
export const OBJECTS: Record<string, string> = {
  camera: "Camera",
  padlock: "Padlock",
  stopwatch: "Stopwatch",
  shield: "Shield",
  box: "Cardboard box",
  folder: "Folder",
  "folder-open": "Open folder",
  hourglass: "Hourglass",
  "data-cube": "Data cube",
  "external-drive": "External drive",
  "branch-tree": "Branching tree",
};
export const SKIES: Record<string, string> = {
  "painted-sky-hills": "Painted hills",
  "sky-clouds": "Blue sky",
  "sky-clouds-golden": "Golden clouds",
  "sunset-hills": "Sunset",
  "painted-sky-fields": "Painted fields",
  "coastal-road": "Coastal road",
};

export const TEXT_FIELDS = {
  name: { label: "Product name", max: 20 },
  hook: { label: "Hook", max: 60 },
  line1: { label: "First line", max: 48 },
  line2: { label: "Second line", max: 48 },
  tagline: { label: "Tagline", max: 60 },
  cta: { label: "Call to action", max: 24 },
} as const;

/** A fictional product, so the page works before anyone types. */
export const DEMO: Story = {
  name: "Tally",
  hook: "What if Tally did your receipts?",
  line1: "Snap it. Read in 2 seconds.",
  object1: "camera",
  line2: "Works offline. Stays encrypted.",
  object2: "padlock",
  tagline: "Free for 50 receipts a month",
  cta: "Try Tally",
  sky: "painted-sky-hills",
  facts:
    "Tally is an expense tracker for freelancers. It reads a receipt photo in 2 seconds. It works offline and encrypts your data. Free for 50 receipts a month.",
};

/** Why the storyboard can't be approved yet. The number rule is the studio's own. */
export function problems(s: Story): string[] {
  const fields = Object.keys(TEXT_FIELDS) as (keyof typeof TEXT_FIELDS)[];
  const facts = researchText({ facts: s.facts });
  const empty = fields
    .filter((f) => !s[f].trim())
    .map((f) => `Fill in the ${TEXT_FIELDS[f].label.toLowerCase()}.`);
  const unsourced = fields
    .filter((f) => f !== "name")
    .flatMap((f) => unsourcedNumbers(s[f], facts))
    .map((n) => `"${n.text}" is not in your facts.`);
  return [...empty, ...new Set(unsourced)];
}

const sentences = (text: string) => text.trim().split(/(?<=[.!?])\s+/);
const lastWord = (text: string) => text.trim().split(/\s+/).slice(-1);

/** The visitor's text in the repo's own scenes: the same script a hand-written video.json would hold. */
export function toScript(s: Story): ResolvedVideoScript {
  const name = s.name.trim();
  const line = s.hook.trim().split(` ${name} `).join(" {chip} ");
  const object = (text: string, id: string, layout: "left" | "right") => ({
    type: "object-line" as const,
    lines: sentences(text),
    emphasis: lastWord(text),
    objectImage: `library/objects/${id}.png`,
    layout,
    seconds: 3.5,
    say: "",
    audio: "",
  });
  return {
    aspect: "16:9",
    theme: "studio-light",
    showHeader: false,
    showCaptions: false,
    fullBleed: true,
    backdrop: "clean",
    camera: "none",
    transition: "none",
    brand: { name },
    music: { track: "library/music/space-120bpm.wav", volume: 0.3 },
    scenes: [
      {
        type: "type-sky",
        line,
        chip: name,
        emphasis: lastWord(s.hook),
        skyImage: `library/backgrounds/${s.sky}.jpg`,
        seconds: 3.5,
        say: "",
        audio: "",
      },
      {
        ...object(s.line1, s.object1, "right"),
        tone: "paper",
        motion: "swing",
      },
      { ...object(s.line2, s.object2, "left"), tone: "sky", motion: "float" },
      {
        type: "end-card",
        name,
        tagline: s.tagline.trim(),
        cta: s.cta.trim(),
        tone: "mist",
        seconds: 4,
        say: "",
        audio: "",
      },
    ],
  };
}
