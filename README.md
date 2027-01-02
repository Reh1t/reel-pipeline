# reel-pipeline

> **A launch-video studio that runs on your own GPU.** Give it your product, a video whose style you like,
> and your idea. It researches the product, writes a storyboard around the product's core promise, shows you
> every scene as a still, and renders a motion-design launch video **only after you approve**, with voice,
> generated 3D objects, sound effects, music and a measured QA report.
> **$0 per video. No cloud models, no API keys, no subscriptions.**
>
> **New: any-topic 2D videos from one command.** A doodle, stickman or silhouette story, how-to or explainer from
> a prompt: `node scripts/studio.mjs make "<prompt>"`. [How](#make-a-2d-video-in-one-command).
>
> **[See example videos on the web page](https://reh1t.github.io/reel-pipeline/)**

<!--
  Demo media (made with this repo):
    .github/media/launch-2.webp  (inline preview, keep it under ~10 MB)
    .github/media/spacefs.mp4  (the hero: made start to finish by the studio)
    .github/media/launch-2.mp4  (the launch film; .gitignore allows *.mp4 in .github/media/ only)
    .github/media/demo.mp4  (our first launch film)
  Never use footage or frames from a reference video, and never show a brand without its owner's permission.
  This film and the web page (site/) may also show unofficial examples, each labelled as not affiliated with the brand.
-->
<p align="center">
  <a href=".github/media/spacefs.mp4"><img src=".github/media/spacefs.webp" alt="SpaceFS launch video made by reel-pipeline: a shield, agents syncing to one filesystem, a branch graph, and an Apply for Access ending" width="720"></a>
</p>

<p align="center"><b>Made start to finish by reel-pipeline:</b> it read the product page, wrote the story, voiced and
animated it; we approved the storyboard. <a href=".github/media/spacefs.mp4">Watch with sound (MP4, 32 s)</a>.
Unofficial example, not affiliated with SpaceFS.</p>

<p align="center">
  <a href=".github/media/launch-2.mp4"><img src=".github/media/launch-2.webp" alt="NollaFrame launch film: watch parts close into a watch, a coin spins on a desk, and the NollaFrame logo ends it" width="560"></a>
</p>

<p align="center"><b>Add a coding agent and the motion kit, and you get this:</b> NollaFrame's launch film, made with
reel-pipeline on one laptop: rendered in Blender with a local AI voice; the watch is made up.
<a href=".github/media/launch-2.mp4">Watch it with sound (MP4, 48 s)</a>.<br>
Our first film is <a href=".github/media/demo.mp4">here (MP4, 33 s)</a>. The HeyClicky clip in it is an unofficial example, not affiliated with HeyClicky.</p>

[![License: MIT](https://img.shields.io/badge/License-MIT-333333.svg)](./LICENSE)
[![Remotion](https://img.shields.io/badge/Remotion-4.0-555555.svg)](https://www.remotion.dev/)
[![Cost: $0 Local](https://img.shields.io/badge/Cost-%240_Local-111111.svg)](#faq)
[![Status: v0.3 MVP](https://img.shields.io/badge/Status-v0.3_MVP-777777.svg)](./CHANGELOG.md)

**Who it's for:** founders, indie hackers and developers who need a launch or feature video, have a
reasonably recent NVIDIA GPU ([other computers](#hardware-and-platforms)), and would rather approve a storyboard than learn After Effects or pay per
render.

**Contents:** [Mission](#mission-and-vision) · [Looks and formats](#looks-and-formats) · [How it works](#how-it-works) ·
[One-command 2D video](#make-a-2d-video-in-one-command) · [Quickstart](#quickstart) · [Studio API](#studio-api-agents-do-the-work-a-person-approves) ·
[Guardrails](#guardrails-policyyaml) · [How we build it](#how-we-build-it) · [FAQ](#faq) · [Roadmap](#roadmap)

---

## Mission and vision

**Mission:** make launch videos that are true, measured and free to make, on hardware you already own.

**Vision:** a studio where a coding agent does the work, from research to render, and a person keeps the
one decision that matters: Approve. Every claim traces to a source, every step is logged, and every video
is measured before anyone calls it good.

**Goals for v1**

1. Industry-grade motion-design launch videos, judged against a gold reference film.
2. An open-source studio anyone can run, read and extend.
3. $0 per video: every model runs locally. No API keys, no subscriptions.

**What we hold to**

| Principle | What it means in the code |
| --- | --- |
| A person approves first | Only the approve page approves, unless the person grants a time-limited delegation; then an agent's approval runs the same checks and is logged as the agent's (`approve_delegated`). A guardrail and audit trail for cooperative agents, not a sandbox: a process with your user's shell access can read the page's token. |
| Facts come from the research | A spoken or on-screen number that isn't in the project's research blocks the edit. |
| Every scene proves its line | The writer picks scenes from a catalog that says what each one can show and prove. [See the scenes](.github/media/scenes/README.md). |
| Quality is measured, not claimed | Every build ends with QA: voice/SFX/music stems and 24 measured checks, pass/warn/fail, saved in `qa/report.md`. |
| Nothing is deleted | New renders and takes get a version or timestamp; earlier ones stay. |
| Local and $0 | Code review rules flag any cloud model, paid API or remote inference call. |

**Current focus:** any-topic 2D videos from one command and a prompt, with a writer good enough to tell a real
story. Next ([#558](https://github.com/Reh1t/reel-pipeline/issues/558)): Urdu and Arabic videos, app screens, 3D and
launch films.

---

## Looks and formats

**Formats**

| Format | Size | Made by |
| --- | --- | --- |
| 2D video (any topic) | 9:16, 16:9 or 1:1 (`--aspect`), 30 fps | the studio: one `make` command and a prompt, you approve, it builds |
| Launch video | 16:9 or 9:16 (`--aspect`), 30 fps | the studio: one `start` command, you approve, it builds |
| Directed film | set per film (16:9 or 9:16) | a coding agent with the motion-director skill |
| 9:16 reel | 1080×1920, 30 fps | a hand-written `video.json` (the developer-reel scenes) |

Every format renders to an MP4 with mastered audio and gets the same measured QA report, except 2D videos: plan
builds run no QA yet.

These looks ship today:

| Look | Feel | Scenes |
| --- | --- | --- |
| `metaphor` | light, calm, premium launch film: one clay-glass 3D object per idea | `type-sky`, `end-card`, `object-line`, `tile-line`, `orb-agents`, `checklist`, `shortcut`, `before-after`, `word-swap`, `branch-graph`, `file-meter` |
| `cloud-os` | desktop-OS product demo: sky, windows, mascot | `sky-opener`, `spatial-desktop`, `finder-info`, `notes-highlight`, `customizer-split`, `sky-rail`, `interactive-grid`, `mascot-orb`, `dot-orbit`, `logo-draw` |
| `game` | 9:16 gameplay reel from the product's own recordings (`--footage`): stakes, the shot, the result | `phone-screen`, `end-card` |
| 2D (`make`) | doodle, stickman or silhouette characters, diagrams, icons, bubbles and word-lit captions | `--style doodle\|stickman\|silhouette`; blocks in [`src/plan/blocks.json`](./src/plan/blocks.json) |
| reel (9:16) | fast vertical developer reels, 1080x1920 | `hook`, `beats`, `split`, `stat`, `terminal`, `diff`, `repo`, `flow`, `timeline`, `chat`, `card-shine`, `audio-card`, `clip`, `cta` |

The studio makes 16:9 videos by default and 9:16 with `--aspect` (square 1:1 is only for 2D `make` videos). A story format (`--story-format`, see
[formats/](./formats/README.md)) fixes the story's shape: `launch` (free-form, the default), `moment` and `trailer`
are tested; the other formats there are experimental. `--look metaphor` is the tuned path: the writer only picks metaphor scenes
and follows that look's rules. Without `--look`, it picks from the whole scene catalog, `cloud-os` scenes
included. A 2D video (`make`) has its own formats (`--format`): `story`, `how-to`, `explainer`, `launch`,
`app-promo`, `reminder` and `how-made` ([formats/writer/](./formats/writer/)). Reels are written by hand as a `video.json` (see
[Lower level](#lower-level-hand-written-videojson)); the studio can only borrow a few reel scenes.

**Directed films** (like the one above) are the second way to make a video, for the highest quality bar:
a coding agent follows the [motion-director skill](./skills/motion-director/SKILL.md) and builds the film
from the motion kit in `src/kit/motion` (kinetic type, rebuilt animated UI, camera, transitions, sound).
Voice lines are recorded as several scored takes (`scripts/motion/vo.mjs`) and the film passes the same
measured QA. Today each directed film is code in `src/motion/films/<slug>/`; making films from data
instead of code is on the [roadmap](#roadmap).

---

## How it works

**1. Tell it.** A product URL (or the facts as text), a reference video for style, and your idea.

**2. Approve.** It researches, drafts the storyboard and shows one still per scene in your browser. You
edit or ask for changes until it's right. Nothing expensive runs before you press Approve.

**3. Render.** Voice, generated objects, render, mastering and QA run locally. You get an MP4 and a
pass/warn/fail report.

```text
 1 intake      product URL or facts  +  reference video (style only)  +  your idea
 2 research    local headless Chrome reads the product pages; the reference is measured (pace, cuts, hook, light/dark)
 3 storyboard  a local LLM (Ollama) writes findings → story → scenes; every claim cites a source
 3b on-screen  the exact text, numbers and labels each scene will show; numbers must exist in the research
 3c stills     one preview frame per scene (no voice, no AI images yet: cheap)
 4 approve     you review, edit or request changes in the browser; Approve stays locked until it can render
 5 build       voice (Kokoro) → AI objects/backgrounds (FLUX via ComfyUI) → Remotion render → mastering
 6 QA          voice/SFX/music stems + 24 measured checks (hook motion, still holds, dead air, loudness, SFX under voice…)
```

Nothing changes after step 4: the video script is copied from the approved storyboard with no model in
between. Edit the storyboard and the approval is void.

---

## Make a 2D video in one command

A 2D story or explainer (doodle, stickman or silhouette) from a prompt, with no product page, no coding
and no AI agent:

```bash
node scripts/studio.mjs make "How a mountain house uses solar power to pump water." --style doodle --seconds 25
```

1. The local writer turns the prompt into a plan (a few minutes; the terminal shows each step).
2. The terminal prints every shot (its spoken line, what is on screen, its length) and opens the approve page
   (`http://127.0.0.1:4318/approve/<slug>`). Read it and press **Approve**. Nothing is built before that;
   not right? Press Ctrl+C in the terminal: the project is kept and nothing is built.
3. It then voices (Kokoro, a stock voice) and renders the video to `out/projects/<slug>/renders/<slug>-<time>.mp4`.

Needs: Node.js and `npm install`, [uv](https://docs.astral.sh/uv/), ffmpeg, the `.venv` with `requirements.txt`
(the Kokoro voice; see [Prerequisites](#prerequisites)), and [Ollama](https://ollama.com) with the writer's models
(`scripts/studio/writer.models.json`): `ollama pull qwen3.5:9b` and `ollama pull qwen2.5:3b`. No ComfyUI needed.

Flags: `--style doodle|stickman|silhouette` (default doodle) · `--aspect 9:16|16:9|1:1` (default 9:16) ·
`--seconds N` · `--slug name` (default: from the prompt plus the time, so no project is ever overwritten) ·
`--format story|how-to|explainer|launch|app-promo|reminder|how-made|build-chain|twist` · `--think` (the model reasons first: better plans, far slower on an 8 GB GPU).
Have a detailed idea (story beats, facts with their sources, what to show)? Copy
[`docs/templates/brief-2d.md`](docs/templates/brief-2d.md), fill it in, and run
`node scripts/studio.mjs make --brief-file my-brief.md`. Empty sections are left to the writer; a flag you type wins
over the file, and a prompt you type is added before the file's text. The file's `## Story beats` become the
beats the writer follows in order; `node scripts/studio.mjs write <slug> --brief "…" --beats "start|middle|end"` does
the same from the command line.
Stopped or failed? It names the step and the command that resumes it (`write`, `review` or `build <slug>`).

What the writer does: your beats drive the outline; when you give facts, it is told to claim only what they say and
flags lines that go further, so read the shot list before you approve; no two shots show the same picture. Every step's input, thinking and answer go to `write/REPORT.md` in the project, so you
can see why it wrote what it wrote. The voice is the stock Kokoro voice `af_kore`; cloning a voice is opt-in, never
the default. Objects come from our own drawn icons, then the open [Lucide](https://lucide.dev) set (ISC, see
[CREDITS.md](./CREDITS.md)).

Not in this release: Urdu and Arabic videos (captions already draw right to left), app screens, 3D, and launch films
with real app footage or 3D objects. `--format launch` is a 2D story shape only. They are next-update items ([#558](https://github.com/Reh1t/reel-pipeline/issues/558)).

## Quickstart

```bash
git clone https://github.com/Reh1t/reel-pipeline.git
cd reel-pipeline
npm run setup        # checks every tool, installs what's missing, asks before each model download, ends with doctor
```

`npm run setup -- --yes` accepts every download and install, including system installers (`winget`, `brew`, or
`sudo apt-get` and the Ollama install script on Linux), and prints each command it accepted. Rather install by
hand? [Prerequisites](#prerequisites) has every step and link; `node scripts/studio.mjs doctor` checks the result.

**A 2D video on any topic** (no ComfyUI needed; [more](#make-a-2d-video-in-one-command)):

```bash
node scripts/studio.mjs make "How bees make honey, as a short doodle explainer." --style doodle --seconds 25
node scripts/studio.mjs make --brief-file my-brief.md   # copy docs/templates/brief-2d.md and fill it in first
```

**A launch video for your product**, also with **one command**:

```bash
node scripts/studio.mjs start \
  --product https://your-product.example \
  --reference path/to/a-launch-video-you-like.mp4 \
  --idea "Open with the product name, then the pain, one clear visual per feature. Calm, light, 30 seconds." \
  --look metaphor
```

`start` researches, drafts the storyboard, renders one still per scene and **opens the review page in your
browser** (`http://127.0.0.1:4318/review/<slug>/`). Edit or ask for changes there; when you press **Approve**,
the build starts on its own: voice, images, render, mastering and QA, to `out/projects/<slug>/<slug>.mp4` with
`qa/report.md` (every check, pass/warn/fail).

<p align="center">
  <img src=".github/media/review.webp" alt="The review page: the brief, then every scene with its voice line, on-screen text and a preview still; a line is edited, and the Approve storyboard button waits at the bottom" width="860">
  <br><sub>The review page for Tally, a made-up product. Nothing is built until you press Approve.</sub>
</p>

**Try it fast first.** Add `--seconds 8 --quick`: an 8-second video rendered at 270p (`<slug>-270p.mp4`), with
the same voice, mix and QA, so you see what it makes in minutes instead of a full-size render. Build the full
size later with `node scripts/studio.mjs build <slug>`.

`--no-build` stops at the review page; then `node scripts/studio.mjs build <slug>` builds the approved storyboard.

No website? Pass the facts instead: `--info "What it is, what it does, numbers you can prove…"`.
Projects live in `out/projects/<slug>/` (not in git).

---

## Prerequisites

| Tool | Why | Required |
| --- | --- | --- |
| Node.js 22.18+ / 24+ and `npm install` | Remotion render, studio | yes |
| [uv](https://docs.astral.sh/uv/) | runs the studio API: the review and approve pages, and the MCP server | yes |
| ffmpeg / ffprobe on PATH | encode, measure, master | yes |
| Python 3.11 venv in `.venv` with `requirements.txt` (install PyTorch first) | Kokoro voice, SFX, mastering, QA | yes |
| [Ollama](https://ollama.com) + `ollama pull qwen3.5:9b` | storyboard and on-screen writer | yes |
| [ComfyUI](https://github.com/comfyanonymous/ComfyUI) + FLUX.2 klein (set `COMFYUI_DIR`) | generated 3D objects and backgrounds | for `build` of any storyboard with generated images (the `metaphor` and `cloud-os` looks use them); preview stills work without it |
| Chrome or Edge | product research | optional (use `--info`) |
| [Blender](https://www.blender.org) 4.2 or newer (set `BLENDER_PATH` if it isn't found) | ray-traced 3D shots in films (`scripts/motion/blender.mjs`) | optional |
| `.venv-whisper` with `requirements-whisper.txt` | reference transcripts, QA word timing | optional |
| `requirements-voice.txt` in `.venv` | Chatterbox (cloned or expressive voice) and Qwen3-TTS | optional |

Only want to contribute code, with no GPU? The [dev container](./CONTRIBUTING.md#dev-container-any-os-no-gpu)
has Node, Python, uv and ffmpeg ready, and runs every check and CPU render.

**Python venv (Windows):**
```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install torch==2.6.0+cu124 torchaudio==2.6.0+cu124 --index-url https://download.pytorch.org/whl/cu124
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
```

**Python venv (Linux / macOS):**
```bash
python3.11 -m venv .venv
.venv/bin/python -m pip install torch==2.6.0 torchaudio==2.6.0
.venv/bin/python -m pip install -r requirements.txt
```

**ComfyUI models.** `pipeline/assets.py` starts ComfyUI headless on its own (`--lowvram`, 127.0.0.1); you don't
need to keep it running. It expects ComfyUI's own venv at `$COMFYUI_DIR/.venv`, the
[ComfyUI-GGUF](https://github.com/city96/ComfyUI-GGUF) custom node, and these files:

| File (click to download) | Size | Folder under `$COMFYUI_DIR/models/` | Used for |
| --- | --- | --- | --- |
| [`flux-2-klein-4b-Q4_K_M.gguf`](https://huggingface.co/unsloth/FLUX.2-klein-4B-GGUF/resolve/main/flux-2-klein-4b-Q4_K_M.gguf) | 2.6 GB | `diffusion_models/` | still images and 3D objects |
| [`Qwen3-4B-Q4_K_M.gguf`](https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf) | 2.5 GB | `text_encoders/` | FLUX.2 text encoder |
| [`flux2-vae.safetensors`](https://huggingface.co/Comfy-Org/flux2-klein-4B/resolve/main/split_files/vae/flux2-vae.safetensors) | 0.3 GB | `vae/` | FLUX.2 VAE |
| [`ltxv-2b-0.9.8-distilled-fp8.safetensors`](https://huggingface.co/Lightricks/LTX-Video/resolve/main/ltxv-2b-0.9.8-distilled-fp8.safetensors) | 4.5 GB | `checkpoints/` | motion loops (LTX-Video), only scenes that ask for one |
| [`t5-v1_1-xxl-encoder-Q4_K_M.gguf`](https://huggingface.co/city96/t5-v1_1-xxl-encoder-gguf/resolve/main/t5-v1_1-xxl-encoder-Q4_K_M.gguf) | 2.9 GB | `text_encoders/` | LTX-Video text encoder |

Generated images are cached in `public/build/images/` (keyed by their prompt and settings), so rebuilding a
video doesn't regenerate them. Objects the [library](#reusable-library) already has are never generated.

**Voices.** Kokoro is the default narrator (fast, clear). For a more expressive read, install
`requirements-voice.txt` into `.venv` (Chatterbox and Qwen3-TTS, pinned to the PyTorch above; the file
lists its two install commands) and start the project with `--voice chatterbox`: it uses Chatterbox's
built-in voice, about twice Kokoro's pitch range in our A/B with the same word clarity. Hand-written
scripts can instead clone a voice: with `"tts": "chatterbox"` and a clean 10–15 s `my_voice.wav` in `voices/`
(or `voicePrompt`), `pipeline/voice.py` clones it. Only clone voices you own or have consent to use;
`my_voice.*` and `voices/` are gitignored.

---

## Hardware and platforms

**Prepared for every common computer, tested end to end on one.** Setup detects your computer and installs the
matching build: Windows, Linux and Mac; NVIDIA, AMD, Apple M-chip and Intel Arc graphics, or no graphics card at all
(then the studio uses the scene catalog and the library instead of generated images). CI runs the tests on Linux,
Windows and macOS. But a full video, from start to MP4, has only been made on Windows 11 with an NVIDIA RTX 3070 Ti
laptop GPU (8 GB VRAM) and 16 GB RAM. The rest of this section is our estimate. If you try another computer, please
[open an issue](https://github.com/Reh1t/reel-pipeline/issues/new/choose) with what worked and what didn't: that's the
most useful contribution right now.

Three parts need power, one at a time: the **writer** (Ollama), the **voice** (Kokoro) and the **images**
(ComfyUI with FLUX.2). The images need a graphics card most. With 8 GB of RAM or less, go by the RAM row, whatever
your card.

| Your computer | What to expect | Writer to download | Images (ComfyUI) |
| --- | --- | --- | --- |
| NVIDIA, 8 GB VRAM, 16 GB RAM | everything (tested) | `qwen3.5:9b` (6.6 GB) | yes |
| NVIDIA, 10 GB VRAM or more | everything, with more room | `qwen3.5:9b`; with 24 GB you can try `qwen3.5:27b` (17.5 GB) | yes |
| NVIDIA, 4 to 6 GB VRAM, 16 GB RAM | probably everything, slower | `qwen3.5:4b` (3.3 GB) | try it; low-memory mode is already on |
| Less than 4 GB VRAM or no graphics card, 16 GB RAM | storyboard, preview stills, voice and rendering, all slow | `qwen3.5:4b` | skip |
| 8 GB RAM | tight: close other apps and expect it to be slow | `qwen3.5:2b` (2.7 GB) | skip, unless you have 4 GB VRAM or more |
| 4 GB RAM | not enough for the full tool | none | use the [mini-studio](https://reh1t.github.io/reel-pipeline/#try) in your browser |
| AMD card on Linux (ROCm), or Intel Arc | prepared, untested: setup installs the ROCm or XPU build of PyTorch | by VRAM, as above | try it |
| AMD card on Windows | prepared, untested: the writer may use the card; voices and images run on the processor | by VRAM, as above | skip |
| Mac with an M chip, 16 GB or more | prepared, untested: probably everything, slower | `qwen3.5:9b`, or `qwen3.5:4b` if it feels tight | try it |
| Mac with an M chip, 8 GB | storyboard, preview stills, voice and rendering | `qwen3.5:2b` | skip |
| Mac with an Intel chip | the setup below won't work: PyTorch 2.6 has no version for it | none | use the mini-studio |

- **Using a smaller writer.** Download it, then set `STUDIO_MODEL` in the same terminal before `doctor` and `start`.
  Smaller writers make weaker storyboards, so check every line.
  ```bash
  ollama pull qwen3.5:4b
  export STUDIO_MODEL=qwen3.5:4b          # Linux and macOS
  $env:STUDIO_MODEL = "qwen3.5:4b"        # Windows PowerShell
  ```
- **Your own example scripts.** Compose reads only the shared `examples/*.json` by default, so every clone gets the
  same scene defaults. Set `STUDIO_LOCAL_EXAMPLES=1` to read your `examples/*.local.json` (and a `*-gold.json`) first;
  `generated-*.json` from `new-video.mjs` stays out of both.
- **No image generator.** When no ComfyUI folder is found, the studio drafts from the scene catalog (leaving out
  the scenes that always generate an image) and the [library](#reusable-library) only. If a scene still needs a generated image, Approve stays locked and says
  so: pick another scene or a library object. `STUDIO_IMAGES=0` (or `false`/`no`/`off`) forces this mode, for example when ComfyUI is installed but has no graphics card or no FLUX files;
  `doctor` notes ComfyUI as missing but still reports ready.
- **Macs share one memory** between the processor and the graphics, so "16 GB" covers both, plus macOS itself.
  Ollama and the Chatterbox voice use the M chip's graphics; Kokoro runs on the processor.
- **Linux:** go by your graphics card in the table and use the Linux commands above. Ollama and ComfyUI both support it.
- **No NVIDIA card:** setup installs the right PyTorch for your computer (`doctor` shows what it found). Kokoro and
  Chatterbox work on any computer (Chatterbox is slow on the processor); the Qwen3-TTS voice needs NVIDIA.
  `STUDIO_TORCH_DEVICE=cpu` forces the processor.
- **Disk:** plan for about 25 GB with images, or about 10 GB without. LTX-Video adds 7.4 GB.
- **Known gaps** are in the [CHANGELOG](./CHANGELOG.md#known-limitations).

---

## All commands

```text
node scripts/studio.mjs doctor
node scripts/studio.mjs make     "<prompt>" [--brief-file brief.md] [--style doodle|stickman|silhouette] [--aspect 9:16|16:9|1:1]
                                 [--seconds N] [--format story|how-to|explainer|…] [--slug name] [--think]
node scripts/studio.mjs write    <slug> --brief "…" [--beats "a|b|c"] [--brief-file brief.md] [--must-say "a|b"] [--sources "…"]
node scripts/studio.mjs start    --product <url> [--info "…"] [--brand Name] [--idea "…"] [--reference <file|url>] [--name slug]
                                 [--look metaphor|game] [--story-format launch|moment|trailer|…] [--aspect 16:9|9:16]
                                 [--seconds N] [--drafts 1-5] [--voice kokoro|chatterbox] [--quick] [--no-build]
                                 [--footage list.json] [--stores google-play,app-store] [--footage-volume 0..1]
node scripts/studio.mjs footage  <slug> <list.json> [--stores …]   the product's own recordings and screenshots
node scripts/studio.mjs avoid    <slug> "phrase" …                  phrases the product must never say
node scripts/studio.mjs pronounce <slug> "Word=how it sounds" …     names the voice gets wrong
node scripts/studio.mjs new      --product <url> [--info] [--brand] [--idea] [--reference] [--name]     (create only)
node scripts/studio.mjs research <slug> [--pages 4] [--no-reference]
node scripts/studio.mjs brand    <slug> [--logo file] [--colors "#accent,#ink,#bg"] [--font "Heading,Body"] [--images …]
node scripts/studio.mjs draft    <slug> [--look metaphor] [--revise] [--catalog-only] [--no-compose] [--model qwen3.5:9b]
node scripts/studio.mjs compose  <slug> [--scene N] [--all]
node scripts/studio.mjs preview  <slug> [--scene N]
node scripts/studio.mjs review   <slug>
node scripts/studio.mjs status   <slug>
node scripts/studio.mjs script   <slug> [--check]
node scripts/studio.mjs build    <slug> [--no-qa] [--quick]   (makes video.json from the approved storyboard if needed)
node scripts/studio.mjs qa       <slug>                       (re-run QA; one build at a time on a machine)
```

`npm run doctor` and `npm run studio -- <command> …` are shortcuts for the same CLI.

### Lower level: hand-written `video.json`

Write a `video.json` (schema in [`src/types.ts`](./src/types.ts), examples in [`examples/`](./examples),
checked by `npm run validate`) and build it:

```bash
npm run make -- my.json out/my.mp4                      # any OS (add --draft for a half-size render)
npm run captions -- public/build/video.resolved.json --srt out/my.srt --vtt out/my.vtt  # caption files, after the build
npm run dev                                             # Remotion Studio, live preview
npx remotion still Reel out/stills/check.png --frame=60 # one frame for a quick check
```

---

## Studio API: agents do the work, a person approves

`studio_api/` is the studio's typed core (Python 3.11, Pydantic, mypy `--strict`). It serves the same
commands three ways:

```bash
uv run python -m studio_api.app          # HTTP on 127.0.0.1:4318, approve pages at /approve/<slug>
uv run python -m studio_api.mcp_server   # MCP over stdio; .mcp.json starts it for Claude Code
uv run python -m studio_api.tui          # approvals inbox in the terminal
```

- **States:** `drafting → in_review → approved → building → built | failed`. Every command, accepted or
  refused, is an event in `out/projects/<slug>/events.jsonl`. Events are hash-chained, so an edited
  history is detected (`get_audit_log` reports `chain_ok`).
- **MCP tools:** `list_projects`, `create_project`, `draft_storyboard`, `get_storyboard`, `edit_scene`,
  `check_renderable`, `request_approval`, `approve_under_delegation`, `start_build`, `get_build_status`, `cancel_build`, `get_run_trace`, `get_qa_report`,
  `explain_policy`, `get_audit_log`, `get_plan`, `edit_plan`. `request_approval` returns the approve page's URL for a person.
  A plan project (a folder with `plan.json` and no `storyboard.json`) is read with `get_plan` and approved with
  its hash, like a storyboard. `edit_plan` (or `POST /api/projects/<slug>/plan`) changes it with plan ops and the
  hash it was read at; an edit after review voids the approval.
- **Delegation (away from the desk):** `uv run python -m studio_api.delegation grant --hours 8` lets agents approve
  for up to 24 hours (`approve_under_delegation`, or `python -m studio_api.delegation approve <slug>`). Every check
  still runs, the log names the approval `approve_delegated` with the grant, and `revoke` ends it early. A plan on a
  sensitive topic (health, money, law, religion) always waits for you.
- **Inbox:** the terminal lists every project (waiting for approval first), its policy verdicts and recent
  events. `a` opens the approve page; the inbox itself cannot approve.
- **Approval:** on the approve page, which carries a per-run token and must post from its own origin (or under a
  delegation, above).
  An approval is tied to the storyboard's hash, so any later edit voids it.
- **Builds:** idempotent (the same key returns the same run), cancellable (the whole process tree) and
  stopped after a timeout. Each run is `runs/<run_id>.json`.
- **Tracing:** each build writes `runs/<run_id>.trace.jsonl`, one span per stage and per local LLM call,
  with time and tokens. Cost is $0.00 by design, and tokens are still counted.
- **Errors:** one list of stable codes (`ErrorCode` in `studio_api/models.py`). The same code comes back over
  HTTP (as problem JSON) and over MCP.

The threat model is written in `studio_api/app.py`. It stops approval through the API's tools and from other
websites. It does not sandbox a process that already has shell access to your machine.

### Guardrails (`policy.yaml`)

The rules are data. The API checks them on every edit, approval request and build, and logs each verdict
with the policy version, so past events keep the rules they ran under. `explain_policy` shows every rule's
verdict on a storyboard.

| Rule | Severity | Checks |
| --- | --- | --- |
| `claims.must_cite_research` | block | every spoken number appears in the project's research |
| `claims.forbidden_phrases` | block | claims a brand may not make (listed per brand) |
| `brand.palette` | block | off-brand colours (listed per brand) |
| `length.max_seconds` | warn | the video runs over 60 s |
| `scene.max_words` | warn | one scene's voice line is over 30 words |

Rule ids are fixed in `studio_api/policy.py`. Severity, messages, brands and limits are yours to set; raise
`policy_version` on every change.

---

## Brand kit: the product's look

A video should look like the product it's about. Right after research, `start` builds a brand kit for
the product in `public/brands/<name>/`: its logo (as a transparent mark), brand colour, ink and background
colours, and fonts, each with where it came from. Only the product's own site is read.

```bash
node scripts/studio.mjs brand <slug>                                          # again, for a studio project
node scripts/brand/brand-kit.mjs --name "Acme" --url https://acme.example      # any product
node scripts/brand/brand-kit.mjs --name "Acme" --logo icon.png --images out/recordings/*.png   # an app, no site
```

Open `review.png` in that folder and check it: the logo on light and dark, the colours, the fonts. Fix
anything with `--logo`, `--colors` or `--font` (or edit `brand.json`). An app icon is fine as `--logo`:
its plate is removed and the mark kept. Brand fonts that aren't bundled render as the closest bundled font.
Agents follow [`skills/brand-kit/SKILL.md`](./skills/brand-kit/SKILL.md).

To turn a finished script into a directed motion-design film (kinetic type, rebuilt animated UI, a camera,
word-synced motion, a full mix), agents follow [`skills/motion-director/SKILL.md`](./skills/motion-director/SKILL.md).
Films are separate compositions in `src/motion/films/`; `MotionKitSampler` shows the kit.

## Reusable library

`public/library/` holds building blocks any video can reuse, all made by this project:

| Folder | What | Made by |
| --- | --- | --- |
| `sfx/` | 20 sound effects: whoosh, pop, click, key, chime, stamp, blast rumble, steel clang… | synthesized in code (`pipeline/sfx.py`) |
| `music/` | 3 music beds (120 BPM launch, open "space", minimal pulse) | synthesized in code |
| `backgrounds/` | skies, painted landscapes, studio backdrops, silk waves | FLUX.2 klein, prompts recorded |
| `objects/` | 3D objects cut out on transparency: box, folder, padlock, shield, hourglass… | FLUX.2 klein, prompts recorded |
| `clips/` | 12 motion loops (4–6 s): cloud glides, painted skies, flower fields, glass orbs | LTX-Video 0.9.8, prompts recorded |

`library.json` lists every item with what it is, how it was made and its license. When a storyboard
asks for an object the library has (matched by name: "a cardboard box" → `objects/box.png`), the studio
uses it instead of generating one. Use any item in a `video.json` by its path, e.g.
`"objectImage": "library/objects/padlock.png"`.

```bash
node scripts/library.mjs list [objects]
node scripts/library.mjs add my-box.png --kind objects --names "box,parcel" --tags "storage" --about "Open box." --license MIT
node scripts/library.mjs check
```

Add only what any video could reuse and that you made or may share. One video's voice, product
screenshots and generated images go to `public/build/`, which is rebuilt for every video and never
published.

## Recording a mobile app

For app launch videos, film the real app in the free Android Emulator on this computer:

```bash
node scripts/device/android.mjs setup     # Play Store system image + a Pixel-sized emulator
node scripts/device/android.mjs start     # first time: sign in to Google Play and install your app
node scripts/device/android.mjs clean     # clean status bar (9:41, full battery and signal)
node scripts/device/android.mjs record onboarding   # Enter to stop -> out/recordings/onboarding.mp4
node scripts/device/android.mjs shot home            # -> out/recordings/home.png
```

It needs hardware acceleration: on Windows, turn on the "Windows Hypervisor Platform" feature once.
Only record apps you own or have permission to show.

## Project layout

```text
scripts/studio.mjs                 the studio CLI (doctor, start, review, script, build, qa, ...)
scripts/studio/                    research, draft (storyboard), copy edit, compose (on-screen text), preview, review page
scripts/studio/scene-catalog.json  what each scene can show and prove (the writer picks from this)
scripts/studio/gallery.mjs         npm run gallery: a picture of each scene, for .github/media/scenes/
scripts/studio/config.mjs          shared studio defaults: writer model (STUDIO_MODEL overrides), review port
studio_api/                        typed core: models, state machine + hash-chained audit log, policy,
                                   build jobs, tracing, HTTP API (app.py) and MCP server (mcp_server.py)
policy.yaml                        the guardrails the studio API enforces (rules as data, versioned)
tests/                             studio_api tests (pytest) and fixtures (a fictional "Tally" project)
.mcp.json                          starts the studio's MCP server for Claude Code
scripts/qa/                        measure.py, stems.py, check.py, compare.py (+ qa/targets.json, qa/rubric.md)
scripts/audio/                     score.py: music arranged to the story
pipeline/                          voice.py (CLI; engines in voice_engines.py, word timing in voice_align.py), assets.py (ComfyUI FLUX/LTX, cached), sfx.py, clips.py
scripts/brand/                     brand-kit.mjs + pixels.py: the product's logo, colours and fonts
scripts/library.mjs                list / add / check the reusable library
scripts/device/                    android.mjs: film an app in the Android Emulator
skills/                            instructions for coding agents (brand-kit, motion-director)
scripts/motion/                    vo.mjs: voice a film's lines and get word timings; blender.mjs: render a ray-traced 3D shot
scripts/make.mjs                   voice -> assets -> music -> preflight -> render -> master, for one video.json
scripts/captions.mjs               SRT and VTT caption files for the last build
src/                               Remotion entry, composition, types and theme
src/kit/                           every reusable building block: components/, motion/ (the motion-director kit:
                                   type, rebuilt UI, camera, transitions, sound), audio/ (mix), utils/
src/scenes/                        the studio's scene templates
src/motion/films/                  directed films (one folder each)
examples/                          hand-written video.json examples (fictional "Acme" products)
recipes/                           frozen art direction for a look (scene order, slots, timing)
brand/                             NollaFrame logo, profile photos and the script that makes them
public/library/                    reusable sound effects, music, backgrounds, objects, clips (+ library.json)
public/brands/                     brand kits (only the demo and NollaFrame are published)
public/fonts/                      bundled fonts (OFL)
public/build/                      one video's voice, images, clips, score and video.resolved.json (never published)
out/                               everything rendered or researched, never published: videos/, films/, projects/,
                                   qa/, references/, research/, archive/ (old experiments kept for review)
```

---

## How we build it

Every change follows the same standards. The full rules for people and coding agents are in
[CLAUDE.md](./CLAUDE.md) and [AGENTS.md](./AGENTS.md).
How the parts fit is in [docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md), and why they were built this way in the
[decision records](./docs/adr/).

- **One change, one PR, 500 changed lines or fewer.** Lockfiles, test fixtures, generated schemas and eval
  results don't count. CI enforces the limit.
- **Test first.** The failing test lands with the change. Risky logic is mutation-checked: we break it on
  purpose and confirm that a test fails.
- **Two AI reviewers on PRs:** Claude Code Review (automatic on branches of this repo; it can't run on forks, so a
  maintainer reviews those) and CodeRabbit (its rules are in
  [`.coderabbit.yaml`](./.coderabbit.yaml)). Every finding gets a fix or a written reason.
- **A typed core.** `studio_api/` runs mypy `--strict`. Files, events and API responses are Pydantic
  models, and JSON schemas for the files live in `studio_api/schema/`.
- **One source of truth.** A value or helper defined twice gets merged. Each rule lives in one place: Python
  calls the Node storyboard checks instead of porting them.
- **Plain commits and PRs.** [Conventional Commits](https://www.conventionalcommits.org/) (`feat(api): …`,
  `fix(trace): …`). A PR body says what changed, why, what's not included and how it was verified.

**CI** runs on every pull request and on every push to `main`:

| Job | What it runs |
| --- | --- |
| Lint, Schema Validate & Bundle (Node 22 and 24) | eslint and tsc, prettier, `video.json` validation, Node tests, Remotion bundle |
| Python Syntax Check | compiles every pipeline script, loads its imports, voice-scoring self-checks |
| studio_api | ruff lint and format, mypy `--strict`, pytest |
| Changed lines <= 500 | the PR size limit |
| CodeQL | code scanning for Actions, JavaScript/TypeScript and Python |
| Claude Code Review | an AI review of each PR |

Run the same checks locally:

```bash
npm run lint && npm run format:check && npm run validate && npm test
uv run --extra dev ruff check studio_api tests && uv run --extra dev ruff format --check studio_api tests
uv run --extra dev mypy && uv run --extra dev pytest
```

**Evals for the draft stage.** The storyboard is written by a local LLM, so tests alone can't say whether a prompt
or model change made drafts worse. `uv run python -m studio_api.evals` drafts a storyboard for each of the 6
fictional briefs in [`evals/storyboard/cases/`](./evals/storyboard/cases) and scores it with the studio's own checks:
valid storyboard, scene count, every spoken number cited, estimated length, the policy's verdicts, banned overclaims,
plus time and tokens. Results go to `evals/results/` with the model, policy version and commit. It needs Ollama and
a GPU (a draft takes minutes), so CI tests the scoring with a fake writer and the eval runs by hand.

First results (2026-12-14, `qwen3.5:9b`, policy v1, on a laptop RTX 3070 Ti): **4 of 6 briefs pass every check.**
The two failures are real: `docklet` came out at 4 scenes and about 16 seconds for a brief asking for about 30, and
the `stackhound` story arc promised "zero downtime", an overclaim the brief doesn't support. A case takes 3 to 5
minutes. The run was stopped once to keep the GPU under 88 °C, so the last case ran on its own:
[run 1](./evals/results/2026-12-14-112040.md) (5 cases), [run 2](./evals/results/2026-12-14-114344.md) (1 case).
Each run keeps the storyboards it scored.

Latest (2026-12-27, same laptop): **`qwen3.5:9b` passes 6 of 6** after two fixes: a clock time ("3 AM") no longer
counts as a claim, and the copy edit now removes numbers the research doesn't hold. The day before it passed 5 of 6.
`gemma4:12b` passed 4 of 6 and crashed Ollama on 8 of its 12 tries, so qwen stays the default:
[comparison](./evals/results/2026-12-27-writer-comparison.md).

---

## FAQ

**What does it cost?** Nothing per video. You need the hardware and the electricity; every model runs
locally and the code is MIT. One exception: companies of 4 or more people need a Remotion company license for the
video engine, [about $25 per month for each person who renders](https://www.remotion.dev/docs/license/pricing).

**Why not just ask Claude Code (or another coding agent) to write a Remotion video?** You can, and our best films
were made that way with this repo's motion kit. The studio adds what a prompt doesn't: it runs offline for $0 with a
local writer; every number spoken must exist in the product's research, or Approve stays locked; a person approves the
storyboard, and the approval is logged; 24 measured checks (loudness, dead air, pacing) grade the result; and the
writer is measured on fixed briefs ([evals](#how-we-build-it)). A coding agent can drive all of it through the MCP tools.

**What starts when I open the repo in Claude Code?** `.mcp.json` registers the studio's MCP server, a local process
that reads and edits projects in `out/projects/` and listens on nothing outside your machine. Its tools can't approve
(unless you grant a time-limited delegation). `npm run setup -- --yes` accepts every install it would ask about,
including `winget`/`brew`/`sudo apt-get` and the Ollama install script on Linux, and prints each one.

**Does anything leave my machine?** No product data, script, voice or image is sent to an AI service.
The network is used only to: read the product pages you point it at (with your local Chrome/Edge), download
a reference *link* if you give one instead of a file (yt-dlp), and download models and packages the first
time. The studio API, which serves the review and approve pages, listens on 127.0.0.1:4318 only and takes a
person's changes only from the pages it served (a per-run token, checked origin and host), so another website
open in your browser can't edit or approve for you.

**What about model licenses?** The pipeline code is MIT, but the models you download keep their own
licenses, and some differ by size or version. Check each before commercial use:

| Component | Role | License |
| --- | --- | --- |
| [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) | default voice | Apache-2.0 |
| [Chatterbox](https://github.com/resemble-ai/chatterbox) | optional expressive voice (`--voice chatterbox`) and voice cloning; output carries its inaudible Perth watermark | MIT |
| Qwen (`qwen3.5:9b` via Ollama) | storyboard writer | see the model page on [ollama.com](https://ollama.com/library) |
| [FLUX.2 klein 4B](https://huggingface.co/black-forest-labs/FLUX.2-klein-4B) | images and 3D objects | Apache-2.0 |
| [LTX-Video](https://github.com/Lightricks/LTX-Video) | optional motion loops | see Lightricks' model card |
| [ComfyUI](https://github.com/comfyanonymous/ComfyUI) | runs FLUX/LTX (separate process, not bundled) | GPL-3.0 |
| [Remotion](https://www.remotion.dev/docs/license) | rendering | free for individuals and companies up to 3 people; larger companies need a company license ([about $25 per month per person who renders](https://www.remotion.dev/docs/license/pricing)) |
| Fonts in `public/fonts/` | typography | SIL OFL 1.1 ([details](./public/fonts/OFL.md)) |
| `public/library/` | reusable sound effects, music, backgrounds, objects | MIT, made by this project (see `library.json`) |
| `public/library/clips/` | reusable motion loops | made with LTX-Video: free for individuals and organizations under $10M annual revenue (Lightricks' license) |

**What is the reference video used for?** Measuring style only: pace, cut rate, hook timing, light/dark
rhythm. Its frames and audio are never put in your video. Don't commit reference videos or their frames.

**Can I edit the video before it renders?** Yes. That's the point of the review page: edit any line, ask
for changes, re-render stills. The approval is tied to a hash of the storyboard, so any edit needs a new
approval.

**How do I know a video is good?** `build` runs QA: voice/SFX/music stems plus the checks in
[`qa/targets.json`](./qa/targets.json) (loudness, true peak, frozen frames, dead air, SFX masking words…),
written to `out/projects/<slug>/qa/report.md`. Taste still needs your eyes; see [`qa/rubric.md`](./qa/rubric.md).

---

## Roadmap

- [x] Studio MVP: research → storyboard → stills → approval → render → QA (v0.1.0)
- [x] Demo video in this README
- [x] CI on every pull request: lint, types, tests, Python checks, a 500-line PR limit
- [x] Typed studio API (FastAPI + MCP) with a hash-chained audit log: agents drive everything except approval
- [x] Guardrails as data (`policy.yaml`), versioned and audited; per-step build tracing (time, tokens, error codes)
- [x] Any-topic 2D videos (doodle, stickman, silhouette; story, how-to, explainer) from one command and a prompt
- [x] A writer that follows your beats, checks its claims against your facts and shows its work (`write/REPORT.md`)
- [ ] Directed films from data: one `film.json` per film and one renderer, written by a local model, no code per film
- [x] Linux, macOS, AMD, Apple M-chip, Intel Arc and no-GPU computers detected, with the matching install
- [ ] Linux, macOS, AMD and no-GPU computers verified end to end (a full video on each)
- [ ] Critic loop: a local vision model reviews frame sheets and proposes fixes before you watch
- [ ] More looks: problem → offer explainer (long-form), product-as-narrator (vertical)
- [x] Studio-made 9:16 videos and square 2D `make` videos (`--aspect`), story formats (`--story-format`), real app footage
- [x] One command from brief to video, and fast 270p check renders (`--quick`)

What comes next is tracked in [#558](https://github.com/Reh1t/reel-pipeline/issues/558): Urdu and Arabic videos, app
screens, 3D and launch films. The writer's own plan (idea to story, screenplay, script and shot list) is
[#557](https://github.com/Reh1t/reel-pipeline/issues/557). Ideas and votes welcome in
[issues](https://github.com/Reh1t/reel-pipeline/issues).

---

## Contributing and licensing

Bug reports, platform reports and new scenes are welcome. Every pull request runs the checks in
[CI](./.github/workflows/ci.yml) and must stay under 500 changed lines; coding agents follow
[CLAUDE.md](./CLAUDE.md) and [AGENTS.md](./AGENTS.md). See [CONTRIBUTING.md](./CONTRIBUTING.md), the
[Code of Conduct](./CODE_OF_CONDUCT.md) and [SECURITY.md](./SECURITY.md). Credits for upstream skills and
libraries are in [CREDITS.md](./CREDITS.md).

**Want to help?** Pick an issue labelled
[`good first issue`](https://github.com/Reh1t/reel-pipeline/issues?q=is%3Aopen+label%3A%22good+first+issue%22) or
[`help wanted`](https://github.com/Reh1t/reel-pipeline/issues?q=is%3Aopen+label%3A%22help+wanted%22), or start from
the roadmap ([#558](https://github.com/Reh1t/reel-pipeline/issues/558)) and the writer
([#557](https://github.com/Reh1t/reel-pipeline/issues/557)). New scenes: `npm run gallery` draws a picture of each one.
How we review and accept your PR: [docs/REVIEWING_CONTRIBUTIONS.md](./docs/REVIEWING_CONTRIBUTIONS.md). Thanks to
[@BurhanHussain1](https://github.com/BurhanHussain1) and [@Nitjsefnie](https://github.com/Nitjsefnie) for their
contributions in this release.

- **Pipeline code:** [MIT](./LICENSE).
- **Remotion, models and fonts** keep their own licenses (see the [FAQ](#faq)).
- Reference videos are used only for measuring style; never commit them or their frames.
