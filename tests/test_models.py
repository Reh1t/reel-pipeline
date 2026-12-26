import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest
from pydantic import ValidationError

from studio_api.models import (
    SCHEMA_DIR,
    Approval,
    Project,
    Storyboard,
    _js_float,
    json_schemas,
    load,
    storyboard_hash,
    to_json,
)

ROOT = Path(__file__).parents[1]
FIXTURE = Path(__file__).parent / "fixtures" / "tally-demo"
TALLY_HASH = "e2d55dafe9a25560"  # storyboardHash() of the fixture, computed by Node


def node_hash(data: Any) -> str:
    script = (
        "import {storyboardHash} from './scripts/studio/storyboard.mjs';"
        "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(storyboardHash(JSON.parse(s))))"
    )
    out = subprocess.run(
        ["node", "--input-type=module", "-e", script],
        input=json.dumps(data),
        capture_output=True,
        text=True,
        encoding="utf8",
        cwd=ROOT,
        check=True,
    )
    return out.stdout.strip()


def raw(name: str) -> dict[str, Any]:
    data: dict[str, Any] = json.loads((FIXTURE / name).read_text("utf8"))
    return data


def test_files_load_and_round_trip_unchanged() -> None:
    # A storyboard written back must be identical, or its approval hash no longer matches.
    assert to_json(load(Storyboard, FIXTURE / "storyboard.json")) == raw("storyboard.json")
    assert to_json(load(Project, FIXTURE / "project.json")) == raw("project.json")


def test_hash_matches_the_approval_hash_node_writes() -> None:
    sb = load(Storyboard, FIXTURE / "storyboard.json")
    assert storyboard_hash(sb) == storyboard_hash(raw("storyboard.json")) == TALLY_HASH


@pytest.mark.skipif(shutil.which("node") is None, reason="needs node")
@pytest.mark.parametrize(
    "data",
    [
        {"b": 1, "a": [2.0, 2.5, -0.0001, 1e21]},  # number formatting
        {"é": "naïve — “quotes” \\ / \n\t", "emoji": "🎬"},  # escaping, non-ASCII
        {"nested": {"z": None, "y": True, "x": [{}, []]}},
    ],
)
def test_hash_matches_node_on_edge_cases(data: dict[str, Any]) -> None:
    assert storyboard_hash(data) == node_hash(data)


def test_unknown_keys_are_rejected() -> None:
    data = raw("storyboard.json")
    data["scenes"][0]["surprise"] = 1
    with pytest.raises(ValidationError, match="surprise"):
        Storyboard.model_validate(data)


def test_object_3d_fields_load_and_round_trip() -> None:
    sb = raw("storyboard.json")
    sb["scenes"][0]["model"] = "mascot"
    assert to_json(Storyboard.model_validate(sb)) == sb
    project = raw("project.json")
    project["models"] = [
        {"id": "mascot", "file": "motion/lumic/mascot.glb", "pivot": [0, 1, 0], "parts": ["head"]}
    ]
    assert to_json(Project.model_validate(project)) == project


def test_storyboard_without_version_is_v1_and_stays_without_it() -> None:
    data = raw("storyboard.json")
    del data["version"]
    sb = Storyboard.model_validate(data)
    assert sb.version == 1
    assert "version" not in to_json(sb)


def test_approval_is_by_a_human_or_a_delegated_agent_and_warnings_is_a_count() -> None:
    ok = {
        "approvedAt": "2026-12-06T08:38:22.723Z",
        "hash": TALLY_HASH,
        "notes": "",
        "warnings": 2,
        "gaps": [],
    }
    assert Approval.model_validate(ok).approved_by == "human"
    assert Approval.model_validate({**ok, "approvedBy": "agent"}).approved_by == "agent"  # under a delegation
    with pytest.raises(ValidationError):
        Approval.model_validate({**ok, "approvedBy": "system"})
    with pytest.raises(ValidationError):
        Approval.model_validate({**ok, "warnings": []})


def test_committed_schemas_match_the_models() -> None:
    # Fails when a model changes without `python -m studio_api.models` regenerating studio_api/schema/.
    for file, schema in json_schemas().items():
        assert json.loads((SCHEMA_DIR / file).read_text("utf8")) == schema, f"{file} is stale"


@pytest.mark.skipif(shutil.which("node") is None, reason="needs node")
def test_float_text_matches_javascript() -> None:
    values = [
        0.0,
        -0.0,
        2.0,
        2.5,
        1e21,
        1e20,
        123456789012345680000.0,
        1e-5,
        1e-6,
        1e-7,
        0.1,
        -3.25e-9,
        5e300,
    ]
    script = (
        "let s='';process.stdin.on('data',d=>s+=d)"
        ".on('end',()=>console.log(JSON.stringify(JSON.parse(s).map(String))))"
    )
    js = json.loads(
        subprocess.run(
            ["node", "-e", script], input=json.dumps(values), capture_output=True, text=True, check=True
        ).stdout
    )
    assert [_js_float(v) for v in values] == js


@pytest.mark.skipif(shutil.which("node") is None, reason="needs node")
def test_key_order_matches_javascript_outside_the_basic_plane() -> None:
    # JS sorts keys by UTF-16 code units, so an emoji (surrogate pair) sorts before U+E000.
    data = {"\ue000": 1, "😀": 2, "a": 3}
    assert storyboard_hash(data) == node_hash(data)


def test_fractional_target_length_from_the_review_page_loads() -> None:
    data = raw("storyboard.json")
    data["story"]["targetSec"] = 40.5  # the review page saves whatever number is typed
    sb = Storyboard.model_validate(data)
    assert to_json(sb) == data
    data["story"]["targetSec"] = 40
    assert to_json(Storyboard.model_validate(data))["story"]["targetSec"] == 40  # stays an int


def test_project_with_the_intake_options_node_writes_loads_and_round_trips() -> None:
    # createProject (scripts/studio/project.mjs) adds these when the user sets them.
    data = raw("project.json") | {"format": "9:16", "seconds": 20, "footageVolume": 0.6, "storyFormat": "x"}
    assert to_json(Project.model_validate(data)) == data
