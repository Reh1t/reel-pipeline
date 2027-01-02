"""The local writer: a brief becomes plan.json in small schema-constrained steps (dynamic studio plan, 4).

A small model copes with one small question at a time: outline -> script -> sequence choice -> slot fill.
Code does the mechanics (variant pick, timing, ids, checks); the model only chooses and words.
Every step's answer is a file in the project's write/ folder, so a crashed run resumes at the first missing
step (critique 2, C6). A caller (the `studio write` command) asks the model; this module says what next:

    python -m studio_api.write next <write dir>    one JSON line: the next request, {"done"} or {"error"}
"""

from __future__ import annotations

import json
import math
import re
import sys
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path
from typing import Annotated, Any, Literal, get_args

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    JsonValue,
    StringConstraints,
    ValidationInfo,
    field_validator,
    model_validator,
)

from studio_api.blocks import SCENES
from studio_api.models import SENSITIVE_NOTE
from studio_api.plan import _publish, load_plan, plan_problems, shot_seconds
from studio_api.plan_import import ASPECTS, WORDS_PER_SEC, word_count
from studio_api.plan_import import words as split_words
from studio_api.sequences import SEQUENCES, SeqShot, Style, expand, pick_variant

TRIES = 3  # answers that fail their schema before the run stops
HISTORY = 10  # other projects' newest plans whose variants are avoided (critique 2, C1)
Role = Literal["hook", "proof", "payoff", "close"]  # as Sequence.fits
# shortcut: English keywords, not a classifier (critique 2, C4); upgrade when the C4-T1 test set exists.
SENSITIVE = {
    "religion": r"islam\w*|muslims?|qur['\u2019]?an\w*|koran|sharia|buddh\w*|cathol\w*|sikh\w*|judais\w*"
    r"|hadiths?|allah|gods?|church\w*|bibl\w*|christian\w*|jews?"
    r"|jewish|hindu\w*|ramadan|mosques?|jesus|torah|pray\w*|halal|haram|fatwas?|sins?|sinful|scholars?"
    r"|religio\w*|faiths?",
    "health": r"health|healthy|healthcare|surger\w*|disease\w*|cure\w*|medic\w*|doctor\w*|symptom\w*"
    r"|cancer|diet\w*|vaccin\w*|depress\w*|anxiety|therap\w*|treatment\w*|pregnan\w*|drugs?|ibuprofen",
    "law": r"laws?|lawyers?|legal\w*|attorneys?|immigration|lawsuits?|visas?|divorce\w*",
    "money": r"invest|investing|investments?|investors?|stocks?|crypto\w*|bitcoin|loans?|debts?|financ\w*"
    r"|trading|mortgages?|savings|retire\w*|pension\w*|tax|taxes|taxed|taxation",
}


class _Step(BaseModel):
    model_config = ConfigDict(extra="forbid")


Format = Literal[
    "explainer", "story", "launch", "app-promo", "reminder", "how-made", "how-to", "build-chain", "twist"
]  # P-6; the last two: write_chain
LANGUAGES = {"en": "English", "ur": "Urdu", "ar": "Arabic"}  # English first; the others are extras


class Brief(_Step):
    brief: str = Field(min_length=1)
    aspect: Literal["9:16", "16:9", "1:1", "4:5"] = "9:16"
    seconds: float | None = Field(default=None, ge=6, le=180)  # as secondsArg in scripts/studio.mjs
    seed: str = ""
    model: str = ""
    style: Style = "product"  # only sequences drawn in this style are offered
    # v2 (P-1). None: a brief from before v2, written as it was; "": guess the format first
    format: Format | Literal[""] | None = None
    language: Literal["en", "ur", "ar"] = "en"
    audience: str = ""
    must_say: list[str] = Field(default_factory=list)
    must_not_say: list[str] = Field(default_factory=list)
    cta: str = ""
    sources: list[str] = Field(default_factory=list)  # links, files or pasted text the facts come from
    assumptions: list[str] = Field(default_factory=list)
    beats: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]] = (
        Field(default_factory=list, max_length=8)
    )  # the person's story beats, in order: none, or 3-8 (an outline has at least 3)

    @field_validator("beats")
    @classmethod
    def _three_or_more(cls, v: list[str]) -> list[str]:
        if 0 < len(v) < 3:
            raise ValueError("give at least 3 story beats (a start, a middle and an end), or none")
        return v


class Guess(_Step):
    format: Format
    sure: bool  # false: the person is asked


def _beat_prompt(run: _Run, outline: Outline, i: int, lines: list[str], wants: str) -> str:
    b, beats = outline.beats[i], outline.beats
    must = (
        f"\nThis line must say the core promise word for word: {outline.core_promise!r}."
        if i == _promise_line(beats, outline.core_promise)
        and _norm(outline.core_promise) not in _norm(" ".join(lines))
        else ""
    )
    if b.callback and lines:
        must += f"\nAnswer the opening line, reusing its key word: {lines[0]!r}."
    nxt = f"\nThe next beat ({beats[i + 1].kind}) will: {beats[i + 1].job}." if i + 1 < len(beats) else ""
    k = max(1, round((b.words_min + b.words_max) / 2 / 8))  # a model writes one short sentence unless told
    sentences = "one sentence" if k == 1 else f"{k} sentences"
    if b.words_max >= 6:  # a short beat's budget is its sentence: no length that can't hold
        sentences += f" of 6-{min(10, b.words_max)} words"
    so_far = "\n".join(f"{n + 1}. {x}" for n, x in enumerate(lines)) or "(none yet)"
    if lines and (first := _norm(lines[-1]).split()[:1]):
        must += f'\nDo not start with "{first[0]}": the line before starts with it.'
    if used := next((n + 1 for n, x in enumerate(lines) if (_norm(x).split() or [""])[0] in OPENERS), 0):
        must += f"\nDo not start with So, But or And: line {used} already does."

    return (
        f"Brief: {run.facts.strip()}{wants}\nCore promise: {outline.core_promise}\nThe script so far:\n"
        f"{so_far}\n\nWrite line {i + 1}, the {b.kind} beat: {b.job}. Idea: {b.idea}. It follows from "
        "the line before, as the next step of one story, not a new fact.\n"
        f"{b.words_min}-{b.words_max} words, spoken: {sentences}. Talk to the viewer as you; "
        "start with the subject, who or what acts (a family, the pump, you), not a link word such as So, "
        f"But or And; give an everyday comparison for anything abstract; numbers only from the facts."
        f"{must}{nxt}"
    )


def _outline_schema(roles: set[Role], kinds: list[str] | None = None) -> Any:
    """The outline's schema: beats of {role, idea}, roles limited to those the style has sequences for,
    3-6 of them; with a format, one idea per beat of its grammar, keyed by its kind ({"problem": "...",
    ...}): an idea can't drift to the beat before, nor one beat ("steps") split into several. Roles are
    then code's."""
    schema = schema_of(Outline)
    if kinds:
        idea = {"type": "string", "maxLength": 200}
        schema["properties"]["beats"] = _obj({k: idea for k in kinds})
        return schema
    beats = schema["properties"]["beats"] | {"maxItems": 6}
    item = beats["items"]
    item["properties"] = {k: item["properties"][k] for k in ("role", "idea")}  # the rest is code's
    item["properties"]["role"]["enum"] = sorted(roles)
    item["required"] = ["role", "idea"]
    schema["properties"]["beats"] = beats
    return schema


def _link_or_file(s: str) -> bool:
    """A place to read, not a fact: a URL (scheme, www. or domain/path) or a path (~/, ./, /dir/, a drive
    letter, or one token ending in a file extension). "~10 years", "24/7" and 12.50 are text."""
    if re.match(r"\w+://|www\.|~$|~[/\\]|\.{1,2}[/\\]|[A-Za-z]:\\|/[^/\s]+/", s):  # even with spaces
        return True
    return not re.search(r"\s", s) and bool(re.search(r"\w\.[A-Za-z][A-Za-z0-9]{1,9}([/\\]|$)", s))


