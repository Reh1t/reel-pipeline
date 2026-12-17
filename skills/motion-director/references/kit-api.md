# Kit API (`src/kit/motion/`)

Contents: 1 import · 2 tokens and time · 3 theme and format · 4 type · 5 UI · 6 world ·
7 transitions · 8 sound · 8b 3D objects · 9 film architectures · 10 new components · 11 checking the kit

## 1. Import

```tsx
import { KineticLine, Surface, Button, Cursor, Camera, Place, Backdrop, EASE, prog, wordFrame, useFormat, useTheme } from "../../../kit/motion"; // from src/motion/films/<slug>/
```

`MotionKitSampler` (registered in `src/Root.tsx`) shows every component working:
`npx remotion still MotionKitSampler out/kit.png --frame=110`. See `src/motion/KitSampler.tsx` for real usage.

## 2. Tokens and time (`tokens.ts`, `time.ts`)

| Export | What |
|---|---|
| `EASE.out / inOut / in / snap / soft` | easing curves (see motion-system.md) |
| `SPRING.settle / pop / gentle / heavy` | spring configs for `spring({ frame, fps, config })` |
| `DUR`, `STAGGER`, `at30(fps, frames)` | durations and staggers in 30 fps frames, scaled to the fps |
| `TYPE`, `SAFE`, `TRACKING` | type scale / safe areas / tracking per format |
| `prog(frame, start, dur, ease?)` | eased, clamped 0 → 1 |
| `mix(p, from, to)` | lerp |
| `clamp` | `{ extrapolateLeft: "clamp", extrapolateRight: "clamp" }` for `interpolate` |
| `wordFrame(words, "word", fps, fallback, lead=3, n=0)` | frame the n-th occurrence of a word starts, minus `lead` |
| `wordFrames(words, count, fps, start, stagger)` | start frame per word (for word-by-word effects) |
| `beatFrame(n, bpm, fps, offset?)`, `snapToBeat(frame, bpm, fps)` | the music grid |
| `layoutBeats(beats, vo, fps, { bpm?, overlap?, leadSec?, tailSec? })` | the timeline from real voice durations → `{ beats: LaidBeat[], voice, durationInFrames }` |
| `beatWords(beat, fps)` | a beat's word timings relative to the beat's Sequence |

`LaidBeat = { id, from, durationInFrames, voice?: { frame, src, durationSec, words } }`.

## 3. Theme and format (`theme.tsx`)

- `<ThemeProvider theme={partialTheme}>` wraps the film. `useTheme()` → `{ paper, surface, ink, muted, line, accent, accentInk, radius, display, text, serif, mono }`.
- `themeFromBrandKit(brandJson, extra?)` builds the theme from `public/brands/<key>/brand.json`
  (`import kit from "../../../../public/brands/<key>/brand.json"`). Set `radius` to the product's
  real card radius and `display`/`text` to its fonts if they are bundled (`src/fonts.ts`:
  Inter, Plus Jakarta Sans, Nunito, Varela Round, JetBrains Mono, Instrument Serif).
- `mixHex(a, b, t)`, `alpha(hex, a)` colour helpers.
- `useFormat()` → `{ format, vertical, width, height, s(px), safe, box, type, tracking }`.
  `s()` scales reference px (1080-wide portrait/square, 1920-wide landscape) to the render; `type.hero/display/title/body/caption/micro` are already scaled; `box` is the safe rectangle.

## 4. Type

**`<KineticLine>`**: `text` (accent words in `*asterisks*`), `words?` (timings: words land when spoken),
`start?`, `mode?: "rise" | "blur" | "mask" | "pop" | "ghost"` (ghost: the line sits faint and each word darkens as it is spoken), `accent?: "serif-color" | "serif" | "color" | "highlight" | "weight"`,
`size?: "hero" | "display" | "title" | "body" | px`, `align?`, `maxWidth?`, `color?`, `weight?`, `exitAt?`, `lineHeight?`, `style?`.

```tsx
<KineticLine text="Tracking shouldn't mean *being tracked.*" words={beatWords(beat, fps)} mode="mask" />
```

**`<CaptionTrack words perPage=5 position="bottom" size=46>`**: word-highlight captions in the safe area.

**`<Counter to from? start? dur? decimals? prefix? suffix? size? color?>`**: tabular-digit count-up.

## 5. UI (`UI.tsx`, `Cursor.tsx`)

