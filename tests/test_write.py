import json
import re
from pathlib import Path
from typing import Any

import pytest

from studio_api.plan import load_plan, plan_problems
from studio_api.sequences import SEQUENCES
from studio_api.write import next_step

STUB = json.loads((Path(__file__).parent / "fixtures" / "write" / "yawn.json").read_text("utf8"))
OUTLINE, SCRIPT = STUB["outline"], STUB["script"]
PROMISE = OUTLINE["core_promise"]


def brief(tmp: Path, text: str = STUB["brief"]["brief"]) -> Path:
    d = tmp / "yawn" / "write"
    d.mkdir(parents=True)
    (d / "brief.json").write_text(json.dumps({**STUB["brief"], "brief": text}), "utf8")
    return d


def beat_line(prompt: str) -> str:
    """A stub line for a format's beat: its word range, the promise or the callback when the prompt asks."""
    lo = int(re.search(r"(\d+)-\d+ words, spoken", prompt).group(1))  # type: ignore[union-attr]
    words = re.findall(r"word for word: '([^']*)'", prompt) + re.findall(
        r"reusing its key word: '(\w+)", prompt
    )
    n = int(re.search(r"Write line (\d+)", prompt).group(1))  # type: ignore[union-attr]
    have = [f"line{'abcdefgh'[n]}", *" ".join(words).split()]  # each line opens differently
    ask = "?" * ("as a question" in prompt)
    return " ".join(have + [f"yawn{'abcdefgh'[n]}"] * max(0, lo - len(have))) + ask


def answer(req: dict[str, Any]) -> Any:
    """A stub model: valid output for each step's schema."""
    if req["step"].startswith("script.b"):
        return {"text": beat_line(req["prompt"])}
    n = req["schema"]["properties"].get("beats", req["schema"]["properties"].get("lines", {})).get("minItems")
    keyed = req["schema"]["properties"].get("beats", {}).get("type") == "object"
    if req["step"] == "outline" and keyed:  # a format: one idea per beat, keyed by kind (writer plan P-6)
        return {
            **OUTLINE,
            "beats": {k: f"idea {k}" for k in req["schema"]["properties"]["beats"]["required"]},
        }
    if req["step"] == "script" and n and n != 3:  # a format's beat count (writer plan P-6)
        return {"lines": [f"Line {'abcdefgh'[i]} about yawning." for i in range(n - 1)] + [PROMISE]}
    if req["step"] in ("outline", "script"):
        return STUB[req["step"]]
    if req["step"] == "choose":
        return {k: v["enum"][0] for k, v in req["schema"]["properties"].items()}
    if req["step"] == "claims":  # every line holds to the facts
        return {"verdicts": []}
    if req["step"] == "slots":
        return {k: {"shows": f"doodle for {k.split('.')[1]}"} for k in req["schema"]["properties"]}
    return {"lines": SCRIPT["lines"], "shots": answer({**req, "step": "slots", "schema": shots_schema(req)})}


def shots_schema(req: dict[str, Any]) -> Any:
    return req["schema"]["properties"]["shots"]


def run(d: Path, model: Any = answer, limit: int = 12) -> tuple[dict[str, Any], list[str]]:
    steps = []
    for _ in range(limit):
        req = next_step(d)
        if "step" not in req:
            return req, steps
        steps.append(req["step"])
        (d / req["file"]).write_text(json.dumps(model(req)), "utf8")
    raise AssertionError(f"no end after {steps}")


def test_brief_to_valid_plan(tmp_path: Path) -> None:
    d = brief(tmp_path)
    done, steps = run(d)
    assert steps == ["outline", "script", "choose", "slots"]
    assert done["done"] and done["problems"] == []
    plan = load_plan(json.loads((d.parent / "plan.json").read_text("utf8")))
    assert plan_problems(plan) == []
    assert plan.story.core_promise == PROMISE and plan.drafted_by == "stub"
    assert [s.id for s in plan.shots] == [str(i + 1) for i in range(len(plan.shots))]
    assert [s.say for s in plan.shots if s.say] == SCRIPT["lines"]
    assert {s.beat for s in plan.shots} == {"hook", "proof", "close"}
    assert all(s.layers[0].params["shows"].startswith("doodle for") for s in plan.shots)