def _given_facts(brief: Brief) -> str:
    """The facts pasted into the brief's sources (a link or a file name alone is not a fact yet), one a line;
    one marked "disputed" is said as disputed."""
    pasted = [s.strip() for s in brief.sources if s.strip() and not _link_or_file(s.strip())]
    return "\n".join(f"- {s}" for s in pasted)


def _intake(brief: Brief, guess: Guess | None, research: str, read: str = "") -> list[str]:
    """The brief's open questions (at most 3, only what changes the video) and the defaults used meanwhile."""
    if brief.format is None:
        return []
    out = [f"assumption: {a}" for a in brief.assumptions]
    fmt = brief.format or (guess.format if guess else "explainer")
    if guess and not brief.format:
        out.append(f"assumption: format: {fmt} (guessed)")
        if not guess.sure:
            out.append(
                f"question: is this {' or '.join(', '.join(get_args(Format)).rsplit(', ', 1))}? ({fmt}?)"
            )
    if (
        any(_link_or_file(s.strip()) for s in brief.sources) and not read.strip()
    ):  # shortcut: sources are read by writer plan P-2 (Lane C)
        out.append("assumption: the sources given are not read yet: the facts come from the brief alone")
    if not research.strip():
        if fmt in ("launch", "app-promo"):
            out += [
                "question: which product page, store link or recordings show the product?",
                "assumption: no product source: the plan shows only what the brief says",
            ]
        else:
            out += [
                "question: which 2-3 sources should the facts come from (links, files or pasted text)?",
                "assumption: no sources: the facts come from the brief alone",
            ]
    return out


class Beat(_Step):
    role: Role = "proof"  # the sequence role it fits (a format's outline names kinds; code sets the roles)
    idea: str = Field(max_length=200)
    kind: str = ""  # with a format: the beat's place in its grammar (mechanism, tip, callback, ...)
    job: str = ""
    words_min: int = 0
    words_max: int = 0
    callback: bool = False  # it answers or calls back the opening line


class GrammarBeat(_Step):
    kind: str = Field(min_length=1)
    fits: Role
    job: str = Field(min_length=1)
    share: float = Field(gt=0, lt=1)  # of the video's time
    optional: bool = False  # dropped in short videos
    callback: bool = False  # it answers the opening line: the per-beat script (#453) asks for and checks it


class Grammar(_Step):
    id: Format
    fits: str
    beats: list[GrammarBeat] = Field(min_length=3, max_length=8)

    @model_validator(mode="after")
    def _shape(self) -> Grammar:
        if (self.beats[0].fits, self.beats[-1].fits) != ("hook", "close"):
            raise ValueError(f"{self.id}: the first beat must fit the hook and the last the close")
        if abs(sum(b.share for b in self.beats) - 1) > 0.01:
            raise ValueError(f"{self.id}: the beats' shares must add up to 1")
        return self


GRAMMARS = {
    g.id: g
    for g in (
        Grammar.model_validate_json(f.read_text("utf8"))
        for f in sorted((Path(__file__).parents[1] / "formats" / "writer").glob("*.json"))
    )
}
SHORT = 20  # seconds; at or under it, optional beats are dropped


FORMAT_SEC = 30  # a format brief without seconds: its word budgets and length


def beats_for(fmt: Format, seconds: float) -> list[Beat]:
    """The format's beats for this length, each with its word range: 2.2 words a second of its share up to
    the most the fit-to-time check allows for that share (WORDS_PER_SEC with 15% slack). Shortcut: the plan's
    beat times still come from its sequences; the per-beat script (#453) sets them from these budgets."""
    keep = [b for b in GRAMMARS[fmt].beats if seconds > SHORT or not b.optional]
    total = sum(b.share for b in keep)
    return [
        Beat(
            role=b.fits,
            idea="",
            kind=b.kind,
            job=b.job,
            words_min=max(1, math.floor(b.share / total * seconds * 2.2)),
            words_max=max(1, math.floor(b.share / total * seconds * WORDS_PER_SEC * 1.15)),
            callback=b.callback,
        )
        for b in keep
    ]


def given_beats(given: list[str], grammar: list[Beat], seconds: float) -> list[Beat]:
    """Beats from the person's own story beats: the format's kinds and budgets when the counts match, else
    a hook, proof beats, a payoff and a close sharing the time evenly."""
    if len(grammar) == len(given):
        return [g.model_copy(update={"idea": x[:200]}) for g, x in zip(grammar, given, strict=True)]
    n = len(given)
    proof: list[Role] = ["proof"] * max(0, n - 3)
    roles: list[Role] = ["hook", "proof", "close"] if n == 3 else ["hook", *proof, "payoff", "close"]
    per = seconds / n
    return [
        Beat(
            role=r,
            idea=x[:200],
            kind=f"beat {i + 1}",
            job="tell this beat of the person's story, following from the one before",
            words_min=max(1, math.floor(per * 2.2)),
            words_max=max(1, math.floor(per * WORDS_PER_SEC * 1.15)),
            callback=i == n - 1 and n > 2,
        )
        for i, (r, x) in enumerate(zip(roles, given, strict=True))
    ]


class Outline(_Step):
    core_promise: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
    ]  # the one line the video is built around
    audience: str
    problem: str
    hook: str
    tone: str
    cta: str
    target_sec: float = Field(ge=6, le=180)  # as Brief.seconds
    beats: list[Beat] = Field(min_length=3, max_length=8)  # 3-6 without a format


class Line(_Step):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=400)]


BANNED = (  # openers and filler the references never use (writer plan P-8)
    "have you ever wondered",
    "ever feel like",
    "did you know",
    "in today's world",
    "in today's video",
    "let's dive",
    "delve",
    "game changer",
    "game-changer",
    "imagine a world",
    "buckle up",
    "in a nutshell",
)
PROMISE_BY = 0.35  # the core promise is said by this share of the video (core-promise-first)


def _promise_line(beats: list[Beat], promise: str = "") -> int:
    """The index of the line that crosses PROMISE_BY of the words: the promise is said by then; later when
    that line's budget is too small to hold the promise word for word."""
    total, done, need = sum(b.words_min + b.words_max for b in beats), 0, word_count(promise)
    for i, b in enumerate(beats):
        done += b.words_min + b.words_max
        if done >= PROMISE_BY * total and b.words_max >= need:
            return i
    return len(beats) - 1


STOP = set(
    [
        "and",
        "are",
        "but",
        "can",
        "did",
        "for",
        "has",
        "how",
        "its",
        "not",
        "our",
        "the",
        "was",
        "who",
        "why",
        "you",
        "about",
        "after",
        "also",
        "because",
        "something",
        "sometimes",
        "people",
        "been",
        "come",
        "could",
        "does",
        "done",
        "each",
        "ever",
        "from",
        "have",
        "here",
        "into",
        "just",
        "like",
        "make",
        "more",
        "most",
        "much",
        "only",
        "other",
        "over",
        "really",
        "right",
        "same",
        "some",
        "such",
        "than",
        "that",
        "their",
        "them",
        "then",
        "there",
        "these",
        "they",
        "this",
        "those",
        "very",
        "want",
        "were",
        "what",
        "when",
        "where",
        "which",
        "while",
        "will",
        "with",
        "would",
        "your",
        "yours",
    ]
)


OPENERS = ("so", "but", "and")  # one line a video may open with one: more reads as a list, not a story
LINKS = {"so", "but", "and", "then", "that's", "which", "because", "now", "plus", "also"}  # link words


