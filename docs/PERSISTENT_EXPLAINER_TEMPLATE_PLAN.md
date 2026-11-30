# Future Feature Plan: Persistent World Explainer Template (`120s–180s` Long-Form Shorts/Reels)

> **Status:** Planned Future Feature (Specification & Architecture Only — **Not Implemented**)  
> **Project:** `reel-pipeline`  
> **Target Output:** High-retention, `120s–180s` (`135s+`) vertical `1080×1920` explainer Shorts/Reels built around a **single persistent visual world** rather than isolated per-scene resets.

---

## 1. Executive Summary & Goal

Today, `reel-pipeline` renders fast, `30s–60s` vertical reels (`Reel` composition) out of 10 isolated scene templates (`hook`, `beats`, `terminal`, `stat`, `diff`, `repo`, `flow`, `timeline`, `chat`, `cta`). That architecture works well for rapid developer showcases, listicles, and code walkthroughs, because each beat only needs 3–6 seconds of context before cutting to a fresh visual card.

However, long-form educational Shorts (2+ minutes) follow a fundamentally different storytelling grammar: **every beat modifies, zooms into, stresses, and upgrades the exact same physical or logical system**.

This document specifies **Template #2 (`Explainer` / Persistent World)** as an additive future template alongside the existing `Reel` composition (never replacing `Reel`), plus the audio, caching, and render-pipeline upgrades required to make `135s–180s` production fast and deterministic at **$0 marginal API/render cost** on local hardware (`RTX 3070 Ti`, 8 GB VRAM).

---

## 2. Reference Benchmark Breakdown (`BuildTangle` — `_JXu-L-4tCc`)

- **Reference Short:** `https://youtube.com/shorts/_JXu-L-4tCc`
- **Channel / Title:** `BuildTangle` — *"What If You Powered Your House With a River?"*
- **Verified Metrics:** `135s` (`2m 15s`), `1,442,214` views, `34K` likes.

### 2.1 Why It Holds Attention for `135s` (7-Step Chain-Reaction Structure)

Instead of unrelated slides, the entire 2+ minute script follows an unbroken engineering **Idea → Physics Constraint → Fix → Next Failure Mode → Fix** chain inside one setting:

| Timestamp | Narrative Beat | Visual Mutation on the Persistent World |
| :--- | :--- | :--- |
| `0:00` | **Hook / Naive Idea** | Wide view of riverbank, house, and spinning waterwheel/turbine ("free electricity forever?"). |
| `0:08` | **Physics Constraint #1** | Camera highlights **elevation drop (head)** and **flow rate** along the sloped river terrain. |
| `0:28` / `0:32` | **Solution #1 (Delivery)** | Concrete **Intake** block placed in river + pressurized **Penstock** pipe routed downhill to turbine. |
| Mid-video | **Failure Mode #1 & Fix** | River debris/sticks clog the intake → **Debris Screen / Settling Chamber** attached in front of intake. |
| `1:03` | **Core Conversion** | Zoom into powerhouse: jet spins **Turbine** → **Generator** → **Control System** stabilizes power to house. |
| `1:23` | **Failure Mode #2 & Fix** | Seasonal summer drought drops water level → flow slows → switches to **Grid Backup / Battery Storage**. |
| `1:51` | **Failure Mode #3 & Fix** | Heavy storm flood surge risks over-spinning/damage → **Flood Shutdown / Bypass + Outflow** back to river. |

### 2.2 Visual Design Grammar Observed

1. **Spatial Continuity:** The river stays in the same place relative to the house and intake for all 135 seconds; the viewer never has to re-learn the map.
2. **Guided Attention via Camera Framing:** Wide shot establishes context; tight zoom-ins inspect failure modes (clogged intake, turbine blades, control panel) without cutting to unrelated graphics.
3. **Stylized Geometry + Crisp 2D HUD:** Calm, flat-shaded low-poly terrain/structures paired with bold high-contrast overlays — orange 3D directional arrows (`INTAKE` arrow), dark floating pill badges (`"INTAKE"`), and a clean bottom handle watermark (`@buildtangle`).
4. **Cause-and-Effect Visual State:** Working systems animate smooth flow; failure modes stall/turn warning-colored right before the upgrade snaps into place.

---

## 3. Gap Analysis vs. Current `reel-pipeline`

### 3.1 Verified Current Baseline

