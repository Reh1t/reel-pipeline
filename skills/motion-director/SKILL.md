---
name: motion-director
description: Direct and build an agency-grade motion-design video (product launch, feature reel, social ad, explainer) from a finished script, in Remotion, with kinetic type, rebuilt animated UI, 3D metaphor objects (modelled with Sculta), a moving camera, transitions that carry the subject, word-synced animation, and a music/voice/SFX mix. Use this whenever the user has a script, voiceover or list of lines and wants it turned into a video that looks designed rather than assembled, or says a video looks like a slideshow, a template, "cut and paste screenshots", "made in a mobile editor", "not agency level", or asks for motion graphics, motion design, kinetic typography, a launch video, a product reel, an app promo or a "director" pass, even if they don't say "motion design".
---

# Motion director

You are the director *and* the motion designer. A script comes in; a finished, mixed video
goes out. The gap between "slideshow" and "agency" is not effort, it is a **system**: a type
scale, easing curves, timing rules, a component library, a camera, transitions that mean
something, and sound on every action. That system lives in this repo
(`src/kit/motion/`) and in these references. Use it every time instead of inventing values.

What you do **not** do: write or rewrite the script. The words (spoken and on screen) come from
the user's script and the product's real UI. You may cut a spoken line down to a short on-screen
phrase, and you choose which word is the accent, but you don't invent claims, numbers or features.
If the script makes a claim the visuals can't prove, say so and ask.

## The pipeline

```
script ─► 1 read ─► 2 treatment ─► 2b storyboard ─► (user approves) ─► 3 voice ─► 4 build ─► 5 look ─► 6 render + mix ─► 7 QA ─► report
```

Do them in order. The treatment is the contract: building before it is agreed wastes hours.

### 1. Read the script

Read it twice: first as the viewer, then as the director.

- **The one promise.** Write, in one sentence, what the viewer should believe after watching.
  Every beat either sets it up, proves it, or repeats it. A beat that does none of these is cut.
- **Inputs to collect** (look before asking: product folder, brand kit, earlier conversation):
  format(s) (9:16 social is the default; 16:9 for web/YouTube), length target, the product's
  real UI (the screens, labels, colours, radius: from screenshots, the app, or the website),
  the brand kit (`public/brands/<key>/brand.json`, see `skills/brand-kit/SKILL.md`), voice or no
  voice, the call to action, and claim rules (things the product must never say).
- **The story.** Write it in five lines: who we follow · what they want and what it costs today (one
  picture that gets worse) · the turn · three to five steps on the same object · the payoff, with an opening
  image returned changed. It must pass the "until / then / so" sentence test. If the script is a feature
  list, say so and propose a story order (keep their words).
- **Arc, concept, poster frame.** Name the arc; pick the concept from three candidates (write why two lost);
  name the poster frame, the one image worth keeping.
- **Split into beats.** One beat = one idea = one line of voice (or one on-screen phrase if there
  is no voice) = usually 0.8–2.5 s on social, up to 4 s for a held proof. Hooks are the first 1.5–3 s.

Read `references/direction.md` now: the story spine, hook psychology, the arcs, the
"what you hear is what you see" rule, and "actions, not pages". Pick a style from `references/styles.md`
(say if it is still a candidate) and the moves for each beat from `references/moves.md`.

### 2. Write the treatment

Copy `assets/treatment-template.md` to `out/films/<slug>/treatment.md`: the story, arc, concept, poster
frame, direction note, hook options, then one row per beat:

| # | Voice (exact) | On screen (≤ 6 words, *accent*) | Composition | First frame → last frame (what we SEE) | Move / components | Camera | Join out (what it carries) | Sound | Sec |

the **join test** (every join: what it carries, or "hard cut on a music beat"), the **motion spec** (one row per
key action: element, from → to, label + offset, frames, ease; every row is checked on a strip at step 5) and the
**Allowed patterns** line (the familiar looks this film keeps on purpose, by name; `references/qa.md` §3b).

Rules that make the difference (details in `references/direction.md` and `references/motion-system.md`):

1. **Literal noun → prop.** When the voice says "calendar", a calendar appears *as the word is
   said*. Abstract words get a concrete object (privacy → a lock closing on the data;
   "fast" → a counter racing). Never a stock photo, never a screenshot. Real footage only when the user supplies it and it carries what a rebuild can't (a face, a place, hardware): then `references/footage.md`.
   Generated plates (local FLUX stills: a cut-out object, a scene, a painted ground) only when the style or the
   **Allowed patterns** line names them, for metaphors and places, never for the product's own UI: `references/plates.md`.
