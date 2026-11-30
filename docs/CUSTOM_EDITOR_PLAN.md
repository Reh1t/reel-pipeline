# Lightweight Local Custom Live Editor & AI Co-Pilot Plan

**Status:** Planned Future Feature (Not Implemented — Deferred Until After Phase 1 Voice Upgrade)  
**Target Workspace:** `reel-pipeline/`  
**Companion Plans:** [PERSISTENT_EXPLAINER_TEMPLATE_PLAN.md](./PERSISTENT_EXPLAINER_TEMPLATE_PLAN.md) (Template #2), [VISUALLY_3D_TEMPLATE_PLAN.md](./VISUALLY_3D_TEMPLATE_PLAN.md) (Template #3)

---

## 1. Executive Summary & Goal

Rendering a full video first (`~192s` TTS + `~86s` Remotion MP4 on the current `9`-scene `50.86s` baseline) only to discover a caption typo, sluggish transition, or wrong zoom level creates an unnecessarily slow iteration loop. Equally, dropping the finished `.mp4` into an external traditional video editor destroys all procedural code power (responsive text fitting, automatic SFX alignment, kinetic captions, dynamic themes, and voice re-takes).

The goal of the **Custom Local Editor** is a **completely local, `$0`-cost, ultra-lightweight, portable web UI** that edits the **live `video.json` scene graph directly in real time** using `@remotion/player` — NOT a flat rendered `.mp4` and NOT a bloated Premiere/DaVinci timeline clone.

### Core Requirements
1. **100% Live Parametric Editing:** Clicking any scene tweaks captions, trim/tail padding, zoom/camera motion, fast pacing (`beats`), visual theme/surface, template (`Reel`, `Explainer`, `Visually`), or voice emotion **and updates the live canvas immediately at zero render cost**.
2. **Focused, Clutter-Free Control Surface:** Only high-leverage controls — trim & padding, zoom/camera, beat pacing, caption text/style, scene order, theme/surface, and single-scene voice preview/regeneration.
3. **AI Chatbot Co-Pilot Sidebar:** Natural-language edits (e.g. *"Speed up scene 2, switch the hook to hyped voice, use neon dark surface, and shorten captions"*) translated into structured, reversible JSON patches applied immediately to the live preview with diff feedback and `Ctrl+Z` undo.
4. **`$0` Cost, Lightweight & Runs Anywhere:** Plain React + Vite + `@remotion/player` + thin local file/CLI bridge (`Node` or `Python`). Zero Electron wrapper, zero database server, zero paid SaaS dependencies, and zero GPU requirement to run the UI preview anywhere.

---

## 2. Why Live `@remotion/player` > Flat MP4 Editors & Bloated NLEs

| Approach | Editability of Code Motion/Text | Pacing / Re-timing | Voice & Script Changes | Portability & Cost |
| :--- | :--- | :--- | :--- | :--- |
| **Flat MP4 + Traditional/GitHub NLE** | **None.** Captions, fonts, themes, and animations are baked into pixels. | Stretching breaks audio pitch/frame cadence. | Requires full re-render and manual re-sync. | Heavy UI, sluggish scrubbing, baked assets. |
| **Raw JSON + CLI Only (Current)** | Full power, zero visual feedback until full render. | Guesswork on frame offsets & `seconds`. | Regenerates all scenes even if 1 line changed. | Fast on CLI, tedious for polish & client tweaks. |
| **Live JSON + `@remotion/player` Custom Editor (Target)** | **Full live parametric control** over every React component, theme, caption, camera, and beat. | Drag/adjust trim & beat weights while watching instant 30fps live preview. | **SHA-256 cached per-scene TTS regen** (`~10–20s` for only the changed scene). | Pure browser tab (`localhost`), zero cloud cost, works cross-platform. |

---

## 3. Gap Analysis vs. Current `reel-pipeline` Baseline

| Layer | Current Baseline (Verified) | Needed for Custom Editor |
| :--- | :--- | :--- |
| **Workspace Files** | Static CLI pipeline: `video.json` -> `voice.py` -> `public/video.resolved.json` -> `make.ps1` -> `npx remotion render Reel`. | Live browser workspace (`localhost`) backed by read/write API endpoints for `video.json`, `branding.json`, `public/video.resolved.json`, and `public/audio/`. |
| **TTS Caching** | `voice.py` loads `ChatterboxTTS` and synthesizes every scene sequentially (`~191.9s` for 9 scenes). | Per-scene **SHA-256 cache** (`hash(voiceText + emotion + refClip + ttsParams)`) so editing 1 scene regenerates only `scene-03.wav`, leaving 8 scenes instant. |
| **Previewing Changes** | Must run `npx remotion studio` (generic props panel) or render full `out/video.mp4`. | Tailored `<Player>` UI with synchronized clickable scene strip, caption/zoom/pacing inspectors, and zero generic Remotion prop noise. |
| **Multi-Template Awareness** | Hardcoded `<Composition id="Reel">` in `src/Root.tsx`. | Dynamic project switcher (`Reel`, future `Explainer`, future `Visually`) updating `<Player>` dimensions (`1080x1920` vs `1920x1080`) and scene inspectors dynamically. |
| **AI Editing Loop** | Manual text edits to `video.json` or full agent turn outside the preview. | Embedded AI chat sidebar proposing safe JSON Patch diffs against live project state with `Apply`, `Preview`, and `Undo`. |

---

## 4. Proposed Architecture ("Thin Local Bridge + Pure Browser UI")

Designed specifically to remain lightweight (`< 50 MB` additional dev dependencies, zero background daemons when closed):

```text
┌───────────────────────────────────────────────────────────────────────────┐
│                Browser UI (Vite + React + @remotion/player)               │
│                                                                           │
│  ┌───────────────────────┬──────────────────────────┬──────────────────┐  │
│  │ Scene Strip & Timing  │   Live @remotion/player  │  AI Co-Pilot     │  │
│  │                       │                          │  Chat Sidebar    │  │
│  │ • Add / Reorder / Del │   1080x1920 / 1920x1080  │  • Prompt box    │  │
│  │ • Trim / Tail Padding │   Instant 30fps scrub    │  • JSON Patch    │  │
│  │ • Fast Pacing / Beats │   Playhead <-> Scene     │    diff preview  │  │
│  │ • Camera / Zoom curve │   Audio bed + SFX live   │  • Undo / Redo   │  │
│  │ • Captions & Emotion  │                          │                  │  │
│  └───────────┬───────────┴─────────────┬────────────┴────────┬─────────┘  │
└──────────────┼─────────────────────────┼─────────────────────┼────────────┘
               │ HTTP / WebSocket (localhost only)             │
               ▼                                               ▼
┌──────────────────────────────────────┐   ┌────────────────────────────────┐
│   Local Editor Bridge (Node/Express  │   │  $0 Pluggable Local AI Backend │
│   or Vite Server Plugin)             │   │  (Strictly Optional & Modular) │
│                                      │   │                                │
│ • GET/PUT /api/project (video.json)  │   │ • Mode A: Local Ollama /       │
│ • GET/PUT /api/branding              │   │   llama.cpp endpoint (HTTP)    │
│ • POST /api/voice/regen-scene        │   │ • Mode B: Deterministic local  │
│   └─ invokes .venv python voice.py   │   │   command parser (zero LLM)    │
│      with --scene N --only-dirty     │   │ • Mode C: Export prompt / copy │
│ • POST /api/render (SSE progress)    │   │   patch from any AI tool       │
│   └─ runs npx remotion render        │   └────────────────────────────────┘
└──────────────────────────────────────┘
```

### Portability ("Can Run Anywhere")
- **Browser Preview Runs on Any Machine (Zero GPU Required):** `@remotion/player` renders standard React + Canvas/SVG inside any desktop browser (`Windows`, `macOS`, `Linux`). Even on a lightweight laptop without a CUDA GPU, users can open a project, scrub the timeline, tune trims/zoom/pacing/captions, and export edited `video.json`.
- **Voice Fallback Hierarchy:**
  1. **CUDA GPU (`RTX 3070 Ti`):** Full local `ChatterboxTTS` single-scene neural voice synthesis.
  2. **CPU / No-GPU Portable Fallback:** Keeps existing cached `.wav` durations live in the browser while editing visuals, OR uses lightweight CPU TTS / browser timing estimates (`~15 chars/sec`) so layout & pacing never block offline/portable usage.
- **Single-Command Launch (`npm run editor` / `editor.ps1`):** Starts both the Vite React editor UI and the lightweight local JSON/render bridge in one terminal and opens `http://127.0.0.1:4173`. Closing the terminal exits cleanly with zero orphan services.

---

## 5. Focused Control Set (Zero Bloat)

To avoid turning into a complex Premiere clone, the UI stays strictly anchored to **six focused control groups**:

### 1. Live Timeline Strip & Playhead Sync
- Horizontal pill track showing each scene's ID, type icon, duration in seconds (`e.g. 4.6s`), and audio sync indicator (`green = WAV cached`, `amber = voice text modified / stale`).
- Click a scene -> seeks `@remotion/player` directly to that scene's start frame.
- Drag or click `↑ / ↓` to reorder scenes, duplicate a scene, or toggle solo/loop play on a single scene during fine polish.

### 2. Trim & Tail Padding (`trimStartMs`, `trimEndMs`, `pauseAfterSec`)
- Replace blind editing of `seconds` with visual sliders:
  - **Voice Start Trim / Tail Padding (`0.0s` to `1.5s`):** Lets you tighten dead air between cuts for snappy reels or add dramatic breathing room after a suspense line without re-recording audio.
  - Live duration automatically syncs back into `public/video.resolved.json` so `@remotion/player` `durationInFrames` updates instantaneously.

### 3. Camera Zoom & Framing (`camera` Controls)
- Per-scene camera preset selector:
  - `none` | `push-in` | `pull-out` | `punch-zoom` | `gentle-drift`
- Compact sliders for **Zoom Amount** (`1.00x – 1.20x`) and **Easing** (`smooth`, `snappy`, `linear`), giving instant kinetic depth to existing `Reel` cards as well as future `Visually` plates.

### 4. Fast Pacing & Micro-Beats (`beats` / Transitions / Speed)
- Quick presets (`Calm`, `Balanced`, `Fast Hook`, `Rapid Montage`) plus inline `beats` splitter so a long sentence breaks cleanly into rapid 2–4 word visual hits synchronized to audio frames.
- Per-scene transition picker (`fade`, `slide-left`, `slide-up`, `wipe`, `hard-cut`) and transition duration frames (`0–18`).

### 5. Captions & Visual Styling
- Inline **Caption Text** toggle (`on` / `off`), **Highlight Word Override**, **Caption Style** (`kinetic-pop`, `clean-bar`, `minimal`), and **Text Scale**.
- Global quick toggles for **Theme Preset** (`midnight`, `editorial`, `neon`, `emerald`, `studio-light`), **Surface Mode** (`dark`, `light`, `paper`, `accent`), and **Creator Branding Header** (`branding.json`).

### 6. Single-Scene Voice & Emotion Inspector
- Per-scene **Voice Script** textarea + **Emotion Preset** dropdown (`crisp`, `story`, `suspense`, `hyped`, `urgent` from Phase 1) + **Speed/Exaggeration** slider.
- **"Regenerate This Scene Only"** button triggers local SHA-256 cached synthesis for *only* that dirty scene (`1` scene instead of all `9–12`), swapping its `scene-NN.wav` cleanly in the live player as soon as finished.

---

## 6. AI Chatbot Co-Pilot Sidebar (`$0` & Safe Patching)

The AI sidebar acts directly on the **structured scene state (`video.json`)**, never mutating code arbitrarily or guessing pixel edits.

### How It Works
1. **Context Sent to AI (Minimal & Token-Light):** Current compact `video.json` + currently selected `sceneId` + current template's allowed enum values (themes, emotions, transitions, camera moves).
2. **Structured Output Contract:** The AI returns a short explanation + a strict list of validated **Project Patch Operations** (`update_scene`, `reorder_scenes`, `split_beats`, `set_theme`, `set_camera`, `mark_voice_dirty`).
3. **Preview Before Commit (or 1-Click Auto-Apply with Undo):**
   - Each proposed edit renders as a clean human-readable pill (`"Scene 02: camera -> push-in, emotion -> hyped, tailPad -> 0.1s"`).
   - User clicks **Apply** -> live `@remotion/player` updates at `0ms` latency; if audio changed, highlights `Regenerate 1 Voice Scene`; `Ctrl+Z` reverts instantly via an in-memory JSON undo stack (`50` snapshots).
4. **`$0` Local AI Providers (No Vendor Lock-In):**
   - **Local Ollama / llama.cpp:** Runs tiny JSON-capable local models (e.g., `Qwen2.5-7B-Instruct` or `Llama-3.1-8B` locally when not actively rendering) over `http://127.0.0.1:11434` at `$0`.
   - **Zero-LLM Instant Intent Shortcuts:** Built-in deterministic quick-actions (`"Tighten pacing -20%"`, `"Make hook hyped + zoom"`, `"Switch dark -> light"`, `"Trim silences"`) work instantaneously even with zero model loaded.
   - **BYO Endpoint / Copy-Prompt Mode:** Optional OpenAI-compatible URL setting so users can plug in any free local server or external provider they already own without rewriting the editor.

---

## 7. Data Contract & Undo/Patch Schema

The editor reads `video.json` + `public/video.resolved.json` cleanly and writes strictly validated updates back without breaking CLI scripts (`make.ps1`):

```ts
export interface EditorSceneEnhancements {
  trimStartSec?: number;       // optional audio start trim
  pauseAfterSec?: number;      // replaces hardcoded +0.3s pad when set
  camera?: {
    preset: "none" | "push-in" | "pull-out" | "punch-zoom" | "drift";
    intensity?: number;        // 1.00 .. 1.25
  };
  captionMode?: "kinetic" | "subtitle" | "off";
  emotion?: "crisp" | "story" | "suspense" | "hyped" | "urgent";
}

export type EditorPatchOp =
  | { op: "set_global"; path: "theme" | "surface" | "template" | "music"; value: unknown }
  | { op: "update_scene"; sceneId: string; patch: Record<string, unknown> }
  | { op: "reorder_scene"; sceneId: string; toIndex: number }
  | { op: "split_scene_beats"; sceneId: string; lines: string[]; weights?: number[] }
  | { op: "add_scene"; afterSceneId?: string; scene: Record<string, unknown> }
  | { op: "delete_scene"; sceneId: string };
```

### Single-Scene Voice Cache Key
Each scene stores a deterministic hash inside `public/audio/.cache.json`:
```text
sha256(voiceText + "|" + emotion + "|" + refAudioFilename + "|" + ttsParams + "|" + sfxMode)
```
When clicking **Export / Render MP4**, `voice.py` skips every scene whose hash matches the existing `public/audio/scene-NN.wav`, turning minor tweaks into near-instant re-renders.

---

## 8. File Layout & Reuse Map

### Reused Directly
- `src/Composition.tsx`, `src/Root.tsx`, `src/theme.ts`, `src/fonts.ts` — the `@remotion/player` mounts the **exact same Remotion compositions** (`Reel`, future `Explainer`, future `Visually`) used by CLI `npx remotion render`, guaranteeing **100% pixel parity between preview and final MP4**.
- `branding.json`, `video.json`, `public/video.resolved.json` — single source of truth; CLI and UI share identical project files.
- `voice.py` & `sfx.py` — reused and upgraded with `--scene` + SHA-256 cache lookup flags.

### Planned New Files (Isolated in `editor/`)
```text
reel-pipeline/
├── editor/                       # Completely isolated lightweight Vite + React UI
│   ├── src/
│   │   ├── App.tsx               # 3-pane workspace: Timeline Strip | @remotion/player | Inspector/AI Chat
│   │   ├── components/
│   │   │   ├── PlayerStage.tsx   # Dynamic aspect wrapper around @remotion/player <Player>
│   │   │   ├── SceneStrip.tsx    # Reorder, trim badge, dirty-voice badge, playhead jump
│   │   │   ├── Inspector.tsx     # Trim/Pad, Camera Zoom, Pacing/Beats, Captions, Emotion
│   │   │   └── AiCopilot.tsx     # Prompt chat, structured JSON Patch preview, Undo stack
│   │   ├── lib/
│   │   │   ├── patchEngine.ts    # Immutable undo/redo + Zod validation before writing disk
│   │   │   └── quickActions.ts   # Zero-LLM deterministic pacing/style macros
│   ├── server/
│   │   └── bridge.ts             # Tiny local Express/HTTP bridge (JSON read/write, single-scene TTS, SSE render)
│   ├── package.json              # Lightweight UI deps only (or workspace script inside root package.json)
│   └── vite.config.ts
└── editor.ps1 / editor.sh        # One-command portable launcher
```

---

## 9. Phased Implementation Roadmap

1. **Phase E1 — Cached Single-Scene Voice & Clean Timing Controls (Bridge Ready):**
   - Add SHA-256 audio cache + `--scene N` partial synthesis flag to `voice.py`.
   - Support optional per-scene `pauseAfterSec`, `trimStartSec`, and `camera` zoom metadata cleanly in `Reel` (preserving existing `video.json` defaults).
2. **Phase E2 — Live `@remotion/player` 3-Pane Editor MVP (Zero AI Needed Yet):**
   - Build isolated Vite + React UI mounting live `<Player>` synced directly to `video.json`.
   - Add Timeline Strip, Trim/Tail Padding sliders, Camera Zoom picker, Beats/Pacing quick editor, Captions editor, Theme switcher, Undo/Redo, single-scene **Regenerate Voice**, and live **Export MP4** progress bar.
3. **Phase E3 — AI Co-Pilot Sidebar + Multi-Template Switcher:**
   - Add `AiCopilot.tsx` speaking structured `EditorPatchOp[]` against local Ollama / zero-LLM deterministic shortcuts / optional custom endpoint.
   - Add template switcher card for `Reel`, future `Explainer` (`1920x1080`), and future `Visually` (`1080x1920`).

---

## 10. Risks, Mitigations & Non-Goals

| Risk | Mitigation |
| :--- | :--- |
| Preview differs from final rendered MP4 | `<Player>` imports and renders the **exact same `<Composition>` component tree** (`src/Composition.tsx` / `src/visually/...`) as CLI `npx remotion render`, plus `calculateMetadata` duration parity. |
| AI hallucinates invalid JSON fields and crashes preview | Validate every `EditorPatchOp` via schema (`zod` / strict TypeScript validator) before state mutation, keeping full `50`-step JSON undo snapshots in memory. |
| VRAM contention between Ollama AI chat and ChatterboxTTS / Chromium render on `8 GB` GPU | Load `ChatterboxTTS` on-demand per regen job and release/unload cleanly (`torch.cuda.empty_cache()`), OR run small quantized 3B–7B chat models on CPU/unloaded during renders. |
| Stale audio when user edits spoken script in browser | Compute live dirty-hash badge (`amber`) on modified scenes; preview shows clear `"Voice out of sync — click Regenerate Scene"` badge instead of silently exporting mismatched captions/audio. |

**Explicit Non-Goals:**
- Not building a general-purpose multitrack keyframe/mask/rotoscope NLE (keep it laser-focused on trim/pad, zoom, pacing, captions, style, and voice).
- Not bundling heavy Electron / C++ desktop runtimes.
- Not uploading user voice profiles, branding, scripts, or projects to any paid cloud SaaS.

---

## 11. Future Verification Checklist

- [ ] `npm run editor` launches local UI cleanly in browser with zero errors on Windows (`editor.ps1`) and POSIX (`editor.sh`), consuming `$0`.
- [ ] Scrubbing `<Player>` updates scene selection bidirectionally, and changing `theme`, `camera`, `captions`, or `pauseAfterSec` reflects **live within 1 frame** without touching `npx remotion render`.
- [ ] Editing spoken `voice` text in Scene 3 triggers partial TTS regeneration for **only Scene 3** (`< 25s`), keeping Scenes 1–2 & 4+ cached untouched.
- [ ] AI Co-Pilot patch preview validates against schema, applies atomically, and `Ctrl+Z` restores exact previous `video.json` state cleanly.
- [ ] Clicking **Export MP4** invokes `npx remotion render` from the exact same `public/video.resolved.json` state and matches the `@remotion/player` preview pixel-for-pixel.