| Component | Key props | Notes |
|---|---|---|
| `Surface` | `at, from: "below"/"above"/"scale"/"none", width, height, radius, padding, lift, color` | card/sheet with a spring entrance and a 3-layer shadow |
| `Button` | `label, pressAt, doneAt, doneLabel, variant: "accent"/"ink"/"ghost", size` | presses on a Cursor tap; label rolls to `doneLabel` |
| `Toggle` | `onAt, initial, size, color` | thumb springs across with a squash; track fills |
| `Chip` | `label, icon, at, selectAt, size` | pops in, then into its selected state |
| `TypeField` | `text, at, cps=12, placeholder, size, width, caret` | types character by character |
| `Ring` | `value 0–1, at, dur, size, thickness, color, children` | progress ring; put a `Counter` inside |
| `Phone` | `width, screen, body, children` | a drawn phone (not a photo) the camera can enter |
| `Cursor` | `path: [{ frame, x, y, tap? }], kind: "touch"/"pointer", size` | travels with `EASE.inOut`, ripples on taps |
| `pressAmount(frame, tapFrame, fps)` | | 0 → 1 → 0 press curve for your own components |

Pairing a tap: the Cursor waypoint with `tap: true` at frame `t`, the Button's `pressAt={t}`, an SFX cue `click.wav` at `t`.
Cursor coordinates are composition px; get them from the layout (`useVideoConfig().width * 0.5`, etc.)
and check them on a still.

## 6. World (`World.tsx`)

- `<Camera keys={[{ frame, x, y, zoom?, rotate? }]} drift?>`: the world camera. `x, y` is the world
  point at the frame's centre. Zoom interpolates in log space.
- `<Place x y>`: centres its children at a world point.
- `cameraAt(keys, frame)`: camera state (for parallax: move a background `Place` by `cam.x * 0.4`).
- `<Backdrop color? glow=0.25 grain=0 vignette=0 dark?>`: a clean ground with a slow accent glow. Grain and vignette are opt-in (a style decides).
- `<Wash at dur color? angle?>`: a colour wash sweeping across (chapter change).

## 7. Transitions (`transitions.tsx`)

Kit: `zoomThrough(amount?)`, `blurDissolve()`, `pushUp()`, `bloom(x%, y%)`.

Built in (`import { crossZoom } from "@remotion/transitions/cross-zoom"`, etc.; all MIT):
`fade slide wipe iris clock-wipe flip cube book-flip swap push-cut blur-slide linear-blur zoom-blur
cross-zoom zoom-in-out dreamy-zoom dissolve ripple crosswarp film-burn none`. Check a presentation's
options in `node_modules/@remotion/transitions/dist/<name>.d.ts` before using it. Most of these are
showy: `push-cut`, `blur-slide`, `zoom-blur`, `cross-zoom` and `iris` suit product films; `film-burn`,
`ripple`, `crosswarp`, `cube` and `book-flip` rarely do (they draw attention to the edit, not the product).

```tsx
<TransitionSeries.Transition presentation={bloom(50, 62)} timing={linearTiming({ durationInFrames: 18, easing: EASE.inOut })} />
```

## 8. Sound (`Sound.tsx`)

- `<VoiceTrack lines={TIMELINE.voice} />`: the voice lines at their frames.
- `<MusicBed src bpm? voice level=0.55 duck=0.22 fadeIn fadeOut startFrom>`: loops, ducks under the voice, fades.
- `<SfxTrack cues={[{ frame, src, volume? }]} gain=0.6 />`: one cue per action.

## 8b. 3D objects (`Object3D.tsx`)

