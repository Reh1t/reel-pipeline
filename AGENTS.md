# AGENTS.md: instructions for coding agents in `reel-pipeline`

`reel-pipeline` is a local launch-video studio. Everything runs on the user's machine at $0: Ollama
writes, Kokoro speaks, ComfyUI/FLUX makes objects and backgrounds, Remotion renders, Python masters and
measures. Do not add cloud models or paid APIs.

**Use our own tool first.** Every video job goes through this repo (the NollaFrame reel-pipeline: the studio
flow, the films, the motion kit and its scripts). Don't reach for another editor, service or one-off
pipeline when this one can do it; if it can't yet, extend it here. Prefer local models through Ollama for
any writing, scoring or checking step, as much as possible, before anything else.

Reviewing someone else's pull request? Follow `docs/REVIEWING_CONTRIBUTIONS.md`.

## The studio flow (default way to make a video)

```bash
node scripts/studio.mjs doctor                      # is the machine ready?
node scripts/studio.mjs start --product <url> --reference <video> --idea "…" --look metaphor
# → the user reviews and approves at http://127.0.0.1:4318/review/<slug>/ (the studio API)
node scripts/studio.mjs script <slug>               # approved storyboard → video.json (no model)
STUDIO_ACTOR=agent node scripts/studio.mjs build <slug>  # voice, images, render, master, QA (logged as yours)
```

Rules that keep it honest:

- **The user approves first.** Never write `approval.json` yourself or press Approve. While the user's delegation is
  active (they ran `python -m studio_api.delegation grant --hours N`), you may approve with
  `python -m studio_api.delegation approve <slug>` or the MCP tool `approve_under_delegation`: it runs every check
  and is logged as yours. Never run `delegation grant` yourself: only the user grants it. Editing the
  storyboard voids the approval.
- **Facts come from the research.** On-screen numbers, commands and names must exist in
  `out/projects/<slug>/research`; `checkRenderable()` blocks Approve otherwise.
- **Every scene proves its line.** A visual that only decorates proves nothing.
- **Quality is measured, not claimed.** `build` runs `scripts/qa` (stems + `qa/targets.json`). Report the
  pass/warn/fail lines as they are. Look at frames before saying a video looks right.

## Changing scenes (`src/`)

- A new scene needs: a component in `src/scenes/`, a type in `src/types.ts` (and the `ResolvedScene` union), a
  case in `src/Composition.tsx`, checks in `scripts/validate-script.mjs`, an entry in
  `scripts/studio/scene-catalog.json` (what it shows, proves, cannot show, `minSec`) and a neutral
  (fictional "Acme") example in `scripts/studio/scene-examples.json`.
- New behaviour in existing scenes must be **opt-in**; defaults must still reproduce the gold master.
  Before claiming render quality, rebuild the gold replica and run `scripts/qa/compare.py` (picture
  SSIM ≈ 1.0, same words).
- No still frame over ~1 s inside the first 3 s, and none over 2 s mid-video: give every scene idle
  motion (push, float, drift).
- Run `npm run lint`, `npm test` and `npm run validate` after changes.

## Hand-written videos (lower level)

Write a `video.json` (schema: `src/types.ts`, examples in `examples/`), then
`npm run make -- my.json out/my.mp4` (any OS).

- Don't set `seconds` or `audio`; `pipeline/voice.py` measures the voice and writes `public/build/video.resolved.json`.
- Keep `say` to ~8–24 words per scene and spell out awkward tokens ("Space F S", "S Q L").
- Never edit anything in `public/build/` by hand (one video's voice, images, clips, score, resolved JSON).
- Reuse before generating: `public/library/` has sound effects, music beds, backgrounds and cut-out objects
  (`node scripts/library.mjs list`). Add to it only what any video can reuse, with `library.mjs add`.
- The product's look comes from its brand kit (`public/brands/<key>/brand.json`); follow
  `skills/brand-kit/SKILL.md` and have the user check `review.png`.
- A directed motion-design film from a finished script: follow `skills/motion-director/SKILL.md`
  (kit in `src/kit/motion/`, films in `src/motion/films/`, never the `Reel` composition).

## Keep out of git

Real products' examples and logos (see `.gitignore`), reference videos and their frames, voice
samples (`my_voice.*`, `voices/`), everything in `out/` and `public/build/`, and real products' brand kits.
