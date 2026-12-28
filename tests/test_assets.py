"""pipeline/assets.py: generated images fit the canvas the renderer uses."""

import importlib
from pathlib import Path
from typing import Any

import pytest

PIPELINE = Path(__file__).parents[1] / "pipeline"


@pytest.mark.parametrize(
    ("script", "portrait"),
    [({}, True), ({"aspect": "9:16"}, True), ({"aspect": "16:9"}, False)],
)
def test_images_have_the_shape_of_the_canvas(
    monkeypatch: pytest.MonkeyPatch, script: dict[str, Any], portrait: bool
) -> None:
    """A script with no aspect renders on the 9:16 canvas (getCanvasDimensions in src/theme.ts)."""
    monkeypatch.syspath_prepend(str(PIPELINE))
    assets = importlib.import_module("assets")
    made: list[dict[str, Any]] = []
    normalize = assets._normalize_image_spec
    monkeypatch.setattr(
        assets, "_normalize_image_spec", lambda raw, aspect: made.append(normalize(raw, aspect)) or made[-1]
    )
    scene = {"type": "object-line", "objectAiImage": "a clay box"}
    assets.prepare_script_assets({**script, "scenes": [scene]}, dry_run=True)
    assert [spec["height"] > spec["width"] for spec in made] == [portrait]
