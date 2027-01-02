import json
import subprocess
import sys
from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

import studio_api.plan as plan_module
from studio_api.plan import PLAN_VERSION, PlanVersionError, load_plan, plan_problems

FINDINGS = {
    "oneLiner": "A phone that lasts the weekend.",
    "audience": "people on the move",
    "problem": "phones die by Saturday",
    "features": [{"name": "Battery", "detail": "48 h", "proofShot": "a weekend", "sources": ["U1"]}],
    "proofPoints": [{"claim": "Two days on one charge.", "sources": ["U1"]}],
    "tone": "calm",
}
STORY = {
    "message": "Two days, one charge.",
    "hook": "We didn't pack a charger.",
    "arc": ["hook", "proof", "close"],
    "cta": "Meet Arden One.",
    "format": "launch",
    "targetSec": 6,
    "styleNotes": "",
}


def shot(i: str, sec: float | None = 2.0, beats: float | None = None, layers: Any = None) -> dict[str, Any]:
    s: dict[str, Any] = {"id": i, "layers": layers if layers is not None else [{"block": "legacy.end-card"}]}
    if sec is not None:
        s["durSec"] = sec
    if beats is not None:
        s["durBeats"] = beats
    return s


def plan(**over: Any) -> dict[str, Any]:
    p: dict[str, Any] = {
        "project": "demo",
        "format": {"aspect": "9:16", "fps": 30},
        "findings": FINDINGS,
        "story": STORY,
        "shots": [shot("s1"), shot("s2"), shot("s3")],
    }
    p.update(over)
    return p


def test_a_valid_plan_loads_with_no_problems() -> None:
    p = load_plan(plan())
    assert p.schema_version == PLAN_VERSION
    assert plan_problems(p) == []


def test_unknown_keys_are_rejected() -> None:
    with pytest.raises(ValidationError):
        load_plan(plan(extra="nope"))


def test_a_plan_without_a_version_is_read_as_v1() -> None:
    assert load_plan(plan()).schema_version == 1


def test_a_newer_version_than_the_code_knows_is_refused() -> None:
    with pytest.raises(PlanVersionError, match="newer"):
        load_plan(plan(schemaVersion=PLAN_VERSION + 1))


@pytest.mark.parametrize("bad", [True, None, 0, -1, 1.5, "1"])
def test_a_version_that_is_not_a_whole_number_from_1_is_refused(bad: Any) -> None:
    with pytest.raises(PlanVersionError, match="whole number"):
        load_plan(plan(schemaVersion=bad))


@pytest.mark.parametrize(
    "field", [{"durSec": -1}, {"durBeats": -4}, {"durSec": float("inf")}, {"durSec": float("nan")}]
)
def test_negative_lengths_are_refused(field: dict[str, Any]) -> None:
    with pytest.raises(ValidationError):
        load_plan(plan(shots=[{"id": "s1", "layers": [{"block": "x"}], **field}], music={"bpm": 120}))
    with pytest.raises(ValidationError):
        load_plan(plan(music={"bpm": -120}))


def test_the_schema_uses_standard_keywords() -> None:
    from studio_api.models import json_schemas

    text = json.dumps(json_schemas()["plan.v1.json"])
    assert '"gt"' not in text and "exclusiveMinimum" in text


def test_older_versions_migrate_step_by_step(monkeypatch: pytest.MonkeyPatch) -> None:
    class Echo:  # stands in for the v2 model so only the migration loop is tested
        @staticmethod
        def model_validate(d: dict[str, Any]) -> dict[str, Any]:
            return d

    monkeypatch.setattr(plan_module, "PLAN_VERSION", 2)
    monkeypatch.setattr(plan_module, "MIGRATIONS", {1: lambda d: {**d, "brand": "migrated"}})
    monkeypatch.setattr(plan_module, "Plan", Echo)
    out: Any = plan_module.load_plan(plan())
    assert out["schemaVersion"] == 2 and out["brand"] == "migrated"