def test_schemas_come_from_models_and_constrain_choices(tmp_path: Path) -> None:
    d = brief(tmp_path)
    req = next_step(d)
    assert req["schema"]["properties"]["beats"]["maxItems"] == 6
    assert "$ref" not in json.dumps(req["schema"])  # inlined: Ollama's grammar gets one plain schema
    (d / "outline.json").write_text(json.dumps(OUTLINE), "utf8")
    assert next_step(d)["schema"]["properties"]["lines"]["minItems"] == 3
    (d / "script.json").write_text(json.dumps(SCRIPT), "utf8")
    choose = next_step(d)["schema"]["properties"]
    for key, role in zip(choose, ["hook", "proof", "close"], strict=True):
        assert choose[key]["enum"] and all(role in SEQUENCES[s].fits for s in choose[key]["enum"])
    for pick in (0, -1):  # a redone choose step gets its own variants
        (d / "choose.json").write_text(json.dumps({k: v["enum"][pick] for k, v in choose.items()}), "utf8")
        assert next_step(d)["step"] == "slots"
        assert json.loads((d / "variants.json").read_text("utf8"))["picks"] == [
            v["enum"][pick] for v in choose.values()
        ]


def test_resume_skips_finished_steps_and_bad_output_is_kept_and_retried(tmp_path: Path) -> None:
    d = brief(tmp_path)
    (d / "outline.json").write_text(json.dumps(OUTLINE), "utf8")
    (d / "script.json").write_text('{"lines": ["too few"]}', "utf8")
    req = next_step(d)
    assert req["step"] == "script" and req["attempt"] == 2 and "3" in req["prompt"]  # the error goes back
    assert (d / "script.bad-1.json").read_text("utf8") == '{"lines": ["too few"]}'
    for _ in (2, 3):
        (d / "script.json").write_text("not json", "utf8")
        req = next_step(d)
    assert "error" in req and (d / "script.bad-3.json").exists()


def test_variants_differ_from_other_projects_recent_plans(tmp_path: Path) -> None:
    run(brief(tmp_path))
    other = tmp_path / "yawn2" / "write"
    other.mkdir(parents=True)
    (other / "brief.json").write_text((tmp_path / "yawn" / "write" / "brief.json").read_text("utf8"), "utf8")
    run(other)
    a = {s["sequence"] for s in json.loads((tmp_path / "yawn" / "plan.json").read_text("utf8"))["shots"]}
    b = {s["sequence"] for s in json.loads((tmp_path / "yawn2" / "plan.json").read_text("utf8"))["shots"]}
    assert a.isdisjoint(b)  # same seed, same choices: the history still changes every variant


def test_invented_numbers_and_missing_promise_go_back_once(tmp_path: Path) -> None:
    d = brief(tmp_path)
    bad = {"lines": ["Why do we yawn?", "We yawn 20 times a day.", "Follow for more."]}
    seen: list[dict[str, Any]] = []

    def model(req: dict[str, Any]) -> Any:
        seen.append(req)
        if req["step"] in ("script", "fix"):
            return {**answer(req), **bad} if req["step"] == "fix" else bad
        return answer(req)

    done, steps = run(d, model)
    assert steps == ["outline", "script", "choose", "slots", "fix"]
    assert '"20"' in seen[-1]["prompt"] and PROMISE in seen[-1]["prompt"]
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    assert any('"20"' in q for q in plan["openQuestions"]) and done["problems"]


def test_sensitive_brief_is_flagged_and_asks_for_quotes(tmp_path: Path) -> None:
    d = brief(tmp_path, "a short: can you cut off toxic family in Islam?")
    assert "quote" in next_step(d)["system"].lower()
    run(d)
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    assert any(q.startswith("sensitive: true") for q in plan["openQuestions"])


