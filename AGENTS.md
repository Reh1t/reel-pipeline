# AGENTS.md — Coding Agent Instructions for `reel-pipeline`

This repository turns a `video.json` script into a vertical **1080x1920 @ 30fps** MP4 (`out/video.mp4`) using local CUDA voice generation (**Chatterbox TTS** in `.venv`) and **Remotion**.

Any coding agent asked to create or update a video can do so by authoring `video.json` and running `.\make.ps1` — no code edits or paid APIs are needed.

---

## 3-Step "Make a New Video" Guide

1. **Author `video.json`** in the repository root (`d:\Coding\Personal Projects\video\reel-pipeline\video.json`) following the schema and copy rules below. Update `branding.json` only if the user provides new `name`, `title`, or `handle` values.
2. **Build the video** with one command:
   ```powershell
   .\make.ps1
   ```
   - `make.ps1` invokes `.\.venv\Scripts\python.exe voice.py`, which loads `ChatterboxTTS` once on CUDA, generates `public/audio/scene-01.wav`, `scene-02.wav`, ..., sets each scene's `seconds = audioDuration + 0.3`, and writes `public/video.resolved.json`.
   - Then `make.ps1` runs `npx remotion render Reel out/video.mp4`.
3. **Verify visually and structurally**:
   - Inspect `public/video.resolved.json` for expected scenes and durations.
   - Render one still frame per scene (`npx remotion render Reel out/stills --frames=... --image-format=png`) and verify zero overflow or overlap.
   - If you edited any `.ts`/`.tsx` files, run `npm run lint` (`eslint src && tsc`).

---

## Important Agent Rules

- **Do NOT edit `public/video.resolved.json` or `public/audio/*` manually.** `voice.py` overwrites them from `video.json`.
- **Do NOT set `seconds` or `audio` in `video.json`.** `voice.py` computes `seconds = audioDuration + 0.3` automatically.
- **Keep `"say"` natural for TTS.** Spell out technical punctuation/abbreviations cleanly when helpful (e.g., `"voice dot py"` instead of `"voice.py"`, `"ninety-six percent"` or `"96%"`, `"p95"` -> `"P 95"` if ambiguous), and keep each scene concise (~1–2 short sentences, ~8–22 words) so captions and pacing stay snappy.
- **No external images or paid APIs.** All visuals are code-rendered React/SVG components.
- **Respect safe zones and card density.** Text auto-wraps and auto-shrinks via `src/utils/fitTextBlock.ts`, but keep items readable on mobile:
  - `diff`: aim for 4–10 lines
  - `repo`: aim for 4–10 items
  - `flow`: aim for 3–5 steps
  - `terminal`: aim for 1–3 commands and 2–6 output lines
- **Voice prompt behavior:** If `my_voice.wav` exists in the repo root, `voice.py` clones that voice; if absent, it uses Chatterbox's default voice and logs a warning.

---

## Complete `video.json` Schema (`src/types.ts`)

Top-level JSON object:

```ts
type VideoScript = {
  title?: string;   // Optional metadata title
  accent?: string;  // Single hex accent color (default "#38BDF8")
  scenes: Scene[];  // Ordered array of scenes (required, non-empty)
};
```

Every scene object MUST include:
- `type`: `"hook" | "terminal" | "stat" | "diff" | "repo" | "flow" | "cta"`
- `say`: `string` (non-empty spoken script; also shown as word-highlighted captions at ~70% screen height)

### Scene Type Schemas

#### 1. `"hook"` — Big centered headline, spring-in animation
```ts
{
  type: "hook";
  say: string;         // Required
  text?: string;       // Primary big headline (aliases: "headline", "title"; falls back to "say")
  subtext?: string;    // Optional supporting line under the accent bar
  badge?: string;      // Optional uppercase pill above the headline
}
```

#### 2. `"terminal"` — Types command lines with blinking cursor, then prints output
```ts
{
  type: "terminal";
  say: string;               // Required
  title?: string;            // Window bar title (default "terminal")
  commands?: string[];       // Commands typed with "$ " prefix (aliases: "lines", "command")
  output?: string[] | string;// Output printed line-by-line after typing finishes
}
```

#### 3. `"stat"` — Animated numeric counter with unit and label
```ts
{
  type: "stat";
  say: string;             // Required
  value: number | string;  // Required target number (e.g. 100, 4.5, "99.9%")
  label: string;           // Required primary metric description
  prefix?: string;         // Optional prefix before number (e.g. "$")
  unit?: string;           // Optional unit beside number in accent color (e.g. "% local", "ms")
  sublabel?: string;       // Optional detail text below label
  decimals?: number;       // Optional fixed decimal count (auto-inferred if omitted)
}
```

#### 4. `"diff"` — Code diff card with green/red line highlighting
```ts
{
  type: "diff";
  say: string;             // Required
  filename?: string;       // Header filename (default "patch.diff")
  lines: Array<
    | string               // Prefix with "+" (add), "-" (remove), or " " (context)
    | {
        type?: "add" | "remove" | "context";
        code: string;
        lineNumber?: number;
      }
  >;
}
```