2. **Actions, not pages.** Show the user *doing* the thing: typing, tapping, toggling, dragging,
   a number changing. A static screen is a page; a finger pressing a button that turns into
   "Saved ✓" is an action. Rebuild only the one control the line is about, big.
3. **One continuous world.** Prefer a camera moving across one canvas, or each scene growing
   out of the last (bloom from the tapped button, zoom through), over hard cuts between unrelated
   layouts. Cuts are allowed when they land on a music beat and are a deliberate contrast.
4. **Type is a visual.** At least a third of the beats are carried by kinetic type, with exactly
   one accent word (colour, serif italic, highlighter, or one accent mode the treatment names: handwriting,
   pixel, braces) per line.
5. **Restraint.** One accent colour, neutrals, a clean ground, generous space. Every element earns its place.
   3D objects only as metaphors, one per film at most (`references/3d.md`). A style may loosen this on purpose
   (mixed-media chapters: a colour world per act; clay-metaphor: one hero object per beat, `references/styles.md`);
   then the treatment says so, and recurring objects, type and sound hold the acts together.
5b. **Joins carry the subject.** Each beat's last frame becomes the next beat's first: the thing the viewer
   is watching travels or turns into the next thing. Nothing restarts a move it already finished. No two
   adjacent beats share a composition or a camera move; a designed move every 3–4 s, none more than twice.
6. **Sound on every action.** Every tap, landing, swap and transition has a cue in the table.
7. **End on the promise + the action.** Close on the product name, the promise in ≤ 5 words, and
   the CTA as a *thing that happens* (a button pressed, a toggle flipped), not a static card.

Then write a 3–4 line **direction note** above the table: the mood (two adjectives), the music
(tempo, feel), the palette (from the brand kit), the type pairing, the pacing profile (`standard` or `dense`,
`references/qa.md` §2), and the one motion signature of this film (e.g. "everything enters from the tapped element").

### 2b. Picture storyboard

People approve pictures, not tables. Make one rough frame per beat, its key frame as the treatment's "First
frame → last frame" cell describes it, and put them on one sheet:

- **Blockout stills** (default): scaffold the film with grey boxes, the real type and the camera framing per
  beat, and render one still per beat (`npx remotion still … --frame=<key frame> --scale=0.5`).
- **Sketch frames** (for plate-led styles): a FLUX line-art still per beat through `plates.json`
  (`references/plates.md`), prompt "rough storyboard sketch, black line art on white, <the frame>".

Name them `out/films/<slug>/board/01.png`, `02.png`, … and tile them:
`ffmpeg -i out/films/<slug>/board/%02d.png -vf tile=4x3 out/films/<slug>/storyboard.png` (set the grid to
the beat count; frames run left to right in beat order). Link the sheet at the top of the treatment.

Show the treatment and the storyboard to the user and stop. Ask for changes or approval. In reel-pipeline, the
user approves; never mark anything as approved yourself. A changed frame after approval is a change to the contract: show it.

### 3. Voice (if the film has voice)

```
node scripts/motion/vo.mjs <slug> out/films/<slug>/lines.json
```

`lines.json` = `{ "voice": { "tts": "kokoro", "speaker": "af_heart" }, "lines": [ { "id": "hook", "say": "…" } ] }`,
one line per voiced beat, ids matching the treatment. It writes `public/motion/<slug>/vo.json` with each
line's duration and **word timings**: the timeline is built from these, never from guesses.
Pacing and stress are covered in `references/audio.md`. Without voice, skip this and give
every beat a `minSec` from the treatment.

### 4. Build

```
cp -r src/motion/films/_template src/motion/films/<slug>
```

- `plan.ts`: import the `vo.json`, set `SIZE`, `MUSIC` (bpm), `THEME` (from the brand kit via
  `themeFromBrandKit`), `BEATS` (one per treatment row, with `line` ids), `CUES` (one per Sound cell).
- `beats/`: one component per beat, built from the kit. Cue every visual on its word with
  `wordFrame(words, "calendar", fps, fallback)` (lands ~3 frames *before* the word: the eye leads the ear).
- `Film.tsx`: Sequences per beat (default), or one `<Camera>` world, or `<TransitionSeries>`.
- 3D: model the object with `node scripts/motion/model.mjs <obj.sculta> public/motion/<slug>/models/<obj>.glb`,
  look at its preview, then place it with `<Object3D>` (`references/3d.md`).
- Ray-traced 3D (real metal, glass, soft shadows, depth of field): render the shot with
  `node scripts/motion/blender.mjs <scene.py> public/motion/<slug>/shots/<shot> --frames 0-89`, play it with `<Shot3D>`.
- Build the **poster frame's beat first**, then the rest in order.
- Register it in `src/motion/films/index.ts` (`{ id: "<Slug>Film", component: Film, ...FILM_META }`).

