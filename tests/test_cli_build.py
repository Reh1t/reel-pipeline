import shutil
from pathlib import Path

import pytest

from studio_api.cli_build import begin, end
from studio_api.models import ProjectState, Storyboard, load, storyboard_hash
from studio_api.service import Service
from studio_api.store import IllegalTransition

FIXTURE = Path(__file__).parent / "fixtures" / "tally-demo"
P = "tally-demo"

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="the storyboard checks run in node")


def service(tmp_path: Path) -> Service:
    shutil.copytree(FIXTURE, tmp_path / P)
    return Service(tmp_path)


def test_a_cli_build_is_logged_like_an_api_build(tmp_path: Path) -> None:
    s = service(tmp_path)
    s.request_approval(P, "agent", "mcp")
    s.approve(P, storyboard_hash(load(Storyboard, tmp_path / P / "storyboard.json")), "", "human", "http")
    run_id = begin(s, P)
    assert s.store.state(P) == ProjectState.BUILDING
    end(s, P, run_id, 0)
    assert s.store.state(P) == ProjectState.BUILT
    assert [e.command for e in s.store.events(P)][-2:] == ["start_build", "finish_build"]


def test_a_cli_build_of_an_unapproved_storyboard_is_refused_and_logged(tmp_path: Path) -> None:
    s = service(tmp_path)
    with pytest.raises(IllegalTransition):
        begin(s, P)
    last = s.store.events(P)[-1]
    assert (last.command, last.accepted, last.surface) == ("start_build", False, "cli")


def test_a_build_left_building_by_a_killed_process_is_ended_by_the_next_begin(tmp_path: Path) -> None:
    s = service(tmp_path)
    s.request_approval(P, "agent", "mcp")
    s.approve(P, storyboard_hash(load(Storyboard, tmp_path / P / "storyboard.json")), "", "human", "http")
    begin(s, P)  # the process dies here: no end
    assert s.store.state(P) == ProjectState.BUILDING
    begin(s, P)
    commands = [e.command for e in s.store.events(P) if e.accepted][-3:]
    assert commands == ["start_build", "fail_build", "start_build"]
