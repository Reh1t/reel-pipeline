"""Load Chatterbox (the one place that knows what its watermark library is missing)."""

import importlib.util
import sys
from importlib.resources import files
from types import ModuleType
from typing import Any


def _supply_pkg_resources() -> None:
    # resemble-perth finds its model file with pkg_resources, which setuptools 82 removed; without it Chatterbox
    # stops with "'NoneType' object is not callable". Older setuptools still has it, but also open security alerts.
    if "pkg_resources" not in sys.modules and importlib.util.find_spec("pkg_resources") is None:
        stub = ModuleType("pkg_resources")
        stub.resource_filename = lambda package, name: str(files(package) / name)
        sys.modules["pkg_resources"] = stub


def load_chatterbox(device: str) -> Any:
    _supply_pkg_resources()
    from chatterbox.tts import ChatterboxTTS

    return ChatterboxTTS.from_pretrained(device=device)


if __name__ == "__main__":  # python pipeline/chatterbox_voice.py --check
    _supply_pkg_resources()
    _supply_pkg_resources()  # a second load in one run must work too
    from pkg_resources import resource_filename

    assert resource_filename("email", "mime").replace("\\", "/").endswith("email/mime")
    print("chatterbox_voice self-check ok")
