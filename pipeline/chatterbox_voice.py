"""Load Chatterbox (the one place that knows what its watermark library is missing)."""

import importlib.util
import sys
from importlib.machinery import ModuleSpec
from importlib.resources import files
from types import ModuleType
from typing import Any
from unittest import mock


def _supply_pkg_resources() -> None:
    # resemble-perth finds its model file with pkg_resources, which setuptools 82 removed; without it Chatterbox
    # stops with "'NoneType' object is not callable". Older setuptools still has it, but also open security alerts.
    if importlib.util.find_spec("pkg_resources") is None:
        stub = ModuleType("pkg_resources")
        stub.__spec__ = ModuleSpec("pkg_resources", None)  # so a later find_spec() finds it
        stub.resource_filename = lambda package, name: str(files(package) / name)
        sys.modules["pkg_resources"] = stub


def load_chatterbox(device: str) -> Any:
    _supply_pkg_resources()
    from chatterbox.tts import ChatterboxTTS

    return ChatterboxTTS.from_pretrained(device=device)


if __name__ == "__main__":  # python pipeline/chatterbox_voice.py --check
    with mock.patch("importlib.util.find_spec", return_value=None):  # as if setuptools were 82 or newer
        _supply_pkg_resources()
    _supply_pkg_resources()  # a second load in one run must work too
    from pkg_resources import resource_filename

    assert sys.modules["pkg_resources"].__spec__.loader is None, "the stand-in was not used"
    assert resource_filename("email", "mime").replace("\\", "/").endswith("email/mime")
    print("chatterbox_voice self-check ok")
