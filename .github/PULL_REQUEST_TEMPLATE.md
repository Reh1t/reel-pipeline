## Summary
<!-- Briefly describe what this PR adds, fixes, or improves -->

## Type of Change
- [ ] New scene type or visual enhancement (`src/scenes/`, `src/components/`)
- [ ] Voice / SFX / build script fix (`voice.py`, `sfx.py`, `make.ps1`, `make.sh`)
- [ ] Bug fix
- [ ] Documentation / examples (`README.md`, `CONTRIBUTING.md`, `examples/`)

## Verification Checklist
- [ ] `npm run lint` (`eslint src && tsc`) passes with zero errors
- [ ] `npm run validate` passes across `video.json` and `examples/*.json`
- [ ] `npm run build` (`remotion bundle`) completes cleanly
- [ ] For visual changes: checked rendered frame(s) via `npx remotion still` (attach PNG below if helpful)
- [ ] Confirmed no personal voice clips (`my_voice.*`), `public/audio/*`, `public/sfx/*`, or `out/*` binaries are committed
