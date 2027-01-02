"""pipeline/voice.py's audio cache, run with stand-in engines: a "wav" holds the line it was made from."""

import importlib
import json
import sys
from collections.abc import Callable
from pathlib import Path
from types import ModuleType, SimpleNamespace
from typing import Any

import pytest

PIPELINE = Path(__file__).parents[1] / "pipeline"
Build = Callable[..., list[str]]


@pytest.fixture
def build(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Build:
    audio = tmp_path / "voice"

    def speak(items: list[dict[str, Any]], _total: int) -> None:
        for item in items:
            item["out_wav"].write_text(item["say"], "utf8")

    def stand_in(name: str, **names: Any) -> None:  # torch and the engines are too big to install here
        module = ModuleType(name)
        module.__dict__.update(names)
        monkeypatch.setitem(sys.modules, name, module)

    stand_in("torch")
    stand_in("soundfile", info=lambda _path: SimpleNamespace(duration=2.0))
    stand_in("sfx", ensure_music_pack=lambda: None, ensure_sfx_pack=lambda: None)
    stand_in("voice_align", align_scenes_words=lambda _targets: {})
    stand_in(
        "voice_engines",
        AUDIO_DIR=audio,
        BASE_DIR=tmp_path,
        DEFAULT_KOKORO_VOICE="af_kore",
        TAKE_SEED_BASE=1,
        _pick_best_takes=None,
        _synthesize_with_chatterbox=speak,
        _synthesize_with_kokoro=speak,
        _synthesize_with_qwen3=speak,
    )
    monkeypatch.syspath_prepend(str(PIPELINE))
    monkeypatch.delitem(sys.modules, "voice", raising=False)
    voice = importlib.import_module("voice")
    monkeypatch.setitem(sys.modules, "voice", voice)  # taken out again after the test

    def run(lines: list[str], *args: str) -> list[str]:
        """Build these lines; what each scene's audio says afterwards."""
        script = tmp_path / "video.json"
        script.write_text(json.dumps({"tts": "kokoro", "scenes": [{"say": s} for s in lines]}), "utf8")
        out = str(tmp_path / "resolved.json")
        assert voice.main(["--script", str(script), "--resolved-out", out, *args]) == 0
        return [(audio / f"scene-{i:02d}.wav").read_text("utf8") for i in range(1, len(lines) + 1)]

    return run


def test_a_full_build_remakes_a_line_that_a_scene_rebuild_left_alone(build: Build) -> None:
    build(["One.", "Two.", "Three."])
    edited = ["One, new.", "Two.", "Three, new."]
    assert build(edited, "--scene", "1") == ["One, new.", "Two.", "Three."]  # only scene 1, as asked
    assert build(edited) == edited


def test_unchanged_lines_are_not_made_again(build: Build, capsys: pytest.CaptureFixture[str]) -> None:
    lines = ["One.", "Two."]
    build(lines)
    build(lines, "--scene", "1")
    capsys.readouterr()
    build(lines)
    assert "All 2 scenes matched" in capsys.readouterr().out


def test_a_kokoro_voice_of_any_language_picks_kokoro(build: Build) -> None:
    voice = sys.modules["voice"]
    directed = [{"instruct": "calm"}]  # without a Kokoro voice this picks qwen3
    assert voice.resolve_tts_backend("auto", {}, directed) == "qwen3"
    for speaker in ("af_heart", "ff_siwis", "zm_yunxi"):
        assert voice.resolve_tts_backend("auto", {"voiceSpeaker": speaker}, directed) == "kokoro"
