"""pipeline/plan_art.py: what a plan asks to be drawn, the key colour, the cut-out and the ground line."""

import importlib
import sys
from pathlib import Path
from types import ModuleType

import pytest

PIPELINE = Path(__file__).parents[1] / "pipeline"
GREEN, WHITE, GREY, SKY, LAWN, SOIL = (
    (0, 250, 0),
    (255, 255, 255),
    (128, 128, 128),
    (120, 180, 240),
    (90, 170, 60),
    (150, 95, 55),
)


@pytest.fixture
def art(monkeypatch: pytest.MonkeyPatch) -> ModuleType:
    monkeypatch.syspath_prepend(str(PIPELINE))
    monkeypatch.delitem(sys.modules, "plan_art", raising=False)
    return importlib.import_module("plan_art")


def test_the_art_a_plan_asks_for_is_found_once_per_prompt(art: ModuleType) -> None:
    piece = {"id": "arch", "kind": "image", "prompt": "a concrete arch", "h": 200}
    plan = {
        "shots": [
            {
                "layers": [
                    {"block": "world.cutaway", "params": {"backdropPrompt": "a backyard", "add": [piece]}}
                ]
            },
            {"layers": [{"block": "world.cutaway", "params": {"pieces": [dict(piece)]}}]},
            {"layers": [{"block": "bg.solid", "params": {"prompt": "not art"}}]},
        ]
    }
    jobs = art.jobs(plan)
    assert sorted((j.kind, j.prompt) for j in jobs) == [
        ("backdrop", "a backyard"),
        ("prop", "a concrete arch"),
    ]
    assert len(next(j for j in jobs if j.kind == "prop").targets) == 2  # both places get the same picture


def test_a_green_thing_is_drawn_on_magenta(art: ModuleType) -> None:
    assert art.key_colour("a green oak tree") == "magenta"
    assert art.key_colour("a red water pump") == "green"
    assert all(art.key_colour(p) == "magenta" for p in ("two trees", "potted plants", "bushes", "a fern"))


def test_the_key_comes_from_the_border_and_enclosed_gaps_go_white_stays(art: ModuleType) -> None:
    row = [GREEN, GREY, GREEN, WHITE, GREEN]  # a grey arch with a green gap, then a white fridge
    img = [list(row) for _ in range(3)]
    img[0] = [GREEN] * 5
    key = art.border_colour(img)
    assert key == GREEN
    alpha = [[art.alpha(p, key) for p in r] for r in img]
    assert alpha[1] == [0, 255, 0, 255, 0]


def test_the_ground_line_is_where_the_lawn_meets_the_soil(art: ModuleType) -> None:
    rows = [[SKY] * 8] * 4 + [[LAWN] * 8] * 2 + [[SOIL] * 8] * 4
    assert art.ground_at(rows) == pytest.approx(0.6)
    assert art.ground_at([[SKY] * 8] * 10) == 0.45  # no soil found: the default
    dark, sand = (70, 50, 40), (240, 215, 170)
    assert art.ground_at([[SKY] * 8] * 5 + [[dark] * 8] * 5) == 0.5
    assert art.ground_at([[SKY] * 8] * 5 + [[sand] * 8] * 5) == 0.5


def test_light_dark_and_glowing_key_greens_all_go_and_magenta_works_the_same(art: ModuleType) -> None:
    for bg in [
        (170, 240, 150),
        (20, 90, 20),
        (120, 255, 60),
        (210, 255, 190),
    ]:  # a glow, a shadow, a gradient
        assert art.alpha(bg, GREEN) == 0, bg
    for kept in [WHITE, GREY, (200, 60, 40), (30, 30, 30), (230, 200, 150)]:  # white, grey, red, ink, sand
        assert art.alpha(kept, GREEN) == 255, kept
    magenta = (250, 0, 250)
    assert (
        art.alpha((255, 150, 255), magenta) == 0 and art.alpha((60, 160, 60), magenta) == 255
    )  # a green tree
    assert art.despill((120, 250, 100), GREEN) == (120, 120, 100)
    assert art.despill((200, 90, 180), magenta) == (110, 90, 90)
    assert (
        art.alpha((255, 150, 200), magenta) == 255 and art.alpha((150, 50, 200), magenta) == 255
    )  # pink, purple


def test_the_camera_finds_where_an_edit_landed(art: ModuleType) -> None:
    before = [[SOIL] * 40 for _ in range(70)]
    after = [list(r) for r in before]
    for y in range(40, 50):  # a grey wall drawn low on the right
        for x in range(25, 35):
            after[y][x] = GREY
    fx, fy = art.changed_at(before, after)
    assert abs(fx - 30 / 40) < 0.05 and abs(fy - 45 / 70) < 0.05
    assert art.changed_at(before, before) is None
    x, y = art.world_point((0.75, 0.6), {"backdropW": 1400, "backdropAr": 0.5, "groundAt": 0.4})
    assert (x, y) == (350, 560)  # 1400 wide, 2800 tall, ground at 40%


