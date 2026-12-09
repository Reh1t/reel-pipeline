# QA: is it agency grade?

Five passes: stills (before the full render), measured (after), motion passes on frame strips, tells, and the rubric (judgement, written down).

## 1. Stills checklist (step 5)

Render a still at each beat's action frame and at its last frame. For each still:

- [ ] Text is inside `useFormat().safe` (on 9:16: clear of the top 220 px, bottom 420 px, right 132 px).
- [ ] The smallest text is at least the `caption` size (36 px on 1080-wide); main lines are `title` or bigger.
- [ ] Exactly one accent colour (or the act's colour world, when the style gives colour per act), at most one accent word per line.
- [ ] Every on-screen string is spelled as in the script and the product (names, labels, numbers). Two pro reels
      shipped typos ("Handels", "Reseach", "purpose build"); read each string letter by letter, not by eye.
- [ ] One focal point; it sits on a thirds line or dead centre on purpose.
- [ ] Nothing touches or is clipped by the frame edge unless it is deliberately bleeding off.
- [ ] Rebuilt UI is large (the control is 50–80 % of the safe width) and uses the product's labels.
- [ ] No screenshot, no static screen in a device frame, no bullet list.
- [ ] The frame would make sense as the thumbnail of this beat with the sound off.

Put them in one contact sheet and look at the sequence: do neighbouring beats differ in layout, scale and position?

## 2. Measured (step 7)

```
.venv/Scripts/python.exe scripts/refs/breakdown.py out/films/<slug>/<slug>.mp4 out/qa/runs/<slug>
.venv/Scripts/python.exe scripts/qa/check.py out/qa/runs/<slug>/summary.json --targets qa/motion-targets.json --profile <standard|dense>
```

| Check | Target | Why |
|---|---|---|
| loudness | −15 … −13 LUFS | platform normalisation (all 17 pro reels measured −14.1 … −14.5) |
| true peak | ≤ −1.0 dBTP | no clipping after re-encode (pros peak up to +1.6; we keep the margin) |
| static holds ≥ 0.8 s | ≤ 1 (the end card) | dead frames read as slides |
| has audio | yes | |
| length | 6–60 s | |
| accent density (should) | 3.2–4.0 onsets per s | the band all 17 pro reels sit in; fewer is empty, more is busy |
| dense cuts (should, `dense` only) | mean shot ≤ 1.3 s | the dense profile cuts about once a second |

**Pacing profiles.** Name one in the treatment. `standard` (the default): mean beat 1.4–2.2 s, carried joins, a
voice that leads. `dense`: a cut about every second on the beat grid, music-led or a calm voice over a busy
picture, one prop per line (mixed-media chapters, editorial-poster). Accent density is the same in both: the
dense film gets its accents from cuts, the standard one from actions and SFX. A continuous-world film has few
detected cuts by design, so judge its pace on rubric point 16, not on `avg_shot_sec`.

Also look at `out/qa/runs/<slug>/contact.jpg` (the whole film at a glance) and the `motion_10hz` curve in
summary.json: motion should pulse (peaks on actions and transitions, low but non-zero during holds),
not sit flat or spike randomly.

Then the viewer's view (from the `video-director` skill):

```
.venv/Scripts/python.exe skills/motion-director/scripts/qa_video.py out/films/<slug>/<slug>.mp4 --out out/qa/runs/<slug>/viewer --times 0,2.5,5.5
```

- `hook_sheet.jpg` (0–3 s every 0.5 s, phone size): with no sound, is the tension clear by 1.5 s? Is frame 0
  already type or the subject? A blank or near-empty first second fails (Lovable opens on 2 s of white,
  Perplexity on 1.3 s of a strip with nothing to read: both lose the scroll).
- `phone_sheet.jpg` (1 fps at 360 px wide): is every line readable at phone size?
- `beats_sheet.jpg` (one frame per `--times` beat start, taken 0.3 s in): does every beat look different and finished?
- its report flags single-frame flashes, audio pops, frozen stretches (the end card's is expected) and loudness.
  It also reports silences of 0.4 s or more and whether one precedes the loudest moment: a planned silence reset
  (`motion-system.md` §10) should show there; list it in a `--beats` timeline's `silences` to check it is really quiet.

### 2b. Instagram re-encode check

Social platforms re-encode at about 1 Mbps. Simulate it and look at the phone sheet again:

```
ffmpeg -i out/films/<slug>/<slug>.mp4 -c:v libx264 -b:v 1M -maxrate 1M -bufsize 2M -c:a copy out/qa/runs/<slug>/ig.mp4
.venv/Scripts/python.exe skills/motion-director/scripts/qa_video.py out/qa/runs/<slug>/ig.mp4 --out out/qa/runs/<slug>/ig
```

Small text furniture (page numbers, labels, tiny captions), thin lines, grain and screenshots die first. Anything
that no longer reads on `ig/phone_sheet.jpg` gets bigger or goes. Seen failing in the Poster reel, Three apps,
Perplexity and Cobalt.

The same breakdown tool measures a reference video. When the reference shows its film inside a frame (an editor,
an app window, a monitor), crop to the film first (`breakdown.py --crop w:h:x:y`): on the whole post, cut
detection found 2 of 12 cuts in one reel and 0 of 5 in another. A phone filming a monitor drifts, so a fixed crop
fails: time those from the 0.5 s contact sheet instead. To learn from one, run it on the reference (output outside
the repo) and compare pacing: average shot length, holds, BPM, LUFS. Learn the rhythm, never copy the content.

**Reading a reference's motion.** For each move worth learning, strip it (`strip.py`, output outside the repo)
and write one row: *trigger → what moves → what it tells the viewer*, then its numbers: first and last frame of
change, easing family by the midpoint rule (§3), stagger gap, overshoot or not, travel as a share of the
element's size, and what stays still. Then swap in our subject. The row is the lesson. Neon, glass, particles
and giant type are surfaces, not ideas. Take the motion's level (timing, easing family, stagger, travel), never
its copy, colours, assets or layout.

Judge the **rendered file**, not Studio or stills: renders can differ (a frame early at a cut, a missing layer,
an empty WebGL canvas). Every contact sheet and strip you score comes from the `.mp4`.

## 3. Motion passes (before scoring)

The first cut is never the film. Do at least **two motion passes** on a half-size render:

1. For every join and every key action, make a strip of consecutive frames:
   `.venv/Scripts/python.exe scripts/motion/strip.py out/films/<slug>/draft.mp4 out/qa/runs/<slug>/join-3.jpg --at <s> --len 24 --step 2`
2. Look at each strip for a pop (something jumps or appears in one frame), a dead stop, a hard start from
   rest, the old scene left around the new one, text cut by a mask, an empty frame at the switch.
3. Check every row of the treatment's **motion spec** on its strip: start and end within 2 frames, the same
   easing family, overshoot where the row says so, and nothing moving that the row keeps still (or still that
   should move).
4. Fix, re-render the draft, re-strip. "It passes" is not a reason to stop: rework until each join is one
   smooth move that carries the subject.

Reading easing on a strip: the curve lives in the middle frames, never judge from the first and last. If
the element has covered more than half its travel by a third of its duration, it is an ease-out; less than a
quarter, an ease-in; symmetric, in-out; equal steps, linear. It passes the end and comes back: a spring or back ease.

| Strip shows | Usual cause | Fix |
|---|---|---|
| same shape, everything late or early | the label or offset is wrong | move the label in `plan.ts`, not the motion |
| arrives on time but feels abrupt | ease too strong or duration too short | `EASE.soft` or +4 f |
| even steps where it should settle | linear or in-out on an entrance | `EASE.out` |
| a stagger that drags | per-item gap on a big group | fix the total (motion-system §5) |

Change one cause per round and keep each round's strips (`out/qa/runs/<slug>/pass-N/`), so the report can show
progress. After five rounds with no progress on a row, stop and report it with its numbers and the reason.
Never drop a row or loosen a check without saying so.

## 3b. Tells pass (before scoring)

A tell is a familiar look the treatment never asked for: the model's default, not the film's choice. A pattern
is allowed only when the treatment's **Allowed patterns** line names it. A mood word ("premium", "agency",
"Apple-level") names nothing. Read the render once against the four families and answer each question:

| Family | The question | Markers seen in our films |
|---|---|---|
| Invented information | Does this number, name or status come from the script or the product? | a round stat with no source, a made-up user name or date, a fake progress value |
| Decorative filler | Does this element carry information, or only texture? | glow blobs, floating dots, a pulse with no cause, grain over a flat ground |
| Reflex convergence | Did the treatment choose this, or the habit? | a serif-italic accent on every line, every beat centred, the same card for everything |
| Hollow copy | Is this line true of this product and no other? | "seamless", "effortless", "elevate", "unlock", a CTA said twice |

Report each tell as: the frame or the file and line, then the answer to its question. Fix it if this run made
it; otherwise list it for the user. Add a new marker only after it has been seen in a real film, never
deduced.

## 4. Rubric (20 points, pass or fail each)

Score on the right evidence: joins and crops on the strips and full-size stills, not on the contact sheet.
**Any open bug caps the film at 14 and it doesn't ship**: text cut by the frame or its own box, an overprint,
an empty card, a one-frame pop, the old scene left around the new one, a clipped digit, a cue that misses its word.

| # | Point | Pass when |
|---|---|---|
| 1 | Story | the treatment's five-line story passes the "until / then / so" test; an opening image returns changed |
| 2 | Promise | the one promise is clear by the end and repeated at the close |
| 3 | First frame | frame 0 is already moving and already shows type or the concept's subject (never blank); the product or its object is on screen by 5 s |
| 4 | Hook, muted | on `hook_sheet.jpg`, the tension is clear without sound by 1.5 s |
| 5 | Literal | every concrete noun in the voice appears as it is said (within ~4 frames) |
| 6 | Actions | the product is *used* on screen; every action shows before, during and after |
| 7 | One focal subject | in most frames one element is clearly the subject; everything else supports it |
| 8 | Readable | on `phone_sheet.jpg` every line reads at phone size; no word below the type floor; nothing ghosted behind text |
| 9 | Type | sized by word count, one accent word per statement, accents in ≤ a third of the beats, varied scale |
| 10 | UI craft | rebuilt from the product's real labels and radius, large, one component at a time, a touch (not a pointer) on a phone |
| 11 | Colour and ground | one accent with meaning, on about a tenth of the frame (or one per act, when the style says so); a clean ground; no filter look; over 20 s, light and dark grounds alternate every 2–4 beats |
| 12 | Depth and light | two planes moving at different rates; one light direction; soft contact shadows |
| 13 | Joins | every join carries the subject or is a hard cut on a music event; the frame is covered at every switch |
| 14 | Smooth, always moving | no pop, dead stop, linear move or still run over 15 frames (`qa_video.py --freeze 0.5`) |
| 15 | Moves | a designed move every 3–4 s; no move or entrance more than twice; no shake or flash |
| 16 | Pace | mean beat 1.4–2.2 s; the principal picture changes at least every 3 s; every beat can be described in one line |
| 17 | Composition variety | no two adjacent beats share a composition tag; at least four used |
| 18 | Sound | every action has a cue on its frame; music shaped to the story and ducked under voice; voice clear on a phone speaker |
| 19 | Ending | promise + CTA as an action; lockup ≤ 2.5 s (≤ 3.5 s when a URL or CTA must be read), born from an object and alive while it holds; claim + lockup ≤ a fifth of the film |
| 20 | Truth | every claim and number comes from the script or the product; nothing invented |

**17–20:** polish (two passes of up to ten real fixes each, re-checked), then deliver. **13–16:** fix the failing
points, re-check. **12 or less:** go back to the treatment; the problem is the plan, not the motion.

Before delivering, answer in one line each: which frame is the poster · what is the film's one material or
picture · where is its contrast of scale · what is the story in one sentence. A missing answer means it isn't ready.

Three numbers to report with every film: mean beat length, carried joins vs hard cuts, and the rubric score.

## 5. Common defects and fixes

| Symptom | Cause | Fix |
|---|---|---|
| text appears late | cue on the beat start, not the word | `wordFrame(...)` |
| flicker in render | CSS transition or `Math.random` | frame-driven animation, `random(seed)` |
| fonts wrong in render | font not loaded / not bundled | use the families in `src/fonts.ts` |
| voice clipped at a beat end | tail too short | `tailSec` up, or let `layoutBeats` set durations |
| voice lands mid-transition | `overlap` not passed to `layoutBeats` | pass the transition length |
| music too loud under voice | `duck` too high | 0.18–0.22 |
| cursor misses the button | coordinates guessed | measure from a still, then adjust |
| everything feels the same | one entrance used for everything | vary: mask, pop, from-cause, draw-on |
| 3D canvas empty in the render | rendered without WebGL | add `--gl=angle` to `remotion render` / `still` |
| 3D model pops in on frame 1 | no entrance | `enterAt` on `Object3D`, or start it off-frame and travel in |
