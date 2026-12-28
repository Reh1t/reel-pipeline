import json
from pathlib import Path
from typing import Any

import pytest
from test_plan import FINDINGS, STORY  # pytest puts tests/ on sys.path

from studio_api.blocks import MIN_SEC
from studio_api.plan import load_plan, problem_list
from studio_api.sequences import SEQUENCES, Sequence, expand, load_library, pick_variant

SEQ = {
    "id": "demo",
    "title": "Demo",
    "fits": ["proof"],
    "variants": [
        {"id": v, "shots": [{"slot": f"s{i}", "block": "legacy.stat", "durBeats": 4} for i in range(3)]}
        for v in "abc"
    ],
}


def write(tmp: Path, *seqs: dict[str, Any]) -> Path:
    for i, s in enumerate(seqs):
        (tmp / f"{i}.json").write_text(json.dumps(s), "utf8")
    return tmp


def test_seed_library_loads() -> None:
    assert len(SEQUENCES) >= 6
    for seq in SEQUENCES.values():
        assert 2 <= len(seq.variants) <= 3
        for v in seq.variants:
            for s in v.shots:  # at 120 bpm (0.5 s a beat) every shot is long enough for its scene
                assert s.dur_beats * 0.5 >= MIN_SEC.get(s.block.removeprefix("legacy."), 0), (seq.id, v.id)


@pytest.mark.parametrize(
    ("change", "error"),
    [
        ({"variants": SEQ["variants"][:1]}, "at least 2"),
        ({"variants": [SEQ["variants"][0], SEQ["variants"][0]]}, "variant ids"),
        ({"fits": ["intro"]}, "fits"),
        (
            {
                "variants": [
                    {
                        **SEQ["variants"][0],
                        "shots": [{**SEQ["variants"][0]["shots"][0], "camera": "zoom"}] * 3,
                    }
                ]
            },
            "camera",
        ),
    ],
)
def test_sequence_model_refuses(change: dict[str, Any], error: str) -> None:
    with pytest.raises(ValueError, match=error):
        Sequence.model_validate({**SEQ, **change})


def test_library_refuses_duplicates_and_unknown_blocks(tmp_path: Path) -> None:
    with pytest.raises(ValueError, match='duplicate sequence id "demo"'):
        load_library(write(tmp_path, SEQ, SEQ))
    bad = json.loads(json.dumps(SEQ))
    bad["variants"][1]["shots"][0]["block"] = "legacy.nope"
    other = tmp_path / "other"
    other.mkdir()
    with pytest.raises(ValueError, match=r'demo/b: unknown block "legacy\.nope"'):
        load_library(write(other, bad))


def test_pick_variant_is_seeded_and_avoids_recent() -> None:
    seq = Sequence.model_validate(SEQ)
    assert {pick_variant(seq, 7, []) for _ in range(5)} == {pick_variant(seq, 7, [])}
    assert len({pick_variant(seq, n, []) for n in range(30)}) == 3  # the seed spreads the choice
    assert pick_variant(seq, 7, ["demo/a", "demo/b"]) == "c"
    assert pick_variant(seq, 7, ["demo/b", "demo/a", "demo/c", "demo/b"]) == "a"  # all recent: the least


def plan(shots: list[dict[str, Any]]) -> dict[str, Any]:
    return {
        "project": "p",
        "format": {"aspect": "9:16"},
        "music": {"bpm": 120},
        "findings": FINDINGS,
        "story": STORY,
        "shots": shots,
    }


def test_expand_gives_plan_shots() -> None:
    seq = next(iter(SEQUENCES.values()))
    v = seq.variants[0]
    slots = {s.slot: {"line": f"{s.slot} text"} for s in v.shots}
    shots = expand(seq.id, v.id, slots)
    assert [s["sequence"] for s in shots] == [f"{seq.id}/{v.id}"] * len(v.shots)
    assert [s["camera"] for s in shots] == [s.camera for s in v.shots]
    assert shots[0]["layers"][0]["params"]["line"] == f"{v.shots[0].slot} text"
    assert problem_list(load_plan(plan(shots)), length=False) == []
    with pytest.raises(ValueError, match="slot"):
        expand(seq.id, v.id, {**slots, "extra": {}})
    with pytest.raises(KeyError):
        expand(seq.id, "zz", slots)


def test_unknown_sequence_is_a_problem() -> None:
    layers = [{"block": "legacy.stat"}]
    shots = [
        {"id": "1", "durSec": 3, "layers": layers, "sequence": "nope/a"},
        {"id": "2", "durSec": 3, "layers": layers, "sequence": f"{next(iter(SEQUENCES))}/zz"},
    ]
    kinds = [(shot, kind) for shot, kind, _ in problem_list(load_plan(plan(shots)), length=False)]
    assert kinds == [("1", "unknown-sequence"), ("2", "unknown-sequence")]


def test_library_error_names_the_file(tmp_path: Path) -> None:
    (tmp_path / "typo.json").write_text(json.dumps({**SEQ, "fits": ["intro"]}), "utf8")
    with pytest.raises(ValueError, match=r"^typo\.json: "):
        load_library(tmp_path)


def test_a_shot_can_carry_fixed_layers_under_its_slot_block(tmp_path: Path) -> None:
    seq = {**SEQ, "styles": ["doodle"]}
    seq["variants"] = [
        {"id": v, "shots": [{**s, "layers": [{"block": "bg.paper"}]} for s in x["shots"]]}
        for v, x in zip("abc", SEQ["variants"], strict=True)
    ]
    lib = load_library(write(tmp_path, seq))
    assert lib["demo"].styles == ["doodle"] and lib["demo"].variants[0].shots[0].layers[0].block == "bg.paper"
    bad = {
        **seq,
        "variants": [
            {"id": v, "shots": [{**s, "layers": [{"block": "bg.nope"}]} for s in x["shots"]]}
            for v, x in zip("abc", SEQ["variants"], strict=True)
        ],
    }
    with pytest.raises(ValueError, match=r'unknown block "bg\.nope"'):
        load_library(write(tmp_path, bad))


@pytest.mark.parametrize("style", ["doodle", "stickman", "silhouette"])
def test_each_2d_style_covers_every_beat_with_varied_sequences(style: str) -> None:
    mine = [s for s in SEQUENCES.values() if style in s.styles]
    for role in ("hook", "proof", "payoff", "close"):
        assert any(role in s.fits for s in mine), (style, role)
    for s in mine:
        assert len(s.variants) >= 2
        for v in s.variants:  # a background under each slot, the words on top
            assert all(x.layers and x.layers[0].block.startswith("bg.") for x in v.shots), (s.id, v.id)
            cap = [
                x for x in v.shots[0].over if x.block == "caption.karaoke"
            ]  # the first shot carries the line
            assert cap and cap[0].params["wordsPerLine"] == 3, (s.id, v.id)


def test_when_every_variant_is_recent_the_least_recent_one_comes_back() -> None:
    seq = SEQUENCES["doodle-explain"]  # two variants
    a, b = (f"{seq.id}/{v.id}" for v in seq.variants)
    assert pick_variant(seq, 1, [a, b]) == seq.variants[0].id
    assert pick_variant(seq, 1, [a, b, a]) == seq.variants[1].id
