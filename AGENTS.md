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
  backdrop?: "grid" | "dots" | "shapes" | "code" | "clean";
  camera?: "none" | "push" | "pull" | "float" | "punch";             // default "push"
  transition?: "none" | "pop" | "whip-up" | "whip-left" | "zoom";    // default "pop"
  captionStyle?: "pill" | "minimal" | "kinetic";                     // default "pill"
  sfx?: boolean;                                                     // default true
  scenes: Scene[];
};
```

Every scene MUST have `type` and non-empty `say`, and MAY override `surface` (`"dark" | "light" | "paper" | "accent"`), `camera`, `transition`, `backdrop`, and `sfx`.

### All 10 Scene Types

1. **`"hook"`**
   `{ type: "hook", say, text?: string /* aliases: headline, title */, subtext?, badge?, style?: "default" | "selection" | "editorial" | "stamp", stamp? }`
2. **`"beats"`** (rapid kinetic cuts within one voiceover)
   `{ type: "beats", say, flipSurface?: boolean, beats: Array<string | { text, sub?, style?: "pop" | "selection" | "pill" | "stamp" | "code", surface?, stamp?, weight? }> }`
3. **`"terminal"`**
   `{ type: "terminal", say, title?, commands?: string[] /* or lines, command */, output?: string[] | string, pasteBadge? }`
   *(If `lines` has `"$ cmd"` entries followed by non-`"$ "` output lines and `output` is omitted, commands and output are split automatically.)*
4. **`"stat"`**
   `{ type: "stat", say, value: number | string, label: string, prefix?, unit?, sublabel?, decimals?, variant?: "bar" | "ring" }`
5. **`"diff"`**
   `{ type: "diff", say, filename?: string /* alias: file */, lines?: Array<string | { type?: "add" | "remove" | "context", code, lineNumber? }>, removed?: string[], added?: string[] }`
6. **`"repo"`**
   `{ type: "repo", say, repo?: string /* aliases: root, name, title */, branch?, highlight?: string | string[], items?: Array<string | { path, kind?: "dir" | "file", note?, highlight? }> /* aliases: files, tree */ }`
7. **`"flow"`**
   `{ type: "flow", say, title?, steps?: Array<string | { label, detail?, accent? }> /* aliases: nodes, boxes */ }`
8. **`"timeline"`**
   `{ type: "timeline", say, title?, preview?, clips: Array<string | { label, badge?, accent? }> }`
9. **`"chat"`**
   `{ type: "chat", say, title?, messages: Array<{ author?, text, side?: "left" | "right", likes?, highlight?, stamp? }> }`
10. **`"cta"`**
    `{ type: "cta", say, handle?, line?: string /* aliases: text, tagline */, sub?: string /* alias: subtext */, badge?, buttonText?, clickedText?, stamp? }`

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