def test_bad_inputs_give_an_error_line_not_a_traceback(tmp_path: Path) -> None:
    d = brief(tmp_path)
    (d / "brief.json").rename(d / "brief.v1.json")
    assert "error" in next_step(d)
    (d / "brief.json").write_text(json.dumps({"brief": "x", "seconds": -5}), "utf8")
    assert "error" in next_step(d)
    for sec in (6, 45.5):  # any length the brief allows fits the outline schema
        assert next_step(brief(tmp_path / str(sec)))["schema"]["properties"]["target_sec"]["minimum"] <= sec
    (d / "brief.json").write_text(json.dumps({"brief": "x"}), "utf8")
    (d.parent / "research").mkdir()
    (d.parent / "research" / "index.json").write_text('{"sources": [{"kind": "user"}]}', "utf8")
    assert "research" in next_step(d)["error"]
    (tmp_path / "odd").mkdir()
    (tmp_path / "odd" / "plan.json").write_text('{"shots": null}', "utf8")  # a neighbour's odd plan
    (d.parent / "research" / "index.json").write_text('{"sources": []}', "utf8")
    assert run(d)[0]["done"]


def test_blank_slot_is_retried_plan_json_kept_and_a_finished_run_answers_the_same(tmp_path: Path) -> None:
    d = brief(tmp_path)
    (d.parent / "plan.json").write_text("{}", "utf8")
    tries = {"n": 0}

    def model(req: dict[str, Any]) -> Any:
        if req["step"] == "slots" and not tries["n"]:
            tries["n"] = 1
            return {k: {"shows": " "} for k in req["schema"]["properties"]}
        return answer(req)

    done, steps = run(d, model)
    assert steps.count("slots") == 2 and (d / "slots.bad-1.json").exists()
    assert (d.parent / "plan.json").read_text("utf8") == "{}" and Path(done["plan"]).name.startswith("plan-")
    assert next_step(d) == done and len(list(d.parent.glob("plan-*.json"))) == 1


def test_outline_must_open_on_a_hook_and_end_on_a_close_and_screens_never_repeat_the_voice(
    tmp_path: Path,
) -> None:
    d = brief(tmp_path)
    (d / "outline.json").write_text(json.dumps({**OUTLINE, "beats": OUTLINE["beats"][:2]}), "utf8")
    assert "close" in next_step(d)["prompt"]  # rejected and asked again

    def model(req: dict[str, Any]) -> Any:
        if req["step"] != "slots":
            return answer(req)
        line = SCRIPT["lines"]
        return {k: {"shows": f'A card: "{line[int(k[0]) - 1]}"'} for k in req["schema"]["properties"]}

    seen: list[str] = []
    run(d, lambda req: seen.append(req["prompt"]) or model(req))
    assert "repeats the voice line" in seen[-1]  # the fix step is told


def test_sensitive_words_and_numbers_match_whole_words_and_one_number_form() -> None:
    from studio_api.write import _norm, _numbers, _sensitive

    assert _sensitive("why Muslims fast") == ["religion"] and _sensitive("taxes on churches") == [
        "religion",
        "money",
    ]
    assert _sensitive("a jewelry shop, a taxi app, a lawn mower, a tennis court, a scholarship guide") == []
    assert _sensitive("Is Ramadan fasting healthy?") == ["religion", "health"] and _sensitive("bitcoin") == [
        "money"
    ]
    assert _sensitive("How to read the Qur'an") == ["religion"] == _sensitive("Buddhist calm")
    assert _numbers("1,000 users, steps 1, 2, 3") == {"1000", "1", "2", "3"} == _numbers("1000 users: 1,2,3")
    assert _numbers("1.50 a cup") == {"1.5"} and _norm("Go.") not in _norm("A logo appears")
    assert _norm("Café") == " café "
    from studio_api.plan_import import word_count

    assert word_count("Qué difícil es aprender también") == 5 and word_count("Это моя строка") == 3
    assert word_count("नमस्ते दुनिया") == 2 == word_count("مَرْحَبًا بِكَ") and word_count("well-known A/B") == 4
    assert (
        word_count("Wait...what, yes,no (a…b) R&D") == 8
        and _norm("नमस्ते") == " नमस्ते "
        and _numbers("٢٠ days") == {"20"}
    )
    assert _norm("stay safe") in _norm("Remember: 'Stay safe'.")
    for promise, line in [
        ("Bosteza ya", "¡Bosteza ya!"),
        ("ابدأ اليوم", "ابدأ اليوم\u06d4"),
        ("stay calm", "\u2018Stay calm\u2019"),
    ]:
        assert _norm(promise) in _norm(line), line
    from studio_api.write import _repeats

    line = "We yawn to cool down our overheating brains."
    assert _repeats(line, line) and _repeats(line, "Our brains overheat; we yawn to cool down.")
    assert not _repeats(line, "A doodle brain with a thermometer") and not _repeats(
        "Stop.", "A hand signals stop"
    )


