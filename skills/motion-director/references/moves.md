# Moves: named recipes built from the kit

A move is a finished, reusable piece of motion with one job. Pick moves by the job the beat has
to do, adapt them to the film, and don't repeat any move more than twice in a film. Each card says
what it is for, how long it takes, the core of the motion, the numbers that set its feel, and its traps.

To add a move: build it once in a real film, keep it if it worked, write its card here in the same shape,
and (if it needs code) put the code in `src/kit/motion/`.

Card shape: **Job** · **Use when** · **Length** (action + holds) · **Energy** (low / mid / high) · **Core** · **Feel** (the numbers) · **Traps** · **Kit**.

---

### tap-to-result
- **Job:** prove "you can do X in one tap".
- **Use when:** the line names an action on the product.
- **Length:** cursor travel 10–14 f, press 6 f, result 12–18 f, hold to read.
- **Energy:** mid.
- **Core:** a touch travels to the control (`EASE.inOut`), presses (scale 0.94), the control answers (label rolls to its done state), and the result grows out of the control (`bloom` at the control, or a card springing from it).
- **Feel:** press lands 2–3 f before the spoken verb; result arrives within 0.5 s of the press.
- **Traps:** the result appearing somewhere unrelated to the tap (no cause → no proof); a silent tap.
- **Kit:** `Cursor` (`tap`), `Button pressAt doneAt`, `bloom(x, y)`, SFX `click`.

### counter-race
- **Job:** make a number felt (time saved, steps removed, a total).
- **Length:** 18–30 f count, hold 0.8 s+.
- **Energy:** mid.
- **Core:** the number counts with `EASE.out` (fast, then settles), tabular digits; the label lands after it.
- **Feel:** big: the hero number is the largest thing on screen (≥ 1.4× `hero`).
- **Traps:** a made-up number; decimals that flicker; counting so long the viewer waits.
- **Kit:** `Counter`, `Ring` around it for a share of a whole.

### before-after-split
- **Job:** proof by contrast (old way vs new way).
- **Length:** 2.5–4 s.
- **Energy:** mid.
- **Core:** the same task twice, side by side or one after the other: the old way grey, slow, many steps (a counter ticking up); the new way in colour, one action, the counter stops.
- **Feel:** the new side starts after the old side is visibly struggling (~0.8 s in).
- **Traps:** two unrelated layouts (the contrast must be the same task); mocking a named competitor.
- **Kit:** two `Surface` columns, `Counter`, `Wash` for the switch.

