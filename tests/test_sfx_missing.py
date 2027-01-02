"""pipeline/sfx.py --missing (#584): only absent library sounds are made; published ones keep their bytes."""

import importlib
from pathlib import Path

import pytest

PIPELINE = Path(__file__).parents[1] / "pipeline"


def test_missing_mode_keeps_published_sounds(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    for dep in ("numpy", "scipy", "soundfile"):  # the media Python; the studio's dev env skips this
        pytest.importorskip(dep)
    monkeypatch.syspath_prepend(str(PIPELINE))
    sfx = importlib.import_module("sfx")
    monkeypatch.setattr(sfx, "SFX_DIR", tmp_path / "sfx")
    monkeypatch.setattr(sfx, "MUSIC_DIR", tmp_path / "music")
    published = tmp_path / "sfx" / "pop.wav"
    published.parent.mkdir()
    published.write_bytes(b"published")
    made = sfx.ensure_sfx_pack(force=False)
    assert published.read_bytes() == b"published" and published not in made
    assert (tmp_path / "sfx" / "steel-clang.wav").is_file()
    assert not list(tmp_path.rglob("*.part"))  # each sound is written whole, then renamed into place
