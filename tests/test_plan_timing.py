import json
import subprocess
from pathlib import Path
from typing import Any

import pytest
from test_plan import plan, shot  # pytest puts tests/ on sys.path

import studio_api.plan_timing as timing
from studio_api.models import to_json
from studio_api.plan import load_plan
from studio_api.plan_timing import (
    PAUSE_SEC,
    TAIL_SEC,
    apply_voice,
    snap_to_beats,
    voice_script,
    with_stock_voice,
)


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
    assert script["voiceSpeed"] == 0.95  # about 3.3 words a second with the breaths, as the reference Shorts


def test_a_build_names_a_stock_voice_unless_the_command_line_chooses_one() -> None:
    # voice.py's "auto" clones voices/my_voice: a plan build must not use a person's clone
    assert with_stock_voice([]) == ["--tts", "kokoro", "--speaker", "af_kore"]
    assert with_stock_voice(["--takes", "2"]) == ["--tts", "kokoro", "--speaker", "af_kore", "--takes", "2"]
    # a chosen backend keeps its own default speaker (qwen3 rejects af_kore)
    assert with_stock_voice(["--tts", "qwen3"]) == ["--tts", "qwen3"]
    assert with_stock_voice(["--tts=chatterbox"]) == ["--tts=chatterbox"]
    # a speaker alone still names its engine, so "auto" (which may clone voices/my_voice) never runs
    assert with_stock_voice(["--speaker", "Aiden"]) == ["--tts", "qwen3", "--speaker", "Aiden"]
    assert with_stock_voice(["--speaker=af_heart"]) == ["--tts", "kokoro", "--speaker=af_heart"]
    for voice in ("ff_siwis", "em_alex", "zf_xiaobei", "BM_George"):  # every Kokoro language, any capitals
        assert with_stock_voice(["--speaker", voice]) == ["--tts", "kokoro", "--speaker", voice]


@pytest.mark.parametrize(
    "args", [["--speaker"], ["--speaker", ""], ["--speaker="], ["--speaker", "--takes", "2"]]
)
def test_a_speaker_flag_without_a_voice_is_an_error(args: list[str]) -> None:
    with pytest.raises(ValueError, match="--speaker needs a voice"):  # not a second --speaker flag
        with_stock_voice(args)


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


