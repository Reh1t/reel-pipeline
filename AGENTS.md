# AGENTS.md — Coding Agent Instructions for `reel-pipeline`

This repository turns a `video.json` script into a vertical **1080x1920 @ 30fps** MP4 (`out/video.mp4`) using local CUDA voice generation (**Chatterbox TTS** in `.venv`), procedural SFX (`sfx.py`), and **Remotion**.

Any coding agent asked to create or update a video can do so by authoring `video.json` and running `.\make.ps1` — no code edits or paid APIs are needed.

---

## 3-Step "Make a New Video" Guide

1. **Author `video.json`** in the repository root using the schema and pacing rules below (or check `examples/` for templates). Update `branding.json` only if the user specifies new `name`, `title`, or `handle` values.
2. **Validate & build the video**:
   ```powershell
   npm run validate
   .\make.ps1        # or ./make.sh on Linux/macOS
   ```
   - `make.ps1` runs `.\.venv\Scripts\python.exe voice.py`, which ensures `public/sfx/*.wav`, generates `public/audio/scene-NN.wav`, sets each scene's `seconds = audioDuration + 0.3`, and writes `public/video.resolved.json`.
   - Then `make.ps1` runs `npx remotion render Reel out/video.mp4`.
3. **Verify visually and structurally**:
   - Inspect `public/video.resolved.json` for expected scenes and durations.
   - Render check frames with `npx remotion still Reel out/stills/scene-N.png --frame=<FRAME>` and verify zero overflow or overlap.
   - If you edited any `.ts`/`.tsx` files, run `npm run lint` (`eslint src && tsc`).

---

## Important Agent Rules

- **Do NOT edit `public/video.resolved.json` or `public/audio/*` manually.** `voice.py` overwrites them from `video.json`.
- **Do NOT set `seconds` or `audio` in `video.json`.** `voice.py` computes `seconds = audioDuration + 0.3` automatically.
- **Keep `"say"` concise and TTS-friendly (~8–24 words per scene).** Chatterbox has a 1,000-token cap per call; spell out code tokens when needed (`"voice dot py"`, `"P 95"`, `"dot P S one"`).
- **Use fast pacing & contrast for engaging reels.** Prefer mixing scene types, flipping `"surface"` polarity (`"dark"` / `"paper"` / `"light"` / `"accent"`), using `"beats"` for rapid micro-cuts inside one sentence, and wrapping key words in `*italic*` (`Instrument Serif` italic + accent color).
- **No external images or paid APIs.** All visuals and SFX are code-generated locally.
- **Keep lists readable on mobile:** aim for 4–8 `diff` lines, 4–8 `repo` items, 3–5 `flow` steps, 3–5 `beats` per scene, and 1–3 `chat` messages.

---

## Complete `video.json` Schema (`src/types.ts`)

### Top-Level JSON Object

```ts
type VideoScript = {
  title?: string;
  theme?: "midnight" | "editorial" | "neon" | "emerald" | "studio-light"; // default "midnight"
  accent?: string;          // Custom hex override (e.g. "#F97316", "#38BDF8")
  autoContrast?: boolean;   // Alternate dark/paper surface across scenes
  pacing?: "fast" | "balanced" | "explainer";                        // default "balanced"
  emotion?: "hyped" | "crisp" | "story" | "suspense" | "urgent";     // default "crisp"
  music?: string | { track: string; volume?: number; duckVolume?: number };
  backdrop?: "grid" | "dots" | "shapes" | "code" | "clean";
  camera?: "none" | "push" | "push-fast" | "pull" | "float" | "punch"; // default "push"
  transition?: "none" | "pop" | "whip-up" | "whip-left" | "zoom";    // default "pop"
  captionStyle?: "pill" | "minimal" | "kinetic" | "block";           // default "pill"
  headerStyle?: "default" | "glass-tag";                             // default "default"
  sfx?: boolean;                                                     // default true
  scenes: Scene[];
};
```

Every scene MUST have `type` and non-empty `say`, and MAY override `emotion`, `pauseAfterSec`, `stampAtProgress`, `surface` (`"dark" | "light" | "paper" | "accent"`), `camera`, `transition`, `backdrop`, and `sfx`.

### All 15 Scene Types

1. **`"hook"`**
   `{ type: "hook", say, text?: string /* aliases: headline, title */, subtext?, badge?, eyebrow?, style?: "default" | "selection" | "editorial" | "stamp" | "slam", stamp? }`
2. **`"beats"`** (rapid kinetic cuts within one voiceover)
   `{ type: "beats", say, flipSurface?: boolean, beats: Array<string | { text, sub?, style?: "pop" | "selection" | "pill" | "stamp" | "code", surface?, stamp?, weight? }> }`
3. **`"split"`** (animated before/after wipe slider)
   `{ type: "split", say, title?, beforeLabel?, afterLabel?, before: { badge?, headline, sub?, lines?, chip? }, after: { badge?, headline, sub?, lines?, chip? } }`
4. **`"stat"`**
   `{ type: "stat", say, value: number | string, startValue?, label: string, prefix?, unit?, sublabel?, decimals?, variant?: "bar" | "ring" | "bento", stats?, sparkline? }`
5. **`"terminal"`**
   `{ type: "terminal", say, title?, commands?: string[] /* or lines, command */, output?: string[] | string, pasteBadge? }`
   *(Output lines with `NN%` render animated progress tickers automatically.)*
