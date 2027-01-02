"""Draws a plan's world art with local FLUX.2 klein, in one fixed style.

  .venv/Scripts/python.exe pipeline/plan_art.py <plan.json>

A world.cutaway layer's `backdropPrompt` becomes `backdrop` (+ `backdropAr`, `groundAt`); an image
piece's `prompt` becomes a cut-out `src` (+ `ar`). Props are drawn on a flat key colour and keyed out by
the picture's own border colour, so enclosed gaps go and white parts stay. Pictures are cached by what
they were made from. Writes
plan.art.json next to the plan and prints its path last (the plan itself when there is nothing to draw).
"""

from __future__ import annotations

import hashlib
import json
import re
import shutil
import sys
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
ART_DIR = ROOT / "public" / "build" / "art"
STYLE = (
    "clean 2D vector cartoon illustration, educational explainer style, bold dark outlines, "
    "soft cel shading with one light from the top left, subtle texture, bright friendly colours"
)
KEYS = {"green": "a flat solid pure green (#00FF00)", "magenta": "a flat solid pure magenta (#FF00FF)"}
GREENISH = re.compile(
    r"\b(green|grass|lawn|tree|bush|hedge|lea[fv]|plant|moss|cact|frog|lime|fern|lettuce|cucumber|turtle|olive|forest)\w*",
    re.I,
)
SETTINGS = {
    "seed": 7,
    "steps": 8,
}  # part of the cache name, with the size and key: a change makes new pictures
BACKDROP = (
    "vertical 9:16 cutaway cross-section: the ground surface in the upper part, "
    "the soil below it filling the lower half"
)


@dataclass
class Job:
    kind: str  # "backdrop" or "prop"
    prompt: str
    targets: list[dict[str, Any]] = field(default_factory=list)  # the params or pieces that get the picture


def jobs(plan: dict[str, Any]) -> list[Job]:
    """Each picture the plan asks for, once per (kind, prompt), with every place it goes."""
    found: dict[tuple[str, str], Job] = {}

    def want(kind: str, prompt: str, target: dict[str, Any]) -> None:
        found.setdefault((kind, prompt), Job(kind, prompt)).targets.append(target)

    for shot in plan.get("shots", []):
        for layer in shot.get("layers", []):
            p = layer.get("params") or {}
            if layer.get("block") != "world.cutaway":
                continue
            if (
                isinstance(p.get("backdropPrompt"), str)
                and p["backdropPrompt"].strip()
                and not p.get("backdrop")
            ):
                want("backdrop", p["backdropPrompt"].strip(), p)
            for piece in [*p.get("add", []), *p.get("pieces", [])]:
                if (
                    piece.get("kind") == "image"
                    and str(piece.get("prompt", "")).strip()
                    and not piece.get("src")
                ):
                    want("prop", str(piece["prompt"]).strip(), piece)
    return list(found.values())


def key_colour(prompt: str) -> str:
    """Green unless the thing itself is green: then magenta, so it is not keyed out."""
    return "magenta" if GREENISH.search(prompt) else "green"


def full_prompt(job: Job) -> str:
    if job.kind == "backdrop":
        return f"{STYLE}. {job.prompt}. {BACKDROP}"
    key = KEYS[key_colour(job.prompt)]
    return f"{STYLE}. {job.prompt}, isolated on {key} background, nothing else, no shadow"


Pixel = tuple[int, int, int]


