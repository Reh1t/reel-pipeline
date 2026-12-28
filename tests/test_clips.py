"""pipeline/clips.py: a clip from outside public/ is staged where the renderer looks for it."""

import importlib
from pathlib import Path
from types import ModuleType

import pytest

PIPELINE = Path(__file__).parents[1] / "pipeline"


@pytest.fixture
def clips(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> ModuleType:
    monkeypatch.syspath_prepend(str(PIPELINE))
    module = importlib.import_module("clips")
    public = tmp_path / "public"
    monkeypatch.setattr(module, "PUBLIC_DIR", public)
    monkeypatch.setattr(module, "CLIPS_DIR", public / "build" / "clips")
    monkeypatch.setattr(module, "CACHE_JSON", public / "build" / "clips" / ".cache.json")
    return module


def test_a_staged_clip_is_at_the_path_it_returns(clips: ModuleType, tmp_path: Path) -> None:
    shot = tmp_path / "mine" / "My shot.png"
    shot.parent.mkdir()
    shot.write_bytes(b"png")
    ref = clips.prepare_media_ref(str(shot))
    assert ref.startswith("build/clips/")
    assert (clips.PUBLIC_DIR / ref).read_bytes() == b"png"  # staticFile(ref) opens this file
    assert clips.prepare_media_ref(str(shot)) == ref  # from the cache
    assert clips.prepare_media_ref(ref) == ref  # a second run over the resolved script finds it again
