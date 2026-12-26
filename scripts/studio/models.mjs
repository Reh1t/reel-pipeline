/** Model files the studio downloads (setup) and looks for (doctor). One list, so the two never disagree. */

/** FLUX.2 klein for every generated image and 3D object; folders are under $COMFYUI_DIR/models/. */
export const FLUX_FILES = [
  {
    dir: "diffusion_models",
    file: "flux-2-klein-4b-Q4_K_M.gguf",
    gb: 2.6,
    url: "https://huggingface.co/unsloth/FLUX.2-klein-4B-GGUF/resolve/main/flux-2-klein-4b-Q4_K_M.gguf",
  },
  {
    dir: "text_encoders",
    file: "Qwen3-4B-Q4_K_M.gguf",
    gb: 2.5,
    url: "https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf",
  },
  {
    dir: "vae",
    file: "flux2-vae.safetensors",
    gb: 0.3,
    url: "https://huggingface.co/Comfy-Org/flux2-klein-4B/resolve/main/split_files/vae/flux2-vae.safetensors",
  },
];

/** LTX-Video, only for scenes that ask for a motion loop. */
export const LTX_FILES = [
  {
    dir: "checkpoints",
    file: "ltxv-2b-0.9.8-distilled-fp8.safetensors",
    gb: 4.5,
    url: "https://huggingface.co/Lightricks/LTX-Video/resolve/main/ltxv-2b-0.9.8-distilled-fp8.safetensors",
  },
  {
    dir: "text_encoders",
    file: "t5-v1_1-xxl-encoder-Q4_K_M.gguf",
    gb: 2.9,
    url: "https://huggingface.co/city96/t5-v1_1-xxl-encoder-gguf/resolve/main/t5-v1_1-xxl-encoder-Q4_K_M.gguf",
  },
];

/** The Ollama writer for this much VRAM (GB), from the hardware table in README-DETAILED.md. */
export function writerFor(vramGB) {
  if (vramGB >= 7.5) return { model: "qwen3.5:9b", gb: 6.6 };
  if (vramGB >= 4) return { model: "qwen3.5:4b", gb: 3.3 };
  return { model: "qwen3.5:2b", gb: 2.7 };
}
