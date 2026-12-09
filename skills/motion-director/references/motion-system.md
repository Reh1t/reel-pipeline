# The motion system

Contents: 1 principles · 2 easing · 3 springs · 4 durations · 4b timing as labels · 5 stagger and choreography ·
6 entrances and exits · 7 kinetic type · 8 camera · 9 transitions · 9b joins and beat states ·
10 sync to words and beats · 11 depth, texture, light · 11b variety and budgets · 12 common mistakes · 13 never

All the constants below are in `src/kit/motion/tokens.ts`. Use the tokens, not new numbers: one
film, one hand.

## 1. Principles

- **Everything eases.** Nothing in the real world starts or stops instantly. Linear is only for a constant drift.
- **Fast in, soft settle.** Entrances start fast and spend most of their time settling (expo-out).
  That's what reads as "premium".
- **Exits are faster than entrances** (about 0.6×) and accelerate out. The viewer has already read it.
- **Motion has a cause.** Things move because something pushed them: a tap, the camera, the
  previous element, the beat. Uncaused motion is decoration.
- **One focal point at a time.** At any moment, exactly one thing is moving most. Everything else
  is still or drifting slowly.
- **Continuity.** Where the eye was at the end of beat N is where something happens at the start of beat N+1.

## 2. Easing (`EASE`)

| Token | Curve | Use |
|---|---|---|
| `EASE.out` | bezier(0.16, 1, 0.3, 1) | Default for entrances, reveals, counters |
| `EASE.inOut` | bezier(0.65, 0, 0.35, 1) | Camera moves, morphs, anything going from A to B |
| `EASE.in` | bezier(0.7, 0, 0.84, 0) | Exits |
| `EASE.snap` | bezier(0.2, 0.9, 0.1, 1) | UI state changes: toggles, selection, taps |
| `EASE.soft` | bezier(0.33, 1, 0.68, 1) | Gentle text, slow drifts |

`prog(frame, start, dur, EASE.out)` gives an eased, clamped 0 → 1; map it with `mix(p, a, b)`.

## 3. Springs (`SPRING`)

Use a spring when an object has *mass* (cards, objects, a logo); use easing for type and surfaces.

| Token | Feel | Use |
|---|---|---|
| `SPRING.settle` | lands with a tiny overshoot | cards, sheets, objects arriving |
| `SPRING.pop` | playful bounce | chips, badges, toggles, stamps |
| `SPRING.gentle` | no overshoot | text blocks, big surfaces |
| `SPRING.heavy` | slow, weighty | hero object, logo mark |

## 4. Durations (`DUR`, frames at 30 fps; scale with `at30(fps, n)`)

| Token | Frames | Seconds | Use |
|---|---|---|---|
| `micro` | 6 | 0.2 | press, tick, caret |
| `quick` | 10 | 0.33 | chip select, toggle, small exits |
| `base` | 16 | 0.53 | most entrances |
| `slow` | 24 | 0.8 | big surfaces, camera settles |
| `scene` | 18 | 0.6 | scene transitions |

Rules: nothing important takes longer than 0.8 s to arrive; a camera move between places takes
0.8–1.5 s; text must be fully readable for at least (words × 0.25 s + 0.5 s) before it leaves.

## 4b. Timing as labels, not numbers

Place every motion the way a GSAP timeline does: at a **label** plus an offset, or relative to the motion
before it. Labels are beat starts (`B.log`) and word cues (`wordFrame(words, "offline", fps)`), and they live
only in `plan.ts`. In the film and its parts, every frame is `label ± n`, `prev.start + n` (with the previous
one) or `prev.end + n` (after it); no bare frame numbers. Each beat's choreography is relative to its own
start, so the beat moves as a unit.

Why: retiming is normal (a new voice take, a longer line, a music edit). With labels it is a change to
`plan.ts`; with bare numbers it is a hunt through every file and a missed one becomes a pop. One client film's
re-voice (2026-12-09) needed about twenty scattered numbers moved by hand.