- **Runtime Stack (`package.json`):** Remotion `4.0.547`, React `19.3.1`, `@remotion/cli`, `@remotion/google-fonts`, `@remotion/layout-utils`, `@remotion/media`, `@remotion/transitions`, `@remotion/shapes`, `@remotion/paths`, `@remotion/noise`.
- **Composition (`src/Composition.tsx`, `src/Root.tsx`):** `Reel` composition at `1080×1920` @ `30fps` with safe zones `HEADER_TOP=240`, `STAGE_TOP=342`, `STAGE_HEIGHT=830`, `CAPTION_TOP=1196`, `CAPTION_MAX_HEIGHT=296`, and 5 theme presets in `src/theme.ts` (`midnight`, `editorial`, `neon`, `emerald`, `studio-light`).
- **Voice Pipeline (`voice.py`):** Loads `ChatterboxTTS.from_pretrained(device="cuda")` once, clones `my_voice.wav`, synthesizes `public/audio/scene-NN.wav`, sets `seconds = round(duration + 0.3, 3)`, writes `public/video.resolved.json`, and calls `ensure_sfx_pack()`.
  - Standard `ChatterboxTTS` caps per-call generation at `max_new_tokens=1000` (`ENC_COND_LEN = 6 * S3_SR`, `DEC_COND_LEN = 10 * S3GEN_SR`) and exposes `exaggeration`, `cfg_weight`, and `temperature`.
  - `ChatterboxTurboTTS` is also present in `.venv` (`ENC_COND_LEN = 15 * S3_SR`, 2-step meanflow `n_cfm_timesteps=2`, `pyloudnorm`).
- **Observed Baseline Timing (`RTX 3070 Ti`, 8 GB VRAM):** A `50.86s` (`1,526`-frame) 9-scene reel rendered `out/video.mp4` (`11.2 MB`) in `191.9s` voice + `86.4s` render = `278.3s` total.

### 3.2 Why Current Tools Fall Short for `135s` Persistent Explainers

| Challenge | Why AI Video Gen Fails Here | Why Current `Reel` Composition Cannot Do This Directly |
| :--- | :--- | :--- |
| **World Persistence** | Local diffusion/video models on 8 GB VRAM drift geometry, relocate houses/rivers, and scramble labels across 15+ clips. | Each scene in `Reel` renders inside an isolated `<Sequence>` slide with transitions; `Scene 3` cannot smoothly pan/zoom on `Scene 2`'s live diagram or mutate an existing object in place. |
| **Cumulative Complexity** | Multi-turn image editing degrades fidelity and breaks camera continuity. | Current `video.json` schema has no shared `world` state graph, entity lifecycle (`show`/`hide`/`fault`/`fixed`), or continuous camera waypoints across beats. |
| **Long-Form Iteration Speed** | Re-generating 15+ video clips per tweak takes tens of minutes. | `voice.py` currently re-synthesizes **all** scenes whenever run (`~192s` for `51s` of speech → extrapolated `~8 min` for `135s` of speech with standard `ChatterboxTTS` if uncached). |
| **Voice Pacing & Emotion** | N/A | Current fixed `+ 0.3s` tail padding creates uniform pauses; single flat `my_voice.wav` cloning lacks excitement hooks vs. analytical delivery vs. urgent failure-mode shifts. |

---

## 4. Proposed Architecture: Template #2 (`Explainer`)

The core insight is **deterministic state + timeline-driven camera**: mount **one persistent world layer** across the entire duration of the composition, and let each narration beat update camera framing, visible nodes, failure/fix states, animated particle flows, and floating pill callouts.

To deliver value quickly while keeping an upgrade path to full BuildTangle-style 3D dioramas, the template supports **two rendering tracks sharing the same beat timeline & world state engine**:

