# reel-pipeline

> **A launch-video studio that runs on your own GPU.** Give it your product, a video whose style you like,
> and your idea. It researches the product, writes a storyboard around the product's core promise, shows you
> every scene as a still, and renders a motion-design launch video **only after you approve**, with voice,
> generated 3D objects, sound effects, music and a measured QA report.
> **$0 per video. No cloud models, no API keys, no subscriptions.**

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](./LICENSE)
[![Remotion](https://img.shields.io/badge/Remotion-4.0-blue.svg)](https://www.remotion.dev/)
[![Cost: $0 Local](https://img.shields.io/badge/Cost-%240_Local-brightgreen.svg)](#faq)
[![Status: v0.1 MVP](https://img.shields.io/badge/Status-v0.1_MVP-orange.svg)](./CHANGELOG.md)

**Who it's for:** founders, indie hackers and developers who need a launch or feature video, have a
reasonably recent NVIDIA GPU, and would rather approve a storyboard than learn After Effects or pay per
render.

---

## See it

<!--
  Demo media (made with this repo):
    .github/media/demo.gif  (inline preview, keep it under ~10 MB)
    .github/media/demo.mp4  (full-quality clip; .gitignore allows *.mp4 in .github/media/ only)
  Never use footage or frames from a reference video, and never show a brand without its owner's permission.
-->
<p align="center">
  <a href=".github/media/demo.mp4"><img src=".github/media/demo.gif" alt="NollaFrame launch film, made with reel-pipeline" width="720"></a>
</p>

<p align="center"><b>NollaFrame's own launch film</b>, made with this repo on one laptop GPU at $0:
script, voice, animation, mix and QA. <a href=".github/media/demo.mp4">Watch it with sound (MP4, 33 s)</a>.<br>
The clips inside it are other films this repo made, shown with their owners' permission.</p>

Three looks ship today:

| Look | Feel | Scenes |
| --- | --- | --- |
| `metaphor` | light, calm, premium launch film: one clay-glass 3D object per idea | `type-sky`, `end-card`, `object-line`, `tile-line`, `orb-agents`, `checklist`, `word-swap`, `branch-graph`, `file-meter` |
| `cloud-os` | desktop-OS product demo: sky, windows, mascot | `sky-opener`, `spatial-desktop`, `finder-info`, `notes-highlight`, `customizer-split`, `sky-rail`, `interactive-grid`, `mascot-orb`, `dot-orbit`, `logo-draw` |
| reel (9:16) | fast vertical developer reels, 1080x1920 | `hook`, `beats`, `split`, `stat`, `terminal`, `diff`, `repo`, `flow`, `timeline`, `chat`, `card-shine`, `audio-card`, `clip`, `cta` |

The studio makes 16:9 videos. `--look metaphor` is the tuned path: the writer only picks metaphor scenes
and follows that look's rules. Without `--look`, it picks from the whole scene catalog, `cloud-os` scenes
included. Reels are written by hand as a `video.json` (see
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
 6 QA          voice/SFX/music stems + 21 measured checks (hook motion, still holds, dead air, loudness, SFX under voice…)
```

Nothing changes after step 4: the video script is copied from the approved storyboard with no model in
between. Edit the storyboard and the approval is void.

---

## Quickstart

```bash
git clone https://github.com/Reh1t/reel-pipeline.git
cd reel-pipeline
npm install
node scripts/studio.mjs doctor          # checks every local tool and tells you how to fix what's missing
```

Install what `doctor` asks for (see [Prerequisites](#prerequisites)), then make a video:

```bash
node scripts/studio.mjs start \
  --product https://your-product.com \
  --reference path/to/a-launch-video-you-like.mp4 \
  --idea "Open with the product name, then the pain, one clear visual per feature. Calm, light, 30 seconds." \
  --look metaphor
```

`start` creates the project, researches, drafts the storyboard, renders the stills and serves the review page
at http://127.0.0.1:4317 (open it in your browser). Approve there, then:

```bash
node scripts/studio.mjs script <slug>   # approved storyboard → video.json (deterministic, no model)
node scripts/studio.mjs build  <slug>   # voice, images, render, master, QA → out/projects/<slug>/<slug>.mp4
```

No website? Pass the facts instead: `--info "What it is, what it does, numbers you can prove…"`.
Projects live in `out/projects/<slug>/` (not in git).

---

## Prerequisites

| Tool | Why | Required |
| --- | --- | --- |
| Node.js 20.19+ / 22.13+ / 24+ and `npm install` | Remotion render, studio | yes |
| ffmpeg / ffprobe on PATH | encode, measure, master | yes |
| Python 3.11 venv in `.venv` with `requirements.txt` (install PyTorch first) | Kokoro voice, SFX, mastering, QA | yes |
| [Ollama](https://ollama.com) + `ollama pull qwen3.5:9b` | storyboard and on-screen writer | yes |
| [ComfyUI](https://github.com/comfyanonymous/ComfyUI) + FLUX.2 klein (set `COMFYUI_DIR`) | generated 3D objects and backgrounds | for `build` of any storyboard with generated images (the `metaphor` and `cloud-os` looks use them); preview stills work without it |
| Chrome or Edge | product research | optional (use `--info`) |
| `.venv-whisper` with `requirements-whisper.txt` | reference transcripts, QA word timing | optional |
| `requirements-voice.txt` in `.venv` | Chatterbox (cloned or expressive voice) and Qwen3-TTS | optional |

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

| File | Folder under `$COMFYUI_DIR/models/` | Used for |
| --- | --- | --- |
| `flux-2-klein-4b-Q4_K_M.gguf` | `diffusion_models/` | still images and 3D objects |
| `Qwen3-4B-Q4_K_M.gguf` | `text_encoders/` | FLUX.2 text encoder |
| `flux2-vae.safetensors` | `vae/` | FLUX.2 VAE |
| `ltxv-2b-0.9.8-distilled-fp8.safetensors` | `checkpoints/` | motion loops (LTX-Video), only scenes that ask for one |
| `t5-v1_1-xxl-encoder-Q4_K_M.gguf` | `text_encoders/` | LTX-Video text encoder |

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

- **Tested:** Windows 11, NVIDIA RTX 3070 Ti laptop GPU (8 GB VRAM). GPU jobs run one at a time (writer,
  voice, image generation), so 8 GB is enough.
- **Untested:** Linux and macOS. The scripts have POSIX paths and one cross-platform `scripts/make.mjs`, but nobody
  has run the full studio there yet, and there are known gaps (see
  [CHANGELOG](./CHANGELOG.md#known-limitations)). If you try
  it, please [open an issue](https://github.com/Reh1t/reel-pipeline/issues/new/choose) with what worked and
  what didn't: that's the most useful contribution right now.
- **No NVIDIA GPU?** Kokoro and Ollama can run on CPU (slowly); FLUX image generation on CPU is not
  practical. You can still develop scenes, run the studio up to the preview stills, and render
  hand-written videos.
- **Disk:** plan for well over 10 GB of models (Ollama writer, FLUX.2, optional LTX-Video, PyTorch).

---

## All commands

```text
node scripts/studio.mjs doctor
node scripts/studio.mjs start    --product <url> [--info "…"] [--brand Name] [--idea "…"] [--reference <file|url>] [--name slug] [--look metaphor] [--voice kokoro|chatterbox]
node scripts/studio.mjs new      --product <url> [--info] [--brand] [--idea] [--reference] [--name]     (create only)
node scripts/studio.mjs research <slug> [--pages 4] [--no-reference]
node scripts/studio.mjs brand    <slug> [--logo file] [--colors "#accent,#ink,#bg"] [--font "Heading,Body"] [--images …]
node scripts/studio.mjs draft    <slug> [--look metaphor] [--revise] [--catalog-only] [--model qwen3.5:9b]
node scripts/studio.mjs compose  <slug> [--scene N] [--all]
node scripts/studio.mjs preview  <slug> [--scene N]
node scripts/studio.mjs review   <slug> [--port 4317]
node scripts/studio.mjs status   <slug>
node scripts/studio.mjs script   <slug> [--check]
node scripts/studio.mjs build    <slug> [--no-qa]
node scripts/studio.mjs qa       <slug>
```

`npm run doctor` and `npm run studio -- <command> …` are shortcuts for the same CLI.

### Lower level: hand-written `video.json`

Write a `video.json` (schema in [`src/types.ts`](./src/types.ts), examples in [`examples/`](./examples),
checked by `npm run validate`) and build it:

```bash
npm run make -- my.json out/my.mp4                      # any OS (add --draft for a half-size render)
npm run dev                                             # Remotion Studio, live preview
npx remotion still Reel out/stills/check.png --frame=60 # one frame for a quick check
```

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
| `sfx/` | 16 sound effects: whoosh, pop, click, key, chime, stamp… | synthesized in code (`pipeline/sfx.py`) |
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
scripts/studio/config.mjs          shared studio defaults: writer model (STUDIO_MODEL overrides), review port
studio_api/                        typed project state, audit log and API (Python; in progress)
scripts/qa/                        measure.py, stems.py, check.py, compare.py (+ qa/targets.json, qa/rubric.md)
scripts/audio/                     score.py: music arranged to the story
pipeline/                          voice.py (CLI; engines in voice_engines.py, word timing in voice_align.py), assets.py (ComfyUI FLUX/LTX, cached), sfx.py, clips.py
scripts/brand/                     brand-kit.mjs + pixels.py: the product's logo, colours and fonts
scripts/library.mjs                list / add / check the reusable library
scripts/device/                    android.mjs: film an app in the Android Emulator
skills/                            instructions for coding agents (brand-kit, motion-director)
scripts/motion/                    vo.mjs: voice a film's lines and get word timings
scripts/make.mjs                   voice -> assets -> music -> preflight -> render -> master, for one video.json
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

## FAQ

**What does it cost?** Nothing per video. You need the hardware and the electricity; every model runs
locally and the code is MIT.

**Does anything leave my machine?** No product data, script, voice or image is sent to an AI service.
The network is used only to: read the product pages you point it at (with your local Chrome/Edge), download
a reference *link* if you give one instead of a file (yt-dlp), and download models and packages the first
time. The review page listens on 127.0.0.1 only and accepts changes only from the page it served
(a per-run token, checked origin and host), so another website open in your browser can't approve for you.

**What about model licenses?** The pipeline code is MIT, but the models you download keep their own
licenses, and some differ by size or version. Check each before commercial use:

| Component | Role | License |
| --- | --- | --- |
| [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) | default voice | Apache-2.0 |
| [Chatterbox](https://github.com/resemble-ai/chatterbox) | optional expressive voice (`--voice chatterbox`) and voice cloning; output carries its inaudible Perth watermark | MIT |
| Qwen (`qwen3.5:9b` via Ollama) | storyboard writer | see the model page on [ollama.com](https://ollama.com/library) |
| [FLUX.2 klein 4B](https://huggingface.co/black-forest-labs) | images and 3D objects | see Black Forest Labs' model card |
| [LTX-Video](https://github.com/Lightricks/LTX-Video) | optional motion loops | see Lightricks' model card |
| [ComfyUI](https://github.com/comfyanonymous/ComfyUI) | runs FLUX/LTX (separate process, not bundled) | GPL-3.0 |
| [Remotion](https://www.remotion.dev/docs/license) | rendering | free for individuals and companies up to 3 people; larger companies need a company license |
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
- [ ] Typed studio API (FastAPI + MCP) with an audited event log, so agents can drive everything except approval
- [ ] Directed films from data: one `film.json` per film and one renderer, written by a local model, no code per film
- [ ] Linux and macOS verified end to end (`scripts/make.mjs`, ComfyUI paths)
- [ ] Critic loop: a local vision model reviews frame sheets and proposes fixes before you watch
- [ ] More looks: problem → offer explainer (long-form), product-as-narrator (vertical)
- [ ] Studio-made 9:16 videos (restyle the reel scenes to the studio's quality bar)

Ideas and votes welcome in [issues](https://github.com/Reh1t/reel-pipeline/issues).

---

## Contributing and licensing

Bug reports, platform reports and new scenes are welcome. Every pull request runs the checks in
[CI](./.github/workflows/ci.yml) and must stay under 500 changed lines; coding agents follow
[CLAUDE.md](./CLAUDE.md) and [AGENTS.md](./AGENTS.md). See [CONTRIBUTING.md](./CONTRIBUTING.md), the
[Code of Conduct](./CODE_OF_CONDUCT.md) and [SECURITY.md](./SECURITY.md). Credits for upstream skills and
libraries are in [CREDITS.md](./CREDITS.md).

- **Pipeline code:** [MIT](./LICENSE).
- **Remotion, models and fonts** keep their own licenses (see the [FAQ](#faq)).
- Reference videos are used only for measuring style; never commit them or their frames.