def _stem(w: str) -> str:
    """A rough English stem, cut at 5 letters: "crying", "cries" and "cry" meet, as do "waking" and
    "wake", "running" and "run"."""
    for end in ("ing", "ed", "es", "s", "e"):
        if w.endswith(end) and len(w) - len(end) >= 3:
            w = w[: -len(end)]
            break
    if len(w) > 3 and w[-1] == w[-2]:
        w = w[:-1]
    return (w[:-1] + "y" if w.endswith("i") else w)[:5]  # "cries" and "cry"


def _content(line: str) -> set[str]:
    """A line's English content words, stemmed; common words left out. Shortcut: English only (Arabic and
    Urdu give none) until a stemmer per language."""
    return {_stem(w) for w in _norm(line).split() if len(w) > 2 and w.isascii() and w not in STOP}


def line_problems(beats: list[Beat], lines: list[str], promise: str) -> list[str]:
    """A format's script checks for the lines so far: budget both ways, banned phrases, promise, callback."""
    out: list[str] = []
    opened = 0  # the line that opened with So, But or And
    for i, (b, line) in enumerate(zip(beats, lines, strict=False)):
        n = word_count(line)
        if not b.words_min <= n <= b.words_max:
            out.append(f"line {i + 1}: {n} words; the {b.kind} beat needs {b.words_min}-{b.words_max}")
        out += [f'line {i + 1} says "{p}": never use it' for p in BANNED if _norm(p) in _norm(line)]
        if b.kind == "question" and not any(c in line for c in "?\u061f\uff1f"):  # Latin, Arabic, full-width
            out.append(f"line {i + 1}: the question beat must ask a question")
        first = _norm(line).split()[:1]
        # "So ... So ...": linked like a list, not a story; subjects ("Your ... Your ...") may repeat
        if i and first and first[0] in LINKS and first == _norm(lines[i - 1]).split()[:1]:
            out.append(f'line {i + 1} starts with "{first[0]}" like the line before: start it differently')
        elif first and first[0] in OPENERS and opened:
            out.append(
                f'line {i + 1} starts with "{first[0]}": line {opened} already starts with So, But or And; '
                "start this one with its subject"
            )
        if first and first[0] in OPENERS:
            opened = opened or i + 1
    by = _promise_line(beats, promise)
    if len(lines) > by and _norm(promise) not in _norm(" ".join(lines[: by + 1])):
        out.append(f'line {by + 1}: say the core promise word for word by this line: "{promise}"')
    if len(lines) == len(beats) > 1 and _norm(lines[-1]).strip() == _norm(promise).strip():
        out.append(f"line {len(lines)}: the close repeats the promise word for word: say something new")
    for i, (b, line) in enumerate(zip(beats, lines, strict=False)):  # "yawns" answers "yawn"
        opening = _content(lines[0])  # under two (short, or mostly not English): nothing to check against
        opening = opening if len(opening) >= 2 else set()
        if i and b.callback and _norm(lines[0]).strip() in _norm(line):
            out.append(f"line {i + 1}: it repeats the opening line: answer it in new words")
        elif i and b.callback and opening and not opening & _content(line):
            out.append(f"line {i + 1}: it must answer the opening line, reusing its key word: {lines[0]!r}")
    return out


class Script(_Step):
    lines: list[
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]
    ]  # one spoken line per beat; the count is set per run


PAIRS = ('""', "''", "\u201c\u201d", "\u2018\u2019", "\u00ab\u00bb")


def _unwrap(v: Any, numbered: bool = False) -> Any:
    """Models quote on-screen words (and number list steps): a pair wrapping it all goes ('""' becomes
    empty), then, for steps, a leading "1." or "1)". An apostrophe between letters is not a quote."""
    if not isinstance(v, str):
        return v
    v = re.sub(r"^\d+[.)]\s+", "", v.strip().rstrip(".")) if numbered else v.strip()  # 1. "Sign up".
    inner = re.sub(r"(?<=\w)['\u2019](?=\w)", "", v[1:-1])
    if len(v) >= 2 and v[0] + v[-1] in PAIRS and not {v[0], v[-1]} & set(inner):
        v = v[1:-1].strip()
    return re.sub(r"^\d+[.)]\s+", "", v) if numbered else v


def _long_ok(info: ValidationInfo) -> bool:
    """Whether words too long for the screen may pass (the last try): the plan's checks flag them."""
    return bool((info.context or {}).get("long_ok"))


class Words(_Step):
    text: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]  # on screen

    @field_validator("text", mode="before")
    @classmethod
    def _unquote(cls, v: Any) -> Any:
        return _unwrap(v)

    @model_validator(mode="after")
    def _six_words(self, info: ValidationInfo) -> Words:
        if word_count(self.text) > 6 and not _long_ok(info):
            raise ValueError(f"at most 6 words on screen (got {word_count(self.text)})")
        return self


class Slot(_Step):
    shows: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=220)
    ]  # what the viewer sees, the on-screen words in quotes


def schema_of(model: type[_Step]) -> dict[str, Any]:
    """The model's schema with $defs inlined: Ollama turns it into a grammar, one plain schema is safest."""
    schema = model.model_json_schema()
    defs = schema.pop("$defs", {})

    def sub(node: Any) -> Any:
        if isinstance(node, dict):
            if "$ref" in node:
                return sub(defs[node["$ref"].rsplit("/", 1)[1]])
            return {k: sub(v) for k, v in node.items() if k != "title"}
        return [sub(v) for v in node] if isinstance(node, list) else node

    out: dict[str, Any] = sub(schema)
    return out


def _obj(props: dict[str, Any]) -> dict[str, Any]:
    return {"type": "object", "properties": props, "required": list(props), "additionalProperties": False}


SHOWS = schema_of(Slot)
WORDS = schema_of(Words)


class Steps(_Step):
    steps: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]] = (
        Field(min_length=2, max_length=4)
    )

    @field_validator("steps", mode="before")
    @classmethod
    def _unquote(cls, v: Any) -> Any:
        return [_unwrap(s, numbered=True) for s in v] if isinstance(v, list) else v

    @model_validator(mode="after")
    def _short(self, info: ValidationInfo) -> Steps:
        if (long := [s for s in self.steps if word_count(s) > 4]) and not _long_ok(info):
            raise ValueError(f"at most 4 words a step: {long}")
        return self


STEPS = schema_of(Steps)
# What a slot block takes from the writer: on-screen words, diagram steps, or (legacy) a described scene
KIND = {"type.kinetic": "text", "diagram.flow": "steps", "diagram.process": "steps"}
ASK = {
    "text": "`text`: the words on screen, at most 6, adding to the line.",
    "steps": "`steps`: 2-4 short steps (at most 4 words each) the line explains, from the facts only.",
}
SCHEMA = {"text": WORDS, "steps": STEPS}


KIT = json.loads((Path(__file__).parents[1] / "src" / "plan" / "char2d" / "kit.json").read_text("utf8"))
OPEN = {
    "pose": KIT["poses"],
    "expression": KIT["expressions"],
    "name": KIT["icons"],
}  # param -> the kit's list
FIELD = {"name": "icon"}  # what the writer calls an open param
# Params named, not picked. Shortcut: icons are picked from the drawn ones until the renderer maps any plain
# name to an icon (#471); then add "name": {"type": "string", "description": "the object, 1-2 words"}.
FREE: dict[str, dict[str, str]] = {}


def _open(s: SeqShot) -> list[tuple[int, str, str]]:
    """A sequence shot's open params ("?": the writer picks from the kit per shot): (layer, param, field)."""
    out: list[tuple[int, str, str]] = []
    count: dict[str, int] = {}
    for n, layer in enumerate(s.layers):
        for p, v in layer.params.items():
            if v == "?" and p in OPEN:
                f = FIELD.get(p, p)
                count[f] = count.get(f, 0) + 1
                out.append((n, p, f"{f}_{count[f]}"))
    return out