def test_layout_problems_are_reported() -> None:
    p = load_plan(
        plan(
            shots=[
                shot("s1", sec=3),
                shot("s1", sec=0.3),  # duplicate id, too short
                shot("s3", sec=None),  # no length
                shot("s4", sec=2, beats=4),  # both lengths
                shot("s5", layers=[]),  # no layers
            ]
        )
    )
    text = "\n".join(plan_problems(p))
    assert 'duplicate shot id "s1"' in text
    assert "shorter than 0.6 s" in text
    assert "s3: give exactly one of durSec or durBeats" in text
    assert "s4: give exactly one of durSec or durBeats" in text
    assert "s5: no layers" in text


def test_total_length_must_be_near_the_target() -> None:
    long = load_plan(plan(shots=[shot("s1", sec=5), shot("s2", sec=5)]))  # 10 s for a 6 s target
    assert any("total 10.0 s is outside 85-115% of 6 s" in x for x in plan_problems(long))


def test_exactly_115_percent_passes_despite_float_rounding() -> None:
    edge = load_plan(plan(shots=[shot("s1", sec=3.45), shot("s2", sec=3.45)]))  # 6.9 s = 115% of 6 s
    assert plan_problems(edge) == []


def test_target_and_fps_must_be_positive() -> None:
    for bad in (0, float("inf")):
        p = load_plan(plan(story={**STORY, "targetSec": bad}, shots=[]))
        assert any("targetSec must be above 0" in x for x in plan_problems(p))
    with pytest.raises(ValidationError):
        load_plan(plan(format={"aspect": "9:16", "fps": 0}))


def test_feed_ratio_and_fractional_fps_load() -> None:
    p = load_plan(plan(format={"aspect": "4:5", "fps": 29.97}))
    assert p.format.aspect == "4:5" and p.format.fps == 29.97


def test_beats_need_a_tempo_and_count_toward_the_total() -> None:
    no_tempo = load_plan(plan(shots=[shot("s1", sec=None, beats=12)]))
    assert any("durBeats needs music.bpm" in x for x in plan_problems(no_tempo))
    timed = load_plan(plan(shots=[shot("s1", sec=None, beats=12)], music={"bpm": 120}))  # 12 beats = 6 s
    assert plan_problems(timed) == []


def test_check_command_exits_non_zero_on_problems(tmp_path: Path) -> None:
    good, bad = tmp_path / "good.json", tmp_path / "bad.json"
    good.write_text(json.dumps(plan()), "utf8")
    bad.write_text(json.dumps(plan(shots=[shot("s1", layers=[])])), "utf8")
    usage = subprocess.run([sys.executable, "-m", "studio_api.plan"], capture_output=True, text=True)
    assert usage.returncode == 2 and "check <plan.json>" in usage.stdout
    run = [sys.executable, "-m", "studio_api.plan", "check"]
    assert subprocess.run([*run, str(good)], capture_output=True).returncode == 0
    out = subprocess.run([*run, str(bad)], capture_output=True, text=True)
    assert out.returncode == 1
    assert "no layers" in out.stdout
    for broken in ("{not json", "[]", "null", json.dumps(plan(schemaVersion=99)), json.dumps(plan(extra=1))):
        bad.write_text(broken, "utf8")
        out = subprocess.run([*run, str(bad)], capture_output=True, text=True)
        assert out.returncode == 2 and "cannot read" in out.stdout and "Traceback" not in out.stderr
    bad.write_bytes(b"\xff\xfe{")  # not UTF-8
    assert subprocess.run([*run, str(bad)], capture_output=True).returncode == 2
    assert subprocess.run([*run, str(tmp_path / "missing.json")], capture_output=True).returncode == 2


# --- import from storyboards (#335) ---

FIXTURE = Path(__file__).parent / "fixtures" / "tally-demo" / "storyboard.json"


def test_every_catalog_scene_is_a_legacy_block() -> None:
    from studio_api.blocks import BLOCKS

    catalog = json.loads((Path(__file__).parents[1] / "scripts/studio/scene-catalog.json").read_text("utf8"))
    assert {f"legacy.{s['id']}" for s in catalog["scenes"]} | {"legacy.new"} <= set(BLOCKS)


