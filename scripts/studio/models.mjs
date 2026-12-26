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

const W9 = { model: "qwen3.5:9b", gb: 6.6 };
const W4 = { model: "qwen3.5:4b", gb: 3.3 };
const W2 = { model: "qwen3.5:2b", gb: 2.7 };

/**
 * The Ollama writer for this computer, from the hardware table in README.md: by VRAM when an NVIDIA card answers,
 * else by memory (an M-chip Mac shares it with the GPU; 16 GB on a PC without one suits the 4b on the processor).
 */
export function writerFor({ vramGB = 0, ramGB = 0, mac = false } = {}) {
  if (ramGB && ramGB < 6) return null; // too little for the full tool: the mini-studio
  if (ramGB && ramGB <= 8.5) return W2; // 8 GB of memory or less: the memory row, whatever the card
  if (vramGB >= 7.5) return W9;
  if (vramGB >= 4) return W4;
  return mac && ramGB >= 15 ? W9 : ramGB >= 15 ? W4 : W2; // a small card counts as none
}
