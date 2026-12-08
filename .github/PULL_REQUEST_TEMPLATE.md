## Summary
<!-- What does this PR add, fix or change, and why? Link the issue if there is one. -->

## Type of change
- [ ] New scene (`src/scenes/` + catalog + example)
- [ ] Existing scene or look
- [ ] Studio flow (`scripts/studio*`)
- [ ] Voice / assets / SFX / mastering (`pipeline/*.py`, `make.*`)
- [ ] QA (`scripts/qa/`, `qa/`)
- [ ] Bug fix
- [ ] Docs / examples

## Checks
- [ ] `npm run lint` passes
- [ ] `npm test` passes
- [ ] `npm run validate` passes
- [ ] `npm run build` passes
- [ ] New scene: component, `ResolvedScene` type, `Composition.tsx` case, validator checks, `scene-catalog.json` entry and an "Acme" example in `scene-examples.json` (see CONTRIBUTING.md)
- [ ] New behaviour in an existing scene is opt-in (defaults render as before)
- [ ] Visual change: I looked at rendered frames (attach a still or short clip below)

## Hygiene
- [ ] No cloud models, paid APIs or API keys
- [ ] No generated media (`*.wav`, `*.mp4`, `out/`, `public/build/`; library additions listed in `library.json` with their license), voice samples, reference-video frames, or real brands' logos and facts committed

## Screenshots / clips