def border_colour(img: list[list[Pixel]]) -> Pixel:
    """The median colour of the picture's edge: the key colour the model actually drew."""
    edge = [*img[0], *img[-1], *(r[0] for r in img), *(r[-1] for r in img)]
    return tuple(sorted(c[i] for c in edge)[len(edge) // 2] for i in range(3))  # type: ignore[return-value]


def alpha(p: Pixel, key: Pixel, near: float = 90.0, far: float = 150.0) -> int:
    """0 on the key colour (and its darker shadow of the same hue), 255 away from it, a soft edge between."""
    kmax = max(key) or 1
    scale = max(p) / kmax if max(p) else 0.0  # compare hues: a shadow is the key colour, darker
    d = sum((a - b * scale) ** 2 for a, b in zip(p, key, strict=True)) ** 0.5
    if scale < 0.35:  # too dark to be the background
        d = far
    return 0 if d <= near else 255 if d >= far else round(255 * (d - near) / (far - near))


def _soily(p: Pixel) -> bool:
    r, g, b = p
    return r > g + 8 and g >= b and r - b > 25 and 45 < r < 250  # brown, dark loam to pale sand


def ground_at(rows: list[list[Pixel]], default: float = 0.45) -> float:
    """Where the soil starts, as a fraction of the height: the first mostly-soil row below the top fifth."""
    for y in range(len(rows) // 5, len(rows)):
        if sum(map(_soily, rows[y])) > 0.6 * len(rows[y]):
            return round(y / len(rows), 4)
    print(f"[art] no soil found in the backdrop: the ground line is a guess ({default})", flush=True)
    return default


def _size(job: Job) -> dict[str, int]:
    return {"width": 768, "height": 1344} if job.kind == "backdrop" else {"width": 768, "height": 768}


def _name(job: Job) -> str:
    """The picture's recipe, hashed: the prompt as sent (style and key colour in it) and the settings."""
    return hashlib.sha1(f"v1|{full_prompt(job)}|{_size(job)}|{SETTINGS}".encode()).hexdigest()[:16]


def _cut_out(src: Path, dst: Path) -> float:
    """Keys out the border colour, trims to the object; returns its width / height."""
    from PIL import Image

    im = Image.open(src).convert("RGB")
    w, h = im.size
    px = list(im.getdata())
    img = [px[y * w : (y + 1) * w] for y in range(h)]
    key = border_colour(img)
    a = Image.new("L", (w, h))
    a.putdata([alpha(p, key) for p in px])
    out = im.convert("RGBA")
    out.putalpha(a)
    box = a.point(lambda v: 255 if v > 24 else 0).getbbox() or (0, 0, w, h)
    out = out.crop(box)
    out.save(dst)
    return round(out.width / max(1, out.height), 4)


def draw(plan_path: Path) -> Path:
    plan = json.loads(plan_path.read_text("utf8"))
    todo = jobs(plan)
    if not todo:
        return plan_path
    import assets  # the ComfyUI session: only when there is something to draw

    ART_DIR.mkdir(parents=True, exist_ok=True)
    pending = [j for j in todo if not (ART_DIR / f"{_name(j)}.json").exists()]
    if pending:
        with assets.ComfySession() as comfy:
            for i, job in enumerate(pending, 1):
                name, back = _name(job), job.kind == "backdrop"
                spec = assets._normalize_image_spec(
                    {"prompt": full_prompt(job), **SETTINGS, **_size(job)}, "9:16"
                )
                saved = assets._collect_saved_files(
                    comfy.run_workflow(assets._flux_graph(spec, f"art_{name}")), "13"
                )
                if not saved:
                    raise RuntimeError(f"ComfyUI saved no picture for {job.kind}: {job.prompt[:60]}")
                raw = ART_DIR / f"{name}-raw.png"
                shutil.move(str(saved[0]), str(raw))  # ComfyUI may sit on another drive
                if back:
                    from PIL import Image

                    im = Image.open(raw).convert("RGB")
                    px = list(im.getdata())
                    rows = [px[y * im.width : (y + 1) * im.width] for y in range(im.height)]
                    meta = {"src": raw, "ar": round(im.width / im.height, 4), "groundAt": ground_at(rows)}
                else:
                    cut = ART_DIR / f"{name}.png"
                    meta = {"src": cut, "ar": _cut_out(raw, cut)}
                meta["src"] = meta["src"].relative_to(ROOT / "public").as_posix()
                (ART_DIR / f"{name}.json").write_text(json.dumps(meta), "utf8")
                print(f"[art] {i}/{len(pending)} {job.kind}: {job.prompt[:60]}", flush=True)
            comfy.free_vram()
    for job in todo:
        meta = json.loads((ART_DIR / f"{_name(job)}.json").read_text("utf8"))
        for t in job.targets:
            if job.kind == "backdrop":
                t.update(backdrop=meta["src"], backdropAr=meta["ar"], groundAt=meta["groundAt"])
            else:
                t.update(src=meta["src"], ar=meta["ar"])
    out = plan_path.with_name("plan.art.json")
    out.write_text(json.dumps(plan, indent=2), "utf8")
    return out


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(2)
    print(draw(Path(sys.argv[1]).resolve()))