### type-to-ui-handoff
- **Job:** a spoken claim becomes the product doing it.
- **Length:** line 1–1.5 s, morph 14–18 f.
- **Energy:** mid.
- **Core:** the kinetic line holds; its accent word stays while the rest leaves, then the accent word travels into the UI (becomes a chip label, a field's text, a button).
- **Feel:** the travelling word keeps its size until it lands, then shrinks to UI size with `EASE.inOut`.
- **Traps:** the word fading out and a separate word fading in (that is a crossfade, not a handoff).
- **Kit:** `KineticLine`, then the target component placed where the word lands.

### push-in-on-action
- **Job:** make the viewer look at the one thing that changes.
- **Length:** 18–30 f push, then the action.
- **Energy:** low → mid.
- **Core:** the camera pushes from the whole surface to the control (zoom 1 → 1.6–2.4, log-eased), *then* the action happens on a still frame.
- **Feel:** 1–2 % slow creep during the hold before and after.
- **Traps:** acting during the push (the action needs a still frame to read).
- **Kit:** `Camera keys`, `Place`.

### crash-zoom (emphasis, once per film at most)
- **Job:** "this one!": slam attention onto a single element.
- **Length:** 6–8 f zoom, 1 s hold on the close-up.
- **Energy:** high.
- **Core:** a 3–4 % pull back for 6 f, then a fast zoom (6 f, ease-in) onto the target, landing with a small settle (3–6 % back).
- **Feel:** target fills 60–75 % of the frame at the end; motion blur only during the fast part.
- **Traps:** more than one per film; a screen shake on landing (off by default); a blurry target (rebuild it sharp at the close-up size).
- **Kit:** `Camera keys` (three keys), `@remotion/motion-blur` around the moving layer.

### card-deal
- **Job:** "many options / many features", fast.
- **Length:** 4–6 cards × 6 f stagger.
- **Energy:** mid-high.
- **Core:** cards fly in from one corner on `SPRING.settle`, each landing slightly rotated (±2–4°) into a fanned stack or grid; the last one is the hero and comes forward.
- **Traps:** unreadable cards (one word or icon each); all identical rotations.
- **Kit:** `Surface from="scale"` with per-card transforms.

### object-hero-turn
- **Job:** the spectacle beat with a 3D metaphor (privacy → lock, money → coin).
- **Length:** 1.5–2.5 s.
- **Energy:** mid.
- **Core:** the object rises in on a heavy spring, turns 30–60° on the key word, a moving part acts (shackle closes), the claim lands beside it.
- **Traps:** a spinning object with nothing happening; more than one 3D object in the film.
- **Kit:** `Object3D enterAt keys idle tint`, `KineticLine` (see `3d.md`).

### lockup-from-object
- **Job:** the ending: name + promise, born from something already on screen.
- **Length:** ≤ 2.5 s for the lockup; claim + lockup ≤ 1/5 of the film.
- **Energy:** low.
- **Core:** the last object (the pressed button, the ring, the lock) shrinks or morphs into the mark; the wordmark slides out from behind it; the promise and CTA settle under it.
- **Traps:** a fresh static logo card; a fade to blank.
- **Kit:** `Ring`/`Object3D`/`Button` → mark, `KineticLine mode="mask"`.

### scatter-to-order
- **Job:** show the product collecting or organising scattered things ("all your … in one place", "it sorts it for you").
- **Use when:** the line turns many loose pieces into one readable whole.
- **Length:** gather 18–30 f, hold the ordered form to read.
- **Energy:** mid.
- **Core:** loose pieces (the fields, the cards, the dots) travel to their places in the ordered form along eased paths, staggered from the cause (motion-system §5, fixed total for big groups). Every piece keeps its identity on the way: nothing is swapped for a new copy mid-flight.
- **Feel:** the last piece lands on the spoken word; the ordered form is clearer than the scatter was.
- **Traps:** pieces changing into other pieces mid-flight; the form taking longer to assemble than to read; a circle or grid that is only pretty (the order must mean something).
- **Kit:** `prog` + `mix` per piece, `random(seed)` for the start positions. Built in a client film (form fields → ring dots).

### shape-handoff
- **Job:** carry one shape between two states so the viewer sees where the new state came from (ring → a calendar day, button → card, ring → logo halo).
- **Use when:** two beats share a shape: a continuous version of the match cut.
- **Length:** 12–24 f.
- **Energy:** low to mid.
- **Core:** keep the anchors the two states share (centre, radius, stroke) and move only what differs: the ring shrinks onto the day it predicts and becomes that day's dashed circle. `EASE.inOut`; the new state's details arrive after the shape lands.
- **Feel:** the eye never loses the shape; the target is visible before the shape arrives.
- **Traps:** morphing shapes that share nothing (just cut); the target state drawn underneath, so it shows twice when the shape arrives.
- **Kit:** shared geometry constants in `plan.ts`; the same component drawing both states. Built in a client film (ring → a date).

## Candidates (not yet built in a film)

Patterns from web motion, translated to film. Build one in a real film before writing its full card.

- **window-to-stage:** a small media window (a clip, a screen) is recognised first, then grows to fill the frame while the copy steps aside; the window's content keeps playing as it grows. Trap: cropping the subject at full size.
- **tilt-to-read:** the product UI enters in perspective (a 15–25° tilt), then straightens to face the viewer and holds long enough to read. Trap: text that is never fully frontal.
