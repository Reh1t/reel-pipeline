"""The story-chain writer (#582): dense Shorts from many small model calls, each with a tiny fixed context.

A small local model loses a story over a long context, so no call sees the whole script:
    bible       one call: world, characters, rules, hook and payoff in at most 150 words; in every later call
    beats       one call: about one beat per BEAT_SEC (a build chain's beat is a danger and the fix for it)
    line.bN     one call per beat: the bible, the line before, this beat, the next one and a word budget
    line.bN.pad a line still short after its retry gets one more sentence
    card.bN     one call per line: the bible, the world's pieces so far and the line -> its framings (#590)
Code checks each answer, keeps the order and assembles plan.json.
"""

from __future__ import annotations

import math
import re
from typing import TYPE_CHECKING, Annotated, Any

from pydantic import StringConstraints, model_validator

from studio_api.plan import load_plan, plan_problems
from studio_api.plan_import import word_count

if TYPE_CHECKING:
    from studio_api.write import _Run

from studio_api import write as w
from studio_api.chain_cards import (
    Card,
    Piece,
    apply,
    card_prompt,
    card_schema,
    card_shots,
    ledger_problems,
    repair,
    sentences,
    settle,
)

CHAIN_FORMATS = ("build-chain", "twist")
PACE = 3.2  # spoken words a second in the reference Shorts (3.1-3.4)
BEAT_SEC = 6.5  # one beat about every 6.5 s: fewer, clearer steps a local model keeps straight
BIBLE_WORDS = 150
Text = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]


class Bible(w._Step):
    world: Text  # where and when; what the one set looks like
    characters: Text
    rules: Text  # what can go wrong, and why
    hook: Text  # line 1's paradox or stake
    payoff: Text  # how it ends: what was built, or the twist the opening set up

    @model_validator(mode="after")
    def _short(self) -> Bible:
        if (n := word_count(" ".join(self.model_dump().values()))) > BIBLE_WORDS:
            raise ValueError(f"the bible has {n} words: at most {BIBLE_WORDS} in all")
        return self

    def text(self) -> str:
        return "\n".join(f"{k}: {v}" for k, v in self.model_dump().items())


class ChainBeat(w._Step):
    danger: Text  # what threatens now (beat 1: the opening stake)
    fix: Text  # what is built or done against it


class TwistBeat(w._Step):
    event: Text


def beat_count(seconds: float) -> int:
    return max(6, min(20, round(seconds / BEAT_SEC)))


def twist_kinds(n: int) -> list[str]:
    """A twist story's beats: hook, rivals, stakes, escalation (as many as fit), twist, reveal, callback."""
    return ["hook", "rivals", "stakes", *["escalation"] * (n - 6), "twist", "reveal", "callback"]


def budget(seconds: float, n: int) -> int:
    """Words one line is asked for: PACE words a second of its share of the video."""
    return max(6, round(PACE * seconds / n))


def span(words: int) -> tuple[int, int]:
    """The word range a line must land in: a model given "about N" writes about 1.4 N."""
    return math.floor(words * 0.9), math.ceil(words * 1.3)


def repeats(text: str, others: list[str]) -> int:
    """The 1-based index of an earlier text this one mostly repeats (70% of its content words), else 0."""
    mine = w._content(text)
    same = (k + 1 for k, o in enumerate(others) if mine and len(mine & w._content(o)) >= 0.7 * len(mine))
    return next(same, 0)


def chain_problems(
    fmt: str, i: int, n: int, text: str, opening: str, english: bool = True, fix: str = ""
) -> list[str]:
    """The format's own shape for line i of n. A build chain's "But ... So ..." is its engine, so the
    one-So/But-opener cap (#507) is not applied here. The openers and the word match are English: another
    language's line is asked for the shape in the prompt, not checked word by word."""
    if not english:
        return []
    words = w._norm(text).split()
    out: list[str] = []
    if fmt == "build-chain" and 0 < i < n - 1:
        if words[:1] != ["but"]:
            out.append('open with "But" and the new danger')
        if not re.search(r"(^|[.!?]\s+)So\b", text.strip()):
            out.append('then a sentence that starts with "So" and the fix')
    if fmt == "build-chain" and fix and i < n - 1 and not w._content(fix) & w._content(text):
        out.append(f'tell this beat\'s own fix, with its words: "{fix}"')  # not the next beat's, not the last
    if fmt == "build-chain" and i == n - 1 and words[:1] != ["congratulations"]:
        out.append('open with "Congratulations, you built" and name what was built')
    if fmt == "twist" and twist_kinds(n)[i] == "reveal" and " you see " not in w._norm(text):
        out.append('explain the twist starting with "You see,"')
    if fmt == "twist" and i == n - 1 and not w._content(opening) & w._content(text):
        out.append(f"call back the opening line, reusing one of its key words: {opening!r}")
    return out


