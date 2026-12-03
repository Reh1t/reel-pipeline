# Emotion Voice Pack & Personal Voice Acting — Phase 1 Backlog

**Status:** Moved to Backlog (Deferred by Choice — Core Engine Active)  
**Target Workspace:** `reel-pipeline/`  
**Reason Deferred:** Manual 4-emotion voice-acting takes create high friction and slow down video shipping. Meanwhile, `reel-pipeline` already delivers complete end-to-end audio synthesis, mastering, `wav2vec2` forced word alignment, SFX, auto-ducked BGM, and visual upgrades using either a single clean baseline prompt (`my_voice.wav`), external audio files (`clip`), or Chatterbox's built-in voice.

---

## 1. What Is Already Implemented & Active Today

All technical plumbing designed for multi-emotion local audio in Phase 1 is **already built and live in `voice.py` and `sfx.py`**—zero code needs to be rolled back:

| Component | Status | File / Implementation | Notes |
| :--- | :--- | :--- | :--- |
| **Emotion Router & Profiles** | Active | [voice.py](../voice.py) (`EMOTION_PROFILES`) | Adjusts `exaggeration`, `cfg_weight`, and `temperature` per scene (`hyped`, `crisp`, `story`, `suspense`, `urgent`). |
| **Prompt Resolution & Fallbacks** | Active | `resolve_voice_prompt()` in `voice.py` | Automatically checks `voices/<emotion>.*` -> falls back cleanly to `voices/<fallback_order>.*` -> `my_voice.*` -> built-in Chatterbox voice. |
| **Audio Conditioning Cleanup** | Active | `detect_speech_bounds()` & `prepare_reference_prompt()` | FFmpeg trims leading/trailing silence (`noise=-38dB:d=0.15`), runs `80Hz` high-pass rumble removal, and normalizes `-16 LUFS` (`24 kHz` mono WAV). |
| **Chunking & Crossfade Stitching** | Active | `split_speech_chunks()`, `concat_with_crossfade()` | Prevents long-sentence token cutoff near Chatterbox's `1,000`-token window. |
| **SHA-256 Cache & Partial Regen** | Active | `.cache.json`, `--scene N`, `--force` | Reuses unchanged scene WAVs and timings seamlessly. |
| **Word-Level Forced Alignment** | Active | `align_scenes_words()` (`torchaudio WAV2VEC2_ASR_BASE_960H`) | Aligns exact word timings locally (`~489 MB` CUDA peak) with optional `faster-whisper` fallback. |
| **Procedural SFX & Ducked BGM** | Active | [sfx.py](../sfx.py), [Composition.tsx](../src/Composition.tsx) | `whoosh`, `pop`, `click`, `key`, `stamp`, `chime` + speech-ducked `minimal-pulse.wav`. |

**What works right now with ZERO new recordings:**
- Single clean prompt (`my_voice.wav`) paired with `EMOTION_PROFILES` (`exaggeration` shifts `0.55 -> 0.88` automatically).
- Built-in Chatterbox default voice when no reference prompt is present.
- Pre-recorded human audio/video footage imported via `"type": "clip"` ([ClipScene.tsx](../src/scenes/ClipScene.tsx) + [clips.py](../clips.py)).

---

## 2. Exact Scope Deferred to Backlog

When revisiting custom multi-emotion personal voices later, these are the remaining non-blocking items:

### B1. Dedicated `4`-Take Personal Voice Pack (`voices/`)
Record or supply clean `8–12s` prompts in `reel-pipeline/voices/` (gitignored):
- `voices/hyped.*` (`exag=0.82, cfg=0.35, temp=0.85`): high-energy opening hook delivery for `0–4s` scroll stops.
- `voices/crisp.*` (`exag=0.55, cfg=0.50, temp=0.75`): crisp consonant clarity for tutorials, stats, and benchmarks.
- `voices/story.*` (`exag=0.62, cfg=0.45, temp=0.82`): conversational devlog rhythm for problem framing & narrative mid-sections.
- `voices/suspense.*` (`exag=0.70, cfg=0.40, temp=0.72`): close-mic, quiet vocalized tension (not air-only whisper) for contrasts and reveals.