def _look(picks: dict[str, str]) -> str:
    """A shot's picture as the writer picked it (pose, expression, icon); fixed layers such as crowds don't
    count, as the writer can't change them."""
    return " ".join(v.strip().lower() for v in picks.values())  # as the renderer reads a name


def _distinct_looks(
    slots: list[tuple[str, int, SeqShot]], picks: dict[str, dict[str, str]], callbacks: set[int]
) -> None:
    """The last try: a shot that repeats a picture gets the first unused kit pick, changing its last open
    param first (an expression, an icon) and its first (the action the line names) last. A callback beat's
    shot may repeat the opening beat's picture on purpose."""
    seen: dict[str, int] = {}  # picture -> the beat that showed it first
    for k, i, s in slots:
        look = _look(picks[k])
        if look in seen and not (i in callbacks and seen[look] == 0):
            for _, p, f in reversed([o for o in _open(s) if o[1] not in FREE]):
                new = next((v for v in OPEN[p] if _look({**picks[k], f: v}) not in seen), None)
                if new is not None:
                    picks[k][f] = new
                    break
        if look := _look(picks[k]):
            seen.setdefault(look, i)


def _fits(param: str, value: str) -> bool:
    """A pick the kit can draw: one from its list, or any plain name for a FREE param."""
    return bool(value.strip()) if param in FREE else value in OPEN[param]


def _slot_schema(s: SeqShot) -> Any:
    """The slot's answer schema: its words, steps or scene, plus its open params as the kit's choices."""
    schema = json.loads(json.dumps(SCHEMA.get(_kind(s.block), SHOWS)))
    for _, p, f in _open(s):
        schema["properties"][f] = FREE.get(p) or {"type": "string", "enum": OPEN[p]}
        schema["required"] = [*schema.get("required", []), f]
    return schema


def _kind(block: str) -> str:
    return KIND.get(block, "shows")


def _copies_layout(block: str, shows: str) -> bool:
    """Does the answer mostly repeat the block's own layout description instead of this video's things?"""
    layout = set(_norm(str(SCENES.get(block.removeprefix("legacy."), {}).get("shows", ""))).split())
    mine = [w for w in _norm(re.sub(r'"[^"]*"', " ", shows)).split() if len(w) > 3]  # quotes: on-screen words
    return len(mine) >= 3 and sum(w in layout for w in mine) >= 0.7 * len(mine)


def _not_the_layout(key: str, block: str, shows: str, last_try: bool = False) -> str:
    """The answer, unless it copies its layout (ValueError: asked again). The last try goes on, flagged by
    the plan's checks: one slot with nothing of its own to show must not stop the whole plan."""
    if _copies_layout(block, shows) and not last_try:
        raise ValueError(
            f"{key} copies the layout description: name what THIS video shows there (its people, things, "
            "actions), not how the shot moves"
        )
    return shows


FACTS_MAX = 6000  # research characters in a prompt: a long text would push the instructions out of context


def _sensitive(text: str) -> list[str]:
    return [k for k, rx in SENSITIVE.items() if re.search(rf"\b(?:{rx})\b", text, re.I)]


def _dump(v: Any) -> str:
    return json.dumps(v, ensure_ascii=False)  # the model reads the text itself, not \u escapes


def _norm(s: str) -> str:
    """Whole words with a space on each side, so "go" is not found inside " a logo " (scripts with spaces)."""
    words = [w.strip("'") for w in split_words(s.lower().replace("\u2019", "'"))]
    return " " + " ".join(words) + " "


def _repeats(line: str, screen: str) -> bool:
    """Whether a shot's screen says its beat's voice line again: the same words, or most of a longer line."""
    said, shown = _norm(line).split(), set(_norm(screen).split())
    if len(said) < 3:  # "Stop." inside "a hand raised to signal stop" is not a repeat
        return bool(said) and said == _norm(" ".join(re.findall(r'"([^"]*)"', screen))).split()
    return sum(w in shown for w in said) >= 0.8 * len(said)


def _numbers(s: str) -> set[str]:
    # shortcut: digits only, not spelled numbers ("seven"); scripts/studio/numbers.mjs reads both, and the
    # claim ledger (critique 2, C3) replaces this check.
    found = re.findall(r"\d+(?:\.\d+)?", re.sub(r"(?<=\d),(?=\d{3}\b)", "", s))  # 1,000 is 1000
    found = [format(Decimal(n), "f") for n in found]  # any digit script: "٢٠" is 20
    return {n.rstrip("0").rstrip(".") if "." in n else n for n in found}  # 1.50 is 1.5


def _research(project: Path) -> str:
    """The project's research text, as loadSources in scripts/studio/project.mjs reads it."""
    folder = project / "research"
    if not (folder / "index.json").is_file():
        return ""
    try:
        sources = json.loads((folder / "index.json").read_text("utf8")).get("sources", [])
        files = [folder / (s["file"] if s.get("kind") == "user" else f"{s['dir']}/text.txt") for s in sources]
        return "\n".join(f.read_text("utf8") for f in files if f.is_file())
    except (OSError, ValueError, KeyError, AttributeError, TypeError) as e:
        raise ValueError(f"research/ is unreadable: {type(e).__name__}: {e}") from e


def _models_used(folder: Path) -> str:
    """The models that answered the steps (models.json, saved by `studio write`) when no model was set."""
    try:
        used = json.loads((folder / "models.json").read_text("utf8"))
        return ", ".join(sorted(set(used.values())))
    except (OSError, ValueError, AttributeError, TypeError):
        return "writer.models.json"


def _recent(project: Path) -> list[str]:
    """Sequence variants in the other projects' newest plans, oldest first (the plans are the history)."""
    plans = [p for p in project.parent.glob("*/plan.json") if p.parent != project]
    out: list[str] = []
    for p in sorted(plans, key=lambda p: p.stat().st_mtime, reverse=True)[:HISTORY][::-1]:  # oldest first
        try:
            out += [s.get("sequence", "") for s in json.loads(p.read_text("utf8")).get("shots", [])]
        except (OSError, ValueError, AttributeError, TypeError):
            continue  # an unreadable plan has no history to give
    return [s for s in out if s]


def _rules(sensitive: list[str], language: str = "en") -> str:
    rules = (
        f"You write short social videos in {LANGUAGES[language]}. Plain words, one idea per line. "
        "Never invent numbers, names or facts: use only what the brief and facts say; "
        "with no facts given, stay qualitative."
    )
    if sensitive:
        rules += (
            f" This topic is sensitive ({', '.join(sensitive)}): never state a ruling, cure or advice in"
            ' your own voice. Quote named sources instead ("According to ...", "Scholars such as ... say"),'
            " and say when opinions differ."
        )
    return rules


