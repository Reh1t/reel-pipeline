"""Storyboard videos are 9:16 or 16:9 in the API as in the CLI; square is only for plan videos (#477)."""

import re
from pathlib import Path

import pytest

from studio_api.service import STORYBOARD_ASPECTS, Service, StudioError

FORMATS_MJS = Path(__file__).parent.parent / "scripts" / "studio" / "formats.mjs"


def test_the_api_and_the_cli_keep_the_same_storyboard_formats() -> None:
    found = re.search(r"STORYBOARD_ASPECTS = \[([^\]]*)\]", FORMATS_MJS.read_text(encoding="utf-8"))
    assert found, "scripts/studio/formats.mjs exports STORYBOARD_ASPECTS"
    assert tuple(re.findall(r'"([^"]+)"', found[1])) == STORYBOARD_ASPECTS


def test_a_square_storyboard_is_refused_before_anything_runs(tmp_path: Path) -> None:
    service = Service(tmp_path, node="no-node-here")  # refused before the CLI would run
    with pytest.raises(StudioError, match=r"square \(1:1\) is only for plan videos"):
        service.create_project("", "facts", "", "agent", "mcp", aspect="1:1")
