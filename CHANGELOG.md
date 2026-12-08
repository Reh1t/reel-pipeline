# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [0.1.0] — Studio MVP (2026-12-07)

The first public release of the studio. `reel-pipeline` started as a `video.json` → vertical reel
renderer; this release turns it into a local launch-video studio with an approval step.

### Added

- **Studio CLI** (`node scripts/studio.mjs`): `doctor`, `start`/`new`, `research`, `draft`, `compose`,
  `preview`, `review`, `status`, `script`, `build`, `qa`. Projects live in `out/projects/<slug>/`.
- **Three inputs → approved storyboard → render.** A product URL (or facts as text), a reference video for
  style, and an idea. Research uses the installed Chrome/Edge headless; the reference is measured for pace,
  cuts, hook timing and light/dark rhythm.
- **Local storyboard writer** (Ollama, `qwen3.5:9b` by default): findings → story → scenes, every claim
  cites a source, and on-screen numbers must exist in the research. The story is built around one core
  promise that comes early, gets enough narration and returns in the closer.
- **Review page** at `http://127.0.0.1:4317`: one preview still per scene, the core promise and each
  scene's role, inline edits and change requests. Approve stays locked until the storyboard can render,
  and any edit voids the approval (it's tied to a hash of the storyboard).
- **Copy editor** (`scripts/studio/copyedit.mjs`): after the draft, the local model tightens the voice
  lines to a word budget taken from the reference and target length. An edit is kept only when a
  deterministic gate (`copy.mjs`: line length, filler, raw byte counts, repeats, hook/closer size, CTA)
  improves and no new unsourced number appears.
- **Deterministic script step:** the approved storyboard becomes `video.json` with no model in between.
- **`metaphor` look:** light, premium launch-film scenes (`type-sky`, `end-card`, `object-line`,
  `tile-line`, `orb-agents`, `checklist`, `word-swap`, `branch-graph`, `file-meter`), with one clay-glass
  house style for every generated 3D object.
- **`cloud-os` look** scenes (sky opener, spatial desktop, Finder info, notes highlight, customizer split,
  sky rail, interactive grid, mascot orb, dot orbit, logo draw) and the `recipes/cloud-os-launch` recipe.
- **Generated objects and backgrounds** with FLUX.2 klein (and optional LTX-Video loops) through a
  headless ComfyUI that `assets.py` starts and stops itself, with a prompt cache and cut-outs.
- **Kokoro voice** as the default narrator; `--voice chatterbox` picks Chatterbox's built-in, more
  expressive voice (Chatterbox voice cloning stays optional), word timing, procedural
  SFX, music arranged to the story (`scripts/audio/score.py`: muffled hook, drop, break, ring-out), and
  two-pass mastering to −14 LUFS with true peak ≤ −1.5 dBTP.
- **Motion polish for metaphor videos:** visual beats land on the spoken word, a `dissolve` transition
  (scenes overlap, no empty frames), soft decontaminated cut-out edges on generated objects.
- **`make.sh`** now mirrors `make.ps1` (voice → assets → score → preflight → render → master) and takes
  either `--script/--out` or positional arguments.
- **Measured QA:** voice/SFX/music stems plus 21 pass/warn/fail checks from `qa/targets.json` (frozen hook,
  still holds, dead air, loudness, true peak, SFX masking words…), a human rubric in `qa/rubric.md`, and a
  gold-master comparison tool (`scripts/qa/compare.py`).
- **Offline rendering:** OFL fonts are vendored in `public/fonts/`, so renders need no network.
- **Demo brand:** every built-in default and tracked example uses the fictional "Acme". A real product's
  mark, mascot and outro come from its script's `brand` field; personal header branding can live in a
  gitignored `branding.local.json`.
- **Tests and CI:** `npm test` (studio unit tests) runs in CI next to lint, validate, bundle and a Python
  syntax check. A fresh clone can compose every catalog scene from neutral "Acme" examples.
- Community files: issue forms (bug, feature, platform report), PR template, contributing guide, security
  policy, changelog.
- **Reusable library** (`public/library/`, `node scripts/library.mjs list|add|check`): 16 sound effects and
  3 music beds synthesized in code, 16 backgrounds and 13 cut-out 3D objects made with FLUX.2 klein, and
  12 motion loops made with LTX-Video, each
  listed in `library.json` with how it was made and its license. Compose reuses a library object when the
  storyboard asks for one it has, instead of generating it.
- **Brand kit** (`scripts/brand/brand-kit.mjs`, `node scripts/studio.mjs brand <slug>`, run once by `start`):
  the product's logo (an app icon's plate is removed), brand colours and fonts from its own site or from
  files you give, with a `review.png` to check. The video takes its logo and accent from the kit.
  Agent instructions in `skills/brand-kit/SKILL.md`.
- **Android recording** (`scripts/device/android.mjs`): a Play Store emulator, clean status bar, screen
  recording and screenshots for app launch videos.

### Changed

- Repository layout: the Python stages (`voice.py`, `assets.py`, `sfx.py`, `clips.py`) live in `pipeline/`; the
  NollaFrame brand files in `brand/`. `public/` is split into `library/` (reusable, published) and `build/`
  (one video's voice, images, clips, score and `video.resolved.json`; ignored). Scripts that still say
  `sfx/…` or `music/…` keep working.
- Removed the legacy one-shot `generate-script.mjs` generator and the third-party coding-agent skills it read
  (`.agents/`); the studio's own local writer replaces both.

- Default voice is Kokoro instead of Chatterbox; Chatterbox is picked automatically only when it's
  installed and a `my_voice.wav` exists (or when a script sets `"tts": "chatterbox"`).
- README, AGENTS.md and CONTRIBUTING.md describe the studio flow first; hand-written `video.json` is the
  lower-level path.

### Fixed

- Invalid voice emotions from the writer fall back instead of blocking the script step.
- Products given as text are named from their first sentence.
- Branch graph stays alive in metaphor videos; the hold detector counts regional motion.
- The preview step drops stale stills.
- Ollama responses are streamed, so a slow or shared GPU no longer hits Node's 5-minute header timeout.
- End-cards always show the product's name; two end-cards in a row are flagged as a story problem.
- `doctor` checks ComfyUI, ComfyUI-GGUF and the FLUX.2 files; `pipeline/assets.py` finds ComfyUI via `COMFYUI_DIR`
  or the usual install places, with Windows, POSIX and portable Python layouts.
- Remotion 4.0.549 (fixes the `ws` advisory).

### Known limitations

- **Only tested on Windows 11 with an 8 GB RTX 3070 Ti.** Linux and macOS are untested.
- `build` needs ComfyUI and the FLUX.2 model files whenever the storyboard has generated images, which the
  `metaphor` and `cloud-os` looks do. Preview stills work without it.
- `--look metaphor` is the only tuned look for the writer; without `--look` it picks from the whole catalog.
- The studio makes 16:9 videos. 9:16 reels are hand-written `video.json` files.

[0.1.0]: https://github.com/Reh1t/reel-pipeline/releases/tag/v0.1.0
