"""Make the same short line with one TTS engine in three voices, for a side-by-side listen.

Usage: python scripts/voice/audition.py <engine> <out_dir>
Engines: qwen (Qwen3-TTS VoiceDesign), chatterbox (built-in voice), voxcpm (VoxCPM2 voice design).
Each engine runs in its own process (and voxcpm in its own venv), so only one model holds the GPU.
Only built-in or text-designed voices: no real person's recording is cloned.
"""

import subprocess
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

LINE = "Every video here was voiced, scored and rendered by free, local A.I."
STYLE = "natural, relaxed conversational delivery, like a creator talking to camera, slightly excited, not an announcer"
VOICES = {
    "young-woman": f"A young adult woman in her twenties, warm and bright voice, {STYLE}",
    "young-man": f"A young adult man in his twenties, friendly and energetic voice, {STYLE}",
    "mature-man": f"A man in his forties, deep, warm and confident voice, {STYLE}",
}


def save(out_dir: Path, name: str, wav: np.ndarray, sr: int) -> None:
    raw = out_dir / f".{name}.raw.wav"
    sf.write(raw, np.clip(wav.astype(np.float32), -1, 1), sr)
    # same loudness for every file, so the comparison is about the voice, not the level
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(raw), "-af", "loudnorm=I=-16:TP=-1.5",
                    "-ar", "48000", str(out_dir / f"{name}.wav")], check=True)
    raw.unlink()
    print("wrote", name)


def qwen(out_dir: Path) -> None:
    import torch
    sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "pipeline"))
    from qwen_voice import load_qwen3

    m = load_qwen3("Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign")
    for label, desc in VOICES.items():
        torch.manual_seed(7)
        wavs, sr = m.generate_voice_design(text=LINE, instruct=desc, language="English")
        save(out_dir, f"qwen3-{label}", wavs[0], sr)


def chatterbox(out_dir: Path) -> None:
    import torch
    from chatterbox.tts import ChatterboxTTS

    m = ChatterboxTTS.from_pretrained(device="cuda")
    # Chatterbox has one built-in voice; the three takes vary the delivery instead.
    for label, exa, cfg in [("default-calm", 0.4, 0.5), ("default-lively", 0.6, 0.45), ("default-fast", 0.5, 0.3)]:
        torch.manual_seed(7)
        w = m.generate(LINE, exaggeration=exa, cfg_weight=cfg)
        save(out_dir, f"chatterbox-{label}", w.squeeze(0).cpu().numpy(), m.sr)


def voxcpm(out_dir: Path) -> None:
    from voxcpm import VoxCPM

    m = VoxCPM.from_pretrained("openbmb/VoxCPM2", load_denoiser=False)
    for label, desc in VOICES.items():
        w = m.generate(text=f"({desc}){LINE}", cfg_value=2.0, inference_timesteps=10)
        save(out_dir, f"voxcpm2-{label}", w, m.tts_model.sample_rate)


if __name__ == "__main__":
    engine, out = sys.argv[1], Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    {"qwen": qwen, "chatterbox": chatterbox, "voxcpm": voxcpm}[engine](out)