class _Run:
    """One write/ folder: reads the finished steps, and says what to ask next."""

    def __init__(self, folder: Path) -> None:
        self.dir = folder
        self.brief = Brief.model_validate_json((folder / "brief.json").read_text("utf8"))
        given = _given_facts(self.brief)  # pasted facts lead: only these, and research, may be said
        self.from_sources = _research(folder.parent)  # what the sources gave once read
        self.research = (f"Facts given:\n{given}\n" if given else "") + self.from_sources
        cut = " (research cut short)" if len(self.research) > FACTS_MAX else ""
        beats = "".join(f"\n- {b}" for b in self.brief.beats)
        beats = f"\nStory beats:{beats}" if beats else ""  # the person's beats are facts too
        self.facts = f"{self.brief.brief}{beats}\n{self.research[:FACTS_MAX]}{cut}"
        # the numbers a line may say: the brief, the beats and the whole research (not the prompt's cut)
        self.known = _numbers(f"{self.brief.brief} {' '.join(self.brief.beats)} {self.research}")
        self.sensitive = _sensitive(self.brief.brief)  # the topic; research footers say "legal", "terms"
        self.system = _rules(self.sensitive, self.brief.language)
        self.notes: list[str] = []  # the brief's questions and assumptions, for the plan's openQuestions

    def read(self, step: str, check: Any) -> tuple[Any, dict[str, Any] | None]:
        """(the step's checked answer or None, the request to make when there is none)."""
        f = self.dir / f"{step}.json"
        bad = sorted(self.dir.glob(f"{step}.bad-*.json"))
        error = ""
        if f.exists():
            try:
                return check(json.loads(f.read_text("utf8"))), None
            except (ValueError, KeyError, TypeError) as e:  # pydantic's ValidationError is a ValueError
                error = str(e)[:600]
                bad.append(f.rename(self.dir / f"{step}.bad-{len(bad) + 1}.json"))  # kept, never deleted
        if len(bad) >= TRIES:
            return None, {"error": f"{step}: {len(bad)} answers failed their checks; last: {error}"}
        return None, {"attempt": len(bad) + 1, "error_before": error}

    def request(self, step: str, retry: dict[str, Any], prompt: str, schema: Any) -> dict[str, Any]:
        if "error" in retry:
            return retry
        if retry["error_before"]:
            prompt += f"\n\nYour last answer was rejected: {retry['error_before']}\nAnswer again, fixed."
        return {
            "step": step,
            "file": f"{step}.json",
            "attempt": retry["attempt"],
            "system": self.system,
            "prompt": prompt,
            "schema": schema,
        }