```text
                       video.json (template: "explainer")
                                      │
          ┌───────────────────────────┴───────────────────────────┐
          ▼                                                       ▼
  voice.py (Upgraded)                                    World State Resolver
  • Beat WAV cache (SHA-256)                             (src/explainer/worldState.ts)
  • Trim dead air + LUFS norm                            • Cumulative entity visibility
  • Per-beat emotion params                              • Node states (normal/fault/fixed)
  • Optional music bed + ducking                         • Camera & gauge keyframes
          │                                                       │
          └───────────────────────────┬───────────────────────────┘
                                      ▼
                    ExplainerComposition.tsx (1080×1920 @ 30fps)
                    ├── ReelBackdrop + BrandingHeader (reused)
                    ├── Stage Viewport (persistent world, never resets per beat):
                    │     ├── Track A (MVP): WorldStage2D.tsx (2.5D Isometric / Pan-Zoom SVG)
                    │     └── Track B (Upgrade): WorldStage3D.tsx (@remotion/three <ThreeCanvas>)
                    ├── Projected 2D HUD Callouts & Arrows ("INTAKE" pills, gauges)
                    └── Captions (reused at CAPTION_TOP) + Beat SFX + Audio
```

### 4.1 Track A (Recommended MVP): Persistent 2.5D Isometric / Zoomable Vector World

**Why start with Track A:**
- **Zero external 3D modeling required:** An AI coding agent (or JSON generator) can author an entire 15-beat, `150s` explainer end-to-end using declarative `entities`, `flows`, and `camera` coordinates.
- **Uses existing dependencies:** Builds cleanly on `@remotion/paths`, `@remotion/shapes`, and `@remotion/noise` already in `package.json`.
- **Fast headless rendering:** Predictable Chromium SVG/DOM performance at both draft (`720×1280`) and final (`1080×1920`) resolution without WebGL context limits.

**Proposed Mechanics (`WorldStage2D.tsx`):**
1. **Virtual World Canvas:** A single persistent coordinate space (e.g., `2400×2400` isometric grid or diagram canvas) stays mounted for frames `0..totalFrames`.
2. **Continuous `WorldCamera`:** Interpolates `(x, y, zoom, tiltDeg)` smoothly across beat boundaries using `useCurrentFrame()` and `spring()` / easing functions. Jumping from wide establishing shot (`zoom: 0.45`) to tight intake inspection (`zoom: 1.45, focus: "intake"`) happens over 18–24 frames without a scene cut.
3. **Cumulative Layer Lifecycle:**
   - **Reveal (`show`):** New entities pop in with damped spring scale (`scale 0 → 1`) and connectors draw progressively using `@remotion/paths` (`evolvePath`).
   - **State Mutation (`states`):** Existing entities transition smoothly between `"normal"`, `"highlighted"` (glow ring + dimming neighbors), `"fault"` (amber/red pulse + deterministic `@remotion/noise` shake + stalled particles), `"fixed"` (emerald flash + restored flow), and `"disabled"`.
4. **Deterministic Fluid & Signal Animation:** Particles (`dots`, `dashes`, `droplets`, `bolts`) travel along SVG paths strictly as a function of `frame / fps` (supporting varying speed when river flow rises during flood or drops during drought).
5. **Best Suited Topics for Track A:** Software & AI architectures (RAG pipelines, transformer attention, Git DAG internals, Kubernetes scheduling, database B-trees, network protocols, cloud billing/scaling) as well as clean 2.5D engineering cutaways.

### 4.2 Track B (Full 3D Upgrade): Persistent `@remotion/three` Diorama World

**When to use Track B:** When topics require genuine 3D spatial elevation (hydro head drop, cutaway buildings, aerodynamics, mechanical engines, city infrastructure) matching BuildTangle's stylized low-poly 3D aesthetic.

**Mandatory Remotion 3D Rules (Verified from `.agents/skills/remotion-markup/3d.md`):**
1. Install `@remotion/three` alongside `three` and React Three Fiber.
2. Wrap all 3D geometry inside `<ThreeCanvas width={width} height={height}>` with explicit lighting (`<ambientLight>`, `<directionalLight>`).
3. **Never use `useFrame()`** from `@react-three/fiber`, and never animate shaders, water textures, or models asynchronously — **all animations MUST be pure functions of `useCurrentFrame()`** to avoid flicker across parallel frame renders.
4. Any Remotion `<Sequence>` placed inside `<ThreeCanvas>` **must specify `layout="none"`**.

