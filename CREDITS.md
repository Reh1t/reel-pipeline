# Credits & Open-Source Attribution

`reel-pipeline` is MIT-licensed and builds gratefully on open-source libraries, agent skills, and motion-design community standards:

---

## Agent Skills Installed in `.agents/skills/`

- **`remotion-dev/skills`** — Remotion best practices, captions, `@remotion/paths`, `@remotion/shapes`, and media rules ([github.com/remotion-dev/skills](https://github.com/remotion-dev/skills)).
- **`vyralcontent/content-skills` (`MIT`)** — Installed `viral-hooks`, `viral-short-form`, `viral-instagram-reels`, and `viral-captions-and-ctas` ([github.com/vyralcontent/content-skills](https://github.com/vyralcontent/content-skills)).
- **`coreyhaines31/marketingskills` (`MIT`)** — Installed `marketing-psychology`, `social`, and `copywriting` ([github.com/coreyhaines31/marketingskills](https://github.com/coreyhaines31/marketingskills)).
- **`blader/humanizer` (`MIT`)** — Installed `humanizer` for stripping AI writing patterns from spoken video scripts ([github.com/blader/humanizer](https://github.com/blader/humanizer)).
- **`win4r/video-director` (`MIT`)** — Installed coded-motion direction guidelines and critic verification workflow (`video-director`, [github.com/win4r/video-director](https://github.com/win4r/video-director)).

---

## Core Engine Libraries
- **Remotion (`4.x`)** — Deterministic React video rendering ([remotion.dev/docs/license](https://www.remotion.dev/docs/license)).
- **Kokoro-82M (`Apache-2.0`)** — Default local narration voice ([huggingface.co/hexgrad/Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)).
- **Resemble AI Chatterbox TTS (`MIT`)** — Optional local voice cloning ([github.com/resemble-ai/chatterbox](https://github.com/resemble-ai/chatterbox)).
- **Ollama** — Runs the local storyboard writer model ([ollama.com](https://ollama.com)).
- **ComfyUI (`GPL-3.0`)** with **ComfyUI-GGUF** — Runs FLUX.2 and LTX-Video as a separate local process ([github.com/comfyanonymous/ComfyUI](https://github.com/comfyanonymous/ComfyUI), [github.com/city96/ComfyUI-GGUF](https://github.com/city96/ComfyUI-GGUF)). Model weights are downloaded by the user and keep their own licenses.
- **faster-whisper (`MIT`)** and **yt-dlp (`Unlicense`)** — Optional reference transcripts / QA word timing, and downloading reference links.
- **FFmpeg, librosa, SoundFile, NumPy, SciPy, pyloudnorm** — Audio preprocessing, loudness normalization (`loudnorm` / `ebur128`), measurement and procedural SFX synthesis.
- **Fonts** — Inter, Plus Jakarta Sans, Nunito, Varela Round, JetBrains Mono and Instrument Serif under the SIL Open Font License 1.1 (see [`public/fonts/OFL.md`](./public/fonts/OFL.md)).