def next_step(folder: Path) -> dict[str, Any]:
    """The next model request for this write/ folder, or {"done": True, ...} once plan.json is written."""
    try:
        if (folder / "done.json").is_file():  # finished: the same answer, not another plan
            done: dict[str, Any] = json.loads((folder / "done.json").read_text("utf8"))
            return {**done}  # TypeError when it is not an object
        run = _Run(folder)
    except (OSError, ValueError, TypeError) as e:  # pydantic's ValidationError is a ValueError
        return {"error": f"cannot start from {folder}: {e}"}
    seconds = run.brief.seconds
    roles = {r for s in SEQUENCES.values() if run.brief.style in s.styles for r in s.fits}
    if lack := sorted({"hook", "close"} - roles):  # before any model call: no plan can end without them
        return {
            "error": f'no "{run.brief.style}" sequence fits the {", ".join(lack)} beat: add one to sequences/'
        }

    guess = None
    if run.brief.format == "":
        guess, retry = run.read("format", Guess.model_validate)
        if retry is not None:
            return run.request(
                "format",
                retry,
                f"Brief: {run.brief.brief}\n\nWhich kind of short video is this? explainer (why or how "
                "something works), story (what happened to someone), launch (a new product), app-promo "
                "(what an app lets you do), reminder (a value or practice, often faith or health), "
                "how-made (how a thing was made), how-to (steps the viewer follows to do something), "
                "build-chain (one thing built step by step, each fix answering a new danger), "
                "twist (a story with a paradox, rivals and a twist). "
                "sure: false if the brief could be two kinds.",
                schema_of(Guess),
            )
    run.notes = _intake(run.brief, guess, run.research, run.from_sources)
    b = run.brief
    fmt = b.format or (guess.format if guess else "")
    wants = "".join(
        [
            f"\nFormat: {fmt}." if fmt else "",
            f"\nAudience: {b.audience}." if b.audience else "",
            f"\nThe script must say: {'; '.join(b.must_say)}." if b.must_say else "",
            f"\nNever say: {'; '.join(b.must_not_say)}." if b.must_not_say else "",
            f'\nThe call to action is exactly: "{b.cta}".' if b.cta else "",
        ]
    )

    from studio_api.write_chain import CHAIN_FORMATS, chain_step  # it imports this module

    if fmt in CHAIN_FORMATS:  # many small calls, each with a tiny context (#582)
        return chain_step(run, fmt, wants)
    grammar = beats_for(fmt, seconds or FORMAT_SEC) if b.format is not None and fmt else []
    if b.beats:  # the person's beats drive the outline: in their order, none invented
        grammar = given_beats(b.beats, grammar, seconds or FORMAT_SEC)
    if lack := sorted({g.role for g in grammar} - roles):  # before the outline call
        return {"error": f'no "{b.style}" sequence fits the {", ".join(lack)} beat of a {fmt}: add one'}

    def check_outline(data: Any) -> Outline:
        if grammar and isinstance(data, dict) and isinstance(data.get("beats"), dict):  # keyed by kind
            given = data["beats"]
            if missing := [g.kind for g in grammar if g.kind not in given]:
                raise ValueError(
                    f"give one idea for each beat: {', '.join(g.kind for g in grammar)} (missing "
                    f"{', '.join(missing)})"
                )
            data = {
                **data,
                "beats": [{"kind": g.kind, "idea": given[g.kind]} for g in grammar if g.kind in given],
            }
        o = Outline.model_validate(data)
        if grammar:  # the model wrote the ideas; the order, roles and budgets are the format's
            if (got := [x.kind for x in o.beats]) != (order := [g.kind for g in grammar]):
                raise ValueError(
                    f"give the beats in this order: {', '.join(order)}, each idea doing its own beat's job "
                    f"(got {', '.join(got)})"
                )
            return o.model_copy(
                update={
                    "target_sec": float(seconds or FORMAT_SEC),  # the length the budgets were built for
                    "beats": [
                        g.model_copy(update={"idea": g.idea or x.idea})
                        for g, x in zip(grammar, o.beats, strict=True)
                    ],
                }
            )
        if lack := sorted({b.role for b in o.beats} - roles):
            raise ValueError(
                f'no "{run.brief.style}" sequence fits a {", ".join(lack)} beat; use only {sorted(roles)}'
            )
        if len(o.beats) > 6:
            raise ValueError("give 3-6 beats")
        if (o.beats[0].role, o.beats[-1].role) != ("hook", "close"):
            raise ValueError("the first beat must be the hook and the last the close")
        return o

    outline, retry = run.read("outline", check_outline)
    if retry is not None:
        length = f"{seconds or FORMAT_SEC:g} seconds" if seconds or grammar else "15-60 seconds"
        return run.request(
            "outline",
            retry,
            f"Brief: {run.facts.strip()}{wants}\n\nPlan the video ({length}). core_promise: the ONE "
            "thing the viewer must remember, at most 12 words. "
            + (
                f"beats: exactly {len(grammar)}, in this order, each idea doing its job:\n"
                + "\n".join(f"{i + 1}. {g.kind}: {g.idea or g.job}" for i, g in enumerate(grammar))
                if grammar
                else "beats: 3-6 story beats in order, the first a hook, the last a close that repeats the "
                "promise; proof beats show why it is true, payoff what one gains."
            ),
            _outline_schema(roles, [g.kind for g in grammar]),
        )
    target = float(seconds or outline.target_sec)
    n = len(outline.beats)

    def check_script(data: Any) -> Script:
        s = Script.model_validate(data)
        if len(s.lines) != n:
            raise ValueError(f"give exactly {n} lines, one per beat (got {len(s.lines)})")
        return s

    claim_notes: list[str] = []  # claims the facts don't hold that a reword couldn't remove
    if outline.beats[0].kind:  # a format: one beat at a time (writer plan P-8)
        written: list[str] = []
        known = run.known
        for i in range(len(outline.beats)):
            step = f"script.b{i + 1}"
            last_try = len(list(run.dir.glob(f"{step}.bad-*.json"))) >= TRIES - 1

            def check_line(data: Any, i: int = i, last_try: bool = last_try) -> str:
                text: str = Line.model_validate(data).text
                wrong = [
                    p
                    for p in line_problems(outline.beats, [*written, text], outline.core_promise)
                    if p.split(":")[0].split()[:2] == ["line", str(i + 1)]  # this line's own problems
                ]
                # the brief's rules, which the fix step checks for briefs without a format
                wrong += [f'never say "{p}"' for p in run.brief.must_not_say if _norm(p) in _norm(text)]
                wrong += [f'"{d}" is not in the brief or facts' for d in _numbers(text) - known]
                if i == len(outline.beats) - 1:
                    said = _norm(" ".join([*written, text]))
                    wrong += [
                        f'the script must say "{p}"' for p in run.brief.must_say if _norm(p) not in said
                    ]
                if wrong and not last_try:  # the last try goes on, flagged by the plan's checks
                    raise ValueError("; ".join(wrong))
                return text

            line, retry = run.read(step, check_line)
            if retry is not None:
                return run.request(
                    step, retry, _beat_prompt(run, outline, i, written, wants), schema_of(Line)
                )
            written.append(line)
        got = _grounded(run, outline, written, known, wants)
        if isinstance(got, dict):
            return got
        written, claim_notes = got
        script = Script(lines=written)
        retry = None
    else:
        script, retry = run.read("script", check_script)
    if retry is not None:
        beats = "\n".join(
            f"{i + 1}. {b.kind or b.role}: {b.idea}"
            + (f" (job: {b.job}; {b.words_min}-{b.words_max} words)" if b.kind else "")
            for i, b in enumerate(outline.beats)
        )
        schema = schema_of(Script)
        schema["properties"]["lines"] |= {"minItems": n, "maxItems": n}
        return run.request(
            "script",
            retry,
            f"Brief: {run.facts.strip()}{wants}\nCore promise: {outline.core_promise}\nBeats:\n{beats}\n\n"
            f"Write {n} spoken lines, one per beat, about {round(target * WORDS_PER_SEC)} words in all "
            f"({WORDS_PER_SEC} words a second for {target:g} s). The last line says the core promise "
            "word for word.",
            schema,
        )

    style = run.brief.style
    fits = [
        [k for k, s in SEQUENCES.items() if b.role in s.fits and style in s.styles] for b in outline.beats
    ]
    if missing := sorted({b.role for b, ok in zip(outline.beats, fits, strict=True) if not ok}):
        return {"error": f'no "{style}" sequence fits the {", ".join(missing)} beat: add one to sequences/'}

    def check_choice(data: Any) -> list[str]:
        picks = [data[f"beat{i + 1}"] for i in range(n)]
        wrong = [p for p, ok in zip(picks, fits, strict=True) if p not in ok]
        if wrong:
            raise ValueError(f"not a listed sequence: {wrong}")
        return picks

    picks, retry = run.read("choose", check_choice)
    if retry is not None:
        menu = "\n".join(
            f"beat{i + 1} ({b.role}: {line}):\n"
            + "\n".join(f"  - {k}: {SEQUENCES[k].title}" for k in fits[i])
            for i, (b, line) in enumerate(zip(outline.beats, script.lines, strict=True))
        )
        return run.request(
            "choose",
            retry,
            f"Pick the sequence that best shows each beat.\n{menu}",
            _obj({f"beat{i + 1}": {"type": "string", "enum": fits[i]} for i in range(n)}),
        )

    variants = _variants(run, picks, fits)
    slots = [
        (f"{i + 1}.{s.slot}", i, s)
        for i, (seq, var) in enumerate(variants)
        for v in SEQUENCES[seq].variants
        if v.id == var
        for s in v.shots
    ]

    last_try = len(list(run.dir.glob("slots.bad-*.json"))) >= TRIES - 1
    callbacks = {i for i, b in enumerate(outline.beats) if b.callback}  # may show the opening's picture

    def check_slots(data: Any, long_ok: bool = last_try) -> tuple[dict[str, Any], dict[str, dict[str, str]]]:
        """Each slot's words, steps or scene, and its picks for the open params."""
        out: dict[str, Any] = {}
        picks: dict[str, dict[str, str]] = {}
        seen: dict[str, str] = {}
        wrong: list[str] = []
        for k, _, s in slots:
            given = dict(data[k])
            picks[k] = {f: str(given.pop(f, "")) for _, _, f in _open(s)}
            if bad := [f for (_, p, f) in _open(s) if not _fits(p, picks[k][f])]:
                raise ValueError(f"{k}: pick {', '.join(bad)} from the list given")
            kind = _kind(s.block)
            if kind == "text":
                out[k] = Words.model_validate(given, context={"long_ok": long_ok}).text
            elif kind == "steps":
                out[k] = Steps.model_validate(given, context={"long_ok": long_ok}).steps
            else:
                out[k] = _not_the_layout(k, s.block, Slot.model_validate(given).shows, last_try)
        if last_try:  # the model had its tries to pick new pictures: the repeats take unused picks
            _distinct_looks(slots, picks, callbacks)
        for k, i, s in slots:  # each on-screen fact and picture once in the video (a callback's picture may)
            look = _look(picks[k])
            keys = [_norm(out[k])] if _kind(s.block) == "text" else []
            for n in keys + [f"picture:{look}"] * bool(look):
                if n in seen and not (
                    n.startswith("picture:") and i in callbacks and seen[n].startswith("1.")
                ):
                    wrong.append(
                        f"{k} shows the same {'picture' if 'picture:' in n else 'words'} as {seen[n]}"
                    )
                seen[n] = k
        if wrong and not last_try:  # the last try goes on, flagged by the plan's checks
            raise ValueError("; ".join(wrong) + ": each shot shows something new")
        return out, picks

    got, retry = run.read("slots", check_slots)
    if retry is not None:
        lines = "\n".join(
            f"{k} ({s.slot} shot): voice line {script.lines[i]!r}. "
            + ASK.get(
                _kind(s.block),
                "`shows`: what this shot shows of that line. Layout (how it moves, not what it shows): "
                f"{SCENES.get(s.block.removeprefix('legacy.'), {}).get('shows', '')}",
            )
            for k, i, s in slots
        )
        return run.request(
            "slots",
            retry,
            f"Video: {run.facts.strip()}\nAnswer each shot in the field its line names, about THIS video's "
            "topic; a `shows` sentence puts its on-screen words in double quotes (at most 6). Never copy the "
            "layout's words, never repeat the voice line, and every shot's words differ. Pick each pose, "
            "expression and icon so the shot acts out its line: when the line names an action the list has "
            "(a yawn, a wave), show that action; each icon is the object the line is about. No two shots "
            "share the same pose, expression and icon.\n" + lines,
            _obj({k: _slot_schema(s) for k, _, s in slots}),
        )
    shows, picks = got
    plan, problems = _assemble(run, outline, script.lines, variants, shows, target, picks)
    # only text problems: the model can't fix timing or ids by rewording. A format's lines were already
    # asked again one by one; shortcut: no whole-script fix for them, until the critic step (writer plan P-9)
    beat_lines = bool(outline.beats[0].kind)  # a format's lines were checked one by one: only shots are fixed
    on_screen = ("shot ", "the video must not say or show")  # what the shots-only fix can change
    fixable = [p for p in problems[1] if p.startswith(on_screen)] if beat_lines else problems[1]
    if fixable:  # a format's line problems were retried already: they are published as they are
        fix, retry = run.read(
            "fix",
            lambda d: (
                script.lines if beat_lines else check_script({"lines": d["lines"]}).lines,
                check_slots(d["shots"], long_ok=False),  # a rewording that is too long is asked again
            ),
        )
        if retry is not None and "error" not in retry:
            listing = "\n".join(f"- {p}" for p in fixable)
            given = {k: {"answer": v, **picks.get(k, {})} for k, v in shows.items()}  # with its picks
            lines_field = (
                {}
                if beat_lines
                else {"lines": {"type": "array", "items": {"type": "string"}, "minItems": n, "maxItems": n}}
            )
            return run.request(
                "fix",
                retry,
                f"Core promise: {outline.core_promise}{wants}\nVoice lines: {_dump(script.lines)}\n"
                f"Shots: {_dump(given)}\nFacts: {run.facts.strip()}\n\nA check found these problems:\n"
                f"{listing}\nReturn all {'shots' if beat_lines else 'lines and shots'} again with these "
                "problems fixed, nothing else changed.",
                _obj(
                    {
                        **lines_field,
                        "shots": _obj({k: _slot_schema(s) for k, _, s in slots}),
                    }
                ),
            )
        if fix is not None:
            plan, problems = _assemble(run, outline, fix[0], variants, fix[1][0], target, fix[1][1])
    return _publish_plan(folder, plan, (problems[0], problems[1] + claim_notes))


