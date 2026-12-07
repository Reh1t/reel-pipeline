"""Unit tests for the CPU TTS fallback backends (Piper / Kokoro) in voice.py.

Run from the repo root with the same interpreter used for voice.py:

    python -m unittest discover -s tests -t . -v

No GPU, torch, or real TTS model is needed: the Piper/Kokoro adapters are
exercised with stubbed engine modules, while mastering still runs through
the real ffmpeg path (master_scene_wav).
"""

import importlib.util
import math
import os
import struct
import sys
import tempfile
import types
import unittest
from unittest import mock
from pathlib import Path

import numpy as np
import soundfile as sf

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import voice


def _sine_int16_bytes(freq: float, seconds: float, sr: int) -> bytes:
    frames = int(sr * seconds)
    samples = [
        int(12000 * math.sin(2 * math.pi * freq * i / sr)) for i in range(frames)
    ]
    return struct.pack(f"<{len(samples)}h", *samples)


class _FakeAudioChunk:
    def __init__(self, payload: bytes):
        self.audio_int16_bytes = payload


class _FakePiperVoice:
    sample_rate = 22050

    def __init__(self, model_path: str):
        self.model_path = model_path
        self.config = types.SimpleNamespace(sample_rate=22050)

    @classmethod
    def load(cls, model_path, config_path=None, **_kwargs):
        return cls(model_path)

    def synthesize(self, text, syn_config=None):
        # One chunk per call; length scales with the text so durations differ.
        seconds = max(0.4, len(text) * 0.02)
        yield _FakeAudioChunk(_sine_int16_bytes(440.0, seconds, 22050))


def _install_fake_piper():
    piper_mod = types.ModuleType("piper")
    piper_config = types.ModuleType("piper.config")

    class SynthesisConfig:
        def __init__(self, speaker_id=None, **_kwargs):
            self.speaker_id = speaker_id

    piper_config.SynthesisConfig = SynthesisConfig
    piper_mod.PiperVoice = _FakePiperVoice
    piper_mod.config = piper_config
    sys.modules["piper"] = piper_mod
    sys.modules["piper.config"] = piper_config


def _install_fake_kokoro():
    kokoro_mod = types.ModuleType("kokoro_onnx")

    class Kokoro:
        def __init__(self, model_path, voices_path):
            self.model_path = model_path
            self.voices_path = voices_path

        def create(self, text, voice="af_heart", speed=1.0, lang="en-us"):
            sr = 24000
            seconds = max(0.4, len(text) * 0.02)
            t = np.linspace(0, seconds, int(sr * seconds), endpoint=False)
            samples = (0.4 * np.sin(2 * np.pi * 440.0 * t)).astype(np.float32)
            return samples, sr

    kokoro_mod.Kokoro = Kokoro
    sys.modules["kokoro_onnx"] = kokoro_mod


class TestBackendResolution(unittest.TestCase):
    def test_tts_backend_alias_parses(self):
        args = voice.parse_args(["--script", "video.json", "--tts-backend", "piper"])
        self.assertEqual(args.tts, "piper")
        args = voice.parse_args(["--script", "video.json", "--tts", "kokoro"])
        self.assertEqual(args.tts, "kokoro")
        args = voice.parse_args(["--script", "video.json"])
        self.assertEqual(args.tts, "auto")

    def test_resolve_tts_backend_explicit_cli(self):
        self.assertEqual(voice.resolve_tts_backend("piper", {}, []), "piper")
        self.assertEqual(voice.resolve_tts_backend("kokoro", {}, []), "kokoro")

    def test_resolve_tts_backend_script_field(self):
        self.assertEqual(
            voice.resolve_tts_backend("auto", {"tts": "piper"}, []), "piper"
        )
        self.assertEqual(
            voice.resolve_tts_backend("auto", {"tts": "kokoro"}, []), "kokoro"
        )

    def test_resolve_tts_backend_auto_unchanged(self):
        self.assertEqual(voice.resolve_tts_backend("auto", {}, []), "chatterbox")
        self.assertEqual(
            voice.resolve_tts_backend("auto", {}, [{"instruct": "Warm narrator"}]),
            "qwen3",
        )


class TestCpuFallbackSelection(unittest.TestCase):
    def test_falls_back_to_piper_when_cuda_missing(self):
        self.assertEqual(
            voice.select_cpu_fallback_backend("chatterbox", False, False, True, True),
            "piper",
        )

    def test_falls_back_to_kokoro_when_piper_missing(self):
        self.assertEqual(
            voice.select_cpu_fallback_backend("chatterbox", False, False, False, True),
            "kokoro",
        )

    def test_no_fallback_when_cuda_present(self):
        self.assertIsNone(
            voice.select_cpu_fallback_backend("chatterbox", False, True, True, True)
        )

    def test_no_fallback_when_backend_explicit(self):
        self.assertIsNone(
            voice.select_cpu_fallback_backend("chatterbox", True, False, True, True)
        )

    def test_no_fallback_for_cpu_backend(self):
        self.assertIsNone(
            voice.select_cpu_fallback_backend("piper", False, False, True, True)
        )

    def test_no_fallback_when_nothing_available(self):
        self.assertIsNone(
            voice.select_cpu_fallback_backend("qwen3", False, False, False, False)
        )