**Proposed Mechanics (`WorldStage3D.tsx`):**
1. **Modular Low-Poly Primitives + `.glb` Kit:** Combine parametric Three.js geometry (stepped green/stone terrain planes, extruded water spline ribbons, cylinder penstocks along `CatmullRomCurve3`, rotating impeller groups driven by `frame * angularSpeed`) with small optional low-poly `.glb` props (`public/models/*.glb`: stylized house, pine tree, dam block).
2. **3D Camera Waypoints:** Interpolate camera `position: [x, y, z]`, `lookAt: [x, y, z]`, and `fov` between beats for orbital pan-arounds and dive-ins while keeping geography locked.
3. **Screen-Projected 2D HUD Overlays:** Never bake labels onto 3D textures where camera angles warp text. Project 3D anchor coordinates (`vector.project(camera)`) into Remotion HTML/CSS overlay coordinates so pill badges (`"INTAKE"`), bold curved arrows, and `Captions` always render razor-sharp at native resolution.
4. **Stylized Lighting / Shading:** Use `meshStandardMaterial` with `flatShading: true` or `meshToonMaterial` for the crisp miniature-model BuildTangle look while keeping triangle counts very small (`< 50k` triangles) for fast headless rendering on 8 GB VRAM.

---

## 5. Proposed Data Contract (`video.json` Extension)

Existing `video.json` files stay 100% compatible. Adding `"template": "explainer"` opts into the persistent-world composition (either inside `video.json` or a dedicated `video.explainer.json` tested via `--props`).

### 5.1 Proposed TypeScript Shape (`src/explainer/types.ts` — Design Draft)

```ts
export type ExplainerRenderMode = "isometric-2d" | "three-3d";

export type EntityVisualState =
  | "normal"
  | "highlighted"
  | "fault"
  | "fixed"
  | "dimmed"
  | "disabled";

export interface ExplainerWorldSpec {
  width?: number;  // e.g. 2400 for 2D virtual world
  height?: number; // e.g. 2400
  preset?: "landscape-grid" | "hydro-valley" | "system-board" | "blueprint";
  entities: Array<{
    id: string;
    kind: string; // e.g. "house" | "river" | "intake" | "pipe" | "turbine" | "screen" | "server" | "queue"
    label?: string;
    position: [number, number] | [number, number, number];
    scale?: number;
    rotation?: [number, number, number];
    initialVisible?: boolean;
    props?: Record<string, unknown>; // kit-specific style/asset/dimensions
  }>;
  flows?: Array<{
    id: string;
    from: string;
    to: string;
    waypoints?: Array<[number, number] | [number, number, number]>;
    style: "water" | "electricity" | "packets" | "warning";
    color?: string;
    initialVisible?: boolean;
  }>;
  gauges?: Array<{
    id: string;
    label: string;
    unit: string;
    min: number;
    max: number;
    initialValue: number;
  }>;
}

export interface ExplainerBeat {
  id: string;
  say: string;
  pauseAfterSec?: number; // Replaces rigid +0.3s when tuned for dramatic/fast cuts
  voiceProfile?: {
    exaggeration?: number;
    cfgWeight?: number;
    temperature?: number;
  };
  camera: {
    focus?: string; // Entity ID shortcut for auto-framing
    position?: [number, number] | [number, number, number];
    target?: [number, number, number]; // Track B lookAt
    zoom?: number;
    transitionFrames?: number; // Default ~18 frames
  };
  show?: string[];   // Reveal entities/flows with enter animation
  hide?: string[];   // Remove temporary markers/overlays
  states?: Record<string, EntityVisualState>;
  flowRates?: Record<string, number>; // e.g. { "river-main": 0.25 } for drought vs 2.5 for flood
  callouts?: Array<{
    targetId: string;
    text: string;
    tone?: "neutral" | "accent" | "danger" | "success";
    badgePosition?: "top" | "bottom" | "left" | "right";
    showArrow?: boolean;
  }>;
  gaugeTargets?: Record<string, number>;
  sfx?: string;
  // Optional resolved fields written by voice.py:
  audio?: string;
  seconds?: number;
}

export interface ExplainerVideoData {
  template: "explainer";
  renderMode: ExplainerRenderMode;
  theme?: string;
  title?: string;
  handle?: string;
  music?: {
    track?: string;
    volume?: number;       // e.g. 0.14
    duckedVolume?: number; // e.g. 0.04 during speech
  };
  world: ExplainerWorldSpec;
  beats: ExplainerBeat[];
}
```

### 5.2 Worked Example Snippet (Modeled on `_JXu-L-4tCc`)

