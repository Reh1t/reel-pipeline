# reel-pipeline

> A local launch-video studio. Give it your product, a reference video whose style you like, and your idea. It researches the product, writes the story and storyboard, shows you every scene as a still, and renders the video **only after you approve**. Voice, images, motion, sound and QA all run on your own machine: **$0 per video, no cloud services.**

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Remotion](https://img.shields.io/badge/Remotion-4.0-blue.svg)](https://www.remotion.dev/)
[![Cost: $0 Local](https://img.shields.io/badge/Cost-%240_Local-brightgreen.svg)](#quickstart)

---

## How it works

```text
 1 intake      product URL or facts  +  reference video (style only)  +  your idea
 2 research    local headless Chrome reads the product pages; the reference is measured (pace, cuts, hook, light/dark)
 3 storyboard  a local LLM (Ollama) writes findings → story → scenes; every claim cites a source
 3b on-screen  the exact text, numbers and labels each scene will show; numbers must exist in the research
 3c stills     one preview frame per scene (no voice, no AI images yet: cheap)
 4 approve     you review, edit or request changes in the browser; Approve stays locked until it can render
 5 build       voice (Kokoro) → AI objects/backgrounds (FLUX via ComfyUI) → Remotion render → mastering
 6 QA          voice/SFX/music stems + 20 measured checks (hook motion, still holds, dead air, loudness, SFX under voice…)
```

Nothing expensive happens before step 4, and nothing changes after it: the video script is copied from the
approved storyboard with no model in between. Edit the storyboard and the approval is void.

## Quickstart

```bash
git clone https://github.com/Reh1t/reel-pipeline.git
cd reel-pipeline
npm install
node scripts/studio.mjs doctor          # checks every local tool and tells you how to fix what's missing
```

Then make a video:

```bash
node scripts/studio.mjs start \
  --product https://your-product.com \
  --reference path/to/a-launch-video-you-like.mp4 \
  --idea "Open with the product name, then the pain, one clear visual per feature. Calm, light, 30 seconds." \
  --look metaphor
```

`start` creates the project, researches, drafts the storyboard, renders the stills and opens the review page
(http://127.0.0.1:4317). Approve there, then:

```bash
node scripts/studio.mjs script <slug>   # approved storyboard → video.json (deterministic)
node scripts/studio.mjs build  <slug>   # voice, images, render, master, QA → out/projects/<slug>/<slug>.mp4
```

No website? Pass the facts instead: `--info "What it is, what it does, numbers you can prove…"`.

### Prerequisites

| Tool | Why | Required |
| --- | --- | --- |
| Node.js 20+ and `npm install` | Remotion render, studio | yes |
| ffmpeg / ffprobe on PATH | encode, measure, master | yes |
| Python 3.11 venv in `.venv` with `requirements.txt` (install PyTorch first) | Kokoro voice, SFX, mastering, QA | yes |
| [Ollama](https://ollama.com) + `ollama pull qwen3.5:9b` | storyboard and on-screen writer | yes |
| [ComfyUI](https://github.com/comfyanonymous/ComfyUI) + FLUX.2 (set `COMFYUI_DIR`) | generated 3D objects and backgrounds | optional (placeholders without it) |
| Chrome or Edge | product research | optional (use `--info`) |
| `.venv-whisper` with `requirements-whisper.txt` | reference transcripts, QA word timing | optional |

Tested on Windows 11 with an 8 GB RTX 3070 Ti; GPU jobs run one at a time.

**Windows:**
```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install torch==2.6.0+cu124 torchaudio==2.6.0+cu124 --index-url https://download.pytorch.org/whl/cu124
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

**Linux / macOS:**
```bash
python3.11 -m venv .venv
.venv/bin/python -m pip install torch==2.6.0 torchaudio==2.6.0
.venv/bin/python -m pip install -r requirements.txt
```

## Looks (templates)

| Look | Scenes | Feel |
| --- | --- | --- |
| `metaphor` | `end-card` (title + closer), `object-line` (one clay-glass 3D object per idea, word-timed type), `tile-line` (typed line + drifting product nouns), `orb-agents`, `checklist`, `word-swap`, `branch-graph` | light, calm, premium launch film |
| `cloud-os` | `sky-opener`, `spatial-desktop`, `finder-info`, `notes-highlight`, `customizer-split`, `sky-rail`, `interactive-grid`, `mascot-orb`, `dot-orbit`, `logo-draw` | desktop-OS product demo |
| reel (9:16) | `hook`, `beats`, `split`, `stat`, `terminal`, `diff`, `repo`, `flow`, `timeline`, `chat`, `card-shine`, `audio-card`, `clip`, `cta` | fast developer reels |

The storyboard rules keep videos varied: a scene type may appear at most twice (`object-line` four times),
and the metaphor look opens on the product name. Every generated object gets one house style, so a video
never mixes realistic metal with clay-glass.

## All commands

```text
node scripts/studio.mjs doctor
node scripts/studio.mjs start    --product <url> [--info] [--brand Name] [--idea] [--reference <file|url>] [--name slug] [--look metaphor]
node scripts/studio.mjs research <slug>
node scripts/studio.mjs draft    <slug> [--look metaphor] [--revise] [--catalog-only]
node scripts/studio.mjs compose  <slug> [--scene N]
node scripts/studio.mjs preview  <slug> [--scene N]
node scripts/studio.mjs review   <slug>
node scripts/studio.mjs status   <slug>
node scripts/studio.mjs script   <slug> [--check]
node scripts/studio.mjs build    <slug> [--no-qa]
node scripts/studio.mjs qa       <slug>
```

Lower level: write a `video.json` by hand (schema in [`src/types.ts`](./src/types.ts), checked by
`npm run validate`) and run `.\make.ps1 -Script my.json -Out out/my.mp4` (or `./make.sh my.json out/my.mp4`).

## Project layout

```text
scripts/studio.mjs           the studio CLI
scripts/studio/              research, draft (storyboard), compose (on-screen text), preview, review page, doctor
scripts/studio/scene-catalog.json   what each scene can show and prove (the writer picks from this)
scripts/qa/                  measure.py, stems.py, check.py, compare.py (+ qa/targets.json)
voice.py / assets.py / sfx.py      Kokoro voice + timing, ComfyUI FLUX/LTX assets with caching, procedural SFX
src/                         Remotion scenes and composition
examples/                    hand-written video.json examples
```

## Contributing & licensing

Contributions, bug reports and new scenes are welcome: see [CONTRIBUTING.md](./CONTRIBUTING.md).

- **Pipeline code:** [MIT](./LICENSE).
- **Remotion** is free for individuals and companies of up to 3 people; larger organizations need a
  [company license](https://www.remotion.dev/docs/license).
- **Models** you download (Kokoro, FLUX.2, Qwen) keep their own licenses; check them before commercial use.
- Reference videos are used only for measuring style; never commit them or their frames.
