# Golden measurements (Phase 0)

Numbers measured from your own approved gold master and known-bad control renders with
`scripts/qa/measure.py`. They describe real products' videos, so everything in this folder except
this README is gitignored and stays on your machine.

Suggested files:

| File | Video | Role |
|---|---|---|
| `<gold>.metrics.json` | your approved gold master render | Gold master: the approved look |
| `<gold>.check.json` | same | Gold master vs `qa/targets.json` |
| `<control>.check.json` | a render with known flaws | Known-bad control: the kit must catch its frozen hook, true peak and loud SFX |

`qa/targets.json` was drafted from such a gold master (16:9, 38.6 s) and reference batch 1.

Measure:
```
.venv/Scripts/python.exe scripts/qa/measure.py out/<gold>.mp4 out/qa/runs/gold
.venv/Scripts/python.exe scripts/qa/check.py out/qa/runs/gold/metrics.json
```