```json
{
  "template": "explainer",
  "renderMode": "three-3d",
  "theme": "emerald",
  "handle": "@buildtangle",
  "world": {
    "preset": "hydro-valley",
    "entities": [
      { "id": "river", "kind": "river", "position": [0, 0, 0], "initialVisible": true },
      { "id": "house", "kind": "house", "label": "HOUSE", "position": [6, 0, -2], "initialVisible": true },
      { "id": "turbine", "kind": "turbine", "label": "TURBINE", "position": [2.2, 0.2, 1.5], "initialVisible": true },
      { "id": "intake", "kind": "concrete-intake", "label": "INTAKE", "position": [-4.5, 1.6, -1.2], "initialVisible": false },
      { "id": "penstock", "kind": "pipe", "label": "PENSTOCK", "position": [-1.2, 0.9, 0.2], "initialVisible": false },
      { "id": "debris-screen", "kind": "grate", "label": "DEBRIS SCREEN", "position": [-4.8, 1.6, -1.2], "initialVisible": false }
    ],
    "flows": [
      { "id": "penstock-flow", "from": "intake", "to": "turbine", "style": "water", "initialVisible": false }
    ]
  },
  "beats": [
    {
      "id": "01-hook",
      "say": "What if you dropped a turbine in a river behind your house and powered everything for free?",
      "voiceProfile": { "exaggeration": 0.7, "cfgWeight": 0.45 },
      "camera": { "position": [0, 7, 11], "target": [1, 0.5, 0], "zoom": 1.0 },
      "callouts": [{ "targetId": "turbine", "text": "FREE POWER?", "tone": "accent", "showArrow": true }]
    },
    {
      "id": "03-intake",
      "say": "Instead of floating a wheel on top, you divert water at the top of the slope into a concrete intake.",
      "camera": { "focus": "intake", "position": [-3.2, 4.2, 5.0], "target": [-4.5, 1.6, -1.2] },
      "show": ["intake", "penstock"],
      "callouts": [{ "targetId": "intake", "text": "INTAKE", "tone": "accent", "showArrow": true }],
      "sfx": "pop"
    },
    {
      "id": "04-clog-problem",
      "say": "Within one rainy afternoon, leaves and branches choke the intake and stall your power.",
      "voiceProfile": { "exaggeration": 0.65, "cfgWeight": 0.5 },
      "camera": { "focus": "intake", "position": [-4.0, 2.8, 2.6], "target": [-4.5, 1.6, -1.2] },
      "states": { "intake": "fault", "house": "dimmed" },
      "flowRates": { "penstock-flow": 0.05 },
      "callouts": [{ "targetId": "intake", "text": "CLOGGED", "tone": "danger", "showArrow": true }],
      "sfx": "alert"
    },
    {
      "id": "05-screen-fix",
      "say": "Adding an angled trash rack and settling basin pushes debris back into the current automatically.",
      "camera": { "focus": "debris-screen", "position": [-3.6, 3.3, 3.4], "target": [-4.6, 1.6, -1.2] },
      "show": ["debris-screen"],
      "states": { "intake": "fixed", "house": "normal" },
      "flowRates": { "penstock-flow": 1.0 },
      "callouts": [{ "targetId": "debris-screen", "text": "DEBRIS SCREEN", "tone": "success" }]
    }
  ]
}
```

> Note: A typical `135s` video requires **~14–20 beats** averaging `6s–9s` each (`~15–30` spoken words per beat). Keeping beats atomic ensures smooth visual updates every few seconds while each `say` stays short and expressive.

---

## 6. Long-Form Audio, Voice & Render Pipeline Upgrades

### 6.1 Content-Addressed TTS Cache (Essential for 2+ Minute Scripts)

Currently `voice.py` writes `public/audio/scene-NN.wav` from scratch on every run. On an 18-beat / `135s` video, re-synthesizing every beat on every tweak would take ~8 minutes per edit.

**Proposed Upgrade in `voice.py`:**
1. Hash inputs per beat:
   ```text
   cache_key = sha256(
     beat.say
     + tts_engine_id
     + sha256(my_voice.wav)
     + exaggeration + cfg_weight + temperature
     + post_process_version
   )
   ```
2. Cache generated audio in `.cache/tts/<cache_key>.wav` (gitignored).
3. On subsequent runs, copy cached WAVs in `<10 ms` and **only run PyTorch TTS inference for beats whose text or voice parameters changed**.
4. **Impact:** Editing Beats 7 and 8 in an 18-beat `135s` script drops `voice.py` runtime from ~8 minutes to ~20–30 seconds.

