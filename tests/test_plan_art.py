"""pipeline/plan_art.py: what a plan asks to be drawn, the key colour, the cut-out and the ground line."""

import importlib
import json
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


def test_draw_uses_the_cache_and_redraws_a_lost_picture(
    art: ModuleType, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    runs: list[str] = []

    class Comfy:  # ComfyUI stand-in: each run "saves" one picture
        def __enter__(self) -> "Comfy":
            return self

        def __exit__(self, *_: object) -> None:
            return None

        def run_workflow(self, graph: str) -> str:
            runs.append(graph)
            return graph

        def free_vram(self) -> None:
            return None

    def saved(_: str, __: str) -> list[Path]:
        (tmp_path / "out.png").write_bytes(b"raw")
        return [tmp_path / "out.png"]

    fake = ModuleType("assets")
    fake.ComfySession = Comfy  # type: ignore[attr-defined]
    fake._normalize_image_spec = lambda spec, _ar: spec  # type: ignore[attr-defined]
    fake._flux_graph = lambda _spec, prefix: prefix  # type: ignore[attr-defined]
    fake._collect_saved_files = saved  # type: ignore[attr-defined]
    monkeypatch.setitem(sys.modules, "assets", fake)
    monkeypatch.setattr(art, "ROOT", tmp_path)
    monkeypatch.setattr(art, "ART_DIR", tmp_path / "public" / "build" / "art")
    monkeypatch.setattr(art, "_cut_out", lambda _src, dst: (dst.write_bytes(b"cut"), 1.5)[1])
    piece = {"id": "pump", "kind": "image", "prompt": "a red water pump"}
    plan = tmp_path / "plan.json"
    layer = {"block": "world.cutaway", "params": {"add": [piece]}}
    plan.write_text(json.dumps({"shots": [{"layers": [layer]}]}))

    out = json.loads(art.draw(plan).read_text("utf8"))  # a miss: drawn once
    got = out["shots"][0]["layers"][0]["params"]["add"][0]
    assert len(runs) == 1 and got["ar"] == 1.5 and (tmp_path / "public" / got["src"]).exists()
    art.draw(plan)  # a hit: ComfyUI is not asked again
    assert len(runs) == 1
    (tmp_path / "public" / got["src"]).unlink()  # the .json stays, its picture is gone
    art.draw(plan)
    assert len(runs) == 2 and (tmp_path / "public" / got["src"]).exists()
