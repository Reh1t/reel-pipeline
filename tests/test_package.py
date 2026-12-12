import tomllib
from pathlib import Path

import studio_api


def test_version_matches_pyproject() -> None:
    pyproject = tomllib.loads((Path(__file__).parents[1] / "pyproject.toml").read_text("utf8"))
    assert studio_api.__version__ == pyproject["project"]["version"]