def test_a_fixed_problem_leaves_no_writer_check(tmp_path: Path) -> None:
    d = brief(tmp_path)
    bad = {"lines": [*SCRIPT["lines"][:2], "Follow for more."]}
    done, steps = run(d, lambda req: bad if req["step"] == "script" else answer(req))
    assert steps[-1] == "fix" and done["problems"] == []
    assert not json.loads((d.parent / "plan.json").read_text("utf8"))["openQuestions"]


def test_the_brief_style_picks_only_sequences_of_that_style(tmp_path: Path, monkeypatch: Any) -> None:
    import studio_api.sequences as seqs
    import studio_api.write as w

    d = brief(tmp_path)
    (d / "brief.json").write_text(json.dumps({**STUB["brief"], "style": "flat"}), "utf8")
    err = next_step(d)["error"]  # no "flat" sequence yet: no silent fallback, and no model call first
    assert "flat" in err and "hook" in err
    (d / "outline.json").write_text(json.dumps(OUTLINE), "utf8")
    (d / "script.json").write_text(json.dumps(SCRIPT), "utf8")
    doodle = {
        k: seqs.Sequence.model_validate({**s.model_dump(by_alias=True), "id": f"{k}-d", "styles": ["flat"]})
        for k, s in seqs.SEQUENCES.items()
    }
    library = {**seqs.SEQUENCES, **{s.id: s for s in doodle.values()}}
    monkeypatch.setattr(seqs, "SEQUENCES", library)
    monkeypatch.setattr(w, "SEQUENCES", library)
    offered = next_step(d)["schema"]["properties"]
    assert all(s.endswith("-d") for v in offered.values() for s in v["enum"])


