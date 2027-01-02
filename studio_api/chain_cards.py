"""Shot cards and the world ledger for chain formats (#590).

One call per line, each with a tiny context: the bible, the world's pieces so far and this line. The card says
only what changes (pieces added or removed) and how the line is framed (1-3 framings, each a piece or the wide
view, with a mark and one effect). The ledger is kept in code: a card frames or removes only what exists.
Code draws each framing as one shot of the same set, seen from a new camera.

shortcut: the set is drawn with blocks on main (prop.icon, char.stickman, fx.doodle, fx.bubble) and the
camera is applied here, piece by piece; replace with world.cutaway (#578) once it is merged.
"""

from __future__ import annotations

import re
from typing import Annotated, Any, Literal, get_args

from pydantic import Field, StringConstraints, field_validator

from studio_api import write as w
from studio_api.plan_import import word_count

Where = Literal["ground", "under", "sky", "left", "right"]
Mark = Literal["arrow", "circle", "underline", "label", "none"]
Effect = Literal["none", "shake", "flash", "zoom"]
Id = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9-]{0,24}$")]
Short = Annotated[str, StringConstraints(strip_whitespace=True, max_length=40)]
PEOPLE = {
    "person",
    "you",
    "family",
    "child",
    "kid",
    "mother",
    "father",
    "man",
    "woman",
    "soldier",
    "neighbor",
}
WIDE = "wide"


# Icons a piece is drawn with (our own drawn ones, then Lucide names, checked to exist in lucide-react):
# a closed list, so a small model never names an object the renderer can't draw.
_NAMES = (
    "user users baby house tree sun moon heart clock phone book lightbulb brick-wall shovel hammer "
    "droplet droplets waves cloud-rain cloud-lightning wind flame trees fence warehouse tent shield "
    "lock door-closed door-open bed lamp flashlight radio package backpack briefcase-medical bomb "
    "siren plane car truck battery zap solar-panel fuel gauge thermometer mountain building factory "
    "construction wrench drill pickaxe axe container cylinder box sofa table utensils wheat sprout "
    "flower leaf flag signpost ship anchor umbrella snowflake tornado skull crosshair rocket antenna "
    "cable archive file-text glass-water milk sandwich key layers square pyramid tractor footprints "
    "hard-hat traffic-cone fan heater blinds cuboid weight plug-zap hospital school store hourglass "
    "calendar megaphone globe fish"
)
ICONS = _NAMES.split()
PEOPLE_ICONS = {"user", "users", "baby"}  # drawn as stickmen


class Piece(w._Step):
    id: Id
    thing: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=30)]  # its name
    icon: str  # one of ICONS (the schema's enum)
    where: Where
    role: Literal["fix", "danger"] = "fix"  # a danger passes after its line; a fix stays

    @field_validator("icon")
    @classmethod
    def _drawable(cls, v: str) -> str:
        if v not in ICONS:
            raise ValueError(f'icon "{v}" is not in the list')
        return v


class Framing(w._Step):
    target: str  # a piece id, or "wide"
    mark: Mark = "none"
    label: Short = ""  # at most 3 words, for a label mark


class Card(w._Step):
    add: list[Piece] = Field(default_factory=list, max_length=2)
    remove: list[str] = Field(default_factory=list, max_length=2)
    framings: list[Framing] = Field(min_length=1, max_length=3)
    effect: Effect = "none"


# A sentence ends at . ! ? (Arabic and Urdu marks too) and a space, whatever comes next, except after a
# title (Dr. Mr. Ms. St. Mrs.), a dotted abbreviation (U.S. p.m. e.g.) or "..."; CJK marks need no space
# (a closing bracket after one stays with its sentence); the danda and … end one too.
# shortcut: a full stop inside closing quotes ('"Go." Then') does not split; use a splitter if it matters
SENTENCE_END = re.compile(
    r"(?<!\bDr\.)(?<!\bMr\.)(?<!\bMs\.)(?<!\bSt\.)(?<!\bMrs\.)(?<!\.[A-Za-z]\.)(?<!\.\.)"
    r"(?<=[.!?\u061f\u06d4\u0964\u2026])\s+"
    r"|(?<=[\u3002\uff01\uff1f])(?![\u300d\u300f\uff09])\s*|(?<=[\u3002\uff01\uff1f][\u300d\u300f\uff09])\s*"
)


