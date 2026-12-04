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

- **Zero Cloud Fees:** Voice synthesis, procedural SFX (`whoosh`, `pop`, `click`, `key`, `stamp`, `chime`), speech-ducked music bed (`minimal-pulse.wav`), typography fitting, and MP4 encoding all run locally.
- **15 Purpose-Built Motion Scenes:** `hook` (`slam` / `selection`), `beats`, `split` (before/after wipe), `clip` (embed local `.mp4`/`.mkv`/`.mov` screen recordings or side-by-side renders), `stat` (`bento` sparkline / `ring` / `bar`), `terminal`, `diff`, `repo`, `flow`, `timeline`, `chat`, `card-shine`, `audio-card`, `logo-draw`, and `cta` (`dm-funnel` / `liquid-glass`).
- **Audio-First Auto Timing & Multi-Emotion Voice:** Never guess scene durations — `voice.py` preprocesses reference clips (`voices/<emotion>.*`), synthesizes cached audio, masters to `-16 LUFS`, and locks Remotion frame durations cleanly.
- **Dynamic Design System:** 5 built-in themes (`midnight`, `editorial`, `neon`, `emerald`, `studio-light`), 4 surface polarities (`dark`, `light`, `paper`, `accent`), auto-contrast flips, `"fast" | "balanced" | "explainer"` pacing, `glass-tag` headers, and 4 caption modes (`pill`, `minimal`, `kinetic`, `block`).
- **Creative + Code Agent Team (`.agents/skills/`, `AGENTS.md`):** Includes dedicated `reel-hook-strategist`, `reel-scriptwriter` (with `humanizer`), and `reel-director` skills alongside Remotion best practices.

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
├── CREDITS.md                  # Upstream MIT skill & library attributions
├── video.json                  # Active reel script
├── examples/                   # Plug-and-play sample scripts (fast-launch-v4, bugfix-reel, product-launch)
├── scripts/
│   └── validate-script.mjs     # Fast schema check (`npm run validate`)
├── voice.py                    # Local Chatterbox TTS, caching & timing -> public/video.resolved.json
├── clips.py                    # Auto-stages & transcodes local .mp4/.mkv/.mov/.webm clips -> public/clips/
├── sfx.py                      # Offline procedural SFX & BGM generator -> public/sfx/, public/music/
├── make.ps1 / make.sh          # One-command Windows & POSIX build runners (-Script, -Draft, -Scene, -NoVoice)
├── .agents/skills/             # Remotion + viral-hooks/reels/short-form/humanizer/director agent skills
├── .github/                    # Issue/PR templates and CI lint/bundle workflow
└── src/
    ├── Root.tsx                # Registers Composition "Reel" (1080x1920, 30fps)
    ├── Composition.tsx         # Metadata, Sequences, Audio ducking, CameraRig, Captions
    ├── theme.ts                # Theme presets, polarity surfaces, safe-zone constants
    ├── types.ts                # TypeScript definitions for all 15 scene types
    ├── fonts.ts                # Inter + JetBrains Mono + Instrument Serif
    ├── utils/fitTextBlock.ts   # Text measurement & auto-shrink/wrap helpers
    ├── components/             # ReelBackdrop, CameraRig, RichText, MotionEffects, BrandingHeader, Captions
    └── scenes/                 # Hook, Beats, Split, Clip, Terminal, Stat, Diff, Repo, Flow, Timeline, Chat, CardShine, AudioCard, LogoDraw, Cta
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
| `pacing` | `"fast" \| "balanced" \| "explainer"` | `"balanced"` | Controls tail padding & camera/entrance speed (`0.08s` on `"fast"`) |
| `emotion` | `"hyped" \| "crisp" \| "story" \| "suspense" \| "urgent"` | `"crisp"` | Default emotion prompt & TTS parameters (overridable per scene) |
| `music` | `string \| { track, volume?, duckVolume? }` | — | Optional local BGM file under `public/` with automatic speech ducking |
| `backdrop` | `"grid" \| "dots" \| "shapes" \| "code" \| "clean"` | Scene-dependent | Global backdrop pattern |
| `camera` | `"none" \| "push" \| "push-fast" \| "pull" \| "float" \| "punch"` | `"push"` | Subtle continuous stage camera motion |
| `transition` | `"none" \| "pop" \| "whip-up" \| "whip-left" \| "zoom"` | `"pop"` | Scene entrance choreography |
| `captionStyle` | `"pill" \| "minimal" \| "kinetic" \| "block"` | `"pill"` | Caption presentation style |
| `headerStyle` | `"default" \| "glass-tag"` | `"default"` | Creator branding header style |
| `sfx` | `boolean` | `true` | Enables local procedural UI/transition sound effects (`public/sfx/*.wav`) |
| `scenes` | `Scene[]` | **Required** | Ordered array of scenes |