def test_word_slots_get_on_screen_words_and_copied_layouts_are_retried(
    tmp_path: Path, monkeypatch: Any
) -> None:
    import studio_api.sequences as seqs
    import studio_api.write as w

    shots = [
        {
            "slot": f"w{i}",
            "block": "diagram.process" if i == 1 else "type.kinetic",
            "durBeats": 6,
            "layers": [{"block": "bg.paper"}],
            "over": [{"block": "caption.karaoke", "params": {"wordsPerLine": 3}}] if i == 1 else [],
        }
        for i in range(3)
    ]
    words = {
        f"{r}-words": seqs.Sequence.model_validate(
            {
                "id": f"{r}-words",
                "title": "Words",
                "fits": [r],
                "styles": ["flat"],
                "variants": [{"id": v, "shots": shots} for v in "ab"],
            }
        )
        for r in ("hook", "proof", "close")
    }
    library = {**seqs.SEQUENCES, **words}
    monkeypatch.setattr(seqs, "SEQUENCES", library)
    monkeypatch.setattr(w, "SEQUENCES", library)
    d = brief(tmp_path)
    (d / "brief.json").write_text(json.dumps({**STUB["brief"], "style": "flat"}), "utf8")

    def model(req: dict[str, Any]) -> Any:
        if req["step"] != "slots":
            return answer(req)
        props = req["schema"]["properties"]
        return {
            k: {"steps": ["See a yawn", "Copy it"]}
            if k.endswith("w1")
            else {"text": f'"Yawn fact {"abc"[int(k[0]) - 1]}{"xyz"[int(k[-1])] * (req["attempt"] > 1)}"'}
            for k in props  # try 1 shows the same words twice in a beat: asked again
        }

    done, _ = run(d, model)
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    assert [x["block"] for x in plan["shots"][1]["layers"]] == [
        "bg.paper",
        "diagram.process",
        "caption.karaoke",
    ]
    assert plan["shots"][1]["layers"][1]["params"]["steps"] == ["See a yawn", "Copy it"]
    assert plan["shots"][0]["layers"][1]["params"]["text"] == "Yawn fact ax" and not done["problems"]
    assert (d / "slots.bad-1.json").exists()

    from studio_api.blocks import SCENES

    layout = str(SCENES["end-card"]["shows"])
    with pytest.raises(ValueError, match="layout"):
        w._not_the_layout("1.x", "legacy.end-card", layout[:80])
    w._not_the_layout("1.x", "legacy.end-card", "A sleepy cat doodle yawns under a moon")
    assert (
        w.Words.model_validate({"text": "\u201cYes\u201d or \u201cNo\u201d"}).text
        == "\u201cYes\u201d or \u201cNo\u201d"
    )
    assert w.Words.model_validate({"text": "'90s music"}).text == "'90s music"
    assert w.Steps.model_validate({"steps": ['"1. Plan"', '2) "Ship".']}).steps == ["Plan", "Ship"]
    assert w.Words.model_validate({"text": "2025. Year of the agent"}).text == "2025. Year of the agent"
    assert w.Words.model_validate({"text": "\u2018It\u2019s done\u2019"}).text == "It\u2019s done"
    with pytest.raises(ValueError):  # quotes only: nothing on screen
        w.Words.model_validate({"text": '""'})
    with pytest.raises(ValueError, match="4 words"):
        w.Steps.model_validate({"steps": ["Approve the production deploy now", "Ship"]})
    assert w.Steps.model_validate({"steps": ["Approve the production deploy", "Ship"]})
    with pytest.raises(ValueError, match="6 words"):
        w.Words.model_validate({"text": "a b c d e f g"})


def test_drafted_by_names_the_models_each_step_used(tmp_path: Path) -> None:
    d = brief(tmp_path)
    (d / "brief.json").write_text(json.dumps({**STUB["brief"], "model": ""}), "utf8")
    (d / "models.json").write_text(json.dumps({"outline": "qwen3.5:9b", "choose": "qwen2.5:3b"}), "utf8")
    run(d)
    assert json.loads((d.parent / "plan.json").read_text("utf8"))["draftedBy"] == "qwen2.5:3b, qwen3.5:9b"


def test_a_slot_that_keeps_copying_its_layout_goes_on_flagged(tmp_path: Path) -> None:
    from studio_api.blocks import SCENES

    d = brief(tmp_path)

    fixes: list[str] = []

    def model(req: dict[str, Any]) -> Any:
        if req["step"] == "fix":
            fixes.append(req["prompt"])
        if req["step"] != "slots":
            return answer(req)
        props = req["schema"]["properties"]
        seq, var = json.loads((d / "variants.json").read_text("utf8"))["variants"][0]
        shot = next(
            x for v in SEQUENCES[seq].variants if v.id == var for x in v.shots if x.block != "legacy.end-card"
        )
        first, block = (
            f"1.{shot.slot}",
            shot.block,
        )  # this slot copies its layout every time; the rest are fine
        layout = str(SCENES[block.removeprefix("legacy.")]["shows"])[:200]
        return {k: {"shows": layout if k == first else f"doodle for {k.split('.')[1]}"} for k in props}

    done, steps = run(d, model)
    assert steps.count("slots") == 3 and done.get("done"), (steps, done)  # asked twice more, then written
    assert (d / "slots.bad-2.json").exists() and "copies its layout" in fixes[0]  # the fix step sees it


def test_the_outline_may_only_use_roles_the_style_has(tmp_path: Path) -> None:
    d = brief(tmp_path)
    req = next_step(d)
    role = req["schema"]["properties"]["beats"]["items"]["properties"]["role"]
    assert set(role["enum"]) <= {"hook", "proof", "payoff", "close"}
    bad = {**OUTLINE, "beats": [*OUTLINE["beats"][:-1], {"role": "nope", "idea": "x"}]}
    (d / "outline.json").write_text(json.dumps(bad), "utf8")
    assert next_step(d)["step"] == "outline"  # refused and asked again


