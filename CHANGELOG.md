# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/).

## [Unreleased]

This release's focus: any-topic 2D videos (doodle, stickman, silhouette; a story, how-to or explainer) from one
terminal command and a prompt, local and $0.

### Added

- **Missing code-made sounds are made before review:** handing a plan in runs `pipeline/sfx.py --missing` when it
  names `library/sfx/` files this checkout lacks, so a person never opens an approve page they cannot approve (#584).
- **`fx.sound` plan block:** a sound under public/ played `at` seconds into its shot; four new code-made sounds
  (blast-rumble, concrete-crack, steel-clang, earth-thud) in `public/library/sfx/` (#580).
- **`studio make "<prompt>"`:** the local writer writes a plan, the terminal prints every shot, a person approves on
  the approve page, then it voices and renders the MP4. No product page, coding or agent needed (#460).
- **`--brief-file brief.md`** for `make` and `write`, from the template
  [`docs/templates/brief-2d.md`](./docs/templates/brief-2d.md) (#478); its `## Story beats` section becomes the
  beats (#509). **`studio write --beats "a|b|c"`** gives them on the command line (#492).
- **Brief v2:** format, language, sources, `must_say`, `must_not_say` and at most 3 questions (#445).
- **Formats as beat grammars:** story, how-to, explainer, launch, app-promo, reminder and how-made; code owns the
  beat order and the script is written beat by beat as one story (#452, #453).
- **The local writer, brief to `plan.json`** (`studio_api.write`): one local model per step, checks with one fix
  round, sensitive topics (#363, #375, #376, #425). Each step's input, thinking and answer are traced, with a
  `REPORT.md` to review (#429, #441).
- **Plan projects:** a versioned edit plan with edit operations and hash conflicts, the approval gate, `edit_plan`
  over the API and MCP, and a build that renders an approved plan to MP4 (#334-#345, #384, #391, #398).
- **The 2D kit:** a character rig with poses and tweens (#366); stickman, doodle and silhouette characters and a
  crowd (#368, #393, #399, #403, #421, #427); a yawn pose (#450); `kit.json`, the poses, expressions and icons the
  writer picks per shot (#451); diagrams (flow, process, compare, gauge, callout, chart) (#370, #373); speech and
  thought bubbles (#405); a quote box (#430); doodle, stickman and silhouette sequences (#347, #418).
- **`prop.icon` draws any object** from the open Lucide icon set (ISC, credited in CREDITS.md) after our own drawn
  icons (#471).
- **Karaoke captions:** word-lit, right to left for Urdu and Arabic (#364); Shorts caption styles and keyword
  emphasis (#415).
- **Plan films play the voice,** with shot lengths from the voice and cuts on the beat grid, and a music bed ducked
  under it when the plan names a track (#352, #358, #382, #387).
- **Scenes** by @BurhanHussain1: `shortcut`, keycaps that press down in order (#496), and `before-after`, two lists
  that become one (#497).
- **`npm run gallery`:** a picture of each scene, for `.github/media/scenes/` (@BurhanHussain1, #494).
- **`scripts/captions.mjs`** (`npm run captions`): SRT and VTT files from the word timings (@BurhanHussain1, #495).
- **A warning when a scene promises more than the facts** (@Nitjsefnie, #409).
- **Writer evals for any topic:** 4 explainer cases and a fake model, then a war story, a solar how-to and a
  mountain pump; evals run formats, `--no-think` and `--keep` (#416, #491).
- **A product-assemble scene** with its Blender clip planned and rendered in the build (#357, #359, #372).
- **Setup detects the hardware** and installs the matching PyTorch; one place picks the torch device (Mac, AMD,
  Intel, CPU) (#320, #322). CI runs the studio tests on macOS (Apple Silicon) on main and nightly (#324, #349).
- **[docs/REVIEWING_CONTRIBUTIONS.md](./docs/REVIEWING_CONTRIBUTIONS.md):** how maintainers and agents review and
  accept public PRs (#503).

### Changed

- **Plan builds use a stock voice** (Kokoro `af_kore`) and never clone by default; a speaker alone names its engine
  (#448, #455). Voice cloning stays opt-in.
- **The writer:** the person's beats drive the outline, and with facts given each line is told to claim only what they
  say and is checked against them (#492); no two shots show the same picture (#506); at most one line opens with So, But or And (#507); an outline
  names each idea's beat in the format's order (#508); no copied layouts or repeated words (#406, #439, #444).
- **Without an image generator** the studio drafts from the catalog and locks Approve (#316).
- **Docs:** the site's install matches setup, the real cost and team price, a why-not-a-prompt FAQ (#318); prepared
  for every common computer, tested end to end on one (#328).

### Fixed

- From @BurhanHussain1: `--product` takes a site without `https://` (#479); research reads the product's own pages,
  not another owner's or ones picked by the site's name (#480, #481); a price spoken in words counts as sourced
  (#482); a refused library add leaves no file (#483); the voice "orpheus" is refused (#484); a full build remakes
  lines `--scene` left alone (#485); clips from outside `public/` (#486); 9:16 images when no aspect is set (#487);
  a video nobody hears fails QA (#488); multi-word product names in the speech check (#489); numbers of 1,000 and
  more timed as spoken (#490); a pasted line separator no longer locks a project (#458); captions draw Ł, ₹, → and
  Hebrew, and a glyph check finds what no font can draw (#500).
- Bubbles honour newlines and fit measured lines (#432); `bg.sky` glow off values (#436); the think pose on every
  look (#401, #423); beat grid steps (#378); a revised line gets a new screen (#330); PR size counts the PR's own
  lines (#380).

### Security

- **The `@claude` workflow** runs only for the repo's owner, members and collaborators (#504).

## [0.3.2] — A first install that finishes, 6 of 6 evals (2026-12-27)

### Added

- **Setup checks each model download** against the SHA-256 Hugging Face publishes; a corrupt file is refused (#305).
- **CI runs on Windows** too: the studio tests and pytest (#307).
- **README:** the hero is a video the studio made start to finish (SpaceFS), with the coding-agent film below it;
  a recording of the review page (#299, #301).

### Fixed

- **Setup downloads Remotion's render browser,** which a fresh clone lacked, so setup no longer ends with a
  problem (#303); doctor counts it only when the download finished (#311).
- **`--yes` prints every command it accepts,** system installers included (#309).
- **Writer:** a clock time ("3 AM") is no longer an unsourced claim, and the copy edit removes numbers the research
  doesn't hold. Evals: `qwen3.5:9b` passes 6 of 6 (#313).

## [0.3.1] — Setup that finishes, honest docs (2026-12-27)

### Added

- **MCP `create_project` and `draft_storyboard`:** an agent can start a project and draft it; a person still approves (#287).
- **Setup offers Whisper**, so QA runs all 24 checks, including the 7 speech checks (#290).
- **Dev container** for contributors (#285).
- **Evals 2026-12-26:** `qwen3.5:9b` passes 5 of 6 briefs; `gemma4:12b` passed 4 of 6 and crashed Ollama on 8 of its
  12 tries, so qwen stays the default (#288).

### Changed

- **Setup no longer fails without ComfyUI:** only required tools and the writer block; images are a note (#290).
- **Every clone reads the same compose examples;** `STUDIO_LOCAL_EXAMPLES=1` reads local ones first (#293).
- **Models unload before a build** to free VRAM for voice and render (#269).
- **The writer's word budget** fits short videos (#267).
- **Docs:** the hero film's caption, the Remotion licence up front, and the approve gate described as a guardrail,
  not a sandbox (#283, #291).

### Fixed

- **Studio API refuses a foreign Host** on every route (DNS rebinding) (#295).
- Brand kit keeps your own saved logo (#273); setup's model check needs an exact name (#265); doctor's hints work in
  the uv venv (#271); written-out numbers and ordinals in speech checks (#275); moments from one-digit OCR lines (#277);
  `stems.py` and `measure.py` on Linux and macOS (#279); snap and Chromium browser paths (#281); delegation edge cases
  (#263); plain Compose rewrites kept scenes that block Approve (#284).

## [0.3.0] — One command, setup and delegated approval (2026-12-26)

### Added

- **Close-ups in full-screen footage**, aimed at the action before a peak, the text it changed or the number a line says (#204).
- **Delegated approval:** a person runs `python -m studio_api.delegation grant --hours N` (24 at most); until it
  expires an agent may approve (`approve_under_delegation`), logged as `approve_delegated`. Without it, nothing changes.
- **`npm run setup`:** checks and installs every tool and asks before each model download.
- **One command:** `start` opens the review page, waits for your Approve, then builds. `--no-build` stops at review.
- **`--quick`:** a fast 270p check render (`<slug>-270p.mp4`) with the full voice, mix and QA; pair it with `--seconds 8`.
- **Any shape:** `--aspect 16:9|9:16|1:1`, `--seconds N`, `--drafts 1-5` and a `game` look (#78).
- **Story formats as data** (`formats/`, `--story-format`): code builds the skeleton, the local model fills the slots;
  `launch`, `moment` and `trailer` are tested, six more are experimental (#109, #112, #117, #183).
- **Real footage:** attach the product's recordings (`footage`), moments found from a recording (sound peaks, cuts,
  OCR), lines that land on the moment's peak, footage that plays its own sound under the voice (#79, #113, #114, #177).
- **Voice:** a pronunciation list (`pronounce`), a product-name-heard QA check, voice and mix profiles per format (#81, #115).
- **Claims:** `avoid` phrases, written-out numbers need a source too, a line-to-clip fit check (#80, #211, #216).
- **3D:** an object-3d scene, ray-traced shots and a modelling kit with local Blender (#183, #217, #218, #248).
- **Image storyboards** approved on the approve page (#184); a project web page with a browser mini-studio (#191-#208).
- **doctor** checks the render browser, free disk, port 4318, the embedding model and VRAM.

### Fixed

- **Sound effects under the voice** are measured frame by frame: a hit just before a line no longer fails `sfx_under_voice` (#173).
- QA verdicts (pass/warn/fail) are saved in `qa/report.md` and `qa/checks.json`, so `get_qa_report` shows them;
  QA stops when measuring fails instead of judging the last build's numbers.
- One build at a time on a machine (builds share `public/build/` and the GPU), and QA refuses a project once another
  video was built, instead of measuring against that video's files.
- `build` makes `video.json` from the approved storyboard itself, so an API or MCP build needs no shell step.
- CLI builds are on the audit log like API builds, and a build needs the log's human approval of the current
  storyboard: a hand-written `approval.json` no longer builds.
- A video with no music bed no longer reports the music ~102 dB under the voice.

## [0.2.0] — Agents drive it, a person approves (2026-12-14)

The studio gets a typed core. Agents can drive every step over MCP except the approval, every command is on a
hash-chained log, and the draft stage is measured. How and why: [docs/WALKTHROUGH.md](./docs/WALKTHROUGH.md),
[docs/ARCHITECTURE.md](./docs/ARCHITECTURE.md), [docs/adr/](./docs/adr/).

### Added

- **`studio_api`**, the typed core (Python, Pydantic, mypy `--strict`): models with versioned JSON schemas (#25),
  a state machine with a hash-chained audit log (#26), and a service layer where every rule runs (#27, #29).
- **HTTP API** on `127.0.0.1:4318` with the review page and an approve page only a person can use: a per-run token,
  same-origin JSON, and an approval tied to the storyboard hash it showed (#28).
- **MCP server** for Claude Code and other agents: 12 tools, none of them approves (#31). `.mcp.json` starts it.
- **Build jobs:** idempotent, cancellable (the whole process tree), with a timeout (#30).
- **Guardrails as data** in `policy.yaml`: 5 rules, block or warn, versioned, each verdict logged (#32).
- **Tracing:** one span per build stage and per local LLM call, with time and tokens; one list of error codes,
  the same over HTTP and MCP (#33). Typed responses for every route and tool (#34).
- **Terminal inbox** (`python -m studio_api.tui`): projects waiting for approval first, verdicts, recent events (#50).
- **Agent end-to-end test** over MCP, deterministic, in CI (#37).
- **Draft-stage evals** (`python -m studio_api.evals`): 6 fictional briefs; first result 4 of 6 with `qwen3.5:9b` (#47, #48).
- **Architecture, decision records and a walkthrough** in `docs/` (#56).

### Changed

- The studio API serves the review page and every save; the old review server on port 4317 is gone (#39, #41).
- CI runs on every pull request: lint, types, tests, a 500-line limit per PR, CodeQL and an AI review (#10).
- One JSON reader and one config for the model, port and speech rate (#11).

### Fixed

- The review page accepted writes from other websites (#12).
- A revise could add keys the storyboard schema doesn't have and leave the project locked (#43).
- Two writers could share one temp file for a build's run file, and a cancel could be written over (#52).

### Security

- Dependency updates for gradio, diffusers and safetensors alerts (#15, #23); two CodeQL alerts (#16).
- The voice-stack upgrade needed for the remaining alerts is open as #24.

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
- The studio made only 16:9 videos in this release (9:16 and 1:1 came after it, with `--aspect`).

[0.3.2]: https://github.com/Reh1t/reel-pipeline/releases/tag/v0.3.2
[0.3.1]: https://github.com/Reh1t/reel-pipeline/releases/tag/v0.3.1
[0.3.0]: https://github.com/Reh1t/reel-pipeline/releases/tag/v0.3.0
[0.2.0]: https://github.com/Reh1t/reel-pipeline/releases/tag/v0.2.0
[0.1.0]: https://github.com/Reh1t/reel-pipeline/releases/tag/v0.1.0