def echoes(fmt: str, i: int, n: int) -> bool:
    """Whether item i of n must echo an earlier one: a twist's last beat and line call back the first."""
    return fmt == "twist" and i == n - 1


def brief_problems(brief: Any, text: str, script: list[str], last: bool) -> list[str]:
    """The brief's own rules: never-say on every line; must-say and the call to action by the last line."""
    out = [f'never say "{p}"' for p in brief.must_not_say if w._norm(p) in w._norm(text)]
    if last:
        said = w._norm(" ".join([*script, text]))
        out += [f'the script must say "{p}"' for p in brief.must_say if w._norm(p) not in said]
        if brief.cta and w._norm(brief.cta) not in w._norm(text):
            out.append(f'end with the call to action: "{brief.cta}"')
    return out


def _brief_asks(brief: Any, script: list[str], last: bool, known: set[str]) -> str:
    """What the line prompt passes on from the brief: numbers it may use, words to avoid, and, on the last
    line, the must-say words not said yet and the call to action."""
    shown = sorted(known, key=lambda d: (len(d), d))[:12]  # a tiny context: the list is capped
    more = " (or another number from the facts)" if len(known) > len(shown) else ""
    out = [f"Numbers you may use: {', '.join(shown)}{more}." if known else "Use no numbers."]
    if brief.must_not_say:
        out.append(f"Never say: {'; '.join(brief.must_not_say)}.")
    if last:
        said = w._norm(" ".join(script))
        if missing := [p for p in brief.must_say if w._norm(p) not in said]:
            out.append(f"This line must say: {'; '.join(missing)}.")
        if brief.cta:
            out.append(f'End with the call to action, word for word: "{brief.cta}".')
    if brief.language != "en":
        lang = w.LANGUAGES[brief.language]
        out.append(
            f"Write in {lang}. Where this asks for an English opening word, use the same word in {lang}."
        )
    return " ".join(out)


SHAPES = {
    "build-chain": (
        "a build chain: the viewer builds one thing step by step inside one place. Each beat is a new danger "
        "and the fix that answers it, and every fix makes the next danger possible, so the place grows "
        "line by line until it is finished."
    ),
    "twist": (
        "a twist story: a paradox in the first line, rivals and what they risk, it gets worse, then a twist "
        "nobody saw coming, explained, and a last line that calls back the first."
    ),
}


def _beats_schema(fmt: str, n: int) -> Any:
    item = w.schema_of(ChainBeat if fmt == "build-chain" else TwistBeat)
    return w._obj({"beats": {"type": "array", "items": item, "minItems": n, "maxItems": n}})


def _line_prompt(
    fmt: str, bible: Bible, beats: list[Any], i: int, lines: list[str], words: int, asks: str = ""
) -> str:
    n, b = len(beats), beats[i]
    this = f"the danger: {b.danger}; the fix: {b.fix}" if fmt == "build-chain" else b.event
    if fmt == "build-chain":
        shape = (
            "Open with the hook: the stake or paradox in the first sentence, then the first fix."
            if i == 0
            else 'Open with "Congratulations, you built" and what was built, then the payoff.'
            if i == n - 1
            else 'Two or three sentences: open with "But" and the new danger, then a sentence starting "So" '
            "with the fix."
        )
    else:
        kind = twist_kinds(n)[i]
        shape = {
            "hook": "Open with the paradox in the first sentence.",
            "reveal": 'Explain the twist, starting with "You see,".',
            "callback": f"End on a punchline that calls back the first line: {(lines or [''])[0]!r}.",
        }.get(kind, f"This is the {kind} beat.")
    nxt = beats[i + 1].danger if fmt == "build-chain" and i + 1 < n else ""
    nxt = nxt or (beats[i + 1].event if fmt == "twist" and i + 1 < n else "(this is the last line)")
    before = lines[-1] if lines else "(none: this is line 1)"
    lo, hi = span(words)
    return (
        f"Story bible:\n{bible.text()}\n\nThe line before: {before}\n"
        f"Line {i + 1} of {n} tells: {this}\nThe next line will tell: {nxt}\n\n{shape} {lo}-{hi} words in "
        "all, in short sentences of at most 8 words, spoken to the viewer as you, in the present tense; "
        f"concrete things, no list, no title. {asks}".rstrip()
    )


def _tries(run: _Run, step: str) -> int:
    return len(list(run.dir.glob(f"{step}.bad-*.json")))


