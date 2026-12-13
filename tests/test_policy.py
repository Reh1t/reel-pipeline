import json
import shutil
from pathlib import Path

import pytest

from studio_api.models import Storyboard, load, storyboard_hash
from studio_api.policy import RULES, Policy, evaluate, hue_name, load_policy
from studio_api.service import ROOT, CheckResult, Service, StudioError

FIXTURE = Path(__file__).parent / "fixtures" / "tally-demo"
P = "tally-demo"
POLICY = {
    "policy_version": 1,
    "rules": [
        {"id": "claims.must_cite_research", "severity": "block", "message": "Numbers need a source."},
        {"id": "claims.forbidden_phrases", "severity": "block", "message": "Banned claim.",
         "brands": {"glow": ["never leaves", "accurate", "diagnose", "guaranteed"]}},
        {"id": "brand.palette", "severity": "block", "message": "Off-brand colour.",
         "brands": {"nollaframe": ["blue", "yellow", "orange", "brown", "red"]}},
        {"id": "length.max_seconds", "severity": "warn", "message": "Too long.", "max": 60},
        {"id": "scene.max_words", "severity": "warn", "message": "Too many words.", "max": 30},
    ],
}  # fmt: skip


def sb() -> Storyboard:
    return load(Storyboard, FIXTURE / "storyboard.json")


def facts(unsourced: list[dict[str, object]] | None = None, est: float = 30, words: int = 10) -> CheckResult:
    return CheckResult.model_validate(
        {"errors": [], "warnings": [], "gaps": [], "blockers": [], "unsourced": unsourced or [],
         "est_sec": est, "words": [{"scene": 1, "n": words}]}
    )  # fmt: skip


def with_scene(**changes: object) -> Storyboard:
    data = json.loads((FIXTURE / "storyboard.json").read_text("utf8"))
    data["scenes"][0].update(changes)
    return Storyboard.model_validate(data)


def verdicts_of(rule: str, board: Storyboard, brand: str = "", check: CheckResult | None = None) -> list[str]:
    found = evaluate(Policy.model_validate(POLICY), board, brand, check or facts())
    return [f"{v.verdict}:{v.subject}" for v in found if v.rule_id == rule]


def test_every_number_needs_a_source() -> None:
    assert verdicts_of("claims.must_cite_research", sb()) == ["pass:storyboard"]
    found = verdicts_of("claims.must_cite_research", sb(), check=facts([{"scene": 1, "text": "73"}]))
    assert found == ["block:scene 1"]


def test_forbidden_phrases_are_per_brand_and_whole_words() -> None:
    claim = with_scene(say="Guaranteed results for your skin.")
    assert verdicts_of("claims.forbidden_phrases", claim, "Glow") == ["block:scene 1"]
    assert verdicts_of("claims.forbidden_phrases", claim, "Tally") == ["pass:storyboard"]
    assert verdicts_of("claims.forbidden_phrases", with_scene(say="Reads it accurately."), "Glow") == [
        "pass:storyboard"
    ]
    on_screen = with_scene(screen={"line": "Never leaves your phone"})
    assert verdicts_of("claims.forbidden_phrases", on_screen, "glow") == ["block:scene 1"]


@pytest.mark.parametrize(
    ("hex_", "name"),
    [("#ff0000", "red"), ("#ff8800", "orange"), ("#8b4513", "brown"), ("#ffd400", "yellow"),
     ("#3B82F6", "blue"), ("#22c55e", "green"), ("#6b7280", None), ("#fff", None), ("#111111", None)],
)  # fmt: skip
def test_hue_names(hex_: str, name: str | None) -> None:
    assert hue_name(hex_) == name


def test_the_palette_rule_reads_on_screen_colours_for_its_brand() -> None:
    blue = with_scene(screen={"line": "Hi", "chip": {"color": "#3B82F6"}})
    assert verdicts_of("brand.palette", blue, "NollaFrame") == ["block:scene 1"]
    assert verdicts_of("brand.palette", blue, "Glow") == ["pass:storyboard"]
    gray = with_scene(screen={"line": "Hi", "chip": {"color": "#333333"}})
    assert verdicts_of("brand.palette", gray, "NollaFrame") == ["pass:storyboard"]


def test_length_and_word_limits_warn() -> None:
    assert verdicts_of("length.max_seconds", sb(), check=facts(est=75)) == ["warn:storyboard"]
    assert verdicts_of("scene.max_words", sb(), check=facts(words=40)) == ["warn:scene 1"]
    assert verdicts_of("scene.max_words", sb(), check=facts(words=12)) == ["pass:storyboard"]


def test_the_repo_policy_loads_and_names_only_known_rules() -> None:
    policy = load_policy(ROOT / "policy.yaml")
    assert policy.policy_version >= 1 and {r.id for r in policy.rules} <= set(RULES)
    with pytest.raises(ValueError):
        Policy.model_validate(
            {"policy_version": 1, "rules": [{"id": "no.such", "severity": "warn", "message": ""}]}
        )


# The service enforces the policy and logs each verdict with its version.

pytestmark = pytest.mark.skipif(shutil.which("node") is None, reason="the storyboard checks run in node")


def make(tmp_path: Path, brand: str = "", policy: dict[str, object] = POLICY) -> Service:
    shutil.copytree(FIXTURE, tmp_path / P)
    project = json.loads((tmp_path / P / "project.json").read_text("utf8"))
    (tmp_path / P / "project.json").write_text(json.dumps({**project, "brand": brand}), "utf8")
    (tmp_path / "policy.yaml").write_text(json.dumps(policy), "utf8")  # JSON is YAML
    return Service(tmp_path, policy_path=tmp_path / "policy.yaml")


