"""The block registry: every block id a plan layer may name.

The studio's catalog scenes as `legacy.<scene>` blocks (plus `legacy.new`, a scene still to be built), so an
imported storyboard is a valid plan, and the new blocks in src/plan/blocks.json (shared with the renderer).
"""

from __future__ import annotations

import json
from pathlib import Path

CATALOG = Path(__file__).parents[1] / "scripts" / "studio" / "scene-catalog.json"
SHARED = Path(__file__).parents[1] / "src" / "plan" / "blocks.json"  # also read by src/plan/blocks.tsx


_SCENES = json.loads(CATALOG.read_text("utf8"))["scenes"]
_NEW = json.loads(SHARED.read_text("utf8"))["blocks"]
NEW_BLOCKS: tuple[str, ...] = tuple(b["id"] for b in _NEW)
# blocks that show a layer's asset (media.image): plan_problems wants one
NEEDS_ASSET: frozenset[str] = frozenset(b["id"] for b in _NEW if b.get("needsAsset"))
# the file types a block's asset may be (fx.sound: sounds), when the block names them
ASSET_TYPES: dict[str, tuple[str, ...]] = {
    b["id"]: tuple(b["assetTypes"]) for b in _NEW if b.get("assetTypes")
}
BLOCKS: frozenset[str] = frozenset({f"legacy.{s['id']}" for s in _SCENES} | {"legacy.new"} | set(NEW_BLOCKS))
SCENE_MIN_SEC = 3.0  # as scripts/studio/copy.mjs: a scene's shortest render when the catalog gives none
MIN_SEC: dict[str, float] = {s["id"]: s["minSec"] for s in _SCENES if "minSec" in s}
SCENES: dict[str, dict[str, object]] = {s["id"]: s for s in _SCENES}  # what each legacy block shows
# The text params a diagram draws (`draws` in blocks.json): 1 for a text, a list's most entries.
# blocks.tsx gives the renderer the same.
DRAWS: dict[str, dict[str, int]] = {b["id"]: b["draws"] for b in _NEW if "draws" in b}