def test_focus_cameras_take_the_point_and_unknown_ones_the_centre(art: ModuleType) -> None:
    cam = {"focus": "wall", "x": 0, "y": 0, "w": 700}
    params = {
        "camera": dict(cam),
        "moves": [{"at": 1, **cam}, {"at": 2, "focus": "gone", "x": 0, "y": 0, "w": 500}],
    }
    plan = {"shots": [{"layers": [{"block": "world.cutaway", "params": params}]}]}
    art.aim(plan, {"wall": (350, 560)})
    assert params["camera"] == {"x": 350, "y": 560, "w": 700}
    assert params["moves"] == [{"at": 1, "x": 350, "y": 560, "w": 700}, {"at": 2, "x": 0, "y": 0, "w": 500}]


def test_a_build_step_is_asked_for_as_a_change_to_what_is_drawn(art: ModuleType) -> None:
    ask = art.draw_prompt("Dig deeper to reach cool earth", ["a square pit in the soil"], "a backyard")
    assert (
        "Dig deeper to reach cool earth" in ask and "a square pit in the soil" in ask and "a backyard" in ask
    )
    on_shore = art.draw_prompt("Raise the sea wall", [], "a fishing village on a stormy shore")
    assert "nothing built yet" in on_shore and "soil" not in on_shore  # the story's place, not a set of ours


def test_a_threat_is_drawn_for_its_shot_and_a_fix_stays(art: ModuleType) -> None:
    worlds = [
        {"backdropPrompt": "a beach house"},
        {"threat": {"id": "storm", "prompt": "waves hit the stilts"}},
        {"edits": [{"id": "wall", "prompt": "a sea wall"}]},
    ]
    plan = {"shots": [{"layers": [{"block": "world.cutaway", "params": p}]} for p in worlds]}
    assert [(k, e["id"]) for _, k, e in art._edits(plan)] == [("threat", "storm"), ("fix", "wall")]


def test_the_judge_reads_a_false_written_as_text(art: ModuleType, monkeypatch: pytest.MonkeyPatch) -> None:
    replies = iter([{"changed": "a wall"}, {"matches": "false"}])
    monkeypatch.setattr(art, "_ask", lambda *a, **k: next(replies))
    assert art.judge(Path("a.png"), Path("b.png"), "a wall") is False


def test_the_changed_share_counts_only_what_visibly_changed(art: ModuleType, tmp_path: Path) -> None:
    image = pytest.importorskip("PIL.Image")  # the media venv has Pillow; the studio_api env may not
    a, b = tmp_path / "a.png", tmp_path / "b.png"
    image.new("RGB", (10, 10), (100, 100, 100)).save(a)
    im = image.new("RGB", (10, 10), (105, 100, 100))  # a redraw's faint shift everywhere
    im.paste((200, 50, 50), (0, 0, 5, 10))  # and a real change on the left half
    im.save(b)
    assert art.changed_share(a, b) == 0.5


def test_the_judge_takes_only_a_real_yes(art: ModuleType, monkeypatch: pytest.MonkeyPatch) -> None:
    for said, ok in [(True, True), ("yes", True), (None, False), ("maybe", False), (False, False)]:
        replies = iter([{"changed": "a wall"}, {"matches": said}])
        monkeypatch.setattr(art, "_ask", lambda *a, r=replies, **k: next(r))
        assert art.judge(Path("a.png"), Path("b.png"), "a wall") is ok


def test_changes_without_an_id_or_prompt_are_skipped(art: ModuleType) -> None:
    world = {
        "edits": [{"id": "wall", "prompt": "a wall"}, {"prompt": "no id"}, "text"],
        "threat": {"id": "x"},
    }
    plan = {"shots": [{"layers": [{"block": "world.cutaway", "params": world}]}]}
    assert [e["id"] for _, _, e in art._edits(plan)] == ["wall"]


def test_an_unknown_focus_takes_the_centre(art: ModuleType) -> None:
    p = {"camera": {"focus": "nope", "x": 300, "y": 90, "w": 600}, "moves": ["focus", {"focus": "wall"}]}
    art.aim({"shots": [{"layers": [{"params": p}]}]}, {"wall": (10, 20)})
    assert (p["camera"]["x"], p["camera"]["y"]) == (0, 0) and p["moves"][1] == {"x": 10, "y": 20}