def test_a_blocked_edit_names_the_rule_and_version(tmp_path: Path) -> None:
    service = make(tmp_path, brand="Glow")
    with pytest.raises(StudioError) as exc:
        service.edit_scene(P, 1, {"say": "Guaranteed glow in a week."}, "agent", "mcp")
    assert exc.value.code == "POLICY_BLOCK"
    last = service.store.events(P)[-1]
    assert not last.accepted
    assert last.payload["policy"] == {
        "version": 1,
        "verdicts": [{"rule_id": "claims.forbidden_phrases", "policy_version": 1, "verdict": "block",
                      "subject": "scene 1", "scene": 1, "detail": '"guaranteed" in the voice line'}],
    }  # fmt: skip


def test_a_warning_does_not_block_but_is_on_the_record(tmp_path: Path) -> None:
    service = make(tmp_path)
    long_line = " ".join(["word"] * 35)
    service.edit_scene(P, 1, {"say": long_line}, "agent", "mcp")
    last = service.store.events(P)[-1]
    assert last.accepted
    assert [v["rule_id"] for v in last.payload["policy"]["verdicts"]] == ["scene.max_words"]  # type: ignore[index, call-overload, union-attr]


def test_request_approval_is_blocked_by_any_scene(tmp_path: Path) -> None:
    service = make(tmp_path, brand="NollaFrame")
    data = json.loads((tmp_path / P / "storyboard.json").read_text("utf8"))
    data["scenes"][3]["screen"] = {"line": "Hi", "accent": {"color": "#ff0000"}}
    (tmp_path / P / "storyboard.json").write_text(json.dumps(data), "utf8")
    with pytest.raises(StudioError) as exc:
        service.request_approval(P, "agent", "mcp")
    assert exc.value.code == "POLICY_BLOCK" and "scene 4" in exc.value.message
    assert service.store.state(P).value == "drafting"


def test_a_policy_edit_applies_from_then_on_and_leaves_past_events_alone(tmp_path: Path) -> None:
    service = make(tmp_path, brand="Glow")
    service.request_approval(P, "agent", "mcp")
    sb_hash = storyboard_hash(load(Storyboard, tmp_path / P / "storyboard.json"))
    service.approve(P, sb_hash, "", "human", "http")
    before = (tmp_path / P / "events.jsonl").read_text("utf8")
    stricter = {**POLICY, "policy_version": 2, "rules": [
        *POLICY["rules"],  # type: ignore[list-item]
        {"id": "claims.forbidden_phrases", "severity": "block", "message": "Banned.",
         "brands": {"glow": ["receipts"]}},
    ]}  # fmt: skip
    (tmp_path / "policy.yaml").write_text(json.dumps(stricter), "utf8")
    with pytest.raises(StudioError) as exc:
        service.start_build(P, "k1", "agent", "mcp")
    assert exc.value.code == "POLICY_BLOCK"
    assert (tmp_path / P / "events.jsonl").read_text("utf8").startswith(before)  # history untouched
    assert service.store.events(P)[-1].payload["policy"]["version"] == 2  # type: ignore[index, call-overload]
    service.store.verify_chain(P)


def test_explain_policy_lists_every_rule_with_its_verdict(tmp_path: Path) -> None:
    out = make(tmp_path).explain_policy(P)
    assert out["policy_version"] == 1
    assert {v["rule_id"] for v in out["verdicts"]} == {r["id"] for r in POLICY["rules"]}  # type: ignore[index, union-attr]


def test_brand_keys_in_any_case_add_up_and_duplicate_yaml_keys_are_refused(tmp_path: Path) -> None:
    both = {**POLICY, "rules": [{"id": "claims.forbidden_phrases", "severity": "block", "message": "",
                                 "brands": {"Glow": ["diagnose"], "glow": ["guaranteed"]}}]}  # fmt: skip
    found = evaluate(Policy.model_validate(both), with_scene(say="We diagnose it."), "glow", facts())
    assert [v.verdict for v in found] == ["block"]
    dupes = tmp_path / "policy.yaml"
    dupes.write_text("policy_version: 1\nrules: []\npolicy_version: 2\n", "utf8")
    with pytest.raises(ValueError, match="policy_version"):
        load_policy(dupes)


def test_an_edit_answers_for_its_own_scene_and_the_whole_storyboard(tmp_path: Path) -> None:
    short = {**POLICY, "rules": [*POLICY["rules"], {"id": "length.max_seconds", "severity": "block",
                                                   "message": "", "max": 1}]}  # type: ignore[list-item]  # fmt: skip
    service = make(tmp_path, brand="NollaFrame")
    data = json.loads((tmp_path / P / "storyboard.json").read_text("utf8"))
    data["scenes"][3]["screen"] = {"line": "Hi", "accent": {"color": "#ff0000"}}
    (tmp_path / P / "storyboard.json").write_text(json.dumps(data), "utf8")
    # scene 4's red is not scene 1's concern
    service.edit_scene(P, 1, {"say": "Tally reads receipts."}, "agent", "mcp")
    (tmp_path / "policy.yaml").write_text(json.dumps(short), "utf8")
    with pytest.raises(StudioError, match=r"length\.max_seconds"):
        service.edit_scene(P, 1, {"say": "Tally reads receipts fast."}, "agent", "mcp")