def sentences(line: str, k: int) -> list[str]:
    """The line in k parts at sentence ends; extra sentences join the last part."""
    parts = [p for p in SENTENCE_END.split(line.strip()) if p]
    return [*parts[: k - 1], " ".join(parts[k - 1 :])] if len(parts) > k else parts


def ledger_problems(card: Card, ledger: dict[str, Piece]) -> list[str]:
    """What the card uses that the world doesn't have (nothing is used before it is added). Adding a piece
    the world has, or a long label, is not a problem: repair() keeps the piece and cuts the label."""
    added = {p.id for p in card.add}
    out = [f'remove "{r}": no such piece' for r in card.remove if r not in ledger]
    out += [
        f'frame "{f.target}": no such piece; use one listed, one you add, or "{WIDE}"'
        for f in card.framings
        if f.target != WIDE
        and (
            (f.target not in ledger and f.target not in added)
            or (f.target in card.remove and f.target not in added)
        )
    ]
    return out


def repair(card: Card, ledger: dict[str, Piece]) -> Card:
    """The card as the world can take it: pieces it has are not added again, labels are cut to 3 words, and
    (on the last try) a frame of a missing piece becomes the wide view, a remove of one is dropped."""
    remove = [r for r in card.remove if r in ledger]
    add = [p for p in card.add if p.id not in ledger or p.id in remove]  # remove + add of one id: replaced
    have = set(ledger) | {p.id for p in add}
    framings = [
        f.model_copy(
            update={"target": f.target if f.target in (have - set(remove)) | {p.id for p in add} else WIDE}
        )
        for f in card.framings
    ]
    framings = [f.model_copy(update={"label": " ".join(f.label.split()[:3])}) for f in framings]
    framings = [  # an empty label would draw an empty bubble: point at the piece instead
        f.model_copy(update={"mark": "arrow"}) if f.mark == "label" and not f.label.strip() else f
        for f in framings
    ]
    return card.model_copy(update={"add": add, "remove": remove, "framings": framings})


def apply(card: Card, ledger: dict[str, Piece]) -> dict[str, Piece]:
    return {**{k: v for k, v in ledger.items() if k not in card.remove}, **{p.id: p for p in card.add}}


def card_prompt(bible: str, ledger: dict[str, Piece], line: str, k: int, grow: bool) -> str:
    world = "\n".join(f"- {p.id}: {p.thing} ({p.where})" for p in ledger.values()) or "(empty: nothing yet)"
    return (
        f"Story bible:\n{bible}\n\nThe world's pieces now:\n{world}\n\nThe voice says: {line}\n\n"
        "Plan the shots for this line in ONE world that grows. add: the new things this line builds or "
        f"brings ({'1-2: the fix it builds, and the danger when it is a thing' if grow else '0-2'}; id "
        "lowercase-with-dashes, thing: a concrete object an illustrator could draw on its own, in 2-5 "
        "plain words (a danger that is not an object is drawn as what carries it: heat is a blazing sun, "
        "damp is a dripping puddle, pests are a rat; never an idea like airflow or light), icon: the "
        "closest picture from the list, where: "
        f"{', '.join(get_args(Where))}, role: fix for what is built (it stays), danger for the threat "
        "(it leaves after this line)). remove: ids this line destroys or replaces. "
        f"framings: exactly {k}, one per sentence, each the piece that sentence is about (an id from the "
        f'world or from add, or "{WIDE}") with a mark ({", ".join(get_args(Mark))}) and a label of at most '
        f"3 words when the mark is label. effect: one of {', '.join(get_args(Effect))} (shake for a blow, "
        "flash for a sudden change)."
    )