`<Object3D src width height keys? idle? float? enterAt? tint? size=2 fov=30 distance=6 elevation=12 exposure=1 shadow=0.18>`:
a `.glb` (modelled with Sculta: `node scripts/motion/model.mjs in.sculta out.glb`) in soft studio light with a contact
shadow. `keys: [{ frame, rx?, ry?, rz?, x?, y?, z?, scale? }]` (degrees / world units), `tint: { materialName: "#hex" }`,
`parts: { partName: Pose[] }` (offsets from each named part's rest pose: a shackle closing, a lid opening).
`poseAt(keys, frame)` gives the pose for your own 3D code. Films with 3D render with `--gl=angle`.
Full workflow and rules: `3d.md`. Example model: `public/library/models/padlock.glb` (source `assets/models/padlock.sculta`).

## 8c. Freeze a recorded clip (`FreezeClip.tsx`, `overlayMath.ts`)

`<FreezeClip src inFrame freezeAt hold outFrame anchorY=0.5 push=0.06 volume=1>`: plays a recording (a
`public/` path or URL) from `inFrame`, holds a still of `freezeAt` for `hold` frames with a slow push-in, then
resumes to `outFrame` with the clip's own audio. Its length is `freezeSegments(...).total`; read that to lay
rounds end to end. `countdownAt(frame, start, from, per)` and `dotStatesAt(results, frame, count)` give the
countdown value and score dots for your own overlays. Source frames are the clip's own (30 fps recordings) and are used as composition frames, so the film must be 30 fps (it throws otherwise).

## 8d. Game overlays (`GameOverlays.tsx`)

For quiz and "guess the result" reels over a `FreezeClip`. All take `at` (entrance frame); sizes are 1080-wide px.
- `<Countdown at from=3 per=24 size=180 color?>`: ring that drains each step, number ticks down to 00.
- `<Choices options={[{ label, color }]} at answer? revealAt? size=52>`: buttons pop in; at `revealAt` the `answer` index gets a ring, the rest fade.
- `<LabelBox text at revealAt? revealText? revealColor? color? size=64>`: question box that flips to the answer.
- `<TintFlash at color dur=14 strength=0.45>`: full-frame flash on a reveal.
- `<DotTracker count results={[{ at, state: "hit"|"miss" }]} label? hitColor missColor size=34>`: the score so far.
- `<UiCallout x y w h at color shape="box"|"circle" thickness=8 dur=12>`: outline that traces on around a region (composition px).

## 9. Film architectures

Start from `src/motion/films/_template/` (plan.ts, Film.tsx, beats/). Pick one architecture:

**A. Beats in Sequences (the default).** One `<Sequence>` per laid-out beat. Continuity comes
from the beats themselves (a shape that ends where the next one begins). Simplest to time.

**B. Continuous world.** One `<Camera>` over the whole film; every beat is a `<Place>` in the world;
the camera keys come from the beat starts:

```tsx
// Where each beat lives in the world (px). Places 1000–1600 px apart.
const P: Record<string, [number, number]> = { hook: [0, 0], action: [0, 1500], proof: [1400, 1500], close: [1400, 0] };
const MOVE = 24; // frames the camera travels, centred on the beat boundary
const keys: CamKey[] = TIMELINE.beats.flatMap((b, i) => {
  const [x, y] = P[b.id];
  if (i === 0) return [{ frame: 0, x, y, zoom: 1 }];
  const [px, py] = P[TIMELINE.beats[i - 1].id];
  return [
    { frame: b.from - MOVE / 2, x: px, y: py, zoom: 1 }, // hold on the previous place until here
    { frame: b.from + MOVE / 2, x, y, zoom: 1 }, // arrived: the beat's action starts after this
  ];
});
```

Each Place's content still animates on its beat: wrap it in `<Sequence from={b.from} durationInFrames={b.durationInFrames} layout="none">`.
The camera moves only across the beat boundaries and holds while a beat plays (add `drift` for life). Start each beat's action after `MOVE / 2` frames so it lands on a still frame.

**C. Scenes with transitions.** `<TransitionSeries>` with one `.Sequence` per beat and a
`.Transition` between; lay out with `layoutBeats(BEATS, vo, FPS, { bpm, overlap: 18 })` so the
voice lands correctly inside the overlapping scenes.

Mixed is fine: a world for the product beats, a transition into the close.

## 10. New components

When the film needs a product-specific piece (a calendar grid, a chart, a message thread):
- Build it in `src/motion/films/<slug>/components/`, read colours from `useTheme()`, sizes via `useFormat().s()`, and animate it only from `useCurrentFrame()`.
- Give it the same kind of props as the kit: `at` (entrance frame), an action frame (`selectAt`, `fillAt`), and `pressAt` for taps.
- Draw lines and icons as SVG; animate strokes with `evolvePath(progress, d)` from `@remotion/paths`.
- Shapes: `@remotion/shapes` (`Rect`, `Circle`, `Star`, `Pie`, …). Organic motion: `noise2D` from `@remotion/noise`.
- Fit a heading to a width: `fitText({ text, withinWidth, fontFamily, fontWeight })` from `@remotion/layout-utils` (fonts must be loaded).
- 3D: use `Object3D` (see 8b and `3d.md`); for anything it can't do (several objects in one lit scene,
  physics-like motion), write the scene with `@remotion/three` `<ThreeCanvas>` directly, animating only from
  `useCurrentFrame()`, and call `advance()` after async loads.
- When it is generic, move it into `src/kit/motion/`, export it from `index.ts`, add it to the sampler, and list it here.

## 11. Checking the kit

`npm run lint` (eslint + tsc) must be clean. The Remotion ESLint rules catch CSS transitions and
non-frame-driven animation, which would flicker in renders.