### Shared Per-Scene Fields
- `type` (**required**): `"hook" | "beats" | "split" | "clip" | "stat" | "terminal" | "diff" | "repo" | "flow" | "timeline" | "chat" | "card-shine" | "audio-card" | "logo-draw" | "cta"`
- `say` (**required**): Spoken narration string (also displayed as captions).
- Optional overrides: `emotion`, `pauseAfterSec`, `stampAtProgress`, `surface` (`"dark" | "light" | "paper" | "accent"`), `camera`, `transition`, `backdrop`, `sfx` (`boolean`).
- Inline markup supported in `hook`, `beats`, `stat` labels, and `cta` lines: `*word*` renders in italic `Instrument Serif` (accent color), `**word**` renders bold in accent color.

Do **not** set `seconds` or `audio` manually in `video.json`; `voice.py` writes them into `public/video.resolved.json`.

### Scene Types

1. **`hook`** — Big headline (`style?: "default" | "selection" | "editorial" | "stamp" | "slam"`, `eyebrow?`, `text?`, `subtext?`, `badge?`, `stamp?`)
2. **`beats`** — Fast micro-cuts inside one voiceover (`beats`, `flipSurface?`)
3. **`split`** — Animated Before/After wipe slider (`title?`, `beforeLabel?`, `afterLabel?`, `before`, `after`)
4. **`stat`** — Animated counter or 4-tile sparkline dashboard (`value`, `startValue?`, `label`, `prefix?`, `unit?`, `sublabel?`, `variant?: "bar" | "ring" | "bento"`, `stats?`, `sparkline?`)
5. **`terminal`** — Typing commands with cursor & animated `%` bars (`title?`, `commands?` / `lines`, `output?`, `pasteBadge?`)
6. **`diff`** — Code card with strike-through & green line glow (`filename?` / `file`, `lines?` or `removed?` + `added?`)
7. **`repo`** — File-tree card with sequential cursor clicks (`repo?` / `root`, `branch?`, `highlight?`, `items` / `files` / `tree`)
8. **`flow`** — Boxes connected with animated `@remotion/paths` arrows (`title?`, `steps` / `nodes` / `boxes`)
9. **`timeline`** — Multi-track NLE timeline synced with live preview screen (`title?`, `preview?`, `clips`)
10. **`chat`** — Message/comment cards with cursor like-click & stamp (`title?`, `messages`)
11. **`card-shine`** — 3D tilted dark metallic badge card with specular light gleam (`eyebrow?`, `value`, `unit?`, `label?`, `handle?`, `badge?`, `caption?`)
12. **`audio-card`** — Frosted glass live equalizer audio card (`title`, `subtitle?`, `durationLabel?`, `badge?`)
13. **`logo-draw`** — SVG path stroke trace dissolving into gradient or co-branded NollaFrame lockup (`variant?: "monogram" | "nollaframe"`, `leadTitle?`, `creditPrefix?`, `title`, `subtitle?`)
14. **`clip`** — Embed any local video/screen recording (`.mp4`, `.mov`, `.mkv`, `.webm`, `.png`) inside `"phone"`, `"window"`, `"split-video"`, or `"card"` layouts (`src`, `compareSrc?`, `layout?`, `startAtSec?`, `endAtSec?`, `callout?`, `playbackRate?`)
15. **`cta`** — Closing conversion card (`style?: "default" | "liquid-glass" | "dm-funnel"`, `handle?`, `line?`, `sub?`, `badge?`, `buttonText?`, `clickedText?`, `stamp?`, `comment?`, `dm?`)
16. **Dynamic `16:9` Cloud-OS Launch Suite (`cloud-os`):** `sky-opener` (`aiVideo` photoreal sky, `stickers`), `mascot-orb` (`aiImage` + `orbAiVideo` crystal lens), `spatial-desktop` (`windows[]` with `"video" | "image" | "code" | "daw" | "table" | "browser"` + `wallpaperAiImage`), `notes-highlight`, `dot-orbit`, `customizer-split`, `sky-rail` (`aiVideo` clouds), and `interactive-grid` (`prefix` + upward vertical slot-drum `rollingWords[]`).