def test_words_repeated_in_a_beat_go_on_flagged_on_the_last_try(tmp_path: Path) -> None:
    d = brief(tmp_path)
    (d / "brief.json").write_text(json.dumps({**STUB["brief"], "style": "doodle"}), "utf8")
    fixes: list[str] = []

    def model(req: dict[str, Any]) -> Any:
        if req["step"] == "fix":
            fixes.append(req["prompt"])
        if req["step"] != "slots":
            return answer(req)
        props = req["schema"]["properties"].items()
        return {  # the open params get the kit's first choice: the same picture too
            k: ({"text": "Same words"} if "text" in v["properties"] else {"steps": ["Look", "Think"]})
            | {
                f: p["enum"][0] if "enum" in p else "heart"
                for f, p in v["properties"].items()
                if {"enum", "pattern"} & set(p)
            }
            for k, v in props
        }

    done, steps = run(d, model, limit=16)
    assert steps.count("slots") == 3 and done.get("done"), (steps, done)
    assert "same words as another shot" in fixes[0]
    assert '"pose_1"' in fixes[0]  # the fix step sees the picks
    assert "same picture" not in fixes[0]  # the last try gave the repeats unused picks


@pytest.mark.parametrize(
    ("field", "long", "flag"),
    [
        ("text", "Your brain copies every yawn it sees", "7 words on screen, at most 6"),
        ("steps", ["See someone near you yawn", "Copy it"], 'step "See someone near you yawn" has 5 words'),
    ],
)
@pytest.mark.parametrize("reworded", [True, False])
def test_words_too_long_for_the_screen_go_on_flagged_on_the_last_try(
    tmp_path: Path, field: str, long: Any, flag: str, reworded: bool
) -> None:
    d = brief(tmp_path)
    (d / "brief.json").write_text(json.dumps({**STUB["brief"], "style": "doodle"}), "utf8")
    fixes: list[str] = []

    def shots(schema: Any, too_long: bool) -> dict[str, Any]:
        """Every shot its own words and picture, but the first with `field` too long when asked."""
        out: dict[str, Any] = {}
        for n, (k, v) in enumerate(schema["properties"].items()):
            props = v["properties"]
            if too_long and field in props:
                out[k], too_long = {field: long}, False
            else:
                out[k] = {"text": f"Yawn {chr(97 + n)}"} if "text" in props else {"steps": ["Look", "Think"]}
            out[k] |= {f: p["enum"][n % len(p["enum"])] for f, p in props.items() if "enum" in p}
        assert not too_long  # the video has such a shot
        return out

    def model(req: dict[str, Any]) -> Any:
        if req["step"] == "slots":
            return shots(req["schema"], too_long=True)
        if req["step"] == "fix":
            fixes.append(req["prompt"])
            return {
                "lines": SCRIPT["lines"],
                "shots": shots(shots_schema(req), too_long=len(fixes) == 1 or not reworded),
            }
        return answer(req)

    done, steps = run(d, model)
    assert steps.count("slots") == 3 and done.get("done"), (steps, done)  # asked twice more, then written
    assert flag in fixes[0] and len(fixes) == (2 if reworded else 3)  # a fix as long is asked again
    assert [p for p in done["problems"] if flag in p] == ([] if reworded else done["problems"][:1])
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    on_screen = [y["params"].get(field) for s in plan["shots"] for y in s["layers"] if "params" in y]
    assert (long in on_screen) != reworded  # code never cuts it