class Verdict(_Step):
    line: int = Field(ge=1)
    ok: bool  # every factual or causal claim in the line is in the facts (a disputed one said as disputed)
    claim: str = ""  # the first claim that is not, when ok is false


class Verdicts(_Step):
    verdicts: list[Verdict]


def _grounded(
    run: _Run, outline: Outline, lines: list[str], known: set[str], wants: str
) -> dict[str, Any] | tuple[list[str], list[str]]:
    """With facts given (pasted or researched), each line may only claim what they say: the claims step
    (a small model as judge) finds claims they don't hold; the reword step rewrites those lines from the
    facts, its last try going on flagged. A request to make, or the lines and the notes left. Shortcut: for
    format briefs only (their lines are written one by one), until the whole-script path gets it too."""
    if not run.research.strip():
        return lines, []
    numbered = "\n".join(f"{i + 1}. {x}" for i, x in enumerate(lines))
    verdicts, retry = run.read("claims", lambda d: Verdicts.model_validate(d).verdicts)
    if retry is not None and "error" in retry:  # the judge is advice: the written lines go on, noted
        return lines, ["the claims check could not run: lines were not checked against the facts"]
    if retry is not None:
        return run.request(
            "claims",
            retry,
            f"Facts:\n{run.facts.strip()}\n\nScript:\n{numbered}\n\n"
            "For each line: ok is true when every number and every factual or causal claim in it is stated "
            "in the facts (a fact marked disputed must be said as uncertain: may, might, one idea). "
            "Feelings, questions and the story's own events are not claims. When ok is false, claim is "
            "the first claim the facts don't hold.",
            schema_of(Verdicts),
        )
    bad = {v.line: v.claim for v in verdicts if not v.ok and v.line <= len(lines)}
    if not bad:
        return lines, []
    last_try = len(list(run.dir.glob("reword.bad-*.json"))) >= TRIES - 1
    flagged: set[int] = set()  # lines the reword's last try still got wrong

    def check_reword(data: Any) -> list[str]:
        new = list(lines)
        for k in bad:
            new[k - 1] = Line.model_validate(data[str(k)]).text
        mine = {str(k) for k in bad}
        wrong = [  # the reworded lines' problems, and a callback that lost its opening's key word
            p
            for p in line_problems(outline.beats, new, outline.core_promise)
            if p.split(":")[0].split()[1] in mine or ("1" in mine and "answer the opening" in p)
        ]
        promise = _norm(outline.core_promise)
        if promise in _norm(" ".join(lines)) and promise not in _norm(" ".join(new)):
            wrong.append(f'keep the core promise word for word: "{outline.core_promise}"')
        for k in bad:
            text = new[k - 1]
            if _norm(text) == _norm(lines[k - 1]):
                wrong.append(f"line {k}: it is unchanged: say only what the facts say")
            wrong += [f'line {k}: "{d}" is not in the facts' for d in _numbers(text) - known]
            wrong += [f'line {k}: never say "{p}"' for p in run.brief.must_not_say if _norm(p) in _norm(text)]
        said, was = _norm(" ".join(new)), _norm(" ".join(lines))
        wrong += [  # only a phrase the reword itself dropped
            f'the script must say "{p}"'
            for p in run.brief.must_say
            if _norm(p) in was and _norm(p) not in said
        ]
        if wrong and not last_try:
            raise ValueError("; ".join(wrong))
        named = {p.split(":")[0].split()[1] for p in wrong if p.startswith("line ")}
        # a kept problem of another line (a lost callback) or of the whole script flags every reworded line
        everyone = bool(named - {str(k) for k in bad}) or any(not p.startswith("line ") for p in wrong)
        flagged.update(k for k in bad if everyone or str(k) in named)
        return new

    new, retry = run.read("reword", check_reword)
    if retry is not None and "error" in retry:  # advice too: the lines go on as written, noted
        return lines, [f"line {k}: a claim may not be in the facts: {c}" for k, c in bad.items()]
    if retry is not None:
        asks = "\n".join(
            f"line {k} ({outline.beats[k - 1].words_min}-{outline.beats[k - 1].words_max} words): the facts "
            f"don't say: {c}"
            for k, c in sorted(bad.items())
        )
        return run.request(
            "reword",
            retry,
            f"Facts:\n{run.facts.strip()}{wants}\n\nScript:\n{numbered}\n\n"
            f"These lines claim what the facts don't say:\n{asks}\nRewrite only those lines, same job and "
            "length, saying only what the facts say (a disputed fact as uncertain).",
            _obj({str(k): schema_of(Line) for k in bad}),
        )
    return new, [f"line {k}: a claim may not be in the facts: {c}" for k, c in bad.items() if k in flagged]


def _variants(run: _Run, picks: list[str], fits: list[list[str]]) -> list[tuple[str, str]]:
    """variants.json: the code's pick per beat, saved so a resumed run keeps it whatever the history does.

    No layout twice in one video: a beat whose pick has no variant left takes another sequence that fits it
    and has one; when none has, the least recent variant comes back.
    """
    f = run.dir / "variants.json"
    try:  # only for the same picks: a redone choose step picks again
        saved = json.loads(f.read_text("utf8"))
        if saved["picks"] == picks:
            return [(a, b) for a, b in saved["variants"]]
    except (OSError, ValueError, KeyError, TypeError):
        pass  # none yet, or unreadable: pick again
    recent = _recent(run.dir.parent)
    out: list[tuple[str, str]] = []
    used: set[str] = set()
    for seq, ok in zip(picks, fits, strict=True):
        if all(f"{seq}/{v.id}" in used for v in SEQUENCES[seq].variants):
            seq = next((k for k in ok if any(f"{k}/{v.id}" not in used for v in SEQUENCES[k].variants)), seq)
        var = pick_variant(SEQUENCES[seq], run.brief.seed or run.dir.parent.name, recent)
        used.add(f"{seq}/{var}")
        recent.append(f"{seq}/{var}")  # the same sequence twice in one video gets another variant
        out.append((seq, var))
    f.write_text(json.dumps({"picks": picks, "variants": out}), "utf8")
    return out