### Local AI Media & Dynamic Script CLI (`$0` GPU)

- **Generate any new dynamic video script without editing React:**
  ```powershell
  npm run new -- --preset product-launch --title "My App" --brand "NollaFrame" --user "Rehan" --out examples/my-launch.json
  npm run validate
  .\make.ps1 -Script examples/my-launch.json -Out out/my-launch.mp4
  ```
- **Photoreal Still & Video Prompts in JSON:** Add `aiImage` (`FLUX.2-klein-4B GGUF`) or `aiVideo` (`LTX-Video 0.9.8 FP8` via headless `--lowvram` ComfyUI on `D:\AI-Models\ComfyUI`) on supported scenes or desktop `windows[]`. Assets auto-cache by SHA-256 hash into `public/generated/` (bypass with `-SkipAssets` in `make.ps1`).
- **Natural Narrator Voice (`Kokoro-82M`):** Set `"tts": "kokoro"` and `"voiceSpeaker": "af_heart"` (plus `"qwen3"` / `"chatterbox"` presets) mastered at `48 kHz` (`-16 LUFS`).

Full worked scripts live in [examples/heyclicky-nollaframe.json](./examples/heyclicky-nollaframe.json), [examples/fast-launch-v4.json](./examples/fast-launch-v4.json), [examples/bugfix-reel.json](./examples/bugfix-reel.json), and [examples/product-launch.json](./examples/product-launch.json).

---

## Roadmap (Build in Public)

- **Core Engine (`Done`):** Multi-emotion `voice.py` router (`Kokoro-82M` + `Chatterbox` + `Qwen3-TTS`) & `48 kHz` FFmpeg mastering, stereo `48 kHz` SFX foley, `assets.py` local `FLUX.2` + `LTX-Video` ComfyUI cache, SHA-256 caching, `wav2vec2` forced alignment, `23` scene primitives (with `16:9` & `9:16`), and `@remotion/motion-blur`.
- **Dynamic CLI Generator (`Done`):** `scripts/new-video.mjs` generates product launches, comparisons, and dev reels cleanly in JSON with zero code edits.
- **Local UI (`Planned`):** Lightweight `@remotion/player` live visual editor & AI co-pilot.

---

## Useful Commands

- **Create a dynamic video script JSON:** `npm run new -- --preset product-launch --title "App" --out examples/app.json`
- **Validate `video.json` & examples:** `npm run validate`
- **Build full MP4 (Windows):** `.\make.ps1 -Script examples\heyclicky-nollaframe.json -Out out\heyclicky_nollaframe_16x9.mp4`
- **Build full MP4 (Linux/macOS):** `./make.sh`
- **AI visual assets step only:** `.\.venv\Scripts\python.exe assets.py --script examples\heyclicky-nollaframe.json --dry-run`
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
- **Third-Party Components:** Powered by [Remotion](https://www.remotion.dev/docs/license) (free for individuals and companies with up to 3 people; review Remotion's license for larger organizations), [Chatterbox TTS](https://github.com/resemble-ai/chatterbox), and open-source `MIT` skills listed in [CREDITS.md](./CREDITS.md).