def test_open_layer_params_are_picked_from_the_kit_per_shot(tmp_path: Path, monkeypatch: Any) -> None:
    import studio_api.sequences as seqs
    import studio_api.write as w

    shots = [
        {
            "slot": f"w{i}",
            "block": "type.kinetic",
            "durBeats": 6,
            "layers": [
                {"block": "bg.paper"},
                {"block": "char.doodle", "params": {"pose": "?", "expression": "?", "x": 0.3}},
                {"block": "prop.icon", "params": {"name": "?", "y": 0.3}},
            ],
        }
        for i in range(3)
    ]
    library = {
        f"{r}-open": seqs.Sequence.model_validate(
            {
                "id": f"{r}-open",
                "title": "Open",
                "fits": [r],
                "styles": ["flat"],
                "variants": [{"id": v, "shots": shots} for v in "ab"],
            }
        )
        for r in ("hook", "proof", "close")
    }
    library = {**seqs.SEQUENCES, **library}
    monkeypatch.setattr(seqs, "SEQUENCES", library)
    monkeypatch.setattr(w, "SEQUENCES", library)
    d = brief(tmp_path)
    (d / "brief.json").write_text(json.dumps({**STUB["brief"], "style": "flat"}), "utf8")
    asked: list[dict[str, Any]] = []

    def model(req: dict[str, Any]) -> Any:
        if req["step"] != "slots":
            return answer(req)
        asked.append(req)
        props = req["schema"]["properties"]
        poses = props[next(iter(props))]["properties"]["pose_1"]["enum"]
        first = len(asked) == 1  # try 1: every shot of a beat shows the same picture
        return {
            k: {
                "text": f"New fact {'abcdefghijkl'[int(k[0]) * 3 + int(k[-1])]}",
                "pose_1": poses[0] if first else poses[(int(k[0]) * 3 + int(k[-1])) % len(poses)],
                "expression_1": "happy",
                "icon_1": "heart",
            }
            for k in props
        }

    done, steps = run(d, model)
    assert steps.count("slots") == 2 and not done["problems"], done["problems"]
    assert "same picture" in asked[1]["prompt"]
    plan = json.loads((d.parent / "plan.json").read_text("utf8"))
    char, icon = plan["shots"][1]["layers"][1]["params"], plan["shots"][1]["layers"][2]["params"]
    assert (char["pose"], char["expression"], char["x"], icon["name"]) == ("wave", "happy", 0.3, "heart")
    assert '"?"' not in json.dumps(plan)  # every open param picked


def test_no_layout_twice_a_beat_whose_pick_is_used_up_takes_another_that_fits(tmp_path: Path) -> None:
    import studio_api.write as w

    d = brief(tmp_path)
    (d / "brief.json").write_text(json.dumps({**STUB["brief"], "style": "doodle"}), "utf8")
    picks = ["doodle-explain"] * 3  # two variants for three beats
    fits = [["doodle-explain"], ["doodle-explain"], ["doodle-explain", "doodle-question"]]
    got = w._variants(w._Run(d), picks, fits)
    assert len(set(got)) == 3 and got[2][0] == "doodle-question"


def test_fixed_layers_such_as_crowds_are_not_a_repeated_picture(tmp_path: Path) -> None:
    import studio_api.write as w

    assert w._look({}) == "" and w._look({"pose_1": "wave", "icon_1": "sun"}) == "wave sun"


def test_the_last_try_gives_a_repeated_picture_an_unused_pick_but_a_callback_may_repeat_the_opening() -> None:
    import studio_api.write as w

    shot = w.SeqShot.model_validate(
        {
            "slot": "s",
            "block": "type.kinetic",
            "durBeats": 6,
            "layers": [
                {"block": "char.doodle", "params": {"pose": "?", "expression": "?"}},
                {"block": "prop.icon", "params": {"name": "?"}},
            ],
        }
    )
    same = {"pose_1": "wave", "expression_1": "happy", "icon_1": "heart"}
    slots = [(f"{i + 1}.s", i, shot) for i in range(4)]
    picks = {k: dict(same) for k, _, _ in slots}
    w._distinct_looks(slots, picks, callbacks={3})
    looks = [w._look(picks[k]) for k, _, _ in slots]
    assert len(set(looks[:3])) == 3 and looks[3] == looks[0]  # beat 4 calls back the opening's picture
    assert all(p["pose_1"] == "wave" for p in picks.values())  # the action the line names stays
