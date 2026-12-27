import json
import subprocess
from pathlib import Path
from typing import Any

import pytest
from test_plan import plan, shot  # pytest puts tests/ on sys.path

import studio_api.plan_timing as timing
from studio_api.models import to_json
from studio_api.plan import load_plan
from studio_api.plan_timing import PAUSE_SEC, TAIL_SEC, apply_voice, voice_script


def spoken() -> dict[str, Any]:
    s1, s2, s3 = shot("s1"), shot("s2", sec=None, beats=4), shot("s3")
    s1["say"], s3["say"] = "Two days.", "One charge."
    return plan(shots=[s1, s2, s3], music={"bpm": 120})


def resolved(*durations: float) -> dict[str, Any]:
    return {
        "scenes": [
            {
                "audio": f"build/voice/scene-{i:02d}.wav",
                "audioDuration": d,
                "wordTimings": [
                    {"word": "Two", "start": 0.0, "end": d / 2},
                    {"word": "days.", "start": d / 2, "end": d},
                ],
            }
            for i, d in enumerate(durations, 1)
        ]
    }


def test_voice_script_holds_only_the_spoken_shots_with_no_pause() -> None:
    script = voice_script(load_plan(spoken()))
    assert script["scenes"] == [
        {"say": "Two days.", "pauseAfterSec": 0},
        {"say": "One charge.", "pauseAfterSec": 0},
    ]


def test_spoken_shots_take_the_voice_length_and_silent_shots_keep_theirs() -> None:
    timed = to_json(apply_voice(load_plan(spoken()), resolved(1.2, 0.9)))
    s1, s2, s3 = timed["shots"]
    assert s1["durSec"] == pytest.approx(1.2 + PAUSE_SEC)
    assert s2["durBeats"] == 4 and "durSec" not in s2 and "words" not in s2
    assert s3["durSec"] == pytest.approx(0.9 + TAIL_SEC)  # the last shot gets the longer tail
    assert s1["audio"] == "build/voice/scene-01.wav"
    assert s1["words"] == [
        {"text": "Two", "startSec": 0.0, "endSec": 0.6},
        {"text": "days.", "startSec": 0.6, "endSec": 1.2},
    ]


def test_a_spoken_shot_in_beats_becomes_seconds() -> None:
    p = spoken()
    p["shots"][0] = {**shot("s1", sec=None, beats=2), "say": "Two days."}
    s1 = to_json(apply_voice(load_plan(p), resolved(1.2, 0.9)))["shots"][0]
    assert s1["durSec"] == pytest.approx(1.2 + PAUSE_SEC) and "durBeats" not in s1


def test_a_resolved_file_that_does_not_match_the_shots_is_refused() -> None:
    with pytest.raises(ValueError, match="2 spoken shot"):
        apply_voice(load_plan(spoken()), resolved(1.2))


def test_a_plan_without_words_still_loads() -> None:
    assert load_plan(plan()).shots[0].words == []


def test_cli_runs_the_voice_stage_and_writes_plan_timed_json(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    src = tmp_path / "plan.json"
    src.write_text(json.dumps(spoken()), "utf8")
    before = src.read_text("utf8")
    calls: list[list[str]] = []

    def fake_run(cmd: list[str], check: bool) -> subprocess.CompletedProcess[str]:
        calls.append(cmd)
        out = Path(cmd[cmd.index("--resolved-out") + 1])
        out.write_text(json.dumps(resolved(1.0, 1.0)), "utf8")
        return subprocess.CompletedProcess(cmd, 0)

    monkeypatch.setattr(timing.subprocess, "run", fake_run)
    assert timing.main([str(src), "--tts", "kokoro"]) == 0
    assert src.read_text("utf8") == before  # plan.json is never overwritten
    assert calls[0][-2:] == ["--tts", "kokoro"]
    script = json.loads(Path(calls[0][calls[0].index("--script") + 1]).read_text("utf8"))
    assert len(script["scenes"]) == 2
    timed = json.loads((tmp_path / "plan.timed.json").read_text("utf8"))
    assert timed["shots"][0]["durSec"] == pytest.approx(1.0 + PAUSE_SEC)
