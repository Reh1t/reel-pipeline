# Golden measurements (Phase 0)

Measured 2026-12-05 with `scripts/qa/measure.py`. Numbers only: no frames, audio or transcripts.

| File | Video | Role |
|---|---|---|
| `heyclicky_nollaframe.metrics.json` | `out/heyclicky_nollaframe_16x9.mp4` (38.6 s) | Gold master: the approved look |
| `heyclicky_nollaframe.check.json` | same | Gold master vs `qa/targets.json` |
| `heyclicky-social-launch.check.json` | `out/heyclicky-social-launch.mp4` (19 s) | Known-bad control: the kit must catch its frozen hook, true peak and loud SFX |

## Limits of the gold measurement
- **No stems.** Its render config was overwritten, so the SFX-vs-voice checks show SKIP. Swoosh loudness on this video can't be measured exactly. The mix-based spike count also catches consonants and hi-hats.
- **No script match.** `examples/heyclicky-nollaframe.json` was edited after this render, so it isn't the script the video spoke.
- **It fails two must checks:** a 4.7 s low-motion stretch at 14.0–18.7 s (a small Notes highlight; fully still for about 2.5 s) and a true peak of −0.8 dBTP (Phase 8 fixes the loudnorm).

Re-measure:
```
.venv/Scripts/python.exe scripts/qa/measure.py out/heyclicky_nollaframe_16x9.mp4 qa/runs/gold
.venv/Scripts/python.exe scripts/qa/check.py qa/runs/gold/metrics.json
```