def chain_step(run: _Run, fmt: str, wants: str) -> dict[str, Any]:
    """The next request of a chain format, or the published plan."""
    seconds = float(run.brief.seconds or 60)
    n = beat_count(seconds)
    english = run.brief.language == "en"  # the word checks (openers, repeats) are English-only
    bible, retry = run.read("bible", Bible.model_validate)
    if retry is not None:
        return run.request(
            "bible",
            retry,
            f"Brief: {run.facts.strip()}{wants}\n\nThe video is {SHAPES[fmt]} Write its story bible, at most "
            f"{BIBLE_WORDS} words in all: world (the one place, what it looks like), characters, rules (what "
            "can go wrong and why, true to the facts), hook (the paradox or stake the first line opens with: "
            "what is lost if nothing is done, said in one surprising sentence), payoff (how it ends: what "
            "stands at the end and what it saved).",
            w.schema_of(Bible),
        )

    def check_beats(data: Any) -> list[Any]:
        model = ChainBeat if fmt == "build-chain" else TwistBeat
        got = [model.model_validate(b) for b in data["beats"]]
        if len(got) != n:
            raise ValueError(f"give exactly {n} beats (got {len(got)})")
        said = [getattr(b, "fix", "") or getattr(b, "event", "") for b in got]
        same = [
            f"beat {k + 1} repeats beat {r}"
            for k, x in enumerate(said)
            if english and not echoes(fmt, k, n) and (r := repeats(x, said[:k]))
        ]
        if same:
            raise ValueError("; ".join(same) + ": each beat must add something new")
        return got

    beats, retry = run.read("beats", check_beats)
    if retry is not None:
        ask = (
            "each beat a danger and the fix that answers it; beat 1's danger is the opening stake and the "
            "last beat's fix finishes the build. Every danger is a different kind of threat, and every fix "
            "adds one new, named thing to the place that stops that danger physically (no fix repeats "
            "another); the next danger comes from what the last fix changed"
            if fmt == "build-chain"
            else "one event each, in this order: " + ", ".join(twist_kinds(n))
        )
        return run.request(
            "beats",
            retry,
            f"Story bible:\n{bible.text()}\n\nFacts: {run.facts.strip()}\n\nList the story's {n} beats in "
            f"order, {ask}. Each beat follows from the one before.",
            _beats_schema(fmt, n),
        )

    words = budget(seconds, n)
    b = run.brief
    known = run.known | w._numbers(
        " ".join([*b.must_say, b.cta or ""])
    )  # the brief's own words may hold numbers
    lines: list[str] = []
    notes: list[str] = []
    if not english:
        notes.append("the format's opening words and callback are not checked in this language")
    for i in range(n):
        step = f"line.b{i + 1}"
        tries = _tries(run, step)

        def problems(text: str, i: int = i) -> list[str]:
            """Every line rule but its length floor: the line's and its padded form's."""
            fix = beats[i].fix if fmt == "build-chain" else ""
            wrong = chain_problems(fmt, i, n, text, lines[0] if lines else text, english, fix)
            wrong += [f'never say "{p}"' for p in w.BANNED if w._norm(p) in w._norm(text)]
            wrong += [f'"{d}" is not in the brief or facts' for d in w._numbers(text) - known]
            wrong += brief_problems(run.brief, text, lines, i == n - 1)
            if (got := word_count(text)) > span(words)[1]:
                wrong.append(f"{got} words: at most {span(words)[1]}")
            if english and not echoes(fmt, i, n) and (r := repeats(text, lines)):
                new = "danger and fix" if fmt == "build-chain" else "event"
                wrong.append(f"it repeats line {r}: tell this beat's new {new}")
            return wrong

        def check(data: Any, i: int = i, tries: int = tries) -> str:
            text = " ".join(w.Line.model_validate(data).text.split())  # one line: no breaks inside
            wrong = problems(text)
            lo = span(words)[0]
            got = word_count(text)
            if got < lo and tries == 0:  # short: asked again once, then padded
                wrong.append(f"{got} words: write about {words}")
            if wrong and tries < w.TRIES - 1:
                raise ValueError("; ".join(wrong))
            notes.extend(f"line {i + 1}: {p}" for p in wrong if "write about" not in p)
            return text

        line, retry = run.read(step, check)
        if retry is not None:
            asks = _brief_asks(run.brief, lines, i == n - 1, known)
            ask = _line_prompt(fmt, bible, beats, i, lines, words, asks)
            return run.request(step, retry, ask, w.schema_of(w.Line))
        ends_on_cta = i == n - 1 and bool(run.brief.cta)  # a pad would come after the call to action
        if (short := span(words)[0] - word_count(line)) > 0 and not ends_on_cta:
            pad_tries = _tries(run, f"{step}.pad")

            def check_pad(d: Any, line: str = line, pad_tries: int = pad_tries) -> str:
                pad = " ".join(w.Line.model_validate(d).text.split())
                had = problems(line)  # the line's own notes are already taken; judge what the pad adds
                if wrong := [p for p in problems(f"{line} {pad}") if p not in had]:
                    if pad_tries < w.TRIES - 1:
                        raise ValueError("; ".join(wrong))
                    return ""  # the line stays short rather than take a sentence that breaks a rule
                return pad

            pad, retry = run.read(f"{step}.pad", check_pad)
            if retry is not None and "error" not in retry:
                return run.request(
                    f"{step}.pad",
                    retry,
                    f"Story bible:\n{bible.text()}\n\nLine {i + 1}: {line}\n\nWrite ONE more sentence of "
                    f"about {max(5, short)} words that follows this line and adds a concrete detail. "
                    f"Only the new sentence. {_brief_asks(run.brief, lines, False, known)}",
                    w.schema_of(w.Line),
                )
            line = f"{line} {pad}" if pad else line
        lines.append(line)
    ledger: dict[str, Piece] = {}
    cards: list[Card] = []
    for i, line in enumerate(lines):  # one shot card per line, given only the world so far (#590)
        step, k = f"card.b{i + 1}", min(3, len(sentences(line, 99)))
        ledger = settle(ledger)  # the last line's danger has passed
        tries = _tries(run, step)
        grow = fmt == "build-chain" and i < len(lines) - 1  # each fix adds to the world

        def check_card(
            data: Any,
            i: int = i,
            k: int = k,
            tries: int = tries,
            ledger: dict[str, Piece] = ledger,
            grow: bool = grow,
        ) -> Card:
            card = Card.model_validate(data)
            if len(card.framings) != k:
                raise ValueError(f"give exactly {k} framings, one per sentence")
            new = [p for p in card.add if p.id not in ledger]
            bad = ledger_problems(card, ledger) + ["add the new thing this line builds"] * (grow and not new)
            broken: set[int] = (
                set()
            )  # a label is on screen: the brief's never-say and number rules hold for it
            for j, f in enumerate(card.framings):
                if f.mark != "label":
                    continue  # only a label mark draws its text, and only its first 3 words
                f = f.model_copy(update={"label": " ".join(f.label.split()[:3])})
                why = [f'label "{f.label}": {p}' for p in brief_problems(run.brief, f.label, [], False)]
                why += [
                    f'label "{f.label}": "{d}" is not in the brief or facts'
                    for d in w._numbers(f.label) - known
                ]
                bad += why
                broken |= {j} if why else set()
            if bad and tries < w.TRIES - 1:
                raise ValueError("; ".join(bad))
            notes.extend(f"card {i + 1}: {p} (left out)" for p in bad)
            framings = [
                f.model_copy(update={"label": ""}) if j in broken else f for j, f in enumerate(card.framings)
            ]
            return repair(card.model_copy(update={"framings": framings}), ledger)

        card, retry = run.read(step, check_card)
        if retry is not None:
            ask = card_prompt(bible.text(), ledger, line, k, grow)
            return run.request(step, retry, ask, card_schema(k, grow))
        cards.append(card)
        ledger = apply(card, ledger)
    plan = chain_plan(run, bible, fmt, beats, lines, cards, seconds)
    return w._publish_plan(run.dir, plan, (plan_problems(load_plan(plan)), notes))


