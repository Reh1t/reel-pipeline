"""The sequence library: directed multi-shot patterns the local writer picks from (critique 2, C1).

A small local model cannot direct, so it does not combine blocks freely. It picks a sequence that fits a story
beat, and fills the sequence's named slots. Each sequence has variants; `pick_variant` chooses one by seed and
skips the variants used in the creator's last videos, so two videos differ even when the writer chooses alike.
The library lives in `sequences/*.json` at the repo root, written by people.
"""

from __future__ import annotations

import random
from pathlib import Path
from typing import Any, Literal

from pydantic import Field, JsonValue, model_validator

from studio_api.blocks import BLOCKS
from studio_api.models import Positive, _File

LIBRARY = Path(__file__).parents[1] / "sequences"


# As SceneTransitionType and CameraMotion in src/types.ts, so a typo fails on load. "cut" (the plan's default)
# stands for its "none": one spelling for no transition.
Transition = Literal[
    "cut", "dissolve", "pop", "whip-up", "whip-left", "zoom", "white-flash", "orb-zoom", "macro-pull",
    "blur-swipe",
]  # fmt: skip
Camera = Literal["none", "push", "push-fast", "pull", "float", "punch"]
Style = Literal["product", "doodle", "silhouette", "stickman", "flat"]  # the look a sequence is drawn in


class SeqLayer(_File):
    block: str
    params: dict[str, JsonValue] = Field(default_factory=dict)


class SeqShot(_File):
    slot: str  # the name the writer fills, e.g. "headline", "product"
    block: str  # a block id from the registry: the layer the writer fills, drawn over `layers`
    layers: list[SeqLayer] = Field(default_factory=list)  # fixed layers under it: background, character, prop
    over: list[SeqLayer] = Field(default_factory=list)  # fixed layers over it, e.g. caption.karaoke
    dur_beats: Positive
    transition_in: Transition = "cut"
    camera: Camera = "none"  # the camera move inside the shot; with transition_in it carries the continuity
    params: dict[str, JsonValue] = Field(default_factory=dict)  # defaults under the slot values


class Variant(_File):
    id: str
    shots: list[SeqShot] = Field(min_length=3, max_length=8)

    @model_validator(mode="after")
    def _unique_slots(self) -> Variant:
        if len({s.slot for s in self.shots}) != len(self.shots):
            raise ValueError(f"variant {self.id}: slot names must be unique")
        return self


class Sequence(_File):
    schema_version: Literal[1] = 1  # files without one are v1
    id: str
    title: str
    fits: list[Literal["hook", "proof", "payoff", "close"]] = Field(min_length=1)  # story beats it can serve
    styles: list[Style] = Field(default=["product"], min_length=1)  # briefs of these styles may use it
    variants: list[Variant] = Field(min_length=2)

    @model_validator(mode="after")
    def _unique_variants(self) -> Sequence:
        if len({v.id for v in self.variants}) != len(self.variants):
            raise ValueError(f"sequence {self.id}: variant ids must be unique")
        return self


def load_library(folder: Path = LIBRARY) -> dict[str, Sequence]:
    """Every sequence in `folder`, by id; ValueError names each duplicate id or unknown block."""
    out: dict[str, Sequence] = {}
    problems: list[str] = []
    for path in sorted(folder.glob("*.json")):
        try:
            seq = Sequence.model_validate_json(path.read_text("utf8"))
        except ValueError as e:  # pydantic's error names the field, not the file
            raise ValueError(f"{path.name}: {e}") from e
        if seq.id in out:
            problems.append(f'{path.name}: duplicate sequence id "{seq.id}"')
        out[seq.id] = seq
        problems += [
            f'{path.name}: {seq.id}/{v.id}: unknown block "{b}"'
            for v in seq.variants
            for s in v.shots
            for b in [s.block, *(x.block for x in [*s.layers, *s.over])]
            if b not in BLOCKS
        ]
    if problems:
        raise ValueError("; ".join(problems))
    return out


SEQUENCES = load_library()


def pick_variant(sequence: Sequence, seed: int | str, recent: list[str]) -> str:
    """A variant id: the same seed gives the same choice; variants in `recent` ("seq/variant" ids from the
    creator's last 10 videos, oldest first) are skipped; when every variant is in it, the least recent one."""
    ids = [f"{sequence.id}/{v.id}" for v in sequence.variants]
    fresh = [i for i in ids if i not in recent]
    if not fresh:
        return min(ids, key=lambda i: max(n for n, r in enumerate(recent) if r == i)).split("/", 1)[1]
    return random.Random(f"{seed}/{sequence.id}").choice(fresh).split("/", 1)[1]


def expand(sequence_id: str, variant_id: str, slots: dict[str, dict[str, JsonValue]]) -> list[dict[str, Any]]:
    """Plan shot dicts for one variant, each slot's values over the shot's default params.

    Shot ids are "<sequence>-<slot>": a plan that uses one sequence twice must rename them (plan_problems
    reports the duplicates). KeyError for an unknown sequence or variant; ValueError for an unknown slot.
    """
    variant = {v.id: v for v in SEQUENCES[sequence_id].variants}[variant_id]
    extra = set(slots) - {s.slot for s in variant.shots}
    if extra:
        raise ValueError(f"{sequence_id}/{variant_id} has no slot {sorted(extra)}")
    return [
        {
            "id": f"{sequence_id}-{s.slot}",
            "sequence": f"{sequence_id}/{variant_id}",
            "durBeats": s.dur_beats,
            "transitionIn": s.transition_in,
            "camera": s.camera,
            "layers": [
                *(x.model_dump(by_alias=True) for x in s.layers),
                {"block": s.block, "params": {**s.params, **slots.get(s.slot, {})}},
                *(x.model_dump(by_alias=True) for x in s.over),
            ],
        }
        for s in variant.shots
    ]


def known(sequence: str) -> bool:
    """Whether a plan shot's "<id>/<variant>" names a sequence variant in the library."""
    seq_id, _, variant_id = sequence.partition("/")
    return seq_id in SEQUENCES and any(v.id == variant_id for v in SEQUENCES[seq_id].variants)