@pytest.fixture
def cli(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> list[list[str]]:
    """A faked voice run: writes the resolved file and WAVs, as voice.py does. Returns the commands run."""
    monkeypatch.setattr(timing, "PUBLIC", tmp_path / "public")
    monkeypatch.setattr(timing, "BUILD_LOCK", tmp_path / "out" / ".build.lock")
    monkeypatch.delenv("REEL_BUILD_LOCK", raising=False)
    python = tmp_path / "media-python"
    python.write_bytes(b"")
    monkeypatch.setattr(timing, "PYTHON", python)
    calls: list[list[str]] = []

    def fake_run(cmd: list[str], check: bool) -> subprocess.CompletedProcess[str]:
        assert (tmp_path / "out" / ".build.lock").exists()  # voice.py runs under the build lock
        calls.append(cmd)
        out = resolved(1.0, 1.0)
        for scene in out["scenes"]:
            wav = tmp_path / "public" / scene["audio"]
            wav.parent.mkdir(parents=True, exist_ok=True)
            wav.write_bytes(b"RIFF")
        Path(cmd[cmd.index("--resolved-out") + 1]).write_text(json.dumps(out), "utf8")
        return subprocess.CompletedProcess(cmd, 0)

    monkeypatch.setattr(timing.subprocess, "run", fake_run)
    (tmp_path / "plan.json").write_text(json.dumps(spoken()), "utf8")
    return calls


def test_cli_runs_the_voice_stage_and_writes_plan_timed_json(tmp_path: Path, cli: list[list[str]]) -> None:
    src = tmp_path / "plan.json"
    before = src.read_text("utf8")
    assert timing.main([str(src), "--tts", "kokoro"]) == 0
    assert src.read_text("utf8") == before  # plan.json is never overwritten
    assert cli[0][0] == str(tmp_path / "media-python")  # the media venv, not the studio_api one
    assert cli[0][-2:] == ["--tts", "kokoro"]
    assert not (tmp_path / "out" / ".build.lock").exists()
    timed = json.loads((tmp_path / "plan.timed.json").read_text("utf8"))
    assert timed["shots"][0]["durSec"] == 1.25  # 1.0 + 0.35, snapped to the half-beat at 120 bpm
    audio = timed["shots"][2]["audio"]  # its own copy: a later voice run can't change it
    assert audio.startswith("build/plan-voice/") and audio.endswith("/line-02.wav")
    assert (tmp_path / "public" / audio).read_bytes() == b"RIFF"


def test_cli_never_overwrites_an_earlier_timed_plan(tmp_path: Path, cli: list[list[str]]) -> None:
    (tmp_path / "plan.timed.json").write_text("{}", "utf8")
    assert timing.main([str(tmp_path / "plan.json")]) == 0
    assert (tmp_path / "plan.timed.json").read_text("utf8") == "{}"
    assert len(list(tmp_path.glob("plan.timed.*.json"))) == 1


def test_cli_refuses_while_another_build_holds_the_lock(tmp_path: Path, cli: list[list[str]]) -> None:
    lock = tmp_path / "out" / ".build.lock"
    lock.parent.mkdir()
    lock.write_text("123", "utf8")
    assert timing.main([str(tmp_path / "plan.json")]) == 2
    assert cli == [] and lock.read_text("utf8") == "123"


def test_cli_says_so_when_no_shot_speaks(tmp_path: Path, cli: list[list[str]]) -> None:
    (tmp_path / "plan.json").write_text(json.dumps(plan()), "utf8")
    assert timing.main([str(tmp_path / "plan.json")]) == 2
    assert cli == []


def snapped(shots: list[dict[str, Any]], bpm: float | None, voice: dict[str, float]) -> list[dict[str, Any]]:
    p = plan(shots=shots, music={"bpm": bpm} if bpm else {})
    lengths = [voice.get(s["id"]) for s in shots]
    out: list[dict[str, Any]] = to_json(snap_to_beats(load_plan(p), lengths))["shots"]
    return out


def test_shot_boundaries_snap_to_the_nearest_half_beat() -> None:
    shots = [shot("s1", sec=1.415), shot("s2", sec=1.5), shot("s3", sec=3.134)]
    out = snapped(shots, 120, {"s1": 1.065, "s3": 2.334})  # half-beat = 0.25 s
    assert [s["durSec"] for s in out] == [1.5, 1.5, 3.25]


def test_a_spoken_shot_is_never_cut_below_its_voice() -> None:
    out = snapped([shot("s1", sec=1.2), shot("s2", sec=2.0)], 60, {"s1": 1.0})  # half-beat = 0.5 s
    assert out[0]["durSec"] == 1.5  # nearest is 1.0, shorter than 1.0 + 0.15
    assert out[1]["durSec"] == 2.0


def test_beat_shots_stay_on_the_grid_and_keep_their_beats() -> None:
    out = snapped([shot("s1", sec=None, beats=3), shot("s2", sec=1.1)], 120, {})
    assert out[0] == shot("s1", sec=None, beats=3)
    assert out[1]["durSec"] == 1.0  # 1.5 + 1.1 = 2.6 -> 2.5


def test_a_silent_shot_never_snaps_to_nothing() -> None:
    assert snapped([shot("s1", sec=0.1)], 120, {})[0]["durSec"] == 0.25


def test_without_bpm_the_plan_is_unchanged() -> None:
    shots = [shot("s1", sec=1.415)]
    assert snapped(shots, None, {"s1": 1.0}) == shots


def test_written_lengths_add_up_on_the_grid() -> None:
    out = snapped([shot(f"s{i}", sec=0.3) for i in range(20)], 128, {})  # grid 0.234375 s
    total = sum(s["durSec"] for s in out)
    assert abs(total / 0.234375 - round(total / 0.234375)) < 1e-4


def test_a_silent_shot_is_at_least_one_step_at_slow_tempos() -> None:
    assert snapped([shot("s1", sec=0.1)], 20, {})[0]["durSec"] == 1.5


def test_voice_lengths_go_by_position_not_id() -> None:
    p = plan(shots=[shot("a", sec=1.2), shot("a", sec=0.3)], music={"bpm": 60})
    out = to_json(snap_to_beats(load_plan(p), [1.0, None]))["shots"]
    assert [s["durSec"] for s in out] == [1.5, 0.5]  # the silent twin gets no voice floor