def _assemble(
    run: _Run,
    outline: Outline,
    lines: list[str],
    variants: list[tuple[str, str]],
    shows: dict[str, Any],
    target: float,
    picks: dict[str, dict[str, str]] | None = None,
) -> tuple[dict[str, Any], tuple[list[str], list[str]]]:
    """The plan, its plan_problems, and the writer's text problems (the ones a fix step can reword)."""
    shots: list[dict[str, Any]] = []
    beat_of: list[int] = []  # each shot's beat index (two beats may share a role)
    answers: list[tuple[str, Any]] = []  # each shot's slot kind and answer
    looks: list[str] = []  # each shot's picture, as the writer picked it
    for i, (seq, var) in enumerate(variants):
        title = SEQUENCES[seq].title
        mine = [s for v in SEQUENCES[seq].variants if v.id == var for s in v.shots]
        answers += [(s.block, shows[f"{i + 1}.{s.slot}"]) for s in mine]  # in shot order, as expand
        looks += [_look((picks or {}).get(f"{i + 1}.{s.slot}", {})) for s in mine]
        slots: dict[str, dict[str, JsonValue]] = {
            s.slot: {_kind(s.block): shows[f"{i + 1}.{s.slot}"]}
            if _kind(s.block) != "shows"
            else {"shows": shows[f"{i + 1}.{s.slot}"], "fit": title, "newSceneNeed": ""}
            for s in mine
        }
        part = expand(seq, var, slots)
        for shot, sh in zip(part, mine, strict=True):  # the writer's picks for the open params
            for n, p, f in _open(sh):
                shot["layers"][n]["params"][p] = (
                    (picks or {}).get(f"{i + 1}.{sh.slot}", {}).get(f, OPEN[p][0])
                )
        part[0]["say"] = lines[i]
        for s in part:
            s |= {"beat": outline.beats[i].kind or outline.beats[i].role, "proves": outline.beats[i].idea}
        shots += part
        beat_of += [i] * len(part)
    for n, s in enumerate(shots):
        s["id"] = str(n + 1)  # numeric, so the plan also exports to a storyboard
    if outline.beats[0].kind:  # a format: each beat's time follows its word budget, not its shot count
        mid = [b.words_min + b.words_max for b in outline.beats]
        own = [
            sum(s["durBeats"] for s, b in zip(shots, beat_of, strict=True) if b == i) for i in range(len(mid))
        ]
        for s, b in zip(shots, beat_of, strict=True):
            s["durBeats"] = round(s["durBeats"] * mid[b] / sum(mid) * sum(own) / own[b], 3)
    beats = sum(s["durBeats"] for s in shots)
    bpm = round(beats * 60 / target, 2)  # timing is code: the sequences' beats fill the target exactly
    open_questions = [f"{SENSITIVE_NOTE} ({', '.join(run.sensitive)}): a person checks every quote"] * bool(
        run.sensitive
    ) + run.notes
    plan = {
        "schemaVersion": 1,
        "project": run.dir.parent.name,
        "draftedBy": run.brief.model or _models_used(run.dir),
        "format": {"aspect": run.brief.aspect if run.brief.aspect in ASPECTS else "9:16"},
        "music": {"bpm": bpm},
        "findings": {
            "oneLiner": outline.core_promise,
            "audience": outline.audience,
            "problem": outline.problem,
            "features": [],
            "proofPoints": [],
            "tone": outline.tone,
        },
        "story": {
            "corePromise": outline.core_promise,
            "message": outline.core_promise,
            "hook": outline.hook,
            "arc": [f"{b.kind or b.role}: {b.idea}" for b in outline.beats],
            "cta": run.brief.cta or outline.cta,
            "format": run.brief.aspect,
            "targetSec": target,
            "styleNotes": run.brief.brief,
        },
        "shots": shots,
        "openQuestions": open_questions,
    }
    problems: list[str] = []
    on_screen: list[str] = []
    known = run.known
    shown: set[str] = set()  # on-screen words, as check_slots refuses before its last try: each once a video
    pictures: dict[str, int] = {}  # the writer's picks of each shot, as check_slots: no picture twice
    for s, b, (block, answer), look in zip(shots, beat_of, answers, looks, strict=True):
        kind = _kind(block)
        key = _norm(str(answer))
        if kind == "text" and key in shown:
            problems.append(f"shot {s['id']}: it shows the same words as another shot; show new words")
        if kind == "text":
            shown.add(key)
        if kind == "text" and (count := word_count(str(answer))) > 6:
            problems.append(f"shot {s['id']}: {count} words on screen, at most 6")
        if kind == "steps":
            problems += [
                f'shot {s["id"]}: the step "{step}" has {count} words, at most 4'
                for step in answer
                if (count := word_count(step)) > 4
            ]
        if kind == "shows" and _copies_layout(block, str(answer)):
            problems.append(
                f"shot {s['id']}: it copies its layout description; say what it shows of the line"
            )
        if look in pictures and not (outline.beats[b].callback and pictures[look] == 0):  # a callback may
            problems.append(f"shot {s['id']}: it shows the same picture as another shot")
        if look:
            pictures.setdefault(look, b)
        if kind != "shows":  # words or steps, shown as written
            quoted = " ".join(answer) if isinstance(answer, list) else str(answer)
            screen = f'"{quoted}"'  # compared as a quote, so a short line repeated on screen is caught
        else:
            screen = str(answer).replace("\u201c", '"').replace("\u201d", '"')
            quoted = " ".join(re.findall(r'"([^"]*)"', screen))  # the words on screen
        text = f"{s.get('say', '')} {quoted}"  # the words heard or read
        on_screen.append(quoted)
        problems += [
            f'shot {s["id"]}: the number "{d}" is not in the brief or facts' for d in _numbers(text) - known
        ]
        if _repeats(lines[b], screen):
            problems.append(f"shot {s['id']}: the screen repeats the voice line; show new words")
    said = _norm(" ".join(lines))
    heard_or_read = _norm(" ".join([*lines, *on_screen]))
    problems += [f'the script must say "{p}"' for p in run.brief.must_say if _norm(p) not in said]
    problems += [  # shortcut: whole words, so "cure" doesn't catch "cures"; list each form to ban it
        f'the video must not say or show "{p}"' for p in run.brief.must_not_say if _norm(p) in heard_or_read
    ]

    if outline.beats[0].kind:
        problems += line_problems(outline.beats, lines, outline.core_promise)
    elif _norm(outline.core_promise) not in _norm(lines[-1]):
        problems.append(f'the last line must say the core promise word for word: "{outline.core_promise}"')
    for i, line in enumerate(lines):
        sec = sum(
            shot_seconds(None, s["durBeats"], bpm) or 0 for s, b in zip(shots, beat_of, strict=True) if b == i
        )
        words, most = word_count(line), int(WORDS_PER_SEC * sec * 1.15)
        if words > most and not outline.beats[0].kind:  # a format's budgets are checked above
            problems.append(f"line {i + 1}: {words} words is too long for {sec:.1f} s (at most {most})")
    return plan, (plan_problems(load_plan(plan)), problems)


def _publish_plan(folder: Path, plan: dict[str, Any], issues: tuple[list[str], list[str]]) -> dict[str, Any]:
    """plan.json beside write/, or plan-<time>.json when one exists (never written over)."""
    plan["openQuestions"] += [f"plan check: {p}" for p in issues[0]] + [
        f"writer check: {p}" for p in issues[1]
    ]
    problems = issues[0] + issues[1]
    text = json.dumps(plan, ensure_ascii=False, indent=2) + "\n"
    out = folder.parent / "plan.json"
    if out.exists():
        out = out.with_name(f"plan-{datetime.now(UTC):%Y%m%d-%H%M%S-%f}.json")
    _publish(out, text)
    done = {"done": True, "plan": str(out), "problems": problems}
    (folder / "done.json").write_text(json.dumps(done, ensure_ascii=False), "utf8")
    return done


def main(argv: list[str]) -> int:
    if len(argv) != 2 or argv[0] != "next":
        print(__doc__)
        return 2
    out = next_step(Path(argv[1]))
    print(json.dumps(out, ensure_ascii=False))
    return 1 if "error" in out else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