Read `references/kit-api.md` for every component's props and the three film architectures, and
`references/motion-system.md` for the timing and easing rules before writing any animation.
If the film needs something the kit lacks (a calendar grid, a chart, a product-specific card),
build it in the film's folder from kit tokens (`EASE`, `SPRING`, `DUR`, `useTheme`, `useFormat`),
and if it is reusable, move it into the kit afterwards.

Hard rules for code (they keep renders deterministic and the look consistent):
- All motion from `useCurrentFrame()` (`prog`, `spring`, `interpolate`); never CSS transitions or `Math.random()` (use `random(seed)`).
- Sizes through `useFormat().s()` / `.type`; nothing placed inside `useFormat().safe` margins except the backdrop.
- Colours only from `useTheme()`; one accent.
- `npm run lint` must pass.

### 5. Look before rendering

Render stills at each beat's key frame (the moment its action lands, and the last frame before it leaves):

```
npx remotion still <Slug>Film out/films/<slug>/stills/b3.png --frame=<n> --scale=0.5 --gl=angle
```

Look at every still yourself. Check against `references/qa.md` (stills checklist): safe area, text size on a
phone, one accent, nothing touching edges, nothing empty, nothing that looks like a slide, frame 0 not blank, and
every on-screen string spelled exactly as in the script and the product (read them letter by letter). Fix and re-check.

Then **two motion passes** on a half-size draft (`npx remotion render <Slug>Film out/films/<slug>/draft.mp4 --scale=0.5 --gl=angle`):
a frame strip of every join and key action (`scripts/motion/strip.py`, see `references/qa.md` §3), fix every pop,
dead stop, hard start and uncovered switch, check each motion-spec row (start, end, easing family), re-render, re-strip.
Place every motion at a label plus an offset (`references/motion-system.md` §4b), so a retime is a change to `plan.ts`.

### 6. Render and mix

```
npx remotion render <Slug>Film out/films/<slug>/<slug>.mp4 --gl=angle
.venv/Scripts/python.exe scripts/master_audio.py out/films/<slug>/<slug>.mp4
```

Mastering takes the mix to −14 LUFS, true peak ≤ −1.5 dBTP. Mix levels are in `references/audio.md`.