### B2. Acting Calibration & Blind A/B Separation Audit
- Verify all `4` generated outputs sound audibly distinct in tone, pace, and chest pitch without requiring heavy over-acting.
- Re-render `examples/v3-vs-v4.json` and `examples/fast-launch-v4.json` with `-Force` and compare blindly against baseline `out/video_v4.mp4`.

### B3. Low-Friction Alternatives to Manual Self-Acting *(Recommended Before Re-Recording)*
Before spending time acting into a microphone again, evaluate lower-effort engineering alternatives so emotional contrast requires minimal or zero manual voice acting:
1. **Single-Prompt Prosody Boost & Speed Curves:** Tune per-emotion FFmpeg tempo (`atempo`), gentle EQ brightness (`+2 dB` presence boost on `hyped`, subtle low-shelf warmth on `suspense`), and higher Chatterbox `exaggeration` deltas driven purely from one comfortable conversational `my_voice.wav` (zero extra recordings needed).
2. **Pre-Built Multi-Style Local TTS Adapters (Zero Cloning Required):** Wire optional open-weight non-cloned local engines (`kokoro-onnx` Apache-2.0, `piper` MIT, or curated open-license studio speakers — see GitHub [Issue #2](https://github.com/Reh1t/reel-pipeline/issues/2)) so creators who dislike recording voice acting can pick polished built-in voices and styles out of the box.
3. **Paralinguistic / Style Tag Support (`Chatterbox Turbo` Evaluation):** Test whether upgrading/adding an optional `ChatterboxTurboTTS` path supports inline expression cues cleanly without requiring separate manual takes.
4. **External Voice / AI Studio Drop-In Support:** Allow scenes to optionally specify per-scene external `.wav`/`.mp3` narration tracks cleanly if recorded once in another tool or studio session.

---

## 3. Preserved Technical Findings & Existing Local Materials

All discoveries and training materials collected earlier are preserved cleanly so nothing is lost:
- **Chatterbox Reference Constraints:** Inside ChatterboxTTS, encoder conditioning inspects `~6s` and decoder conditioning inspects `~10s` of audio. Best prompt length is **`8–12 seconds`** of clean speech.
- **Suspense Voiced Rule:** Avoid 100% voiceless air whispers for `voices/suspense.*` — Chatterbox interprets pure air noise as static/raspiness. Low-volume, slow, close-mic voiced intensity retains clean cloning timbre.
- **Mic Settings Tested Earlier:** Hardware capture cleanly tested at `48 kHz AAC` with NVIDIA Broadcast noise/echo cancellation (`Recording (14)` warmth vs compressed WhatsApp OPUS loss).
- **Local Reference Pack Ready for Practice (Gitignored):** Playable `.mp3` examples (`-16 LUFS`) and exact word-by-word scripts live locally in `out/voice-examples/`:
  - `out/voice-examples/real-human/` (`5` Meta Expresso studio actor references, including same-line `happy` / `story` / `suspense` comparison).
  - `out/voice-examples/rehan-guides/` (`4` developer-reel pacing reference MP3s).
  - `out/voice-examples/RECORDING_GUIDE.md` (full annotated scripts & pauses).

---

## 4. Clean Reactivation Checklist (Whenever Ready Later)

If or when you decide to ship the personal multi-emotion voice pack:
1. Open `out/voice-examples/RECORDING_GUIDE.md` and pick either the custom lines or one comfortable baseline reading + minor emotion variants.
2. Drop files into `voices/` (`hyped.*`, `crisp.*`, `story.*`, `suspense.*` — `.m4a` or `.wav`).
3. Run dry-run verification:
   ```powershell
   .\.venv\Scripts\python.exe voice.py --script examples\v3-vs-v4.json --dry-run
   ```
4. Force-synthesize & compare side-by-side against `out/video_v4.mp4`:
   ```powershell
   .\make.ps1 -Script examples\v3-vs-v4.json -Force -Out out\video_v4_emotions.mp4
   ```
