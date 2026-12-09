# Generated plates (candidate)

A plate is a still made on this machine with FLUX (ComfyUI), used as a picture layer in a film: a cut-out
object, a photographic scene, a painted ground. Plates are neither stock nor screenshots. They exist because
many of the strongest reels we measured (Poster reel, Taste manifesto, Sophiie, Aptix, Cobalt, Beliv8) carry
their metaphors with images a rebuild can't draw: a hand lifting one card among many, a man with a rock for a
head, a laptop by a window.

Status: candidate. Use plates only when the treatment's style card names them (editorial-poster, mixed-media
chapters, clay-metaphor) or the **Allowed patterns** line does, with the reason. Rebuilt UI and kinetic type stay
the default for everything the product itself does.

## 1. When a plate, when a rebuild

| The beat needs | Use |
|---|---|
| the product doing something (a tap, a value changing, a screen) | rebuild it (`SKILL.md` rule 2); never a plate |
| an abstract word made concrete (taste, waiting, trust) | a plate or a Sculta model of the metaphor object |
| "the product in a room", a person, a place, hardware | a photographic plate (or the user's real footage, `footage.md`) |
| a whole world per act (mixed-media chapters) | painted or photographic grounds, one per act |

Make a plate only for what the picture *is*. Framing, focus, camera and UI state stay in code (`3d.md` §1):
never bake a zoom, a caption or a selected state into a plate.

## 2. The prompt comes from the noun list

The treatment's noun-to-prop mapping (`direction.md` §4) is the prompt. One plate per prop, written as
subject · material · light · framing · ground:

```
a single chess pawn in glossy cobalt ceramic, soft studio light from the upper left, centred, plain white background
```

Plain white background for anything you will cut out; the style's palette in the words for grounds. Name the
style's look the same way in every prompt of a film (one light direction, one material), so the plates read as
one world. No brand names, no real people, no logos, no text in the image (type is set in the kit).

## 3. Generate

Write `out/films/<slug>/plates.json`:

```json
{ "aspect": "9:16", "plates": [
  { "id": "pawn", "aiImage": { "prompt": "…", "cutout": true, "trim": true, "seed": 7 } },
  { "id": "desk", "aiImage": { "prompt": "…", "width": 768, "height": 1344 } }
] }
```

```
.venv/Scripts/python.exe pipeline/assets.py --script out/films/<slug>/plates.json --resolved-out out/films/<slug>/plates.resolved.json --images-only
```

Each plate's file lands in `public/build/images/` and its path is written into `image` in the resolved file
(`cutout: true` keys out the white ground to a PNG; `trim: true` also crops to the object). Look at every plate
before using it; change the prompt or the seed, not the film, when one is wrong. Copy the chosen files into
`public/motion/<slug>/plates/` (git-ignored, like the film's voice).

## 4. Move them

A plate must never sit still (`motion-system.md` §11b):
- **2.5D parallax:** the cut-out in front, the ground behind, moving at 0.3–0.6× of the foreground during a push.
- **Push or drift:** a slow scale 1.00 → 1.04 across the beat, or a 2–6 px drift.
- **Grade to the style:** B&W with one accent (editorial-poster), the act's colour world (mixed-media), or as is.
- Type can sit behind a cut-out (`moves.md` type-behind-subject).

## 5. Checks

- Every plate is one prop the voice names at that moment (literal noun, `direction.md` §4).
- No text, logo, face of a real person or a look borrowed from another brand in any plate.
- On `phone_sheet.jpg` the subject of the plate reads at phone size.
- `public/build/` and `public/motion/` stay out of git.
