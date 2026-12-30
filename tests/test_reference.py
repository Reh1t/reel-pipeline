"""scripts/research/reference.py: which references are links, and the form yt-dlp gets them in."""

import importlib
import sys
from pathlib import Path
from types import ModuleType

import pytest

RESEARCH = Path(__file__).parents[1] / "scripts" / "research"


@pytest.fixture
def reference(monkeypatch: pytest.MonkeyPatch) -> ModuleType:
    breakdown = ModuleType("breakdown")  # needs the media packages, and is not used by this step
    breakdown.__dict__["analyze"] = None
    monkeypatch.setitem(sys.modules, "breakdown", breakdown)
    monkeypatch.syspath_prepend(str(RESEARCH))
    monkeypatch.delitem(sys.modules, "reference", raising=False)
    module = importlib.import_module("reference")
    monkeypatch.setitem(sys.modules, "reference", module)  # taken out again after the test
    return module


@pytest.mark.parametrize(
    ("source", "link"),
    [
        ("https://example.com/v?id=aB", "https://example.com/v?id=aB"),
        ("HTTPS://WWW.Example.COM/Watch?v=aB", "https://www.example.com/Watch?v=aB"),  # only the site's name
        ("Http://example.com", "http://example.com"),
        ("clips/https.mp4", None),
        ("C:/clips/a.mp4", None),
    ],
)
def test_a_link_in_capitals_is_a_link(reference: ModuleType, source: str, link: str | None) -> None:
    assert reference.as_link(source) == link
