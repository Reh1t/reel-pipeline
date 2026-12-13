"""Guardrails as data: policy.yaml names the rules, their severity and their limits; this module judges a
storyboard against them. Each verdict carries the policy version, so the audit log says which rules applied.
"""

from __future__ import annotations

import colorsys
import re
from collections.abc import Callable, Iterator
from pathlib import Path
from typing import TYPE_CHECKING, Literal

import yaml
from pydantic import BaseModel, JsonValue, field_validator

from studio_api.models import Storyboard

if TYPE_CHECKING:
    from studio_api.service import CheckResult


class Rule(BaseModel):
    id: str
    severity: Literal["block", "warn"]
    message: str
    brands: dict[str, list[str]] = {}  # brand (any case) -> its phrases or colour names
    max: float | None = None

    @field_validator("id")
    @classmethod
    def _known(cls, value: str) -> str:
        if value not in RULES:
            raise ValueError(f"unknown rule {value!r}; known: {', '.join(RULES)}")
        return value


class Policy(BaseModel):
    policy_version: int
    rules: list[Rule]


class Verdict(BaseModel):
    rule_id: str
    policy_version: int
    verdict: Literal["pass", "warn", "block"]
    subject: str  # "storyboard" or "scene N"
    scene: int | None
    detail: str


class _StrictLoader(yaml.SafeLoader):
    """SafeLoader that refuses a repeated key: PyYAML keeps only the last, silently dropping rules."""


def _unique_keys(loader: yaml.SafeLoader, node: yaml.MappingNode) -> dict[object, object]:
    keys = [loader.construct_object(k, deep=True) for k, _ in node.value]
    repeated = sorted({str(k) for k in keys if keys.count(k) > 1})
    if repeated:
        raise ValueError(f"policy.yaml repeats the key(s) {', '.join(repeated)}")
    return loader.construct_mapping(node, deep=True)


_StrictLoader.add_constructor(yaml.resolver.BaseResolver.DEFAULT_MAPPING_TAG, _unique_keys)


def load_policy(path: Path) -> Policy:
    return Policy.model_validate(yaml.load(path.read_text("utf8"), Loader=_StrictLoader))


HEX = re.compile(r"#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b")
HUES = [(15, "red"), (40, "orange"), (70, "yellow"), (170, "green"), (195, "cyan"), (255, "blue"),
        (290, "purple"), (345, "pink"), (360, "red")]  # fmt: skip


def hue_name(hex_: str) -> str | None:
    """The colour family of a hex colour, or None for grays, near-black and near-white."""
    h = hex_.lstrip("#")
    h = "".join(c * 2 for c in h) if len(h) == 3 else h
    hue, light, sat = colorsys.rgb_to_hls(*(int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)))
    if sat < 0.2 or light < 0.1 or light > 0.95:
        return None
    name = next(n for top, n in HUES if hue * 360 < top)
    return "brown" if name == "orange" and light < 0.35 else name


def _strings(value: JsonValue) -> Iterator[str]:
    if isinstance(value, str):
        yield value
    elif isinstance(value, dict):
        for v in value.values():
            yield from _strings(v)
    elif isinstance(value, list):
        for v in value:
            yield from _strings(v)


# Each rule: (rule, storyboard, brand, check facts) -> [(scene or None, detail)] for every breach.
Finding = tuple[int | None, str]


def _must_cite(rule: Rule, sb: Storyboard, brand: str, check: CheckResult) -> list[Finding]:
    return [(u.scene, f"{u.text} is not in the research") for u in check.unsourced]


def _forbidden(rule: Rule, sb: Storyboard, brand: str, check: CheckResult) -> list[Finding]:
    found: list[Finding] = []
    for s in sb.scenes:
        for phrase in rule.brands.get(brand, []):
            word = re.compile(rf"\b{re.escape(phrase)}\b", re.IGNORECASE)
            if word.search(s.say):
                found.append((s.id, f'"{phrase}" in the voice line'))
            elif any(word.search(t) for t in _strings(s.screen)):
                found.append((s.id, f'"{phrase}" on screen'))
    return found


def _palette(rule: Rule, sb: Storyboard, brand: str, check: CheckResult) -> list[Finding]:
    banned = set(rule.brands.get(brand, []))
    return [
        (s.id, f"{c} is {hue_name(c)}")
        for s in sb.scenes
        for t in _strings(s.screen)
        for c in HEX.findall(t)
        if hue_name(c) in banned
    ]


def _max_seconds(rule: Rule, sb: Storyboard, brand: str, check: CheckResult) -> list[Finding]:
    limit = rule.max or 0
    return [(None, f"about {check.est_sec:g}s, over {limit:g}s")] if check.est_sec > limit else []


def _max_words(rule: Rule, sb: Storyboard, brand: str, check: CheckResult) -> list[Finding]:
    limit = rule.max or 0
    return [(w.scene, f"{w.n} words, over {limit:g}") for w in check.words if w.n > limit]


RULES: dict[str, Callable[[Rule, Storyboard, str, CheckResult], list[Finding]]] = {
    "claims.must_cite_research": _must_cite,
    "claims.forbidden_phrases": _forbidden,
    "brand.palette": _palette,
    "length.max_seconds": _max_seconds,
    "scene.max_words": _max_words,
}


def evaluate(policy: Policy, sb: Storyboard, brand: str, check: CheckResult) -> list[Verdict]:
    """One verdict per breach, or one "pass" per rule that found none. Brands match in any case."""
    out: list[Verdict] = []
    for rule in policy.rules:
        brands: dict[str, list[str]] = {}
        for name, items in rule.brands.items():  # "Glow" and "glow" are one brand: keep both lists
            brands.setdefault(name.lower(), []).extend(items)
        rule = rule.model_copy(update={"brands": brands})
        found = RULES[rule.id](rule, sb, brand.lower(), check)
        for scene, detail in found or [(None, "")]:
            out.append(
                Verdict(
                    rule_id=rule.id, policy_version=policy.policy_version,
                    verdict=rule.severity if found else "pass",
                    subject="storyboard" if scene is None else f"scene {scene}", scene=scene, detail=detail,
                )
            )  # fmt: skip
    return out
