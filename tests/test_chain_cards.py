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


def test_with_a_world_a_fix_edits_the_picture_and_a_danger_is_drawn_in() -> None:
    c = card(
        add=[
            {
                "id": "wall",
                "thing": "brick wall",
                "icon": "brick-wall",
                "where": "ground",
            },
            {"id": "rain", "thing": "rain cloud", "icon": "waves", "where": "sky", "role": "danger"},
        ],
        framings=[{"target": "wall", "mark": "arrow"}, {"target": "rain"}, {"target": "wide"}],
    )
    lines = ["But rain comes. So you build a wall. It holds."]
    fixes = ["build a brick wall"]
    shots = card_shots(lines, [c], ["fix"], 3.2, world="a backyard with a house", fixes=fixes)
    first, rain, wide = (
        next(x for x in s["layers"] if x["block"] == "world.cutaway")["params"] for s in shots
    )
    assert first["backdropPrompt"].startswith("a backyard with a house")
    # "But rain comes." shows the rain; "So you build a wall." shows the wall being built, as it is said
    assert first["threat"] == {"id": "rain", "prompt": "Show this going wrong in the picture: rain cloud"}
    assert "edits" not in first and "add" not in first  # no cut-out stickers: the danger is drawn in
    assert rain["edits"] == [
        {"id": "wall", "prompt": "Show this next step done in the picture: So you build a wall."}
    ]
    assert first["camera"]["focus"] == "rain"  # the art step points each camera at what its shot changed
    assert rain["camera"]["focus"] == "wall" and rain["camera"]["w"] < wide["camera"]["w"]
    assert not {"threat", "edits", "backdropPrompt"} & wide.keys()  # carried forward


def test_a_spot_is_freed_when_its_piece_leaves() -> None:
    rain = Piece(id="rain", thing="rain", icon="cloud-rain", where="ground", role="danger")
    spots: dict[str, tuple[float, float]] = {}
    place({"wall": WALL, "rain": rain}, spots)
    place(settle({"wall": WALL, "rain": rain}), spots)
    assert "rain" not in spots and "wall" in spots


def test_removing_and_adding_one_id_replaces_the_piece() -> None:
    steel = {"id": "wall", "thing": "steel wall", "icon": "brick-wall", "where": "ground"}
    fixed = repair(card(add=[steel], remove=["wall"], framings=[{"target": "wall"}]), {"wall": WALL})
    assert apply(fixed, {"wall": WALL})["wall"].thing == "steel wall"


def test_an_empty_label_points_with_an_arrow_instead() -> None:
    fixed = repair(card(framings=[{"target": "wall", "mark": "label", "label": " "}]), {"wall": WALL})
    assert fixed.framings[0].mark == "arrow"


def test_sentences_do_not_split_after_titles_or_before_small_letters() -> None:
    assert sentences("Dr. Lee fixes it. Then rain comes.", 2) == ["Dr. Lee fixes it.", "Then rain comes."]
    assert sentences("Wait... what? The wall holds.", 3) == ["Wait... what?", "The wall holds."]
    assert sentences("雨が来る。壁が守る。", 2) == ["雨が来る。", "壁が守る。"]
    assert sentences("It rains. then it floods.", 2) == ["It rains.", "then it floods."]
    assert sentences("Use U.S. steel. Good.", 3) == ["Use U.S. steel.", "Good."]
    assert sentences("Plan B. Then plan C.", 2) == ["Plan B.", "Then plan C."]
    assert sentences("「行こう。」と彼は言った。次へ進む。", 3) == [
        "「行こう。」",
        "と彼は言った。",
        "次へ進む。",
    ]
    assert len(sentences("बारिश आती है। दीवार बचाती है।", 2)) == 2
    assert sentences("Meet at 5 p.m. tomorrow. Then dig.", 3) == ["Meet at 5 p.m. tomorrow.", "Then dig."]
    assert len(sentences("المطر يأتي. الجدار يحمي.", 2)) == 2
    assert len(sentences("بارش آتی ہے۔ دیوار بچاتی ہے۔", 2)) == 2  # noqa: RUF001
    assert len(sentences("Идёт дождь. Стена держит.", 2)) == 2


def test_a_label_that_breaks_the_brief_every_try_is_not_drawn(tmp_path: Path) -> None:
    base = chain_model("build-chain")

    def model(r: dict[str, Any]) -> Any:
        out = base(r)
        if r["step"].startswith("card."):  # a number the brief never gave, on every try
            out["framings"][0] |= {"mark": "label", "label": "99% wall"}
        return out

    d = v2(tmp_path, format="build-chain", seconds=60)
    run(d, model, limit=80)
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    assert "99%" not in json.dumps(plan["shots"]) and "99%" in json.dumps(plan)  # left out, and noted


def test_a_replaced_piece_can_be_framed() -> None:
    c = card(
        remove=["wall"],
        add=[{"id": "wall", "thing": "steel wall", "icon": "brick-wall", "where": "ground"}],
        framings=[{"target": "wall"}],
    )
    assert ledger_problems(c, {"wall": WALL}) == []
    assert repair(c, {"wall": WALL}).framings[0].target == "wall"


def test_the_fix_is_drawn_on_the_sentence_that_tells_it() -> None:
    from studio_api.chain_cards import _fix_part

    payoff = ["Congratulations, you built a reinforced door.", "It holds."]
    assert _fix_part(payoff, "reinforce the door", danger=False) == 0  # no danger: the first may tell it
    line = ["But the lip blocks drainage.", "Water pools by the wood.", "So you cut slots. Water drains."]
    assert _fix_part(line, "cut slots so water drains", danger=True) == 2
    assert _fix_part(["But it floods.", "Water.", "Water."], "water", danger=True) == 2  # a tie: the later