def test_the_new_blocks_come_from_the_shared_list() -> None:
    from studio_api.blocks import BLOCKS, NEW_BLOCKS

    shared = json.loads((Path(__file__).parents[1] / "src/plan/blocks.json").read_text("utf8"))
    assert tuple(b["id"] for b in shared["blocks"]) == NEW_BLOCKS
    assert {"bg.solid", "bg.gradient", "type.kinetic", "media.image"} <= set(NEW_BLOCKS) <= BLOCKS
    assert not any(b.startswith("legacy.") for b in NEW_BLOCKS)


def test_a_block_that_shows_an_asset_needs_one() -> None:
    for layer in ({"block": "media.image"}, {"block": "media.image", "asset": "  "}):
        p = load_plan(plan(shots=[shot("s1", sec=6, layers=[layer])]))
        assert plan_problems(p) == ['s1: block "media.image" needs an asset']


def test_text_no_vendored_font_can_draw_is_a_problem() -> None:
    def problems(say: str, block: str, **params: Any) -> list[str]:
        layer = {"block": block, "params": params}
        return plan_problems(load_plan(plan(shots=[{**shot("s1", sec=6, layers=[layer]), "say": say}])))

    # the same lines as scripts/plan/karaoke.test.mjs, so this check and the render never disagree
    cases = json.loads((Path(__file__).parent / "fixtures/glyphs.json").read_text("utf8"))
    for text in cases["drawn"]:
        assert problems(text, "caption.karaoke") == problems("", "diagram.flow", steps=[text]) == [], text
    for text, chars in cases["refused"].items():
        expected = [f"s1: no vendored font can draw {' '.join(chars)}"]
        assert problems(text, "caption.karaoke") == expected, text
        assert problems("", "diagram.compare", leftTitle=text) == expected, text
    assert problems("Ship it 🚀", "bg.solid") == []  # spoken, never drawn


def test_only_the_text_a_diagram_draws_is_checked_for_missing_characters() -> None:
    def refused(block: str, **params: Any) -> bool:
        layer = {"block": f"diagram.{block}", "params": params}
        return bool(plan_problems(load_plan(plan(shots=[shot("s1", sec=6, layers=[layer])]))))

    five = ["a", "b", "c", "d", "e"]
    for block in ("flow", "process"):
        assert not refused(block, steps=[*five, "🚀"])  # the sixth step is never drawn
        assert refused(block, steps=[*five[:4], "🚀", "f"])
        assert refused(block, steps=["🚀", *five])
        assert refused(block, steps=["", 2, *five[:4], "🚀"])  # blank and wrong entries don't count
    assert not refused("compare", leftItems=["a", "b", "c", "🚀"], winner="🚀", note="🚀")
    assert refused("compare", rightItems=["a", "b", "🚀"])
    assert refused("gauge", value=60, unit="🚀") and refused("callout", label="🚀")
    assert not refused("callout", label=["🚀"]) and not refused("flow", steps="🚀")  # wrong type: not drawn
    # a chart draws a label with its number: a row without one is skipped, and six rows are the most
    assert not refused("chart", values=[1, "2", 3], labels=["a", "🚀", "c", "🚀"])
    assert not refused("chart", values=[1, 2, 3, 4, 5, 6, 7], labels=[*five, "f", "🚀"])
    assert refused("chart", values=[None, 1, 2, 3, 4, 5, 6], labels=["", *five, "🚀"])
    assert refused("chart", values=[1], unit="🚀")


def test_a_quote_of_a_person_or_text_names_its_source() -> None:
    def quote(**params: Any) -> Any:
        return load_plan(plan(shots=[shot("s1", sec=6, layers=[{"block": "type.quote", "params": params}])]))

    for kind in ("person", "text"):
        for source in (None, "", "  ", 5):
            p = quote(text="Be kind.", quoteOf=kind, **({} if source is None else {"source": source}))
            assert plan_problems(p) == [f"s1: a quote of a {kind} needs its source"], (kind, source)
        assert plan_problems(quote(text="Be kind.", quoteOf=kind, source="Ann Lee")) == []
        assert plan_problems(quote(text="Be kind.", quoteOf=f" {kind.title()} ")) == [
            f"s1: a quote of a {kind} needs its source"
        ]
    assert plan_problems(quote(text="Drink water before you sleep.")) == []  # a reminder, not a quote


