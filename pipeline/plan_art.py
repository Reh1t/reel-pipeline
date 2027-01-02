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
    "soft cel shading, subtle texture, bright friendly colours"
)
KEEP = "keep the exact same drawing style, framing, colours and everything else unchanged"
LIGHT = "one warm light from the top left"  # backdrop only: on a prop it paints rays on the key
KEYS = {"green": "a flat solid pure green (#00FF00)", "magenta": "a flat solid pure magenta (#FF00FF)"}
GREENISH = re.compile(
    r"\b(green|grass|lawn|tree|bush|hedge|lea[fv]|plant|moss|cact|frog|lime|fern|lettuce|cucumber|turtle|olive|forest|seedl|sprout|sapling|weed|vine|broccoli|cabbage|pea|snake|herb|ivy)\w*",
    re.I,
)
SETTINGS = {
    "seed": 7,
    "steps": 8,
}  # part of the cache name, with the size and key: a change makes new pictures
BACKDROP = (  # the story's own place decides the set: underground, a shore, a roof, a room
    "vertical 9:16, one wide side view of the whole place, with clear empty room where things will be "
    "built or happen; nothing built yet"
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
            for piece in [*(p.get("add") or []), *(p.get("pieces") or [])]:
                if (
                    isinstance(piece, dict)
                    and piece.get("kind") == "image"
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
        return f"{STYLE}, {LIGHT}. {job.prompt}. {BACKDROP}"
    key = KEYS[key_colour(job.prompt)]
    flat = "one flat even colour, no gradient, no glow, nothing else, no shadow"
    return f"{STYLE}. {job.prompt}, isolated on {key} background: {flat}"


Pixel = tuple[int, int, int]


def border_colour(img: list[list[Pixel]]) -> Pixel:
    """The median colour of the picture's edge: the key colour the model actually drew."""
    edge = [*img[0], *img[-1], *(r[0] for r in img), *(r[-1] for r in img)]
    return tuple(sorted(c[i] for c in edge)[len(edge) // 2] for i in range(3))  # type: ignore[return-value]


def _excess(p: Pixel, key: Pixel) -> int:
    """How far the key's own channels beat the rest: green over red and blue, or red and blue over green."""
    r, g, b = p
    if key[1] >= max(key[0], key[2]):
        return g - max(r, b)
    return min(r, b) - g if abs(r - b) < 40 else 0  # magenta is red = blue: pink and purple parts stay


def alpha(p: Pixel, key: Pixel, gone: int = 40, kept: int = 15) -> int:
    """0 where the key colour clearly dominates (light, dark or glowing alike), 255 where not."""
    x = _excess(p, key)
    return 0 if x >= gone else 255 if x <= kept else round(255 * (gone - x) / (gone - kept))


def despill(p: Pixel, key: Pixel) -> Pixel:
    """An edge pixel without the key's tint: its key channels held to the others."""
    r, g, b = p
    if key[1] >= max(key[0], key[2]):
        return (r, min(g, max(r, b)), b)
    spill = max(0, min(r, b) - g)  # magenta: red and blue lose what they share over green
    return (r - spill, g, b - spill)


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


def changed_at(before: list[list[Pixel]], after: list[list[Pixel]]) -> tuple[float, float] | None:
    """Where an edit changed the picture most (fractions of width and height), or None if nothing changed."""
    h, w = len(before), len(before[0])
    cw, ch = max(1, w // 24), max(1, h // 42)
    cells: list[tuple[float, float, float]] = []
    for y0 in range(0, h - ch + 1, ch):
        for x0 in range(0, w - cw + 1, cw):
            d = sum(
                abs(a - b)
                for y in range(y0, y0 + ch)
                for x in range(x0, x0 + cw)
                for a, b in zip(before[y][x], after[y][x], strict=True)
            ) / (3 * cw * ch)
            cells.append(((x0 + cw / 2) / w, (y0 + ch / 2) / h, d))
    top = max(d for *_, d in cells)
    if top < 25:
        return None
    hot = [(x, y, d) for x, y, d in cells if d >= max(25, top / 2)]  # the edit, not the redraw's noise
    total = sum(d for *_, d in hot)
    return sum(x * d for x, _, d in hot) / total, sum(y * d for _, y, d in hot) / total


def world_point(at: tuple[float, float], meta: dict[str, Any]) -> tuple[int, int]:
    """A point of the backdrop (fractions) in world units, as world.cutaway places the picture."""
    w = meta.get("backdropW", 1400)
    h = w / meta.get("backdropAr", meta.get("ar", 768 / 1344))
    return round((at[0] - 0.5) * w), round((at[1] - meta.get("groundAt", 0.45)) * h)


def aim(plan: dict[str, Any], focus: dict[str, tuple[int, int]]) -> None:
    """Cameras and moves that frame a change by focus take the point it changed; unknown: the centre.
    shortcut: a change in two far-apart places aims at their middle; split such edits if it shows."""
    for shot in plan.get("shots", []):
        for layer in shot.get("layers", []):
            p = layer.get("params") or {}
            for cam in [p.get("camera") or {}, *(p.get("moves") or [])]:
                if isinstance(cam, dict) and "focus" in cam:
                    cam["x"], cam["y"] = focus.get(cam.pop("focus"), (0, 0))


BACK_SIZE = {"width": 768, "height": 1344}


def _size(job: Job) -> dict[str, int]:
    return BACK_SIZE if job.kind == "backdrop" else {"width": 768, "height": 768}


def _name(job: Job) -> str:
    """The picture's recipe, hashed: the prompt as sent (style and key colour in it) and the settings."""
    return hashlib.sha1(f"v2|{full_prompt(job)}|{_size(job)}|{SETTINGS}".encode()).hexdigest()[:16]


def _cut_out(src: Path, dst: Path) -> float:
    """Keys out the border colour, trims to the object; returns its width / height."""
    from PIL import Image

    im = Image.open(src).convert("RGB")
    w, h = im.size
    px = list(im.getdata())
    img = [px[y * w : (y + 1) * w] for y in range(h)]
    key = border_colour(img)
    alphas = [alpha(p, key) for p in px]
    a = Image.new("L", (w, h))
    a.putdata(alphas)
    out = Image.new("RGB", (w, h))
    out.putdata([p if v == 255 else despill(p, key) for p, v in zip(px, alphas, strict=True)])
    out.putalpha(a)
    box = a.point(lambda v: 255 if v > 24 else 0).getbbox() or (0, 0, w, h)
    out = out.crop(box)
    out.save(dst)
    return round(out.width / max(1, out.height), 4)


def draw(plan_path: Path) -> Path:
    plan = json.loads(plan_path.read_text("utf8"))
    todo = jobs(plan)
    if not todo and not _edits(plan):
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
                t.update(backdrop=meta["src"], backdropAr=meta["ar"])
                t.setdefault("groundAt", meta["groundAt"])  # a ground line set by hand is kept
            else:
                t.update(src=meta["src"], ar=meta["ar"])
    base = next((p for p, _ in _worlds(plan) if p.get("backdrop")), None)
    if base and _edits(plan):
        aim(plan, _edit_chain([p for p, _ in _worlds(plan)], base))
    out = plan_path.with_name("plan.art.json")
    out.write_text(json.dumps(plan, indent=2), "utf8")
    return out


def _worlds(plan: dict[str, Any]) -> list[tuple[dict[str, Any], None]]:
    return [
        (layer.get("params") or {}, None)
        for shot in plan.get("shots", [])
        for layer in shot.get("layers", [])
        if layer.get("block") == "world.cutaway"
    ]


def _edits(plan: dict[str, Any]) -> list[tuple[dict[str, Any], str, dict[str, str]]]:
    """Each change of the picture, in story order: (its world params, "threat" or "fix", the change). A fix
    builds on the picture and stays; a threat is drawn over the picture for its shot only."""
    out: list[tuple[dict[str, Any], str, dict[str, str]]] = []
    for p, _ in _worlds(plan):
        if _change(p.get("threat")):
            out.append((p, "threat", p["threat"]))
        out += [(p, "fix", e) for e in p.get("edits") or [] if _change(e)]
    return out


def _change(e: Any) -> bool:
    """A change the art step can draw: a dict with a string id and prompt (others are skipped)."""
    return isinstance(e, dict) and all(isinstance(e.get(k), str) and e[k].strip() for k in ("id", "prompt"))


def changed_share(before: Path, after: Path) -> float:
    """How much of the picture an edit visibly changed (0 to 1)."""
    from PIL import Image, ImageChops

    a = Image.open(before).convert("RGB")
    d = ImageChops.difference(a, Image.open(after).convert("RGB").resize(a.size)).convert("L")
    return d.point(lambda v: 255 if v > 28 else 0).histogram()[255] / (a.width * a.height)


def keep_unchanged(before: Path, after: Path, out: Path) -> None:
    """The edit's picture with the picture before it kept wherever the edit did not mean to change anything:
    a redraw shifts colours a little everywhere, and over nine steps that drift shows."""
    from PIL import Image, ImageChops, ImageFilter

    a = Image.open(before).convert("RGB")
    b = Image.open(after).convert("RGB").resize(a.size)
    mask = ImageChops.difference(a, b).convert("L").filter(ImageFilter.GaussianBlur(6))
    mask = mask.point(lambda v: 255 if v > 28 else 0).filter(ImageFilter.MaxFilter(21))
    Image.composite(b, a, mask.filter(ImageFilter.GaussianBlur(12))).save(out)


def _edit_graph(assets: Any, spec: dict[str, Any], image: str, prefix: str) -> dict[str, Any]:
    """FLUX.2 klein editing: the text conditioned on the previous picture (ReferenceLatent)."""
    g: dict[str, Any] = assets._flux_graph(spec, prefix)
    g["20"] = {"class_type": "LoadImage", "inputs": {"image": image}}
    g["21"] = {"class_type": "VAEEncode", "inputs": {"pixels": ["20", 0], "vae": ["3", 0]}}
    g["22"] = {"class_type": "ReferenceLatent", "inputs": {"conditioning": ["4", 0], "latent": ["21", 0]}}
    g["6"]["inputs"]["positive"] = ["22", 0]
    return g


def _ask(content: str, images: tuple[Path, ...] = (), model: str = "qwen3.5:9b") -> dict[str, Any] | None:
    """One JSON answer from a local Ollama model (pictures shrunk to 448 wide), or None when none answers."""
    import base64
    import io
    import urllib.request

    from PIL import Image

    def jpeg(p: Path) -> str:
        im = Image.open(p).convert("RGB")
        im.thumbnail((448, 784))
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=85)
        return base64.b64encode(buf.getvalue()).decode()

    msg: dict[str, Any] = {"role": "user", "content": content}
    if images:
        msg["images"] = [jpeg(i) for i in images]
    body = {"model": model, "stream": False, "think": False, "format": "json", "options": {"temperature": 0}}
    body["keep_alive"] = 0  # 8 GB cards: the model leaves the GPU to FLUX when it has answered
    req = urllib.request.Request(
        "http://127.0.0.1:11434/api/chat",
        json.dumps({**body, "messages": [msg]}).encode(),
        {"Content-Type": "application/json"},
    )
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            got = json.loads(json.loads(r.read())["message"]["content"])
        return got if isinstance(got, dict) else None
    except (OSError, ValueError, KeyError) as e:
        print(f"[art] no local model answered ({e})", flush=True)
        return None


def draw_prompt(step: str, done: list[str], place: str = "") -> str:
    """What the writer model is asked: the story's build step as one drawable change to the picture so far."""
    so_far = "; ".join(done) or "only the empty place, nothing built yet"
    where = place or "the story's place"
    return (
        f"You direct an illustrator who edits ONE cartoon picture of: {where}.\n"
        f"Already drawn: {so_far}.\nThe next moment of the story: {step}\n"
        "Write ONE instruction for the visible change this moment makes: name the object, its material, "
        "colour and size, and exactly where it goes against what is already drawn. It must add something "
        "new or carve a visible shape (a dug hole is a dark opening with clean edges), never just recolour. "
        "Only things an eye can see; no water or people unless the step is about them. "
        'Reply JSON only: {"draw": "<the instruction>"}'
    )


def drawing(step: str, done: list[str], place: str = "") -> str:
    """The step as a drawing instruction, from the local model; the step itself when none answers."""
    got = _ask(draw_prompt(step, done, place))
    draw = str((got or {}).get("draw", "")).strip()
    return draw or step


def judge(before: Path, after: Path, edit: str) -> bool:
    """Did the edit land as described? The vision model first says what changed without being told the
    intent (told, it agrees too easily), then a text call compares the two. Yes when no model answers."""
    seen = _ask(
        "Image 1 is before, image 2 is after one edit. Describe only what visibly changed and where; say "
        'NOTHING if nothing changed. Reply JSON only: {"changed": "<what changed, where>"}',
        (before, after),
    )
    if seen is None:
        return True
    told = _ask(
        f'The intended change: "{edit}".\nWhat an observer saw change: "{seen.get("changed", "")}".\n'
        "Is the intended object there, roughly where intended? Reply JSON only: "
        '{"matches": true|false}'
    )
    m = True if told is None else told.get("matches")  # no model answer: yes; a hedge (null, "maybe"): no
    ok = m is True or str(m).strip().lower() in ("true", "yes")
    print(f'[art] judge: saw "{str(seen.get("changed", ""))[:90]}" -> {"ok" if ok else "miss"}', flush=True)
    return ok


def _rows(path: Path) -> list[list[Pixel]]:
    from PIL import Image

    im = Image.open(path).convert("RGB").resize((96, 168))
    px = list(im.getdata())
    return [px[y * 96 : (y + 1) * 96] for y in range(168)]


def _one_edit(
    comfy: Any, cur: Path, e: dict[str, str], done: list[str], place: str, n: int
) -> dict[str, Any]:
    """One change drawn on the picture `cur` (judged, up to 3 seeds), cached by the picture and the change."""
    import assets

    name = hashlib.sha1(f"edit-v3|{cur.name}|{e['prompt']}|{SETTINGS}".encode()).hexdigest()[:16]
    made = ART_DIR / f"{name}.json"
    if not made.exists():
        shutil.copy(cur, assets.COMFY_INPUT_DIR / f"art_{name}_in.png")
        comfy().free_vram()  # FLUX and the local model take turns on the GPU; sharing 8 GB thrashes
        draw = drawing(e["prompt"], done, place)
        tries: list[Path] = []
        good = None
        for k in range(3):
            spec = assets._normalize_image_spec(
                {"prompt": f"{draw}. {KEEP}", **BACK_SIZE, **SETTINGS, "seed": 7 + k}, "9:16"
            )
            graph = _edit_graph(assets, spec, f"art_{name}_in.png", f"art_{name}_{k}")
            saved = assets._collect_saved_files(comfy().run_workflow(graph), "13")
            if not saved:
                raise RuntimeError(f"ComfyUI saved no picture for the change: {e['prompt'][:60]}")
            tries.append(ART_DIR / f"{name}-{k}.png")
            shutil.move(str(saved[0]), str(tries[-1]))
            comfy().free_vram()
            if changed_at(_rows(cur), _rows(tries[-1])) and judge(cur, tries[-1], draw):  # no change: a miss
                good = tries[-1]
                break
            print(f"[art] change {n}: try {k + 1} missed; drawing again", flush=True)
        kept = ART_DIR / f"{name}.png"
        pick = good or max(tries, key=lambda x: changed_share(cur, x))
        keep_unchanged(cur, pick, kept)
        at = changed_at(_rows(cur), _rows(kept))
        if at is None:  # an edit too thin for the mask: the try as drawn
            shutil.copy(pick, kept)
            at = changed_at(_rows(cur), _rows(kept))
        src = kept.relative_to(ROOT / "public").as_posix()
        # shortcut: a missed change is kept (and marked) so reruns stay cheap; delete its .json to redraw it
        made.write_text(json.dumps({"src": src, "at": at, "draw": draw, "missed": good is None}), "utf8")
        print(f"[art] change {n}: {e['prompt'][:70]}", flush=True)
    meta: dict[str, Any] = json.loads(made.read_text("utf8"))
    return meta


def _edit_chain(worlds: list[dict[str, Any]], base: dict[str, Any]) -> dict[str, tuple[int, int]]:
    """Draws the story's changes in order on one picture: a fix builds on it and stays; a threat is drawn over
    it for its shot, and the next shot shows the built picture again. Returns where each change landed."""
    import contextlib

    import assets

    cur = ROOT / "public" / base["backdrop"]
    place = str(base.get("backdropPrompt", ""))
    focus: dict[str, tuple[int, int]] = {}
    done: list[str] = []  # what the picture has, as drawn so far
    shows = {"backdropAr": base.get("backdropAr", 768 / 1344), "groundAt": base.get("groundAt", 0.45)}
    with contextlib.ExitStack() as stack:
        session: list[Any] = []

        def comfy() -> Any:  # ComfyUI starts only when a change is not cached
            session or session.append(stack.enter_context(assets.ComfySession()))
            return session[0]

        n, threat_up = 0, False
        for params in worlds:
            changes = ([("threat", params["threat"])] if _change(params.get("threat")) else []) + [
                ("fix", e) for e in params.get("edits") or [] if _change(e)
            ]
            if not changes and (threat_up or "backdrop" in params):  # a threat passed, or a stated picture
                # (e.g. a repeated backdropPrompt drawn afresh): the shot shows what is built so far
                params.update(backdrop=cur.relative_to(ROOT / "public").as_posix(), **shows)
            threat_up = False
            for kind, e in changes:
                n += 1
                meta = _one_edit(comfy, cur, e, done, place, n)
                params.update(backdrop=meta["src"], **shows)
                if meta["at"]:
                    focus[e["id"]] = world_point(tuple(meta["at"]), base)
                if kind == "fix":
                    done.append(meta.get("draw", e["prompt"]))
                    cur = ROOT / "public" / meta["src"]
                threat_up = kind == "threat"
    return focus


if __name__ == "__main__":
    if len(sys.argv) != 2:
        print(__doc__)
        sys.exit(2)
    print(draw(Path(sys.argv[1]).resolve()))
