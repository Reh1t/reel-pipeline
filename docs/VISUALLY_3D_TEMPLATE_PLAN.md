# Visually-Style 3D & Studio-Composited Video Template Plan (Template #3)

**Status:** Planned Future Feature (Not Implemented — Deferred Until After Phase 1 Voice Upgrade)  
**Target Workspace:** `reel-pipeline/`  
**Companion Plans:** [PERSISTENT_EXPLAINER_TEMPLATE_PLAN.md](./PERSISTENT_EXPLAINER_TEMPLATE_PLAN.md) (Template #2), [CUSTOM_EDITOR_PLAN.md](./CUSTOM_EDITOR_PLAN.md) (Custom Local Editor)

---

## 1. Executive Summary & Goal

The current `Reel` composition produces clean, fast-paced 2D SaaS/developer motion graphics inside a `1080x1920` (`30fps`) vertical frame. After inspecting the `Claude` vs `Visually` Instagram reference reel (`DfR6CxbOOVg`), the goal of **Template #3 (`Visually`)** is to deliver an **additive, studio-grade, 3D and physical-device showcase template** — without replacing or bloating Template #1 (`Reel`) or Template #2 (`Explainer`).

Rather than burning cloud render credits or subscribing to third-party motion-graphics SaaS tools, Template #3 achieves `Visually`-tier craft at **$0 marginal cost and 100% locally** on the existing workstation (`RTX 3070 Ti`, 8 GB VRAM) by combining:
1. **Calibrated Local Studio Environment Plates** (`public/plates/`) — physical desks, wooden slatted walls, stone phone docks, concrete tablets, lamps, and real shallow depth-of-field generated or curated once at `$0`.
2. **Perspective & 3D Screen Compositing** — dynamic animated UI screens rendered in React/Remotion and corner-pinned or texture-mapped cleanly onto physical devices with glass reflections and subtle 2.5D/3D camera pushes.
3. **True 3D Extruded Slabs & Procedural Geometry (`@remotion/three`)** — Z-stacked tilted UI slabs with rim lighting, rotating radial dot spheres, and translucent glass/acrylic light sweeps driven strictly by Remotion's deterministic `useCurrentFrame()`.
4. **Broadcast Audio Layering** — multi-emotion voiceover (from Phase 1), micro-timed tactile SFX, and an auto-ducking local background music bed.

---

## 2. Reference Benchmark Breakdown (`DfR6CxbOOVg`)

Observed from the downloaded `26.65s` (`720x1280`, `30fps`) Instagram reference (`Claude` vs `Visually`):

| Timestamp | Visual Shot & Craft Mechanism | Why It Feels High-Budget |
| :--- | :--- | :--- |
| `00:00` | Angled smartphone resting on a stone stand with blurred architectural room bokeh behind it; branded screen UI inside. | **Physical depth & lens optics**: real shallow depth-of-field + tabletop grounding instead of a floating rectangle. |
| `00:01–00:06` | Wide studio desk (warm lamp, mug, slatted wood wall) with an ultrawide monitor displaying kinetic copy (`"How work gets done"` -> floating pills `talent / projects / teams` -> brand lockup) + gentle forward camera drift. | **Micro-motion on screen + environmental stillness**: crisp motion inside the monitor balanced against warm studio textures and slow camera push. |
| `00:07–00:09` | Smartphone resting diagonally on dark wood grain; live typing prompt (`"Find talent"` -> `"Brand designer"`) flipping immediately into `"Delivered ✓"`. | **Interactive proof**: looks like an interactive product in someone's real workspace. |
| `00:11` | Extruded dark 3D slabs labeled `"Proposal"` cascading diagonally in Z-space with crisp bevel highlights and soft drop shadows. | **True Z-axis dimensionality**: depth separation, specular edge highlights, and eased card staggering. |
| `00:13–00:20` | Tablet propped on a dark concrete desk transitioning through `"Work together"` -> rotating radial dot sphere -> translucent acrylic/glass ring sweep -> glowing check confirmation. | **Material contrast**: matte stone + luminous OLED screen + translucent acrylic optical refraction. |
| `00:22–00:25` | Moody hero monitor zoom-out closing on `"Get great work done"` and crisp brand reveal. | **Pacing arc**: tight energetic middle builds into a calm, authoritative final lockup. |
| Full `26.65s` | Continuous energetic music groove ducked cleanly underneath sharp UI whooshes, clicks, and soft keystrokes. | **Audio glue**: removes dead air between cuts and sells physical weight of every motion. |

---

## 3. Gap Analysis vs. Current `reel-pipeline` Baseline

| Capability | Current `Reel` Baseline (Verified) | Needed for `Visually` Template #3 |
| :--- | :--- | :--- |
| **Composition & Aspect** | Single `<Composition id="Reel">` (`1080x1920`, `30fps`) in `src/Root.tsx`, 10 2D card scenes in `src/types.ts`. | Additive `<Composition id="Visually">` (`1080x1920`, `30fps`) with dedicated studio/3D scenes; `Reel` stays untouched. |
| **Background Environment** | Procedural SVG grids, glow orbs, and 5 color presets in `src/theme.ts`. | Calibrated local photographic/Blender/rendered desk & device plates (`public/plates/`) + moody studio vignettes. |
| **Device Presentation** | Flat 2D rounded browser/terminal/chat cards (`TerminalScene`, `ChatScene`, `FlowScene`, `RepoScene`). | Perspective-warped / 3D-mapped monitors, angled phones, and concrete tabletop tablets with screen glare overlays. |
| **Dimensionality & Materials** | 2D spring transforms (`translate`, `scale`, slight skew). | Z-extruded 3D slabs with real depth lighting, rotating 3D radial dot spheres, and animated glass/acrylic refraction sweeps. |
| **Camera Motion** | Per-scene transitions (`fade`, `slide`, `wipe`, `none`). | Continuous micro camera push/pull/tilt paired across plates + match-cut transitions synced to beats. |
| **Audio & Music Bed** | Voiceover (`voice.py`) + 6 procedural SFX (`sfx.py`: `whoosh`, `pop`, `click`, `key`, `stamp`, `chime`). | Multi-emotion voiceover (Phase 1) + procedural/curated SFX + local loopable music track (`public/music/`) with automatic speech envelope ducking. |

---

## 4. Proposed Architecture

The template splits cleanly into **two progressive visual tracks** sharing one stable `video.json` contract so MVP launches quickly with rock-solid render times and upgrades cleanly into true WebGL/3D scenes.

```text
                       video.json (template: "visually")
                                      │
          ┌───────────────────────────┴───────────────────────────┐
          ▼                                                       ▼
  Python Audio Pipeline (Reuse + Extend)              Remotion Composition ("Visually")
  ├─ voice.py  -> multi-emotion WAVs + word/beat      ├─ Audio Bed
  │               timestamps + duration resolved      │   ├─ Voiceover (per scene)
  ├─ sfx.py    -> tactile whoosh/click/key/stamp/bell │   ├─ SFX cues (frame-locked)
  └─ music.py  -> local royalty-free loop + speech    │   └─ Background music (auto-ducked)
                  ducking curve / RMS envelope        ├─ Shared Chrome
                                                      │   ├─ BrandingHeader / Optional Compare Frame
                                                      │   └─ Kinetic Captions
                                                      └─ Scene Renderer (2 Tracks)
                                                          ├─ Track A (MVP): Studio Plates + CSS-3D Quad + Parallax + Glass Sweep
                                                          └─ Track B (3D):  @remotion/three <ThreeCanvas> (Extruded Slabs, Dot Orb)
```

### Track A (MVP — Fast Perspective Plates & Parallax, Zero Heavy WebGL Overhead)
- Renders every studio shot using:
  1. **Base Studio Plate (`public/plates/<plateId>.webp`)**: Clean empty-screen monitor/phone/tablet sitting on real desk geometry (slatted wood wall, stone stand, concrete desk).
  2. **Corner-Pinned / Perspective UI Quad**: A normal React component rendered onto a `matrix3d` / CSS `perspective()` + `rotateX/Y/Z` container calibrated precisely to the device's screen coordinates, optionally overlaid with a **screen reflection gradient** and **bezel mask PNG** so fingers, shadows, or stands naturally occlude the screen edge.
  3. **2.5D Camera Ken Burns + Glass Sweep**: Synchronized sub-pixel scale/pan (`1.00 -> 1.07`) plus a moving translucent frosted glass strip (`backdrop-filter: blur()` + diagonal specular highlight) sweeping cleanly across UI states.
- **Why start with Track A:** Zero WebGL shader compilation issues in Chrome Headless Shell on Windows, near-instant preview responsiveness, and renders well under current ~`86s` MP4 speeds.

### Track B (Full `@remotion/three` True 3D Scenes)
- Adds true WebGL 3D scenes using `@remotion/three` (`<ThreeCanvas>`) for shots that planar `matrix3d` cannot fake cleanly:
  - **`extruded-stack`:** Real beveled 3D UI slabs (`RoundedBox` / `ExtrudeGeometry`) fanned across X/Y/Z with soft directional key light, warm/emerald rim light, and smooth orbit camera fly-by.
  - **`radial-orb`:** Rotating 3D Fibonacci dot sphere (`Points` / instanced spheres) with dynamic scale pulsing on audio/beat hits.
  - **`glass-ring`:** Translucent torus/acrylic ring (`meshPhysicalMaterial` with `transmission` / opacity & specular highlight) sweeping cleanly across 3D cards.
- **Mandatory Remotion 3D Invariants (per `.agents/skills/remotion-markup/3d.md`):**
  - Always wrap 3D scenes in `<ThreeCanvas width={width} height={height}>` with explicit lighting (`ambientLight`, `directionalLight`).
  - **Zero `@react-three/fiber` `useFrame()` calls** — every rotation, camera position, and material opacity must derive strictly from `useCurrentFrame()` (and `spring()`/`interpolate()`) so frame-by-frame Chromium rendering never flickers.
  - Any `<Sequence>` placed inside `<ThreeCanvas>` must set `layout="none"`.

### `$0` Local Plate & Music Asset Strategy
All visual plates and audio beds stay **100% local and `$0`**:
- **Plates (`public/plates/`):** Created once via a curated mix of:
  1. Free CC0 studio device mockups / photography with masked blank screens,
  2. Free open-source Blender studio scenes rendered locally once on the `RTX 3070 Ti` at `1080x1920` (yielding exact depth passes and pixel-exact screen corner metadata), or
  3. Local image generation (SDXL / Flux on `RTX 3070 Ti`) cleanly inpainted/masked for blank screens.
- **Plate Manifest (`src/visually/plates.ts`):** Every plate stores exact dimensions, calibrated 4-corner or CSS 3D transform presets, bezel mask path (optional), ambient light tint, and safe contrast polarity (`dark` vs `light`).
- **Music (`public/music/`):** Small local library of 3–5 royalty-free / CC0 loopable instrumentals (`ambient-tech`, `clean-pulse`, `cinematic-rise`, `minimal-groove`) normalized to `-24 LUFS` bed level and ducked dynamically whenever voiceover plays.

---

## 5. Proposed Data Contract (`video.json` Extension)

To keep existing `Reel` scripts 100% valid, Template #3 adds an additive `template: "visually"` mode (or invokes `<Composition id="Visually">` cleanly):

```ts
export type VisuallyPlateId =
  | "phone-stone-bokeh"
  | "monitor-wood-desk"
  | "phone-wood-diagonal"
  | "tablet-concrete-dark"
  | "monitor-hero-noir";

export type VisuallyCameraMove =
  | "push-in"
  | "pull-out"
  | "orbit-left"
  | "orbit-right"
  | "static";

export type VisuallyEmotion = "crisp" | "story" | "suspense" | "hyped";

export interface VisuallyCompareConfig {
  enabled: boolean;
  topLabel?: string;       // e.g. "Claude" or "Standard 2D"
  bottomLabel?: string;    // e.g. "Visually"
  promptPill?: string;     // e.g. "Prompt: Launch demo for Acme"
  footerCta?: string;      // e.g. "CMT 'SYSTEM' for full breakdown"
}

export type VisuallyScene =
  | {
      type: "studio-monitor";
      id: string;
      plate: "monitor-wood-desk" | "monitor-hero-noir";
      camera?: VisuallyCameraMove;
      eyebrow?: string;
      headline: string;
      floatingPills?: string[];
      brandReveal?: string;
      emotion?: VisuallyEmotion;
      voice: string;
      captions?: boolean;
      seconds?: number;
    }
  | {
      type: "studio-phone";
      id: string;
      plate: "phone-stone-bokeh" | "phone-wood-diagonal";
      camera?: VisuallyCameraMove;
      appTitle: string;
      typedQuery?: string;
      resultBadge?: string;
      cards?: Array<{ label: string; value: string; status?: "ok" | "active" }>;
      emotion?: VisuallyEmotion;
      voice: string;
      captions?: boolean;
      seconds?: number;
    }
  | {
      type: "studio-tablet";
      id: string;
      plate: "tablet-concrete-dark";
      camera?: VisuallyCameraMove;
      headline: string;
      widget: "dot-sphere" | "glass-sweep" | "check-card" | "metric-grid";
      widgetLabel?: string;
      emotion?: VisuallyEmotion;
      voice: string;
      captions?: boolean;
      seconds?: number;
    }
  | {
      type: "extruded-stack";
      id: string;
      cards: Array<{ title: string; subtitle?: string; badge?: string; accent?: boolean }>;
      stackStyle?: "diagonal-cascade" | "fanned-arc" | "vertical-step";
      glassSweep?: boolean;
      camera?: VisuallyCameraMove;
      emotion?: VisuallyEmotion;
      voice: string;
      captions?: boolean;
      seconds?: number;
    }
  | {
      type: "radial-orb";
      id: string;
      title: string;
      subtitle?: string;
      rings?: number;
      acrylicSweep?: boolean;
      emotion?: VisuallyEmotion;
      voice: string;
      captions?: boolean;
      seconds?: number;
    }
  | {
      type: "hero-lockup";
      id: string;
      plate?: VisuallyPlateId;
      headline: string;
      brand: string;
      ctaPill?: string;
      camera?: VisuallyCameraMove;
      emotion?: VisuallyEmotion;
      voice: string;
      captions?: boolean;
      seconds?: number;
    };

export interface VisuallyProjectSpec {
  template: "visually";
  theme?: "midnight" | "editorial" | "neon" | "emerald" | "studio-light";
  music?: {
    track: string;        // path inside public/music/
    baseVolume?: number;  // e.g. 0.24
    duckVolume?: number;  // e.g. 0.07 during active voice
  };
  compare?: VisuallyCompareConfig;
  scenes: VisuallyScene[];
}
```

### Worked Example (`video.visually.json`)

```json
{
  "template": "visually",
  "theme": "emerald",
  "music": {
    "track": "music/minimal-groove.mp3",
    "baseVolume": 0.24,
    "duckVolume": 0.08
  },
  "scenes": [
    {
      "id": "v-hook",
      "type": "studio-phone",
      "plate": "phone-stone-bokeh",
      "camera": "push-in",
      "appTitle": "Launch Studio",
      "typedQuery": "Generate product reel",
      "resultBadge": "Ready in 48s",
      "emotion": "hyped",
      "voice": "Most automated videos look like slides. Watch what happens when we step into a real studio frame."
    },
    {
      "id": "v-desk",
      "type": "studio-monitor",
      "plate": "monitor-wood-desk",
      "camera": "push-in",
      "headline": "How real product stories land",
      "floatingPills": ["voice", "depth", "rhythm"],
      "brandReveal": "@reh1t",
      "emotion": "story",
      "voice": "Physical lighting grounds the viewer, while clean screen motion delivers the product value."
    },
    {
      "id": "v-slabs",
      "type": "extruded-stack",
      "stackStyle": "diagonal-cascade",
      "glassSweep": true,
      "camera": "orbit-left",
      "cards": [
        { "title": "Proposal v1", "subtitle": "Voice + Rhythm", "badge": "01" },
        { "title": "Proposal v2", "subtitle": "3D Slab Depth", "badge": "02", "accent": true },
        { "title": "Proposal v3", "subtitle": "Auto-Ducked SFX", "badge": "03" }
      ],
      "emotion": "crisp",
      "voice": "Layered Z-depth slabs and subtle specular sweeps create tactile momentum without cloud rendering fees."
    },
    {
      "id": "v-close",
      "type": "hero-lockup",
      "plate": "monitor-hero-noir",
      "camera": "pull-out",
      "headline": "Ship studio-grade reels locally",
      "brand": "Rehan Tariq",
      "ctaPill": "Zero Dollar Pipeline",
      "emotion": "hyped",
      "voice": "All local, all customizable, and ready whenever your next launch drops."
    }
  ]
}
```

---

## 6. RTX 3070 Ti Performance & Audio Strategy

1. **React `19.3.1` + `@remotion/three` Dependency Gate:**
   - Current workspace runs React `19.3.1` with Remotion `4.0.547`. Before building Track B (`@remotion/three`), verify peer-dependency compatibility of `@react-three/fiber` and `three` with React `19.3.1` in a small branch/spike (`npx remotion add @remotion/three`), keeping Track A working independently if R3F requires pinning or `--legacy-peer-deps`.
2. **Windows Chrome Headless WebGL Validation:**
   - Verify `--gl=angle` / GPU acceleration inside `remotion.config.ts` on Windows `RTX 3070 Ti` so `<ThreeCanvas>` renders via hardware GPU rather than falling back to slow CPU SwiftShader.
   - Measure single-scene 150-frame render latency early (`target < 25s` per 5s scene so a 30s `Visually` reel still finishes comfortably under ~`2.5–3 min` total).
3. **Audio Ducking Envelope:**
   - Extend `voice.py` (or a small companion analyzer) to output per-scene speech timestamps / RMS activity bins into `public/video.resolved.json`.
   - In Remotion `<Audio>`, interpolate music `volume` cleanly (`0.24` during silent/reveal tails -> smoothly ducked to `0.07` over a 5-frame crossfade whenever voice plays), ensuring voice stays crystal clear while music swells cleanly into transitions.

---

## 7. File Layout & Reuse Map

### Reused Directly (Zero or Minimal Parameterization)
- `src/theme.ts` — color tokens (`midnight`, `editorial`, `neon`, `emerald`, `studio-light`), safe margins (`SAFE_SIDE`, `HEADER_TOP`, `CAPTION_CENTER_Y`).
- `src/fonts.ts` — `Inter`, `JetBrainsMono`, `InstrumentSerif`.
- `src/components/BrandingHeader.tsx` & `src/components/Captions.tsx` — creator header pill and kinetic captions.
- `voice.py` & `sfx.py` — multi-emotion local Chatterbox TTS (after Phase 1 upgrade) and local SFX generation.

### Planned New Files (Additive Only)
- `public/plates/` — calibrated studio background plates + optional bezel occlusion masks.
- `public/music/` — local normalized CC0 / royalty-free loopable music beds.
- `src/visually/plates.ts` — plate catalog (`width`, `height`, CSS `matrix3d` / corner coordinates, glare overlay config).
- `src/visually/ScreenQuad.tsx` — perspective screen surface with subtle pixel reflection, specular sweep, and optional glass/acrylic sweep overlay.
- `src/visually/scenes/` — `StudioMonitorScene.tsx`, `StudioPhoneScene.tsx`, `StudioTabletScene.tsx`, `ExtrudedStackScene.tsx`, `RadialOrbScene.tsx`, `HeroLockupScene.tsx`.
- `src/visually/VisuallyComposition.tsx` — sequence/transition/audio-ducking orchestrator + optional `compare` top/bottom card layout.
- `src/Root.tsx` — registers `<Composition id="Visually" component={VisuallyComposition} ... />` alongside `Reel`.

---

## 8. Phased Roadmap (Post-Phase 1 Voice)

- **Phase V1 (MVP Studio Plates & Track A):**
  - Build 4–5 calibrated studio plates (`public/plates/`) + `ScreenQuad.tsx` perspective mapper + glass sweep overlay.
  - Implement `StudioMonitorScene`, `StudioPhoneScene`, `StudioTabletScene`, `HeroLockupScene` + music bed with frame-accurate speech ducking.
  - Benchmark full 25–30s render speed on `RTX 3070 Ti`.
- **Phase V2 (Track B True 3D via `@remotion/three`):**
  - Run React `19.3.1` + `@remotion/three` + Windows ANGLE WebGL spike.
  - Implement `ExtrudedStackScene` (`BoxGeometry` / beveled cards + rim lighting) and `RadialOrbScene` (rotating dot sphere + acrylic ring sweep), strictly driven by `useCurrentFrame()`.
- **Phase V3 (Polish, Compare Wrapper & Editor Integration):**
  - Add optional `compare` top/bottom framing mode (matching `DfR6CxbOOVg`) for side-by-side demos.
  - Expose `Visually` plates, camera moves (`push-in`, `orbit-left`, etc.), and music track selector directly in the Custom Editor (see [CUSTOM_EDITOR_PLAN.md](./CUSTOM_EDITOR_PLAN.md)).

---

## 9. Risks, Mitigations & Non-Goals

| Risk | Mitigation |
| :--- | :--- |
| Perspective screen UI looks pasted-on instead of physical | Include subtle rounded screen corners, `inset` bezel shadow, subtle diagonal glass reflection gradient, and foreground bezel/thumb occlusion masks per plate. |
| Three.js WebGL flickering or React 19 peer mismatch | Enforce zero `useFrame()`, `<Sequence layout="none">`, deterministic `useCurrentFrame()`, and keep Track A CSS-3D completely self-sufficient until V2 spike passes. |
| Music overpowers voiceover or clips master output | Normalize voice (`-16 LUFS`), music (`-24 LUFS` bed, `-32 LUFS` ducked), and validate combined final MP4 loudness/true peak with FFmpeg `ebur128`. |
| Slow renders on 8 GB VRAM | Pre-render static studio lighting into plates once instead of raytracing rooms per frame; reuse `ChatterboxTTS` model caching + Chromium concurrency tuning. |

**Explicit Non-Goals:**
- Not generating raw full-frame diffusion videos per scene (too slow locally, inconsistent typography, and hard to edit text later).
- Not replacing Template #1 (`Reel`) or Template #2 (`Explainer`).
- Not paying for cloud stock APIs, ElevenLabs, Runway, or SaaS rendering credits.

---

## 10. Future Verification Checklist

- [ ] `npx tsc --noEmit` passes with zero errors across `Reel`, `Visually`, and shared modules.
- [ ] Track A `Visually` 25–30s test reel renders end-to-end cleanly at `1080x1920`, `30fps` on local machine (`$0` cost).
- [ ] Device screens align within `<= 1px` of plate bezels across `push-in` / `pull-out` camera motion with visible glass specular highlight.
- [ ] Music ducks smoothly during voice segments and swells cleanly in visual pauses without audio clipping (`max_volume < -1.0 dBTP`).
- [ ] Track B `<ThreeCanvas>` spike renders 300 consecutive frames on Windows without WebGL context loss, flicker, or `useFrame()` usage.
- [ ] Existing `Reel` composition renders identically with zero regressions.
