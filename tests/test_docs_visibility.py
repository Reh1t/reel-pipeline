"""Only the public docs leave the machine: everything else in docs/ is private planning."""

import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).parents[1]


def ignored(path: str) -> bool:
    # --no-index: judge the path by the ignore rules alone, whether or not the file exists or is tracked.
    r = subprocess.run(["git", "check-ignore", "-q", "--no-index", path], cwd=ROOT, check=False)
    return r.returncode == 0


@pytest.mark.parametrize(
    "path",
    [
        "docs/ARCHITECTURE.md",
        "docs/WALKTHROUGH.md",
        "docs/REVIEWING_CONTRIBUTIONS.md",
        "docs/adr/0001-server-owns-state.md",
        "docs/templates/brief-2d.md",
    ],
)
def test_public_docs_are_tracked(path: str) -> None:
    assert not ignored(path)
    assert (ROOT / path).is_file()  # in CI's fresh checkout, a public doc left out of the commit fails here


@pytest.mark.parametrize(
    "path", ["docs/SPRINT_PLAN.md", "docs/notes.md", "docs/social-series/EP01.md", "docs/adr-drafts/x.md"]
)
def test_other_docs_stay_private(path: str) -> None:
    assert ignored(path)