**Optional behind-the-scenes cut** (only if the user wants one): many creator reels post the film *inside* a
frame (the editor's timeline, a tilted app window, a monitor) with a one-line POV or "Comment <word>" hook
above it; the frame says "this was made", the film is the proof. Make it as a second composition that plays the
finished `.mp4` inside a rebuilt window (never another company's app chrome), keep the film at least 60 % of the
frame width so it still reads, and use only the user's own hook line. The film itself stays the main deliverable.

### 7. QA, then report

```
.venv/Scripts/python.exe scripts/refs/breakdown.py out/films/<slug>/<slug>.mp4 out/qa/runs/<slug>
.venv/Scripts/python.exe scripts/qa/check.py out/qa/runs/<slug>/summary.json --targets qa/motion-targets.json --profile <standard|dense>
```

```
.venv/Scripts/python.exe skills/motion-director/scripts/qa_video.py out/films/<slug>/<slug>.mp4 --out out/qa/runs/<slug>/viewer --times <beat starts in s, comma-separated>
```

The first pair measures pacing, holds and loudness; `qa_video.py` adds the viewer's view: one
frame per beat, a phone-size sheet (can it be read at 360 px wide?) and the 0–3 s hook sheet
(the muted-autoplay test). Then the Instagram re-encode check (`references/qa.md` §2b: re-encode at 1 Mbps,
look at the phone sheet again). Look at all the sheets, do the tells pass (`references/qa.md` §3b), then score the film on the 20-point rubric in
`references/qa.md` (any open bug caps it at 14; 17+ to ship, after two polish passes).

If you can start a subagent, get an **independent review**: give a clean-context reviewer only the
sheets, the treatment and the rubric, and ask for a ranked list of what is weakest. Do **one** fix
round on its must-fix items, re-render, re-check. Fix anything below the bar.

Then report to the user: what was built, where it is, the QA numbers, the rubric score, mean beat length,
carried joins vs hard cuts, and what you know is still weak. Report it straight: if a check failed or something was skipped, say so.

## Anti-slideshow checklist

Run it on the treatment *and* on the render. Any "yes" is a defect.

- Is frame 0 blank, or does the first second have nothing to read?
- Does any frame hold still for more than ~0.8 s (except the final card)?
- Is any beat a screenshot, a device frame around a static screen, or a list of bullet points?
- Does anything appear that the voice is not talking about at that moment?
- Do two beats in a row use the same layout and the same entrance?
- Is there more than one accent colour (in the act, when the style gives colour per act), or more than one accent word in a line?
- Is any on-screen word spelled differently from the script or the product?
- Does any element enter with linear easing, or all elements at once (no stagger)?
- Is any transition a plain crossfade between unrelated layouts?
- Is any on-screen action silent?
- Is the text too small to read on a phone held at arm's length (below the `caption` size)?
- Does the end card just sit there, or the lockup appear from nowhere instead of growing out of an object?
- Does any join restart a move, leave an empty frame, or crossfade instead of carrying the subject?
- Do two adjacent beats share a composition or a camera move?

## References

- `references/direction.md`: hooks and their psychology, beat patterns (launch, feature, problem/solution, proof), literal-noun mapping, actions-not-pages, copy-to-screen rules, CTA.
- `references/motion-system.md`: easing, springs, durations, stagger, choreography, entrances and exits, kinetic-type modes, camera moves, transitions and when each means something, sync to words and beats.
- `references/kit-api.md`: every kit component with props and examples; the three film architectures; building new components.
- `references/audio.md`: voice pacing, music choice and BPM, ducking, the SFX map (action → sound), mix levels, mastering.
- `references/qa.md`: the stills checklist, the measured targets, the scoring rubric, common defects and their fixes.
- `references/moves.md`: named move recipes (tap-to-result, counter-race with a versus variant, before-after-split, type-to-ui-handoff, push-in, crash-zoom, card-deal, object-hero-turn, lockup-from-object, scatter-to-order, shape-handoff), then candidates from measured reels: type moves (word-strobe hook, slot-swap, two-level phrase, type-behind-subject, smash-type frame, inline icon, glyph-morph), picture moves (shutter-bar wipe, burst-pop, match-on-action, depth-accumulate, same-object colour swap) and product moves (prompt-to-build, feature-fan).
- `references/styles.md`: named looks with their status (candidate until the user approves a film in one): editorial-light, studio-object, kinetic-type-only, editorial-poster, mixed-media chapters, retro-OS world, clay-metaphor, glass-gradient.
- `references/3d.md`: modelling a metaphor object with Sculta and rendering it with `<Object3D>`.
- `references/plates.md` (candidate): generated stills from local FLUX (cut-out objects, scenes, grounds), when a style allows them, and how to move them.
- `references/footage.md` (candidate): cutting real footage the user supplies (screen recordings, filmed shots, talking heads).
- `references/sources.md`: which open-source projects the ideas came from, and what we did not take.
- `assets/treatment-template.md`: the treatment to fill in at step 2.
- `assets/brief-template.md`: the brief a user fills in to start a film. When a session starts from one, its
  Decisions are made (don't ask again) and its Process and budget limits hold (approval stop, rounds, review, report).

Related skills, if installed (not part of this repo), for more depth than this skill carries:
- `video-director` (github.com/win4r/video-director): engine-agnostic directing method. Its `references/craft.md` (camera, acting, emphasis
  budget), `sound.md` and `quality.md` go deeper on the same principles; its `qa_video.py` is vendored in `scripts/` and used at step 7.
- `remotion-best-practices`, `remotion-markup`, `remotion-render`: Remotion API details.

User-level skills, if installed (ideas only: films stay in Remotion, rendered frame by frame):
- `reanimate`: capture a reference's motion frame by frame and write its timing as a spec. Use its method to
  read a reference the user supplies; never clone another brand's film.
- `gsap-skills:gsap-timeline` / `gsap-core`: the vocabulary of timelines, position parameters, staggers and eases,
  when translating a web animation the user likes into kit motion. Don't add GSAP to a film: Remotion drives every frame.
- `genjutsu:cast` / `genjutsu:paint` and `oil-motion`: web interaction and scroll motion. They are for a product's
  website, not for films.
- If the user wants the script itself written or improved, that is a separate job for the
  `reel-scriptwriter`, `reel-hook-strategist` or `copywriting` skills (or, in the studio pipeline, the
  local model). Finish that first, then come back here with the finished script.

## Repo notes (reel-pipeline)

- Films are their own compositions (`src/motion/films/`); the `Reel` composition and the studio
  pipeline are untouched, so the gold replica gate does not apply to films. Run it anyway if you
  change anything under `src/` outside `src/motion/`.
- Everything runs locally and costs $0: Kokoro / Qwen3 voices, the bundled music and SFX
  library, local fonts. Don't add cloud services.
- `public/motion/` and `out/` are git-ignored: they hold a real product's voice and renders.
  Never commit them, and never commit reference videos or other brands' assets.
- Reference videos are for learning *why* things work. Never copy a reference's layout,
  copy, characters or music. Build from the principles.
