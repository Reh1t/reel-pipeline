"""pipeline/voice_align.py: a script word as the letters the voice says, which the aligner looks for."""

import importlib
import sys
from pathlib import Path
from types import ModuleType

import pytest

PIPELINE = Path(__file__).parents[1] / "pipeline"


@pytest.fixture
def align(monkeypatch: pytest.MonkeyPatch) -> ModuleType:
    for name in ("torch", "torchaudio", "soundfile"):  # too big to install here, and not used by this step
        monkeypatch.setitem(sys.modules, name, ModuleType(name))
    monkeypatch.syspath_prepend(str(PIPELINE))
    monkeypatch.delitem(sys.modules, "voice_align", raising=False)
    module = importlib.import_module("voice_align")
    monkeypatch.setitem(sys.modules, "voice_align", module)  # taken out again after the test
    return module


@pytest.mark.parametrize(
    ("word", "said"),
    [
        ("1,000", "ONE THOUSAND"),  # was ONE ZERO
        ("1,299", "ONE THOUSAND TWO HUNDRED NINETY NINE"),
        ("12,500", "TWELVE THOUSAND FIVE HUNDRED"),
        ("10000", "TEN THOUSAND"),  # was ONE ZERO ZERO ZERO ZERO
        ("250,000", "TWO HUNDRED FIFTY THOUSAND"),
        ("1000", "ONE THOUSAND"),
        ("48", "FORTY EIGHT"),
        ("100%", "ONE HUNDRED PERCENT"),
        ("24/7", "TWENTY FOUR SEVEN"),
        ("state-of-the-art", "STATE OF THE ART"),
        ("5551234", "FIVE FIVE FIVE ONE TWO THREE FOUR"),
        ("1,2", "ONE TWO"),
    ],
)
def test_a_word_becomes_what_the_voice_says(align: ModuleType, word: str, said: str) -> None:
    assert align._word_to_asr_chars(word) == said.replace(" ", "")
