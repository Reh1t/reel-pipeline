# Contributing to `reel-pipeline`

Thanks for helping. Bug reports, platform reports (Linux/macOS especially), new scenes, new looks and doc
fixes are all welcome. Please read the [Code of Conduct](./CODE_OF_CONDUCT.md) first.

**New here?** Pick a [good first issue](https://github.com/Reh1t/reel-pipeline/issues?q=is%3Aopen+label%3A%22good+first+issue%22)
and comment on it, so nobody else starts the same one. Then fork the repo, make the change on a branch and open a
pull request. Stuck? Ask on the issue or in [Discussions](https://github.com/Reh1t/reel-pipeline/discussions).

## Ground rules

- **Local and $0 only.** No cloud models, paid APIs or API keys in the pipeline, not even free tiers.
- **No real brands you don't own.** Examples, tests and demos use made-up products (the convention is
  "Acme"). No third-party logos, footage, or frames from reference videos.
- **Never commit generated media** (`*.wav`, `*.mp4`, `out/`, `public/build/`; only `public/library/` holds published media) or voice
  samples (`my_voice.*`, `voices/`). `.gitignore` covers these; keep it that way.
- **Quality is measured, not claimed.** If a change affects how videos look or sound, say how you checked.

## Development setup

```bash
git clone https://github.com/Reh1t/reel-pipeline.git
cd reel-pipeline
npm install
node scripts/studio.mjs doctor
```

You can work on scenes, the storyboard logic and the validator with only Node installed:
`npm run lint`, `npm test`, `npm run validate`, `npm run dev` (Remotion Studio) and `npm run build` need no
Python, GPU or models. For voice, assets and full builds, follow the
[Prerequisites](./README.md#prerequisites) in the README.

### Dev container (any OS, no GPU)

Have Docker? Open the repo in VS Code and pick **Reopen in Container** (Dev Containers extension), or start a
GitHub Codespace. The container (`.devcontainer/`) has Node 24, Python 3.11, uv and ffmpeg, plus the libraries
Remotion's headless Chrome needs. On first start it runs `npm ci`, downloads Remotion's browser and runs
`uv sync --extra dev`. `node_modules` and `.venv` live in Docker volumes, so your own checkout's copies are
left alone. Then every check below works, and so does a CPU render:

```bash
node scripts/ci/render-smoke.mjs                       # 2 s of an example at 270p, the CI smoke render
npx remotion still Reel out/stills/check.png --frame=60  # one full-size frame
npm run dev                                              # Remotion Studio on forwarded port 3000
```

Not in the container, on purpose: Ollama (storyboard writer), ComfyUI/FLUX (generated images), Blender and the
CUDA voices (Chatterbox, Qwen3-TTS). It has no GPU access. Kokoro runs on CPU if you add it yourself
(a large download, about 1 GB):

```bash
uv pip install torch==2.6.0 torchaudio==2.6.0 --index-url https://download.pytorch.org/whl/cpu
uv pip install -r requirements.txt
```

## Checks before a pull request

```bash
npm run format        # formats src/, scripts/ and site/ (CI fails on unformatted files)
npm run lint          # ESLint + TypeScript typecheck
npm test              # unit tests
npm run validate      # schema check of video.json, examples/*.json and branding files
npm run build         # Remotion bundle compiles
```

Changed `studio_api/` or `tests/`? Run these too (they need [uv](https://docs.astral.sh/uv/)):

```bash
uv run --extra dev ruff check studio_api tests
uv run --extra dev ruff format --check studio_api tests
uv run --extra dev mypy
uv run --extra dev pytest
```

CI runs all of these on every pull request, plus self-checks of the Python scripts. Keep a pull request to one change
and 500 changed lines or fewer.

For visual changes, render a frame and look at it:

```bash
npx remotion still Reel out/stills/check.png --frame=60
```

Attach the PNG (or a short clip) to the PR description instead of committing it.

## Adding a scene

A new scene needs all of these (the same checklist as [AGENTS.md](./AGENTS.md)):

1. **Component** in `src/scenes/<Name>Scene.tsx`. Animate with `useCurrentFrame()` + `spring()` /
   `interpolate()`, never CSS transitions or `@keyframes` (renders must be deterministic).
2. **Type** in `src/types.ts` (`<Name>SceneData = SceneTimingFields & {…}`), added to the `ResolvedScene` union.
3. **A case in `src/Composition.tsx`** so the scene renders.
4. **Checks in `scripts/validate-script.mjs`** for its required fields.
5. **A catalog entry in `scripts/studio/scene-catalog.json`**: its `family` (look), what it `shows`, what it
   `proves`, what it `cannotShow`, its `slots`, and `minSec` (defaults to 3 s). The storyboard writer only
   picks scenes from this catalog.
6. **A neutral example in `scripts/studio/scene-examples.json`** using the fictional "Acme" product, so a
   fresh clone can compose and preview every catalog scene.

`npm run gallery -- <scene>` then adds its picture to the [scene gallery](./.github/media/scenes/README.md).

Scene rules:

- **Every scene proves its line.** A visual that only decorates proves nothing; the catalog entry should
  say what claim the scene can back up.
- **Keep it moving.** No still frame over ~1 s inside the first 3 s, and none over 2 s mid-video: give
  every scene idle motion (push, float, drift).
- **New behaviour in existing scenes must be opt-in**, so existing videos render the same. If you change
  an existing scene's defaults, explain why in the PR.

## Adding a look (recipe)

See [`recipes/README.md`](./recipes/README.md) for the contribution bar: a `recipe.json`, a demo
`video.json` for a made-up product, zero `must` failures from `scripts/qa/check.py`, and a preview of your
own render.

## Reporting bugs and platform results

Use the [issue templates](https://github.com/Reh1t/reel-pipeline/issues/new/choose). Include the output of
`node scripts/studio.mjs doctor`, your OS and GPU. For security problems, follow [SECURITY.md](./SECURITY.md)
instead of opening a public issue.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](./LICENSE).