#### 5. `"repo"` — File-tree card with folder/file icons and optional notes
```ts
{
  type: "repo";
  say: string;             // Required
  repo?: string;           // Repo title in header (aliases: "name", "title"; default "repository")
  branch?: string;         // Branch pill (default "main")
  items: Array<            // Aliases: "files", "tree"
    | string               // Path string; trailing "/" renders folder icon
    | {
        path: string;
        kind?: "dir" | "file";
        note?: string;
        highlight?: boolean;
      }
  >;
}
```

#### 6. `"flow"` — Step boxes connected with animated arrows
```ts
{
  type: "flow";
  say: string;             // Required
  title?: string;          // Optional heading above boxes
  direction?: "vertical" | "horizontal";
  steps: Array<            // Aliases: "nodes", "boxes"
    | string
    | {
        label: string;
        detail?: string;
        accent?: boolean;  // Defaults to true on final step
      }
  >;
}
```

#### 7. `"cta"` — Closing card with handle and one-line call to action
```ts
{
  type: "cta";
  say: string;             // Required
  handle?: string;         // Defaults to branding.json "handle"
  line?: string;           // One-line call to action (aliases: "text", "tagline"; falls back to "say")
  badge?: string;          // Optional uppercase badge above handle
}
```

---

## Worked Example (`video.json`)

```json
{
  "title": "Why Local TTS Matters",
  "accent": "#38BDF8",
  "scenes": [
    {
      "type": "hook",
      "badge": "ZERO API COST",
      "text": "Clone your voice locally in seconds",
      "subtext": "No subscriptions, no rate limits, no audio leaving your GPU",
      "say": "Stop paying per character for voiceovers when your laptop GPU can clone your voice locally."
    },
    {
      "type": "repo",
      "repo": "reel-pipeline",
      "branch": "main",
      "items": [
        "video.json",
        { "path": "voice.py", "note": "Chatterbox CUDA TTS", "highlight": true },
        { "path": "src/", "kind": "dir" },
        { "path": "src/Composition.tsx", "note": "1080x1920 @ 30fps" },
        "make.ps1"
      ],
      "say": "You only edit one JSON script, and Python plus Remotion handle the rest."
    },
    {
      "type": "diff",
      "filename": "voice.py",
      "lines": [
        "- audio = paid_cloud_tts(scene[\"say\"])",
        "+ model = ChatterboxTTS.from_pretrained(device=\"cuda\")",
        "+ wav = model.generate(scene[\"say\"])",
        "  scene[\"seconds\"] = round(duration + 0.3, 3)"
      ],
      "say": "Replacing a paid API call with local Chatterbox inference keeps every byte on disk."
    },
    {
      "type": "flow",
      "title": "End-to-End Pipeline",
      "steps": [
        { "label": "video.json", "detail": "Script, scene types, and narration" },
        { "label": "voice.py (CUDA)", "detail": "Generates WAVs and exact durations" },
        { "label": "Remotion Render", "detail": "Outputs 1080x1920 MP4", "accent": true }
      ],
      "say": "Your script flows from local speech synthesis straight into a vertical Remotion render."
    },
    {
      "type": "terminal",
      "title": "pwsh - reel-pipeline",
      "commands": [
        ".\\make.ps1"
      ],
      "output": [
        "Using CUDA device: NVIDIA GeForce RTX 3070 Ti Laptop GPU",
        "Wrote public\\video.resolved.json",
        "Done -> out\\video.mp4"
      ],
      "say": "Run make dot P S one once and wait for the finished MP4."
    },
    {
      "type": "stat",
      "value": 100,
      "unit": "% local",
      "label": "Zero cloud voice or rendering fees",
      "sublabel": "Runs offline on your RTX 3070 Ti after setup",
      "say": "One hundred percent local inference and rendering, with zero dollars per video."
    },
    {
      "type": "cta",
      "badge": "TRY IT LOCALLY",
      "line": "Drop your script into video.json and run .\\make.ps1",
      "say": "Follow for more local dev workflows, and try building your first reel today."
    }
  ]
}
```

---

## Verification & Troubleshooting

- **Composition & static checks:** `npm run lint` must exit `0`.
- **Inspecting frames:** Compute cumulative frame offsets from `public/video.resolved.json` (`Math.round(seconds * 30)` per scene) and run:
  ```powershell
  npx remotion render Reel out/stills --frames=60,180,300 --image-format=png
  ```
- **Lower-resolution draft render:** If iterating quickly on a long script, run `npx remotion render Reel out/draft.mp4 --scale=0.67`.
- **Remotion skill reference:** Installed Remotion agent skills live under `.agents/skills/` (`remotion-best-practices`, `remotion-markup`, `remotion-render`, etc.). Follow their guidance if modifying `src/`.