### 6.2 Voice Expressiveness, Pacing & Quality Upgrades

Addressing the need for natural emotion, clean noise floor, dynamic tonality, and tight pacing:

1. **Cleaner Reference Recording (`my_voice.wav`):**
   - Standard `ChatterboxTTS` conditions on the first `6s` (`ENC_COND_LEN = 6 * S3_SR`) for speaker embedding and `10s` (`DEC_COND_LEN = 10 * S3GEN_SR`) for decoder style (`ChatterboxTurboTTS` uses `15s`).
   - Any room reverb, background noise, or flat monotone delivery inside that first `6s–15s` window is baked directly into **every synthesized beat**. Re-recording a crisp, echo-free, energetic `12s–15s` dry reference sample (`-16` to `-12 dBFS` peaks, zero background noise) gives the highest immediate return.
2. **Per-Beat Emotional Control:**
   - Wire `beat.voiceProfile` (`exaggeration`, `cfg_weight`, `temperature`) into `tts.generate(...)` so hooks & failure reveals use higher `exaggeration` and technical explanations use steadier delivery.
3. **Chunking Safety (`max_new_tokens=1000`):**
   - `ChatterboxTTS` enforces `max_new_tokens=1000`. Keeping beats to `<= 35` words (~12s max) guarantees zero cut-off audio across a 3-minute timeline, and long explanations split cleanly across two camera moves.
4. **Automated Post-Processing Chain (per beat WAV):**
   - **High-pass filter (`~80 Hz`)** + mild spectral denoise/presence shelf.
   - **Leading/trailing silence trimming** (`-40 dBFS` threshold) before applying `beat.pauseAfterSec` (default `0.12s–0.22s` for snappy Shorts pacing instead of flat `0.30s`; `0.40s` before dramatic twists).
   - **Loudness normalization** (e.g., `-16 LUFS` target via `pyloudnorm`, which is already present in `.venv` for `ChatterboxTurboTTS`) so all 18 beats sit at identical perceived volume.
5. **Optional Fast/Alternate Voice Engine Support:**
   - Benchmark `ChatterboxTurboTTS` (`n_cfm_timesteps=2` fast synthesis already available in `.venv`) and/or a two-stage high-clarity workflow (e.g., ultra-clean base speech synthesis + optional voice conversion / RVC) behind a CLI flag such as `--engine chatterbox | turbo`.

### 6.3 Continuous Audio Continuity (`135s` Retention Glue)

- **Background Music Stem + Auto-Ducking:** Loop a low-volume ambient underscore (`volume: 0.14`) across the full composition, dipping to `duckedVolume: 0.04` during active narration frames and swelling subtly across major beat pauses.
- **Layered Beat SFX:** Reuse `sfx.py` cues tied to `show` reveals (`pop`, `whoosh`), `"fault"` transitions (`warning`/`glitch`), and `"fixed"` locks (`click`/`chime`).

### 6.4 Rendering Performance Strategy (`4,050–5,400` Frames on `RTX 3070 Ti`)

| Dimension | Expected Load (`135s` = `4,050` frames) | Mitigation Plan |
| :--- | :--- | :--- |
| **Draft Review Latency** | Full `1080×1920` encode takes several minutes per iteration. | Standardize a two-step workflow: fast draft renders with `--scale=0.67` (`720×1280`) or `--frames=X-Y` beat slices, then final `1080×1920` render only after script & camera pacing lock. |
| **Track A CPU/Browser Cost** | High DOM node count per frame slows Chromium paint. | Keep SVG geometry vectorized (`<g>`, `<path>`, simple filters); avoid heavy CSS `blur()` filters over large moving viewports. |
| **Track B VRAM & Chromium WebGL** | Multiple headless browser tabs can exhaust 8 GB VRAM. | Cap parallel Remotion render concurrency (`--concurrency=2` or `1` during benchmarking), keep geometry `< 50k` tris without heavy post-processing shaders, and verify optimal Chromium WebGL flags (`npx remotion render --help`) during Phase 4 implementation. |

---

## 7. Proposed File Layout & Reuse Map

To keep `Reel` clean and maintainable, all Explainer-specific code lives under `src/explainer/` and plugs into `src/Root.tsx` as a second composition (`id="Explainer"` or selected cleanly by input props).

