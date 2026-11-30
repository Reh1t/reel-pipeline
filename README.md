# reel-pipeline

> Turn plain `video.json` scripts into crisp **1080x1920 @ 30fps** vertical reels with **100% local GPU voice cloning (Chatterbox TTS)**, **Remotion motion graphics**, **procedural sound effects**, and **safe-zone kinetic captions** — at **$0 cloud or SaaS cost**.

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Remotion](https://img.shields.io/badge/Remotion-4.0-blue.svg)](https://www.remotion.dev/)
[![TTS: Chatterbox](https://img.shields.io/badge/TTS-Chatterbox_Local-orange.svg)](https://github.com/resemble-ai/chatterbox)
[![Cost: $0 Local](https://img.shields.io/badge/Cost-%240_Local-brightgreen.svg)](#quickstart)

<!-- Tip: Once you push to GitHub, drag-and-drop your best rendered out/video.mp4 or preview GIF right here in README.md so visitors see the output immediately. -->

---

## Why `reel-pipeline`?

Most AI video tools lock you into monthly SaaS credits, generic stock B-roll, or sloppy text overlays. `reel-pipeline` treats short-form engineering videos like **structured code**:

- **Zero Cloud Fees:** Voice synthesis, procedural SFX (`whoosh`, `pop`, `click`, `key`, `stamp`, `chime`), typography fitting, and MP4 encoding all run locally on your machine.
- **10 Purpose-Built Technical Scenes:** `hook`, `beats`, `terminal`, `stat`, `diff`, `repo`, `flow`, `timeline`, `chat`, and `cta` — all mobile safe-zone aligned (`1080x1920`, `30fps`).
- **Audio-First Auto Timing:** Never guess scene durations — `voice.py` measures each generated `.wav` clip and locks Remotion frame durations directly to your speech.
- **Dynamic Design System:** 5 built-in themes (`midnight`, `editorial`, `neon`, `emerald`, `studio-light`), 4 surface polarities (`dark`, `light`, `paper`, `accent`), auto-contrast flips, camera rigs, and 3 caption modes (`pill`, `minimal`, `kinetic`).
- **Agent-Ready (`AGENTS.md`):** Point Claude Code, Cursor, or Antigravity at this repo and generate complete, valid `video.json` reels automatically.

---

## Quickstart

### Option A: 60-Second Visual Preview (No NVIDIA GPU Required)

Want to inspect animations, scenes, themes, and live Remotion Studio **without** installing PyTorch or cloning voice models?

```bash
git clone https://github.com/Reh1t/reel-pipeline.git
cd reel-pipeline
npm install
npm run validate
npm run dev
```

Copy any starter script from [examples/](./examples/) (for example `examples/product-launch.json` -> `video.json`), customize [branding.json](./branding.json) (see [branding.example.json](./branding.example.json)), and tweak props live inside Remotion Studio.

### Option B: Full Local Build (Voice + SFX + MP4 Export)

#### Prerequisites
- **Node.js** `20.19+` / `22.13+` / `24+`
- **Python** `3.11` + **CUDA GPU** (tested on RTX 3070 Ti 8 GB VRAM)
- **FFmpeg** installed and available in `PATH`

#### 1. Install Dependencies

**Windows (PowerShell):**
```powershell
npm install
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install torch==2.6.0+cu124 torchaudio==2.6.0+cu124 --index-url https://download.pytorch.org/whl/cu124
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

**Linux / macOS:**
```bash
npm install
python3.11 -m venv .venv
.venv/bin/python -m pip install --upgrade pip
.venv/bin/python -m pip install torch==2.6.0 torchaudio==2.6.0
.venv/bin/python -m pip install -r requirements.txt
```

#### 2. Configure Your Branding & Optional Voice Prompt
- Update `branding.json` (`name`, `title`, `handle`).
- Optional: drop a clean `10–15s` reference clip at `my_voice.wav` in the repo root for local Chatterbox voice cloning (gitignored by default so your raw audio never leaks; if omitted, Chatterbox falls back to its built-in voice).

#### 3. Validate & Build One Command
```powershell
npm run validate
.\make.ps1        # Windows PowerShell
```
```bash
npm run validate
./make.sh         # Linux / macOS
```

Output lands in `out/video.mp4` (`1080x1920 @ 30fps`).

---

## Project Layout

```text
reel-pipeline/
├── branding.json               # Active creator name, title, and handle
├── branding.example.json       # Clean starter template for contributors
├── video.json                  # Active reel script
├── examples/                   # Plug-and-play sample scripts (bugfix-reel, product-launch)
├── scripts/
│   └── validate-script.mjs     # Fast schema check (`npm run validate`)
├── voice.py                    # Local Chatterbox TTS + duration resolver -> public/video.resolved.json
├── sfx.py                      # Offline procedural WAV SFX pack generator -> public/sfx/
├── make.ps1 / make.sh          # One-command Windows & POSIX build runners
├── docs/                       # Future roadmap specs (Explainer, Visually 3D, Custom Editor)
├── .github/                    # Issue/PR templates and CI lint/bundle workflow
└── src/
    ├── Root.tsx                # Registers Composition "Reel" (1080x1920, 30fps)
    ├── Composition.tsx         # Metadata, Sequences, Audio mixing, CameraRig, Captions
    ├── theme.ts                # Theme presets, polarity surfaces, safe-zone constants
    ├── types.ts                # TypeScript definitions for all 10 scene types
    ├── fonts.ts                # Inter + JetBrains Mono + Instrument Serif
    ├── utils/fitTextBlock.ts   # Text measurement & auto-shrink/wrap helpers
    ├── components/             # ReelBackdrop, CameraRig, RichText, MotionEffects, BrandingHeader, Captions
    └── scenes/                 # Hook, Beats, Terminal, Stat, Diff, Repo, Flow, Timeline, Chat, Cta
```

---

## Layout & Social Safe Zones (`1080x1920`, `30fps`)

- **Top 12% (`0–230px`):** Empty safe margin (clears status bars & UI overlays)
- **Branding header (`240–322px`):** Creator pill + handle badge + scene progress bar
- **Visual stage (`342–1172px`):** Visual card wrapped in `CameraRig` (`920px` wide with `80px` side margins); text auto-wraps and shrinks via `@remotion/layout-utils`
- **Captions (`1196–1492px`):** Centered at **70% height (`1344px`)**, synced proportionally across `audioDuration` (`pill`, `minimal`, or `kinetic`)
- **Bottom 15% (`1632–1920px`):** Empty safe margin (clears Reels/Shorts/TikTok captions & buttons)

---

## `video.json` Schema

### Top-Level Fields

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `title` | `string` | — | Optional title metadata |
| `theme` | `"midnight" \| "editorial" \| "neon" \| "emerald" \| "studio-light"` | `"midnight"` | Color & polarity preset |
| `accent` | `string` | Theme default | Custom hex accent override (e.g. `"#38BDF8"`, `"#F97316"`) |
| `autoContrast` | `boolean` | `false` | Alternates `dark` / `paper` polarity across scenes when `surface` isn't explicitly set |
| `backdrop` | `"grid" \| "dots" \| "shapes" \| "code" \| "clean"` | Scene-dependent | Global backdrop pattern |
| `camera` | `"none" \| "push" \| "pull" \| "float" \| "punch"` | `"push"` | Subtle continuous stage camera motion |
| `transition` | `"none" \| "pop" \| "whip-up" \| "whip-left" \| "zoom"` | `"pop"` | Scene entrance choreography |
| `captionStyle` | `"pill" \| "minimal" \| "kinetic"` | `"pill"` | Caption presentation style |
| `sfx` | `boolean` | `true` | Enables local procedural UI/transition sound effects (`public/sfx/*.wav`) |
| `scenes` | `Scene[]` | **Required** | Ordered array of scenes |

### Shared Per-Scene Fields
- `type` (**required**): `"hook" | "beats" | "terminal" | "stat" | "diff" | "repo" | "flow" | "timeline" | "chat" | "cta"`
- `say` (**required**): Spoken narration string (also displayed as captions).
- Optional overrides: `surface` (`"dark" | "light" | "paper" | "accent"`), `camera`, `transition`, `backdrop`, `sfx` (`boolean`).
- Inline markup supported in `hook`, `beats`, `stat` labels, and `cta` lines: `*word*` renders in italic `Instrument Serif` (accent color), `**word**` renders bold in accent color.

Do **not** set `seconds` or `audio` manually in `video.json`; `voice.py` writes them into `public/video.resolved.json`.

### Scene Types

1. **`hook`** — Big centered headline with spring-in (`text?` / `headline` / `title`, `subtext?`, `badge?`, `style?: "default" | "selection" | "editorial" | "stamp"`, `stamp?`)
2. **`beats`** — Fast micro-cuts inside one voiceover (`beats`, `flipSurface?`)
3. **`terminal`** — Typing commands with cursor, then output (`title?`, `commands?` / `lines` / `command`, `output?`, `pasteBadge?`)
4. **`stat`** — Animated counter with unit and label (`value`, `label`, `prefix?`, `unit?`, `sublabel?`, `decimals?`, `variant?: "bar" | "ring"`)
5. **`diff`** — Code card with green/red line highlighting (`filename?` / `file`, `lines?` or `removed?` + `added?`)
6. **`repo`** — File-tree card with animated cursor click (`repo?` / `root` / `name`, `branch?`, `highlight?`, `items` / `files` / `tree`)
7. **`flow`** — Boxes connected with animated `@remotion/paths` arrows (`title?`, `steps` / `nodes` / `boxes`)
8. **`timeline`** — Multi-track clip & waveform timeline (`title?`, `preview?`, `clips`)
9. **`chat`** — Message/comment cards with cursor like-click & optional ink stamp (`title?`, `messages`)
10. **`cta`** — Handle + tagline + animated `+ Follow` button click (`handle?`, `line?` / `text`, `sub?`, `badge?`, `buttonText?`, `clickedText?`, `stamp?`)

Full worked scripts live in [examples/bugfix-reel.json](./examples/bugfix-reel.json) and [examples/product-launch.json](./examples/product-launch.json).

---

## Roadmap (Build in Public)

Active architecture specs live in [docs/](./docs/):
- **Phase 1 (Next):** Multi-emotion local voice pack (`hyped`, `crisp`, `story`, `suspense`), FFmpeg audio mastering, and per-scene SHA-256 voice caching.
- **Template #2:** [2–3 Min Persistent Canvas Explainer Template](./docs/PERSISTENT_EXPLAINER_TEMPLATE_PLAN.md) (`1920x1080`).
- **Template #3:** [Visually-Style 3D & Studio-Composited Template](./docs/VISUALLY_3D_TEMPLATE_PLAN.md).
- **Local UI:** [Lightweight `@remotion/player` Live Custom Editor & AI Co-Pilot](./docs/CUSTOM_EDITOR_PLAN.md).

---

## Useful Commands

- **Validate `video.json` & examples:** `npm run validate`
- **Build full MP4 (Windows):** `.\make.ps1`
- **Build full MP4 (Linux/macOS):** `./make.sh`
- **Voice + SFX step only:** `.\.venv\Scripts\python.exe voice.py`
- **Regenerate SFX pack only:** `.\.venv\Scripts\python.exe sfx.py`
- **Lint & TypeScript check:** `npm run lint`
- **Interactive studio preview:** `npm run dev`
- **Faster 0.67x draft render:** `npx remotion render Reel out/draft.mp4 --scale=0.67`
- **Render still frame for QA:** `npx remotion still Reel out/stills/check.png --frame=65`

---

## Contributing & Licensing

Contributions, bug reports, and new scene PRs are very welcome! Read [CONTRIBUTING.md](./CONTRIBUTING.md) and our [Code of Conduct](./CODE_OF_CONDUCT.md) before getting started.

- **Pipeline Code:** Released under the [MIT License](./LICENSE).
- **Third-Party Components:** Powered by [Remotion](https://www.remotion.dev/docs/license) (free for individuals and companies with up to 3 people; review Remotion's license for larger organizations) and [Chatterbox TTS](https://github.com/resemble-ai/chatterbox).