def test_an_asset_must_be_a_file_under_public() -> None:
    for asset in ("https://example.com/a.jpg", "C:/a.jpg", "/etc/a.jpg", "../README.md", "library/none.jpg"):
        p = load_plan(plan(shots=[shot("s1", sec=6, layers=[{"block": "media.image", "asset": asset}])]))
        assert plan_problems(p) == [f's1: asset "{asset}" is not a file under public/'], asset
    ok = {"block": "media.image", "asset": "library/backgrounds/coastal-road.jpg"}
    assert plan_problems(load_plan(plan(shots=[shot("s1", sec=6, layers=[ok])]))) == []


def test_a_sound_layer_plays_a_sound_file() -> None:
    def problems(**layer: Any) -> list[str]:
        return plan_problems(
            load_plan(plan(shots=[shot("s1", sec=6, layers=[{"block": "fx.sound", **layer}])]))
        )

    assert problems() == ['s1: block "fx.sound" needs an asset']
    image = "library/backgrounds/coastal-road.jpg"
    assert problems(asset=image) == [f's1: asset "{image}" is not a .wav, .mp3, .m4a or .ogg file']
    assert problems(asset="library/sfx/steel-clang.wav") == []


def test_unknown_blocks_are_reported() -> None:
    p = load_plan(plan(shots=[shot("s1", sec=6, layers=[{"block": "legacy.nope"}])]))
    assert plan_problems(p) == ['s1: unknown block "legacy.nope"']


def test_the_studio_speech_rate_matches_node() -> None:
    from studio_api.blocks import SCENE_MIN_SEC
    from studio_api.plan_import import WORDS_PER_SEC

    copy = (Path(__file__).parents[1] / "scripts/studio/copy.mjs").read_text("utf8")
    assert f"export const WORDS_PER_SEC = {WORDS_PER_SEC};" in copy
    assert f"export const SCENE_MIN_SEC = {SCENE_MIN_SEC};" in copy


def test_scene_length_follows_the_studio_rule() -> None:
    from studio_api.blocks import MIN_SEC
    from studio_api.plan_import import scene_seconds

    assert scene_seconds("one two", "end-card") == round(MIN_SEC["end-card"] + 0.2, 2)  # short: the minimum
    assert scene_seconds(" ".join(["word"] * 20), "end-card") == 8.0  # 20 words at 2.5/s
    assert scene_seconds("hi", "nope") == 3.2  # no catalog minimum: SCENE_MIN_SEC + 0.2


def test_a_storyboard_round_trips_with_the_same_hash() -> None:
    from studio_api.models import storyboard_hash
    from studio_api.plan_import import plan_to_storyboard, storyboard_to_plan

    sb = json.loads(FIXTURE.read_text("utf8"))
    p = storyboard_to_plan(sb, aspect="16:9")
    loaded = load_plan(p)  # a valid plan
    assert [s.layers[0].block for s in loaded.shots] == [f"legacy.{s['scene']}" for s in sb["scenes"]]
    assert all(s.dur_sec and s.dur_sec > 0 for s in loaded.shots)
    assert storyboard_hash(plan_to_storyboard(p)) == storyboard_hash(sb)


def test_a_storyboard_without_a_version_key_round_trips() -> None:
    from studio_api.models import storyboard_hash
    from studio_api.plan_import import plan_to_storyboard, storyboard_to_plan

    sb = json.loads(FIXTURE.read_text("utf8"))
    del sb["version"]
    back = plan_to_storyboard(storyboard_to_plan(sb, aspect="9:16"))
    assert "version" not in back and storyboard_hash(back) == storyboard_hash(sb)


