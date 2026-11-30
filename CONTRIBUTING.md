# Contributing to `reel-pipeline`

Thank you for helping improve `reel-pipeline`! Whether you are adding a new visual scene type, tuning themes, improving audio/TTS ergonomics, or fixing documentation, PRs and issues are very welcome.

---

## Development Setup

### Prerequisites
- **Node.js** `20.19+` / `22.13+` / `24+` (`npm` included)
- **Python** `3.11` (for Chatterbox TTS & procedural SFX)
- **FFmpeg** available in `PATH`

### 1. Clone & Install Frontend Dependencies
```bash
git clone https://github.com/Reh1t/reel-pipeline.git
cd reel-pipeline
npm install
```

### 2. Optional: Python Voice & SFX Setup
You can preview and contribute visual scenes (`npm run dev`, `npm run lint`, `npm run validate`, `npm run build`) **without** installing PyTorch or owning an NVIDIA GPU.

If you want to generate voiceovers locally:
```bash
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install torch==2.6.0+cu124 torchaudio==2.6.0+cu124 --index-url https://download.pytorch.org/whl/cu124
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```
*(On macOS/Linux, replace `.\.venv\Scripts\python.exe` with `.venv/bin/python`.)*

---

## Project Architecture

```text
reel-pipeline/
├── video.json                   # Active input script
├── branding.json                # Active creator badge (name, title, handle)
├── branding.example.json        # Starter template for forks
├── examples/                    # Ready-to-run sample video.json scripts
├── scripts/
│   └── validate-script.mjs      # Schema validator (`npm run validate`)
├── voice.py                     # Local Chatterbox TTS + duration resolver
├── sfx.py                       # Offline procedural WAV SFX generator
├── make.ps1 / make.sh           # One-command build wrappers (Windows / POSIX)
└── src/
    ├── types.ts                 # TypeScript contracts for all scenes & props
    ├── theme.ts                 # Color presets, surfaces, and social safe zones
    ├── Composition.tsx          # Metadata calculation, timing, audio, & captions
    ├── components/              # Shared visual primitives (CameraRig, Captions, Backdrop)
    └── scenes/                  # Individual scene components (Hook, Beats, Diff, etc.)
```

---

## How to Add a New Scene Type

1. **Define the Type (`src/types.ts`):**
   Add `<Name>SceneData` extending `SceneTimingFields` and include it in the `ResolvedScene` union.
2. **Build the Scene Component (`src/scenes/<Name>Scene.tsx`):**
   - Stay inside `CONTENT_WIDTH` (`920px`) x `STAGE_HEIGHT` (`830px`).
   - Honor `palette` polarity (`dark`, `light`, `paper`, `accent`) via `resolvePalette`.
   - Use Remotion's deterministic `useCurrentFrame()` + `spring()`/`interpolate()` — **never CSS transitions or `@keyframes`**.
   - Auto-fit dynamic text using `src/utils/fitTextBlock.ts` so long user inputs never clip.
3. **Wire It Up (`src/Composition.tsx`):**
   Render your component inside `SceneVisual` and register any sensible default backdrop in `defaultBackdropForScene`.
4. **Update Validator & Docs:**
   Add validation support in `scripts/validate-script.mjs` and document the fields cleanly in `README.md` and `AGENTS.md`.

---

## Before Opening a Pull Request

Run every check locally and confirm zero errors:

```bash
npm run lint       # ESLint + TypeScript typecheck
npm run validate   # Validates video.json & examples/*.json
npm run build      # Verifies Remotion bundle compiles cleanly
```

For visual or scene changes, also render a still frame and verify zero overflow inside `1080x1920`:

```bash
npx remotion still Reel out/stills/check.png --frame=60
```

Attach your rendered still PNG (or a short clip) inside the PR description — **never commit generated `.wav`, `.mp4`, `.m4a`, or `out/` files**.