def card_schema(k: int, grow: bool) -> Any:
    schema = w.schema_of(Card)
    schema["properties"]["add"] |= {"minItems": 1} if grow else {}
    for node in (
        schema,
        schema["properties"]["framings"]["items"],
        schema["properties"]["add"]["items"],
    ):  # every field, so none is left out
        node["required"] = list(node["properties"])
    schema["properties"]["add"]["items"]["properties"]["icon"] = {"type": "string", "enum": ICONS}
    schema["properties"]["framings"] |= {"minItems": k, "maxItems": k}
    return schema


BANDS = {"ground": 0.56, "left": 0.56, "right": 0.56, "under": 0.82, "sky": 0.3}  # where -> world y
SLOTS = [
    round(0.5 + 0.2 * (k // 2 + 1) * (1 if k % 2 else -1), 2) for k in range(-1, 8)
]  # 0.5, 0.3, 0.7, 0.1, ...: 9 a row; a full row stacks the next above it
GROUND_Y, SIZE, ZOOM = 0.64, 0.14, 1.8


def settle(ledger: dict[str, Piece]) -> dict[str, Piece]:
    """The world before the next line: a danger passes after its own line; what was built stays."""
    return {k: p for k, p in ledger.items() if p.role == "fix"}


def place(ledger: dict[str, Piece], spots: dict[str, tuple[float, float]]) -> None:
    """Give each new piece a free spot in its band (left: left of centre first); it keeps it while it stays.
    A piece that left gives its spot up, so a piece of the same id that comes back is placed again."""
    for gone in [k for k in spots if k not in ledger]:
        del spots[gone]
    for p in ledger.values():
        if p.id not in spots:
            live = {spots[q] for q in ledger if q in spots}
            free = [(x, round(BANDS[p.where] - 0.16 * row, 2)) for row in range(8) for x in SLOTS]
            free = [s for s in free if s not in live]
            sided = [
                s for s in free if (p.where != "left" or s[0] < 0.5) and (p.where != "right" or s[0] > 0.5)
            ]
            spots[p.id] = (sided or free)[0]


def camera(f: Framing, ledger: dict[str, Piece], spots: dict[str, tuple[float, float]]) -> tuple[float, ...]:
    """(x, y, zoom): a framed piece centred at ZOOM; the wide view fits every piece."""
    if f.target in spots and f.target in ledger:
        return (*spots[f.target], ZOOM)
    xs = [spots[k][0] for k in ledger if k in spots] or [0.5]
    span = max(xs) - min(xs) + 2 * SIZE
    return (round((max(xs) + min(xs)) / 2, 3), 0.5, round(min(1.0, 0.9 / span), 3))


def _layer(block: str, **params: Any) -> dict[str, Any]:
    return {"block": block, "params": params}


def framing_layers(
    ledger: dict[str, Piece], spots: dict[str, tuple[float, float]], f: Framing, new: set[str]
) -> list[dict[str, Any]]:
    """The set seen from this framing: the camera centres the target at ZOOM (wide: the whole set)."""
    tx, ty, z = camera(f, ledger, spots)

    def at(x: float, y: float) -> tuple[float, float]:
        return round(0.5 + (x - tx) * z, 3), round(0.5 + (y - ty) * z, 3)

    gx, gy = at(0.5, GROUND_Y)
    layers = [_layer("bg.solid", color="#FFFFFF")]
    layers.append(_layer("fx.doodle", kind="underline", x=gx, y=gy, w=1.6 * z, h=0.02, dur=0.01))  # ground
    for p in ledger.values():
        x, y = at(*spots[p.id])
        if not -0.2 < x < 1.2 or not -0.2 < y < 1.2:
            continue  # out of this framing
        if p.icon in PEOPLE_ICONS or p.thing.lower() in PEOPLE:
            layers.append(_layer("char.stickman", pose="stand", x=x, y=y + SIZE * z / 2, scale=0.5 * z))
        else:  # a piece new this line pops in
            layers.append(
                _layer("prop.icon", name=p.icon, x=x, y=y, size=SIZE * z, at=0.2 if p.id in new else 0)
            )
    if f.target in spots:
        layers += _marks(f, *at(*spots[f.target]), SIZE * z)
    layers.append(_layer("caption.karaoke", wordsPerLine=1, lines=1, position="bottom"))
    return layers


def _marks(f: Framing, x: float, y: float, r: float) -> list[dict[str, Any]]:
    """The framing's mark on its target, centred at (x, y) on screen, r its half size."""
    layers: list[dict[str, Any]] = []
    if f.mark == "label":
        bubble = {"x": x, "y": y - r * 1.4, "w": 0.5, "h": 0.08, "tailX": x, "tailY": y - r * 0.7}
        layers.append(_layer("fx.bubble", kind="speech", text=f.label, at=0.3, **bubble))
    elif f.mark != "none":
        line = f.mark == "underline"
        x -= r * 0.9 if f.mark == "arrow" else 0
        layers.append(
            _layer(
                "fx.doodle",
                kind=f.mark,
                x=x,
                y=y + r * 0.6 * line,
                w=r * 1.6,
                h=r * (0.4 if line else 1.6),
                at=0.3,
            )
        )
    return layers


WORLD_W, PIECE_H = 1400, 230  # the backdrop's width and a piece's height, in world units
ART_SET = (
    "one wide side view of the whole place, room for each step to be built, nothing built yet, "
    "no people, no text"
)


def _world(x: float, y: float) -> tuple[float, float]:
    """A spot (fractions of the set) in world units: x from the centre, y down from the ground line."""
    return round((x - 0.5) * WORLD_W), round((y - BANDS["ground"]) * WORLD_W)


MOVE_AFTER = 3.0  # a shot longer than this gets a second framing halfway, so the picture changes every ~2 s


def _second_framing(
    shot: dict[str, Any], ledger: dict[str, Piece], spots: dict[str, tuple[float, float]]
) -> dict[str, Any]:
    """Halfway through a long shot: a close-up punches in; the wide view pushes in on the newest piece."""
    cam = shot["layers"][0]["params"]["camera"]
    at = round(shot["durSec"] / 2, 2)
    if cam["w"] < WORLD_W or not ledger:
        return {"at": at, **cam, "w": round(cam["w"] * 0.7)}
    newest = list(ledger.values())[-1]
    if newest.role == "fix":
        return {"at": at, "focus": newest.id, "x": 0, "y": 0, "w": round(WORLD_W / ZOOM)}
    x, y = _world(*spots[newest.id])
    return {"at": at, "x": x, "y": y - PIECE_H // 2, "w": round(WORLD_W / ZOOM)}


def world_layers(
    ledger: dict[str, Piece],
    spots: dict[str, tuple[float, float]],
    f: Framing,
    shown: dict[str, str],
    world: str,
    fix: tuple[str, str] | None = None,
) -> list[dict[str, Any]]:
    """The set as one drawn picture that grows: a new fix is built into it and stays; a new danger is drawn
    into it for its shot only (the art step shows the built picture again after). The camera frames the target
    by `focus`: the art step finds where each change landed."""
    params: dict[str, Any] = {} if shown else {"backdropPrompt": f"{world}, {ART_SET}"}
    new = [p for p in ledger.values() if p.id not in shown]
    if fix:  # (id, the sentence the voice says on this shot): the picture shows what is said, as it is said
        params["edits"] = [{"id": fix[0], "prompt": f"Show this next step done in the picture: {fix[1]}"}]
    elif danger := next((p for p in new if p.role == "danger"), None):
        params["threat"] = {
            "id": danger.id,
            "prompt": f"Show this going wrong in the picture: {danger.thing}",
        }
    look = fix[0] if fix else params.get("threat", {}).get("id")
    if (
        look and look != f.target
    ):  # the camera looks at what this shot changes; the mark was for another target
        f = Framing(target=look)
    target = ledger.get(f.target)
    if target or look:
        params["camera"] = {"focus": f.target, "x": 0, "y": 0, "w": round(WORLD_W / ZOOM)}
    else:
        params["camera"] = {"x": 0, "y": 0, "w": WORLD_W}  # the renderer keeps it inside the picture
    layers = [_layer("world.cutaway", **params)]
    if target or look:  # the camera centres its target
        layers += _marks(
            f, 0.5, 0.5 - PIECE_H / 2 / (params["camera"]["w"] * 16 / 9), PIECE_H / 2 / params["camera"]["w"]
        )
    layers.append(_layer("caption.karaoke", wordsPerLine=1, lines=1, position="bottom"))
    return layers


def _fix_part(parts: list[str], fix: str, danger: bool) -> int:
    """Which of a line's sentences tells its fix: the one sharing most words with it (the later on a tie: a
    fix follows its danger), after the opening one when that one tells a danger."""

    def words(s: str) -> set[str]:
        return {x for x in re.findall(r"[a-z']+", s.lower()) if len(x) > 3}

    pool = range(1, len(parts)) if danger and len(parts) > 1 else range(len(parts))
    return max(pool, key=lambda n: (len(words(parts[n]) & words(fix)), n))


EFFECT = {
    "shake": ("cut", "punch"),
    "flash": ("white-flash", "push"),
    "zoom": ("zoom", "push"),
    "none": ("cut", ""),
}


def card_shots(
    lines: list[str],
    cards: list[Card],
    kinds: list[str],
    pace: float,
    world: str = "",
    fixes: list[str] | None = None,
) -> list[dict[str, Any]]:
    """One spoken shot per framing, each saying its sentence of the line, in one world that grows.

    With `world` (the bible's set) the shots draw one generated world.cutaway; without, flat icons.
    """
    ledger: dict[str, Piece] = {}
    spots: dict[str, tuple[float, float]] = {}
    shots: list[dict[str, Any]] = []
    shown: dict[str, str] = {}  # what the picture has so far: id -> role
    for i, (line, card) in enumerate(zip(lines, cards, strict=True)):
        fix = fixes[i] if fixes and i < len(fixes) else ""
        fix_id = next((p.id for p in card.add if p.role == "fix"), f"step-{i}")
        new = {p.id for p in card.add}
        ledger = apply(card, settle(ledger))
        place(ledger, spots)
        parts = sentences(line, len(card.framings))
        danger = any(p.role == "danger" for p in card.add)
        fix_at = _fix_part(parts, fix, danger) if world and fix else -1
        for n, (say, f) in enumerate(zip(parts, card.framings, strict=False)):
            into, camera = EFFECT[card.effect] if n == 0 else ("cut", "")
            seen = ledger[f.target].thing if f.target in ledger else "the whole set"
            shots.append(
                {
                    "id": str(len(shots) + 1),
                    "durSec": round(max(1.0, word_count(say) / pace), 2),
                    "say": say,
                    "beat": kinds[i],
                    "proves": f"{seen}: {f.label}" if f.label else seen,
                    "transitionIn": into,
                    "camera": camera or ("push" if len(shots) % 2 else "float"),
                    "layers": world_layers(
                        ledger, spots, f, shown, world, (fix_id, say) if n == fix_at else None
                    )
                    if world
                    else framing_layers(ledger, spots, f, new if n == 0 else set()),
                }
            )
            if world and shots[-1]["durSec"] > MOVE_AFTER:
                shots[-1]["layers"][0]["params"]["moves"] = [_second_framing(shots[-1], ledger, spots)]
            shown = {k: p.role for k, p in ledger.items()} if world else shown
    return shots
