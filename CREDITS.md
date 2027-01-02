# Credits & Open-Source Attribution

`reel-pipeline` is MIT-licensed (see [LICENSE](./LICENSE)).

Third-party files and tools keep their own licences: the video clips in public/library/clips/ (LTX-Video licence, see public/library/README.md), the fonts in public/fonts/ (listed below), the AI models setup downloads, and Remotion, the video engine (source-available: free for individuals and companies of up to 3 people, https://www.remotion.dev/docs/license).

It builds on these open-source projects:

---

## Core Engine Libraries
- **Remotion (`4.x`)** — Deterministic React video rendering ([remotion.dev/docs/license](https://www.remotion.dev/docs/license)).
- **Kokoro-82M (`Apache-2.0`)** — Default local narration voice ([huggingface.co/hexgrad/Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M)).
- **Resemble AI Chatterbox TTS (`MIT`)** — Optional local voice cloning ([github.com/resemble-ai/chatterbox](https://github.com/resemble-ai/chatterbox)).
- **Ollama** — Runs the local storyboard writer model ([ollama.com](https://ollama.com)).
- **ComfyUI (`GPL-3.0`)** with **ComfyUI-GGUF** — Runs FLUX.2 and LTX-Video as a separate local process ([github.com/comfyanonymous/ComfyUI](https://github.com/comfyanonymous/ComfyUI), [github.com/city96/ComfyUI-GGUF](https://github.com/city96/ComfyUI-GGUF)). Model weights are downloaded by the user and keep their own licenses.
- **faster-whisper (`MIT`)** and **yt-dlp (`Unlicense`)** — Optional reference transcripts / QA word timing, and downloading reference links.
- **FFmpeg, librosa, SoundFile, NumPy, SciPy, pyloudnorm** — Audio preprocessing, loudness normalization (`loudnorm` / `ebur128`), measurement and procedural SFX synthesis.
- **Lucide (`ISC`)** — Open line icons that prop.icon falls back to after our own drawn icons ([lucide.dev/license](https://lucide.dev/license)).
- **Fonts** — Inter, Plus Jakarta Sans, Nunito, Varela Round, JetBrains Mono, Instrument Serif, Noto Nastaliq Urdu and Noto Naskh Arabic under the SIL Open Font License 1.1 (see [`public/fonts/OFL.md`](./public/fonts/OFL.md)).