@pytest.mark.parametrize("scene", [{"id": 1.0}, {"id": -1}, {"beat": "stakes"}, {"beat": ""}])
def test_ids_and_beats_round_trip(scene: dict[str, Any]) -> None:
    from studio_api.models import Storyboard, storyboard_hash, to_json
    from studio_api.plan_import import plan_to_storyboard, storyboard_to_plan

    sb = json.loads(FIXTURE.read_text("utf8"))
    sb["scenes"][0].update(scene)
    Storyboard.model_validate(sb)  # a storyboard the studio accepts
    p = to_json(load_plan(storyboard_to_plan(sb, aspect="9:16")))  # through the typed plan and back
    back = plan_to_storyboard(p)
    assert storyboard_hash(back) == storyboard_hash(sb)
    if "beat" in scene:
        assert back["scenes"][0]["beat"] == scene["beat"]


def test_a_scene_id_that_is_not_whole_is_refused() -> None:
    from studio_api.plan_import import storyboard_to_plan

    sb = json.loads(FIXTURE.read_text("utf8"))
    sb["scenes"][0]["id"] = 1.5
    with pytest.raises(ValueError, match="whole number"):
        storyboard_to_plan(sb, aspect="9:16")


def test_a_failed_write_leaves_no_plan(tmp_path: Path) -> None:
    from studio_api.plan import import_storyboard

    sb = json.loads(FIXTURE.read_text("utf8"))
    sb["scenes"][0]["say"] = "\ud800"  # an unpaired surrogate: valid JSON, but cannot be written as UTF-8
    path = tmp_path / "storyboard.json"
    path.write_text(json.dumps(sb), "utf8")
    assert import_storyboard(path, None) == 2
    assert sorted(x.name for x in tmp_path.iterdir()) == ["storyboard.json"]  # no plan.json, no temp file


def test_an_edited_voice_line_reaches_the_storyboard() -> None:
    from studio_api.plan_import import plan_to_storyboard, storyboard_to_plan

    sb = json.loads(FIXTURE.read_text("utf8"))
    p = storyboard_to_plan(sb, aspect="9:16")
    p["shots"][0]["say"] = "New line."
    p["shots"][0]["layers"][0]["block"] = "legacy.stat"
    scene = plan_to_storyboard(p)["scenes"][0]
    assert scene["say"] == "New line." and scene["scene"] == "stat"  # the block name is the scene type


@pytest.mark.parametrize(
    "change",
    [
        lambda shot: shot["layers"].append({"block": "legacy.stat"}),  # two layers
        lambda shot: shot.update(id="s2"),  # not numeric
        lambda shot: shot.update(id="01"),  # would clash with "1"
        lambda shot: shot.update(id="²"),  # isdigit() but not int()
        lambda shot: shot.update(layers=[]),
        lambda shot: shot["layers"][0]["params"].update(say="x"),  # params clash with the shot
    ],
)
def test_export_refuses_what_a_storyboard_cannot_hold(change: Any) -> None:
    from studio_api.plan_import import plan_to_storyboard, storyboard_to_plan

    p = storyboard_to_plan(json.loads(FIXTURE.read_text("utf8")), aspect="9:16")
    change(p["shots"][0])
    with pytest.raises(ValueError, match=r"storyboard scene|must not hold"):
        plan_to_storyboard(p)


def test_import_takes_the_storyboards_aspect_and_fails_cleanly(tmp_path: Path) -> None:
    sb = tmp_path / "storyboard.json"
    data = json.loads(FIXTURE.read_text("utf8"))
    sb.write_text(json.dumps(data), "utf8")
    run = [sys.executable, "-m", "studio_api.plan", "import", str(sb)]
    assert subprocess.run(run, capture_output=True).returncode == 0
    plan_json = json.loads((tmp_path / "plan.json").read_text("utf8"))
    assert plan_json["format"]["aspect"] == data["story"]["format"] == "16:9"
    (tmp_path / "plan.json").rename(tmp_path / "plan.v0.json")
    data["story"]["format"] = ""  # no aspect: the studio builds 16:9
    sb.write_text(json.dumps(data), "utf8")
    (tmp_path / "project.json").write_text('{"format": "9:16"}', "utf8")  # not what compose reads
    assert subprocess.run(run, capture_output=True).returncode == 0
    assert json.loads((tmp_path / "plan.json").read_text("utf8"))["format"]["aspect"] == "16:9"
    (tmp_path / "plan.json").rename(tmp_path / "plan.v1.json")
    for args in ([str(sb), "16x9"], [str(tmp_path / "missing.json")]):
        out = subprocess.run([*run[:-1], *args], capture_output=True, text=True)
        assert out.returncode == 2 and "cannot import" in out.stdout and "Traceback" not in out.stderr
    assert not (tmp_path / "plan.json").exists()


