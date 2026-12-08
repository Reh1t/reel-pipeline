"""Fail before rendering if any AI asset spec has no resolved file.

  python scripts/qa/preflight.py [public/build/video.resolved.json]

Every aiImage / aiVideo / wallpaperAiImage / mascotAiImage / orbAiVideo in the resolved script
must have its target field (as assets.py binds it) pointing at a file under public/. Without this,
a scene silently falls back to its CSS drawing: on 2026-12-05 a re-voiced build rendered flat
cartoon clouds and a blank Preview window instead of the FLUX/LTX assets, and nothing flagged it.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "public"


def targets(node: dict) -> list[tuple[str, str]]:
    """(spec key, resolved field) pairs, mirroring assets._walk_ai_refs."""
    t = node.get("type")
    img = ("backgroundImage" if t in ("sky-opener", "sky-rail", "mascot-orb")
           else "previewImage" if t == "customizer-split" else "image")
    vid = "src" if t == "clip" or "kind" in node else "backgroundVideo"
    pairs = [("aiImage", img), ("wallpaperAiImage", "wallpaperImage"), ("mascotAiImage", "mascotImage"),
             ("aiVideo", vid), ("orbAiVideo", "orbVideo")]
    return [(k, f) for k, f in pairs if node.get(k)]


def walk(node, where: str, problems: list[str]) -> None:
    if isinstance(node, list):
        for i, item in enumerate(node):
            walk(item, f"{where}[{i}]", problems)
        return
    if not isinstance(node, dict):
        return
    for key, field in targets(node):
        val = node.get(field)
        if not val:
            problems.append(f"{where}: {key} is set but '{field}' was never resolved (asset step skipped?)")
        elif not (PUBLIC / str(val)).is_file():
            problems.append(f"{where}: {field} -> public/{val} does not exist")
    for k, v in node.items():
        if k not in ("aiImage", "wallpaperAiImage", "mascotAiImage", "aiVideo", "orbAiVideo"):
            walk(v, f"{where}.{k}", problems)


def main() -> None:
    path = Path(sys.argv[1]) if len(sys.argv) > 1 else PUBLIC / "build" / "video.resolved.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    problems: list[str] = []
    for i, scene in enumerate(data.get("scenes", [])):
        walk(scene, f"scene {i + 1} ({scene.get('type')})", problems)
    if problems:
        print("PREFLIGHT FAILED — the render would fall back to CSS placeholders:")
        for p in problems:
            print("  -", p)
        sys.exit(1)
    print(f"Preflight OK: every AI asset in {path.name} resolves to a file.")


if __name__ == "__main__":
    main()
