/** Model files the studio downloads (setup) and looks for (doctor). One list, so the two never disagree. */

/** Rows of "folder file GB huggingface-repo [subfolder/]" → { dir, file, gb, url }. */
const table = (text) =>
  text
    .trim()
    .split("\n")
    .map((row) => {
      const [dir, file, gb, repo, sub = ""] = row.trim().split(/\s+/);
      const url = `https://huggingface.co/${repo}/resolve/main/${sub}${file}`;
      return { dir, file, gb: Number(gb), url };
    });

/** FLUX.2 klein for every generated image and 3D object; folders are under $COMFYUI_DIR/models/. */
export const FLUX_FILES = table(`
  diffusion_models  flux-2-klein-4b-Q4_K_M.gguf  2.6  unsloth/FLUX.2-klein-4B-GGUF
  text_encoders     Qwen3-4B-Q4_K_M.gguf         2.5  Qwen/Qwen3-4B-GGUF
  vae               flux2-vae.safetensors        0.3  Comfy-Org/flux2-klein-4B  split_files/vae/
`);

/** LTX-Video, only for scenes that ask for a motion loop. */
export const LTX_FILES = table(`
  checkpoints    ltxv-2b-0.9.8-distilled-fp8.safetensors  4.5  Lightricks/LTX-Video
  text_encoders  t5-v1_1-xxl-encoder-Q4_K_M.gguf          2.9  city96/t5-v1_1-xxl-encoder-gguf
`);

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
  // a small card counts as none; 13: a 16 GB machine reports less (shared graphics memory)
  return mac && ramGB >= 13 ? W9 : ramGB >= 13 ? W4 : W2;
}