**Retiming a film built on bare numbers** (faster cut, new voice): keep its frames as *design time* and map
output time onto it in `plan.ts`. Anchor each voice line's design start, give each segment between anchors
its line length plus a pad (never below ~0.6× its design length, or actions blur), and wrap the picture in
`<Freeze frame={warp(frame)}>`. Voice, SFX (`unwarp(cue.frame)`) and music live outside the Freeze, in output time;
words for `KineticLine` convert to design seconds. Trap: Remotion clamps every frame to the composition's
length, so a design frame past the output end freezes the picture. Wrap the Freeze in
`<Sequence from={-K}>` with `K = max(0, ceil(designFrame) − (DURATION − 1))`.

## 5. Stagger and choreography (`STAGGER`)

Never bring a group in at once. Stagger siblings: letters 1–2 frames, words 3, list items 4, cards 6.
Order follows reading order or the cause (things ripple *outward from the tap*).

- **From a point:** order a group by distance from the cause (the tap, the ring's centre), or centre-out
  and edges-in, not always left to right.
- **Big groups fix the total, not the gap:** above ~8 items, spread the whole group over at most 15 frames
  (GSAP's `amount`), so 30 dots don't take three times as long as 10. Ease the delays (early items close
  together, later ones spaced out) so the group reads as one gesture.
- **Repeats get shorter:** the second time the same motion plays (a second tap, another chip pop), run it
  at about 0.7× the first, smaller. The viewer has learned it; the first one teaches, the rest confirm.

Choreograph each beat in three layers:
1. **Lead** (frame 0–8): the container or the camera arrives.
2. **Action** (on the word): the one thing the line is about happens.
3. **Settle** (after): secondary details drift in, then everything holds *with life* (tiny drift,
   a caret blinking, the glow moving) until the exit.

## 6. Entrances and exits

| Entrance | Feels like | Pair with |
|---|---|---|
| rise (y + fade) | calm, default | text, cards |
| mask (slides up from behind a line) | editorial, crisp | headlines, the name |
| blur-in | soft, dreamy | mood beats, transitions |
| pop (scale from 0.6, snap) | playful, decisive | chips, numbers, badges |
| from the cause (grows out of the tapped element) | continuity | the result of an action |
| draw-on (`evolvePath` from `@remotion/paths`) | precise, technical | lines, charts, icons, signatures |

Exits: the reverse in 60 % of the time with `EASE.in`, or let the camera/transition carry it away.
Don't fade every exit: the next scene covering the old one is cleaner.

## 7. Kinetic type (`KineticLine`)

- One line on screen at a time, 2–6 words, the type scale's `display` or `hero` size.
- Words land on their spoken time when there is voice (pass `words`), otherwise on a 3-frame stagger.
- The accent word: `serif-color` (serif italic in the accent colour: elegant, the default),
  `color`, `highlight` (a highlighter bar sweeps behind it: emphatic), or `weight`.
- Accents beyond colour (seen in Cobalt, Taste manifesto, Perplexity): a handwritten word, a pixel or dot-matrix
  word, a word in braces ({tying up}), an outlined giant word. Still **one accent per line**; pick one accent mode
  per act (or per film) and name it in the treatment, so it reads as a system and not a font sampler. Build them in
  the film from kit tokens (a `style` on the word) until one is reused, then add it to `KineticLine`.
- **Ghost captions** (`mode="ghost"`): the whole line sits faint (22 % opacity) from the start and each word
  darkens as it is spoken. For long voiced lines where the viewer should read ahead (Claude promo, HeyClicky).
  Pass `words`; without timings it darkens on the stagger.
- **Two levels**: a small setup line and a giant payoff word (≥ 3× the size) in the same frame read as a poster,
  not a caption (`moves.md` two-level phrase).
- Big type is tight (`TRACKING.hero` −0.04em), line-height 1.0–1.1, balanced wrap.
- Mix scale within a sequence: a hero word alone, then a 4-word line, then a number. Same-size lines in a row read like slides.
- Type can *be* the transition: the accent word scales up until it fills the frame and becomes the next scene's background colour.

## 8. Camera (`Camera`, `Place`)

A camera turns a sequence of layouts into a journey through one place.

| Move | Means | How |
|---|---|---|
| push-in (zoom 1 → 1.3–2.5) | "look closer", focus, going into the detail | keys with rising zoom on the same x/y |
| pull-out | reveal context: "and that's just one part" | falling zoom |
| pan / travel (x/y change) | next idea, next place in the same world | keys with new x/y, zoom constant |
| travel + push | arrive at the next thing | x/y change and zoom rise together |
| drift (`drift` 2–6 px) | life during holds | always on during holds |
| rotate (1–4°) | energy, dynamism | sparingly; on the hook or the reveal |

Rules: one camera move per beat at most; moves use `EASE.inOut`; the camera arrives *before*
the action of the beat (the action needs a still frame to read). Lay places 1000–1600 px apart in the world.

## 9. Transitions (`@remotion/transitions` + kit)

A transition must say how the next idea relates to this one. If you can't say it, use the camera or a beat-synced cut.

| Transition | Means | API |
|---|---|---|
| bloom from a point | "this action caused that" | `bloom(x%, y%)` at the tapped element |
| zoom through | "deeper / inside this" | `zoomThrough()` |
| push up | "next" (list, feed) | `pushUp()` |
| blur dissolve | time passes, mood shifts | `blurDissolve()` |
| iris | focus on one thing | `iris({ width, height })` (built-in) |
| wipe / colour wash | chapter change, before → after | `wipe()` (built-in) or `<Wash>` |
| match cut | same shape becomes something else (ring → logo) | two scenes with the shape in the same place, hard cut |
| hard cut on the beat | contrast, punch | no transition; snap the boundary with `snapToBeat` |
| push cut / blur slide / cross zoom | energetic "next" | built-ins `push-cut`, `blur-slide`, `cross-zoom` (see kit-api.md §7) |

Use 2–3 transition types per film, not all of them. Length: `DUR.scene` (18 frames), with `EASE.inOut`.

## 9b. Joins and beat states

The join (how beat N becomes beat N+1) is where films look designed or assembled.

- **Write every beat as three states:** its *first frame*, its *last frame*, and the motion between.
  The last frame of beat N is the first frame of beat N+1 (or the thing the viewer is watching travels
  into it). Nothing restarts from a state it already left: if the camera has pushed in, the next beat
  doesn't push in again from wide; if a card has landed, the next beat doesn't re-enter it.
- **A join carries the subject.** The thing the viewer is watching, large (a sixth of the frame or more),
  travels or becomes the next thing: the tapped button blooms into the result, the accent word becomes
  the chip, the ring becomes the logo. A hard cut is allowed only on a music event with motion on both sides.
  Never a crossfade between unrelated layouts, never an empty frame between scenes.
- **Every action shows before, during and after.** A press is answered by its target; a scroll travels to
  one row and picks it out.
- **The join test** (in the treatment, before the final render): list every join with what it carries
  (or "hard cut on beat N of the music"); the frame is fully covered at every switch; every change of
  ground or colour mode has a story reason. Look at each join on a frame strip
  (`scripts/motion/strip.py`), never only on a contact sheet.

## 10. Sync to words and beats

- **Words:** `wordFrame(words, "calendar", fps, fallback)` returns the frame a word starts (3 frames
  early by default). Hang every key action on a word.
- **Beats:** with `MUSIC.bpm`, `layoutBeats` rounds every scene to whole beats, so scene changes land on
  the music. Use `beatFrame(n, bpm, fps)` for hits inside a beat (a counter landing, a stamp).
- **Downbeats for big moments:** the product reveal and the CTA land on a bar's first beat
  (every 4th beat). Put a soft impact or riser there.
- **Silence is a tool**, in two sizes. A *drop*: cut the music for 2–4 frames right before a hit; the hit lands
  harder. A *reset*: 0.2–0.7 s of full silence before the payoff (the name, the number, the press), with the
  picture still moving (six of 17 pro reels, e.g. 0.47 s before the reveal in the Poster reel, ~0.5 s before
  Publish in Lovable). One reset per film, written in the treatment's Sound column.
- **Cuts lead the word.** A cut or an object's arrival lands 2–6 frames before its word, and on the beat grid when
  the two are close (Taste manifesto). If the word and the beat are more than 4 frames apart, the word wins.

## 11. Depth, texture, light

Flat colour plus centred text with nothing else is what makes "template" look cheap. The fix is depth and
light, not filters:
- A clean ground (`Backdrop`: flat colour, optional slow accent glow). Grain and vignette are off by default:
  on a flat ground they read as a filter over a weak frame. Turn them on only when the style asks
  (photographic or dark films, `grain` 0.03–0.06).
- **Two planes moving at different rates in every beat** (foreground and background), and one light direction for every shadow.
- Layered shadows on surfaces (the kit's `Surface` has three layers: contact, mid, ambient).
- Parallax: background elements move at 0.3–0.6× the speed of the foreground during camera moves.
- Motion blur on fast moves (`@remotion/motion-blur` `CameraMotionBlur` around the fast element only; it multiplies render time).
- **Ground rhythm.** In films over 20 s, switch between light and dark grounds every 2–4 beats (six of 17 pro
  reels; Cobalt keeps 83 s watchable this way). Each switch lands on a join or a hard cut on the music, and the
  dark stretches carry the turn, a proof or the catch. Under 20 s, one or two dark beats are enough. The
  rhythm itself is the story reason the join test asks for.

## 11b. Variety and budgets

- **Composition tags.** Tag each beat in the treatment with its composition (centred word · type beside its
  object · UI close-up · UI in context · split · grid of many · object hero · lockup). No two adjacent beats
  share one; use at least four in a film; one big scale jump per film; one macro close-up when the film shows UI.
- **Camera moves:** no two adjacent beats use the same move; alternate families (scale ↔ travel ↔ still);
  save the stillest, calmest frame for the payoff so the drop in motion says "this is the point".
- **Element motion is a separate axis from the camera:** one camera move per beat, while the elements
  inside can move richly (chips popping, cards landing, a counter racing).
- **A designed move every 3–4 s** (a 15 s film has ~4, 30 s ~8; see `moves.md`); no move or entrance more than twice.
- **Emphasis budget:** one accent word per statement, and accent statements in at most a third of the beats.
  When everything is emphasised, nothing is.
- **Colour and objects per act (style option).** The default is one accent colour and one 3D object per film. A
  style that says so (mixed-media chapters, clay-metaphor in `styles.md`) may give each act its own colour world
  and one hero object per beat, from one object family per act. Inside an act the default rules hold; between
  acts, recurring objects, the type family and the SFX palette keep it one film.
- **One spectacle beat** in films of 15 s or more: 1.5–2.5 s, still readable (the 3D object, the crash zoom, the card deal).
- **Never fully still.** No run of more than 15 frames where nothing moves; holds keep a slow drift,
  creep or idle. A hold that has nothing to read is a defect; so is a beat too fast to follow.

## 12. Common mistakes

| Looks cheap | Fix |
|---|---|
| everything fades in at once | stagger + rise/mask entrances |
| linear easing, robotic | `EASE.out` / springs |
| every scene centred, same size | vary scale and position; hero word, then a card off-centre, then a number |
| text appears before or long after the word | `wordFrame` cues |
| crossfades between unrelated layouts | camera or meaningful transitions |
| dead holds | drift, caret, glow, slow push during holds |
| too many colours | one accent, everything else neutral |
| small UI in a big frame | rebuild the one control at 50–80 % width |
| silent taps | an SFX cue per action |

## 13. Never (unless a style card says otherwise; a candidate style's exception is tried in its sample first)

Screen shake · a white flash · text that fades out while rising · a typing burst faster than a person types ·
letters spaced wide that pull together · a full stop animated on every line · a faint gradient as the ground ·
linear motion · a one-frame pop · a static logo card · a fade to blank at the end · the same entrance three times ·
scaling from or to 0 (pops start at ≥ 0.6; exits stop shrinking at ≥ 0.9 and fade) · an ease-in on an entrance (it hesitates).