def chain_plan(
    run: _Run, bible: Bible, fmt: str, beats: list[Any], lines: list[str], cards: list[Card], seconds: float
) -> dict[str, Any]:
    """plan.json: each line's framings as spoken shots of one world that grows."""
    kinds = twist_kinds(len(lines)) if fmt == "twist" else ["fix"] * len(lines)
    fixes = [getattr(b, "fix", "") for b in beats]
    shots = card_shots(lines, cards, kinds, PACE, world=bible.world, fixes=fixes)
    arc = [
        f"{k}: {getattr(b, 'fix', '') or getattr(b, 'event', '')}" for k, b in zip(kinds, beats, strict=True)
    ]
    return {
        "schemaVersion": 1,
        "project": run.dir.parent.name,
        "draftedBy": run.brief.model or w._models_used(run.dir),
        "format": {"aspect": run.brief.aspect},
        "findings": {
            "oneLiner": bible.payoff,
            "audience": run.brief.audience,
            "problem": bible.hook,
            "features": [],
            "proofPoints": [],
            "tone": fmt,
        },
        "story": {
            "corePromise": bible.payoff,
            "message": bible.payoff,
            "hook": bible.hook,
            "arc": arc,
            "cta": run.brief.cta,
            "format": run.brief.aspect,
            "targetSec": seconds,
            "styleNotes": bible.text(),
        },
        "shots": shots,
        "openQuestions": list(run.notes),
    }