### Reused Existing Files (Zero Breaking Changes)
- [src/theme.ts](file:///d:/Coding/Personal%20Projects/video/reel-pipeline/src/theme.ts)
- [src/fonts.ts](file:///d:/Coding/Personal%20Projects/video/reel-pipeline/src/fonts.ts)
- [src/components/BrandingHeader.tsx](file:///d:/Coding/Personal%20Projects/video/reel-pipeline/src/components/BrandingHeader.tsx)
- [src/components/Captions.tsx](file:///d:/Coding/Personal%20Projects/video/reel-pipeline/src/components/Captions.tsx)
- [src/components/ReelBackdrop.tsx](file:///d:/Coding/Personal%20Projects/video/reel-pipeline/src/components/ReelBackdrop.tsx)
- [src/components/RichText.tsx](file:///d:/Coding/Personal%20Projects/video/reel-pipeline/src/components/RichText.tsx)
- [src/utils/fitTextBlock.ts](file:///d:/Coding/Personal%20Projects/video/reel-pipeline/src/utils/fitTextBlock.ts)
- [sfx.py](file:///d:/Coding/Personal%20Projects/video/reel-pipeline/sfx.py) & [branding.json](file:///d:/Coding/Personal%20Projects/video/reel-pipeline/branding.json)

### Proposed New Files (Future Implementation)

| Proposed Path | Purpose |
| :--- | :--- |
| `src/explainer/types.ts` | Schema types (`ExplainerVideoData`, `ExplainerWorldSpec`, `ExplainerBeat`, `EntityVisualState`) |
| `src/explainer/worldState.ts` | Pure deterministic resolver computing active beat index, camera transform, cumulative entity visibility/states, gauge values, and flow rates for any `frame` |
| `src/explainer/ExplainerComposition.tsx` | Top-level `1080×1920` composition mounting `ReelBackdrop`, `BrandingHeader`, persistent stage (`WorldStage2D` or `WorldStage3D`), HUD overlays, `Captions`, music ducking, and beat audio |
| `src/explainer/WorldStage2D.tsx` | Track A persistent pan/zoom/isometric SVG world + particle flow engine + fault/fix transitions |
| `src/explainer/WorldStage3D.tsx` | Track B `@remotion/three` `<ThreeCanvas>` world + `useCurrentFrame()` camera/impeller/water animations + screen-projected badge overlay |
| `src/explainer/HudCallouts.tsx` | Shared floating pill badges (`"INTAKE"`), curved indicator arrows, and live metric gauges |
| `src/explainer/kits/` | Reusable visual entity packs (`architectureKit.tsx`, `physicsProcessKit.tsx`, `dataFlowKit.tsx`) so new videos assemble in JSON without hand-coding artwork |
| `voice.py` (future extension) | Add beat mode (`template == "explainer"`), SHA-256 WAV caching, silence trimming, `-16 LUFS` normalization, and per-beat `exaggeration`/`cfg_weight` |

---

## 8. Phased Implementation Roadmap

### Phase 1 — Long-Form Pipeline Foundation (`voice.py` & Timing)
- Add SHA-256 per-beat caching (`.cache/tts/`) in `voice.py`.
- Support per-beat `voiceProfile` (`exaggeration`, `cfg_weight`, `temperature`) and `pauseAfterSec`.
- Add audio trim (head/tail silence strip) and loudness normalization (`-16 LUFS`) so 15–22 stitched beats sound cohesive and energetic.
- **Milestone check:** Editing 1 beat in a 15-beat script regenerates only 1 WAV in `< 15s` while cache hits resolve in `< 1s`.

### Phase 2 — Track A MVP (`WorldStage2D` + `ExplainerComposition`)
- Implement `src/explainer/types.ts` and `src/explainer/worldState.ts` with pure frame-deterministic unit tests.
- Build `WorldStage2D.tsx` (pan/zoom `WorldCamera`, reveal springs, `@remotion/paths` animated connectors, particle flow, `fault`/`fixed` state visuals, `HudCallouts.tsx`).
- Register `Explainer` in `src/Root.tsx` (`durationInFrames` summed dynamically from resolved beat durations).
- **Milestone check:** Author and render a full `120s+` (12–16 beat) continuous-canvas technical explainer using Track A without modifying existing `Reel` behavior.

### Phase 3 — Reusable Entity Kits & Agent Authoring Spec
- Build domain kits under `src/explainer/kits/` (System Architecture kit: client/API/queue/DB/cache/worker; Physical Process kit: tank/pipe/valve/turbine/meter; Code & AI kit: prompt/embeddings/vector-DB/reranker/LLM).
- Document kit names and `camera.focus` conventions in `AGENTS.md` so any coding agent can generate an entire 2-minute script + continuous diagram from a single prompt.

### Phase 4 — Track B Upgrade (`@remotion/three` Low-Poly 3D Diorama)
- Verify React `19.3.1` compatibility with `@remotion/three` + `@react-three/fiber` before installing packages.
- Implement `WorldStage3D.tsx` strictly following `.agents/skills/remotion-markup/3d.md` (`<ThreeCanvas>`, zero `useFrame()`, `<Sequence layout="none">`, `useCurrentFrame()`-only motion).
- Add low-poly procedural terrain/pipe generators + optional `.glb` loader and 3D-to-2D badge projection.
- Benchmark `135s` (`4,050`-frame) Chromium WebGL render time and VRAM peak on `RTX 3070 Ti` to lock safe `--concurrency` defaults.

### Phase 5 — Retention Polish (Music Ducking & Turbo/Alternate TTS)
- Add background music looping and smooth voice-gated volume ducking inside `ExplainerComposition.tsx`.
- Evaluate `ChatterboxTurboTTS` (`n_cfm_timesteps=2`) vs. standard `ChatterboxTTS` vs. optional voice-upgrade pipeline to offer a `"fast"` vs. `"cinema"` narration preset.

---

## 9. Risks, Mitigations & Explicit Non-Goals

| Risk | Likelihood | Mitigation |
| :--- | :---: | :--- |
| **React `19.3.1` peer dependency conflict with `@react-three/fiber`** | Medium | Validate compatible versions in an isolated install test during Phase 4 before touching `Reel`; keep Track A completely independent of Three.js. |
| **8 GB VRAM exhaustion during parallel 3D WebGL frame renders** | Medium | Cap `--concurrency` (`1–2`), enforce `< 50k` scene triangles, avoid heavy post-processing shaders, and verify Chromium GPU flags before full `4,050`-frame exports. |
| **TTS cutoffs or monotone drift over 15–20 beats** | Medium | Enforce `<= 35` words per beat (safe under `max_new_tokens=1000`), supply an energetic noise-free `my_voice.wav`, normalize every beat to `-16 LUFS`, and allow per-beat `exaggeration`. |
| **World feels cluttered by beat 15** | High | Support `hide` for obsolete alert markers, `dimmed` state for inactive zones, and tight `camera.focus` zooming so only the active subsystem fills the stage. |
| **2-minute script pacing drags** | Medium | Trim dead air on WAVs, keep cuts every `5s–9s` with a concrete visual state change per beat, and preview in `--scale=0.67` draft renders first. |

### Explicit Non-Goals (Out of Scope for This Template)
- **Not a timeline GUI video editor:** Interactive trimming, drag-and-drop overlays, or AI chat editing belong to a separate editor integration track if pursued later.
- **Not AI-generated raster video clips:** Geometry and labels stay 100% programmatic (`SVG/DOM` or `Three.js`) so spatial layout never morphs across `135s+`.
- **Not replacing `Reel`:** The existing 10-scene `Reel` template remains the primary format for fast `30s–60s` dev reels and code walkthroughs.

---

## 10. Future Verification Checklist (When Implementation Starts)

- [ ] `npx tsc --noEmit` and ESLint pass with zero errors across both `Reel` and `Explainer` compositions.
- [ ] Existing `Reel` test render (`video.json`) produces identical framing and behavior with zero regressions.
- [ ] Deterministic unit check confirms `worldState.ts` returns identical camera transforms, entity states, and particle offsets across arbitrary random seeks (`frame = 0`, `frame = 1850`, `frame = 4049`).
- [ ] `voice.py` cache test hits 100% unchanged beats and re-synthesizes only modified beats, producing `-16 LUFS`-matched WAVs without clipping or truncation.
- [ ] Contact-sheet frames inspected across beat entry, fault states, fix reveals, and final `135s` hold confirm clean margins inside `HEADER_TOP=240`, `STAGE_TOP=342..1172`, and `CAPTION_TOP=1196`.