def test_import_writes_plan_json_and_never_overwrites(tmp_path: Path) -> None:
    sb = tmp_path / "storyboard.json"
    sb.write_text(FIXTURE.read_text("utf8"), "utf8")
    run = [sys.executable, "-m", "studio_api.plan", "import", str(sb)]
    usage = subprocess.run([sys.executable, "-m", "studio_api.plan", "nope"], capture_output=True, text=True)
    assert "import <storyboard.json>" in usage.stdout
    assert subprocess.run(run, capture_output=True).returncode == 0
    first = (tmp_path / "plan.json").read_text("utf8")
    load_plan(json.loads(first))
    again = subprocess.run(run, capture_output=True, text=True)
    assert again.returncode == 2 and "exists" in again.stdout
    assert (tmp_path / "plan.json").read_text("utf8") == first


def test_storyboard_command_prints_the_plans_storyboard(tmp_path: Path) -> None:
    from studio_api.models import storyboard_hash
    from studio_api.plan_import import storyboard_to_plan

    sb = json.loads(FIXTURE.read_text("utf8"))
    path = tmp_path / "plan.json"
    path.write_text(json.dumps(storyboard_to_plan(sb, aspect="16:9")), "utf8")
    run = [sys.executable, "-m", "studio_api.plan", "storyboard"]
    out = subprocess.run([*run, str(path)], capture_output=True, text=True, encoding="utf8")
    assert out.returncode == 0, out.stdout
    assert storyboard_hash(json.loads(out.stdout)) == storyboard_hash(sb)
    path.write_text(json.dumps(plan(shots=[shot("s1", sec=6)])), "utf8")  # "s1" is not a scene id
    bad = subprocess.run([*run, str(path)], capture_output=True, text=True)
    assert bad.returncode == 2 and "cannot export" in bad.stdout


def test_script_step_finds_python_from_another_folder(tmp_path: Path) -> None:
    script = (
        "import {planStoryboard} from './scripts/studio/videoscript.mjs';"
        "console.log(planStoryboard(process.argv[1]).scenes.length)"
    )
    from studio_api.plan_import import storyboard_to_plan

    path = tmp_path / "plan.json"
    sb = json.loads(FIXTURE.read_text("utf8"))
    path.write_text(json.dumps(storyboard_to_plan(sb, aspect="16:9")), "utf8")
    module = (Path(__file__).parents[1] / "scripts/studio/videoscript.mjs").as_uri()
    out = subprocess.run(
        [
            "node",
            "--input-type=module",
            "-e",
            script.replace("./scripts/studio/videoscript.mjs", module),
            str(path),
        ],
        capture_output=True,
        text=True,
        cwd=tmp_path,  # not the repo: planStoryboard must run Python from the repo root itself
    )
    assert out.returncode == 0, out.stderr
    assert out.stdout.strip() == str(len(sb["scenes"]))


def test_a_shot_shows_one_text_channel_slam_or_karaoke() -> None:
    both = [
        {"block": "bg.paper"},
        {"block": "type.kinetic", "params": {"text": "Cool"}},
        {"block": "caption.karaoke"},
    ]
    shots = [shot("s1", layers=both), shot("s2", layers=both[:2]), shot("s3", layers=[both[0], both[2]])]
    assert [p for p in plan_problems(load_plan(plan(shots=shots))) if "karaoke" in p] == [
        "s1: slam text and karaoke captions on one shot; keep one"
    ]
