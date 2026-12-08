# Real footage: screen recordings, filmed shots, talking heads

Status: **candidate**. The rules below are paraphrased from footage-editing skills (see `sources.md`); no film of
ours has used them yet. Say so when you use this path, and get the user's look at a short sample first.

Our default is rebuilt, animated UI (actions, not pages). Use real footage only when the user supplies it **and**
it carries something a rebuild can't: a person's face and voice, a real place, a filmed screen (POV of a monitor or
phone in a hand), product hardware. A screen recording is never dropped in whole: it is cut, punched in, and
paired with kinetic type, like any other beat.

## 1. Look before you plan

- `ffprobe` every clip: size, fps, rotation tag (a portrait phone clip can report 3840×2160), audio channels.
  Extract one frame first; never trust a size or timestamp you haven't seen.
- Make a contact sheet of each clip (`scripts/refs/breakdown.py <clip> <out>`), then tighter strips around
  candidate moments (`scripts/motion/strip.py`). Pick ranges from what you see: no popups, loading screens,
  notifications, debug text, or the subject leaving the frame.
- Write the cut plan into the treatment (clip, in point, out point, focus point, camera) and get it approved before building.

## 2. Cuts

- One `<OffthreadVideo>` per cut, trimmed with `startFrom` / `endAt` (frames) inside a `<Sequence>`.
- Cut on action (mid-gesture, at the tap, at the impact) and on the music: scene changes on bar lines, inner cuts on beats.
- Shot lengths: an impact ~0.5 s (one beat), action ~1 s, the one held hero shot 2–4 s.
- A cut can hide behind a word that stays on screen across it (the line holds while the picture changes).
- Talking heads: remove dead air, but cut only between words. Set the cut edges from the audio energy (a 10 ms RMS
  envelope or `silencedetect` around −40 dB), not from transcript word times. Keep the word tails (~0.1 s before, ~0.15 s
  after), put a 10–15 ms audio fade on every edge, and don't make a cut that removes less than ~0.3 s: it sounds choppy.
- Transcribe or align the **final cut** audio for caption and cue timing; the raw clip's times no longer apply.

## 3. Camera on footage

Wrap the video in a layer sized to the source frame and move that layer (scale, x, y), like `Camera`. To frame a
subject at source fractions (fx, fy) with zoom s on a W×H canvas, with a source of w×h:

```
s = max(s, W / w, H / h)                   // never show outside the source
x = W/2 − fx·w·s, clamped to [W − w·s, 0]
y = H/2 − fy·h·s, clamped to [H − h·s, 0]
```

- Punch-in: a fast (3–6 f) or instant jump to a tighter frame on the action, then hold or drift.
- Push: a slow zoom over a held shot, at most 5–10 % per second.
- Pan: move fx across a wide shot with `EASE.inOut`.
- Don't zoom past the source's quality: UI and screen recordings take about 2.5× on 1080p (more from a 4K source),
  filmed footage much less. Look at the zoomed frame at full size.
- The subject moves during a shot: check the focus point at the start **and** the end of the range, and pan between them.
- A wide → close (about 1.9× from 4K) alternation makes a single-camera interview look like two cameras.

## 4. Look

- One colour treatment on all footage of a film (a small contrast and saturation adjustment, the same on every clip).
  Skin must not go red or orange; check a cheek on a still.
- Text over footage needs a shade behind it (a soft gradient at the top or bottom, or a radial one) or a soft dark text shadow.
  Keep text off the subject's face and off any UI in the footage.
- Big kinetic words can sit *behind* a person (a cut-out matte of the person layered above the type). Let the person cover
  only the bottom quarter or so of the letters; a hidden middle makes the word unreadable. Mattes come from a local
  background-removal model as a PNG sequence (transparent WebM often renders empty).
- Tried and rejected in those projects: AI-generated replacement backgrounds (look fake), crushed or black-and-white grades,
  heavy grain, orange captions, corner watermarks, date stamps.

## 5. Captions on talking heads

2–4 words per page, mixed case, about 54 px on 1080-wide, white with a dark stroke, centred, inside the safe area,
no per-word colours or emoji. No caption on music-only or gag moments. Ask the user how to spell proper nouns.

## 6. Checks specific to footage

- Frames extracted from the **final render** prove a cut; Studio previews and stills can show the neighbouring shot a frame early.
- Audio and video lengths are whole frames; a drift of a few frames by the end means a cut was rounded wrong.
- Each clip's colour matches the others on a contact sheet of the render.
