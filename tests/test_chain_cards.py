"""Shot cards and the world ledger (#590): code keeps the world; a card only states its change."""

import json
from itertools import pairwise
from pathlib import Path
from typing import Any

from test_write import run
from test_write_brief import v2
from test_write_chain import chain_model

from studio_api.chain_cards import (
    Card,
    Piece,
    apply,
    camera,
    card_shots,
    framing_layers,
    ledger_problems,
    place,
    repair,
    sentences,
    settle,
)
from studio_api.plan import load_plan, plan_problems

WALL = Piece(id="wall", thing="brick wall", icon="brick-wall", where="ground")


def card(**kw: Any) -> Card:
    return Card.model_validate({"framings": [{"target": "wide"}], **kw})


def test_a_card_may_only_use_what_the_world_has() -> None:
    ledger = {"wall": WALL}
    ok = card(
        add=[{"id": "pump", "thing": "pump", "icon": "fuel", "where": "under"}], framings=[{"target": "pump"}]
    )
    assert ledger_problems(ok, ledger) == []
    bad = card(
        add=[{"id": "wall", "thing": "wall", "icon": "brick-wall", "where": "ground"}],
        remove=["roof"],
        framings=[{"target": "roof"}, {"target": "wall", "mark": "label", "label": "four words are here"}],
    )
    assert ledger_problems(bad, ledger) == [
        'remove "roof": no such piece',
        'frame "roof": no such piece; use one listed, one you add, or "wide"',
    ]
    fixed = repair(bad, ledger)  # the wall it has is not added again; the label is cut
    assert fixed.add == [] and fixed.remove == [] and [f.target for f in fixed.framings] == ["wide", "wall"]
    assert fixed.framings[1].label == "four words are"
    gone = card(remove=["wall"], framings=[{"target": "wall"}])  # removed this line: not framed after
    assert ledger_problems(gone, ledger) and apply(gone, ledger) == {}


def test_each_framing_says_its_sentence_and_centres_its_target() -> None:
    assert sentences("But rain comes. So you dig. Then it holds.", 2) == [
        "But rain comes.",
        "So you dig. Then it holds.",
    ]
    c = card(
        add=[{"id": "wall", "thing": "brick wall", "icon": "brick-wall", "where": "ground"}],
        framings=[{"target": "wall", "mark": "arrow"}, {"target": "wide"}],
    )
    shots = card_shots(["But rain comes. So you build a wall."], [c], ["fix"], 3.2)
    assert [s["say"] for s in shots] == ["But rain comes.", "So you build a wall."]
    icon = next(x for x in shots[0]["layers"] if x["block"] == "prop.icon")["params"]
    assert (icon["x"], icon["y"]) == (0.5, 0.5) and icon["at"] > 0  # framed in the centre, popping in
    wide = next(x for x in shots[1]["layers"] if x["block"] == "prop.icon")["params"]
    assert wide["size"] < icon["size"] and wide["at"] == 0  # the same piece, from further away
    assert any(x["block"] == "fx.doodle" and x["params"]["kind"] == "arrow" for x in shots[0]["layers"])


def test_a_piece_keeps_its_spot_and_people_are_stickmen() -> None:
    ledger = {"wall": WALL, "you": Piece(id="you", thing="person", icon="user", where="left")}
    spots: dict[str, tuple[float, float]] = {}
    place(ledger, spots)
    first = dict(spots)
    place({**ledger, "pump": Piece(id="pump", thing="pump", icon="fuel", where="ground")}, spots)
    assert {k: spots[k] for k in first} == first and spots["pump"] != spots["wall"]
    layers = framing_layers(ledger, spots, card().framings[0], set())
    assert {x["block"] for x in layers} >= {"char.stickman", "prop.icon", "caption.karaoke"}


def test_a_chain_plan_frames_one_world_and_renders(tmp_path: Path) -> None:
    d = v2(tmp_path, format="build-chain", seconds=60)
    done, _ = run(d, chain_model("build-chain"), limit=40)
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    assert plan_problems(load_plan(plan)) == [] and done["problems"] == [], done["problems"]
    seconds = sum(s["durSec"] for s in plan["shots"])
    moves = sum(len(x["params"].get("moves", [])) for s in plan["shots"] for x in s["layers"])
    assert (len(plan["shots"]) + moves) / seconds * 10 >= 4  # a new framing about every 2 s: a cut or a move
    worlds = [x["params"] for s in plan["shots"] for x in s["layers"] if x["block"] == "world.cutaway"]
    assert len(worlds) == len(plan["shots"]) and worlds[0]["backdropPrompt"]  # one drawn world throughout
    assert sum(len(p.get("edits", [])) for p in worlds) > len(worlds[0].get("edits", []))  # the picture grew


def test_a_danger_passes_after_its_line_and_the_wide_view_fits_the_set() -> None:
    flood = Piece(id="flood", thing="flood", icon="waves", where="under", role="danger")
    world = {"wall": WALL, "flood": flood}
    assert settle(world) == {"wall": WALL}
    many = {f"w{k}": Piece(id=f"w{k}", thing="wall", icon="brick-wall", where="ground") for k in range(6)}
    spots: dict[str, tuple[float, float]] = {}
    place(many, spots)
    xs = sorted(x for x, _ in spots.values())
    assert all(b - a >= 0.14 for a, b in pairwise(xs))  # no two pieces overlap
    x, _, z = camera(card().framings[0], many, spots)
    assert z < 1 and all(0 < 0.5 + (px - x) * z < 1 for px in xs)  # every piece in the wide view


def test_with_a_world_a_fix_edits_the_picture_and_a_danger_pops_in() -> None:
    c = card(
        add=[
            {
                "id": "wall",
                "thing": "brick wall",
                "icon": "brick-wall",
                "where": "ground",
                "look": "build a brick wall along the pit's left side",
            },
            {"id": "rain", "thing": "rain cloud", "icon": "waves", "where": "sky", "role": "danger"},
        ],
        framings=[{"target": "wall", "mark": "arrow"}, {"target": "rain"}, {"target": "wide"}],
    )
    lines = ["But rain comes. So you build a wall. It holds."]
    shots = card_shots(lines, [c], ["fix"], 3.2, world="a backyard with a house")
    first, rain, wide = (
        next(x for x in s["layers"] if x["block"] == "world.cutaway")["params"] for s in shots
    )
    assert first["backdropPrompt"].startswith("a backyard with a house")
    assert first["edits"] == [{"id": "wall", "prompt": "build a brick wall along the pit's left side"}]
    assert [(p["id"], p["kind"], p["prompt"]) for p in first["add"]] == [("rain", "image", "rain cloud")]
    assert first["camera"]["focus"] == "wall"  # the art step points it at what the edit changed
    assert "focus" not in rain["camera"] and rain["camera"]["w"] < wide["camera"]["w"]
    assert not {"add", "edits", "backdropPrompt"} & (wide.keys() | rain.keys())  # carried forward