class TestVoiceResolution(unittest.TestCase):
    def test_resolve_piper_voice_missing_raises(self):
        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch.dict(os.environ, {}, clear=False):
                os.environ.pop("PIPER_VOICE", None)
                with mock.patch.object(voice, "BASE_DIR", Path(tmp)):
                    with self.assertRaises(RuntimeError):
                        voice.resolve_piper_voice(None, strict=True)

    def test_resolve_piper_voice_dry_run_returns_path(self):
        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch.object(voice, "BASE_DIR", Path(tmp)):
                path = voice.resolve_piper_voice(None, strict=False)
                self.assertTrue(str(path).endswith(".onnx"))

    def test_resolve_piper_voice_prefers_cli_path(self):
        with tempfile.TemporaryDirectory() as tmp:
            model = Path(tmp) / "en_US-test-medium.onnx"
            model.write_bytes(b"fake-onnx")
            found = voice.resolve_piper_voice(str(model), strict=True)
            self.assertEqual(found, model)

    def test_resolve_kokoro_paths_missing_raises(self):
        with tempfile.TemporaryDirectory() as tmp:
            with mock.patch.object(voice, "BASE_DIR", Path(tmp)):
                with self.assertRaises(RuntimeError):
                    voice.resolve_kokoro_paths(None, None, strict=True)


class TestCpuAdapters(unittest.TestCase):
    def _run_adapter(self, synth_fn, **kwargs):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            out_wav = tmp_path / "scene-01.wav"
            item = {
                "idx": 1,
                "say": "Hello from the CPU fallback backend.",
                "filename": "scene-01.wav",
                "out_wav": out_wav,
            }
            with mock.patch.object(voice, "AUDIO_DIR", tmp_path):
                synth_fn([item], 1, **kwargs)
            self.assertIn("duration", item)
            self.assertGreater(item["duration"], 0.3)
            info = sf.info(str(out_wav))
            self.assertEqual(info.samplerate, 24000)
            self.assertEqual(info.channels, 1)
            return item["duration"]

    def test_piper_adapter_masters_to_24k_mono(self):
        _install_fake_piper()
        with tempfile.TemporaryDirectory() as tmp:
            model = Path(tmp) / "voice.onnx"
            model.write_bytes(b"fake-onnx")
            self._run_adapter(
                voice._synthesize_with_piper, voice_path=model, speaker_id=None
            )

    def test_kokoro_adapter_masters_to_24k_mono(self):
        _install_fake_kokoro()
        with tempfile.TemporaryDirectory() as tmp:
            model = Path(tmp) / "kokoro-v1.0.int8.onnx"
            model.write_bytes(b"fake-onnx")
            voices_bin = Path(tmp) / "voices-v1.0.bin"
            voices_bin.write_bytes(b"fake-voices")
            self._run_adapter(
                voice._synthesize_with_kokoro,
                model_path=model,
                voices_path=voices_bin,
                voice_name="af_heart",
            )

    def test_piper_adapter_missing_package_errors_clearly(self):
        # Block the piper import entirely (works even where piper-tts is
        # installed) so the adapter must raise its install hint.
        with mock.patch.dict(sys.modules, {"piper": None, "piper.config": None}):
            with tempfile.TemporaryDirectory() as tmp:
                model = Path(tmp) / "voice.onnx"
                model.write_bytes(b"fake-onnx")
                out_wav = Path(tmp) / "scene-01.wav"
                item = {"idx": 1, "say": "Hello.", "filename": "scene-01.wav",
                        "out_wav": out_wav}
                with mock.patch.object(voice, "AUDIO_DIR", Path(tmp)):
                    with self.assertRaises(RuntimeError):
                        voice._synthesize_with_piper([item], 1, voice_path=model)


class TestTorchOptional(unittest.TestCase):
    def test_module_imports_without_torch(self):
        # voice.py must import on machines with no torch installed at all
        # (CPU-only contributors, --dry-run). In this env torch is absent.
        if importlib.util.find_spec("torch") is None:
            self.assertIsNone(voice.torch)
            self.assertIsNone(voice.torchaudio)
            self.assertFalse(voice._cuda_available())

    def test_wav2vec2_aligner_noops_without_torch(self):
        if voice.torch is None:
            self.assertEqual(voice._align_with_wav2vec2([(1, Path("x.wav"), "hi", 1.0)]), {})


if __name__ == "__main__":
    unittest.main()