6. **`"diff"`**
   `{ type: "diff", say, filename?: string /* alias: file */, lines?: Array<string | { type?: "add" | "remove" | "context", code, lineNumber? }>, removed?: string[], added?: string[] }`
7. **`"repo"`**
   `{ type: "repo", say, repo?: string /* aliases: root, name, title */, branch?, highlight?: string | string[], items?: Array<string | { path, kind?: "dir" | "file", note?, highlight? }> /* aliases: files, tree */ }`
8. **`"flow"`**
   `{ type: "flow", say, title?, steps?: Array<string | { label, detail?, accent? }> /* aliases: nodes, boxes */ }`
9. **`"timeline"`**
   `{ type: "timeline", say, title?, preview?, clips: Array<string | { label, badge?, accent? }> }`
10. **`"chat"`**
    `{ type: "chat", say, title?, messages: Array<{ author?, text, side?: "left" | "right", likes?, highlight?, stamp? }> }`
11. **`"card-shine"`** (3D tilted metallic badge card with light sweep)
    `{ type: "card-shine", say, eyebrow?, value: number | string, unit?, label?, handle?, badge?, caption? }`
12. **`"audio-card"`** (frosted glass live equalizer audio card)
    `{ type: "audio-card", say, title, subtitle?, durationLabel?, badge? }`
13. **`"logo-draw"`** (SVG monogram stroke trace + gradient fill)
    `{ type: "logo-draw", say, title, subtitle?, monogram?, svgPath? }`
14. **`"clip"`** (real `.mp4/.mov/.mkv/.webm/.png` footage or screen recordings staged via `clips.py`)
    `{ type: "clip", say, src: string, compareSrc?, layout?: "phone" | "window" | "split-video" | "card", title?, label?, compareLabel?, badge?, compareBadge?, callout?, caption?, startAtSec?, endAtSec?, compareStartAtSec?, compareEndAtSec?, playbackRate?, muted?, volume?, loop?, fit?: "cover" | "contain" }`
15. **`"cta"`**
    `{ type: "cta", say, style?: "default" | "liquid-glass" | "dm-funnel", handle?, line?: string /* aliases: text, tagline */, sub?: string /* alias: subtext */, badge?, buttonText?, clickedText?, stamp?, comment?, dm? }`

> **Creative Workflow Note:** Before authoring a new `video.json`, activate the 3-role creative pipeline in `.agents/skills/`: `reel-hook-strategist` -> `reel-scriptwriter` (with `humanizer`) -> `reel-director`.

---

## Worked Example (`video.json`)

```json
{
  "title": "Local Reel Pipeline Showcase",
  "theme": "editorial",
  "accent": "#F97316",
  "captionStyle": "kinetic",
  "sfx": true,
  "scenes": [
    {
      "type": "hook",
      "style": "selection",
      "surface": "dark",
      "transition": "zoom",
      "badge": "ZERO EDITING",
      "text": "I can't *edit* video.",
      "subtext": "So I taught my laptop to direct for me",
      "say": "I can't edit video. So I taught my laptop to direct for me."
    },
    {
      "type": "beats",
      "surface": "paper",
      "flipSurface": true,
      "beats": [
        { "text": "One *script*", "style": "pill" },
        { "text": "My *cloned* voice", "style": "selection", "surface": "dark" },
        { "text": "Zero *cloud* fees", "surface": "accent", "stamp": "LOCAL GPU" }
      ],
      "say": "One script becomes my cloned voice and zero cloud fees."
    },
    {
      "type": "stat",
      "variant": "ring",
      "surface": "dark",
      "value": 8,
      "unit": "GB",
      "label": "Laptop GPU. *No* cloud.",
      "say": "My setup is one laptop with eight gigabytes of video memory."
    },
    {
      "type": "repo",
      "surface": "paper",
      "root": "reel-pipeline",
      "files": ["video.json", "voice.py", "make.ps1", "src/"],
      "highlight": "video.json",
      "say": "One JSON file describes the entire video."
    },
    {
      "type": "diff",
      "surface": "light",
      "file": "voice.py",
      "removed": ["s[\"seconds\"] = 4.0  # guess"],
      "added": ["s[\"seconds\"] = round(duration + 0.3, 3)"],
      "say": "The code measures exact audio duration instead of guessing."
    },
    {
      "type": "timeline",
      "surface": "dark",
      "title": "AUTO-SYNCED",
      "preview": "Every cut locked to voice",
      "clips": ["Hook", { "label": "Beats", "accent": true }, "Repo", "CTA"],
      "say": "Every clip locks automatically to the voiceover timeline."
    },
    {
      "type": "terminal",
      "surface": "dark",
      "lines": [
        "$ .\\make.ps1",
        "✔ voice  8 scenes",
        "✔ saved  out/video.mp4"
      ],
      "say": "One command builds everything locally."
    },
    {
      "type": "chat",
      "surface": "paper",
      "title": "Comments",
      "messages": [
        { "author": "dev", "text": "Does this run 100% locally?", "likes": 420 },
        { "author": "@reh1t", "text": "Yes — pure code and local CUDA.", "side": "right", "highlight": true, "stamp": "SHIPPED" }
      ],
      "say": "All rendered offline on your own machine."
    },
    {
      "type": "cta",
      "surface": "dark",
      "text": "Follow *the* build",
      "sub": "Applied AI Engineer",
      "stamp": "$0 STACK",
      "say": "Follow for more local AI tooling."
    }
  ]
}
```
