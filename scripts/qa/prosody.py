"""Take scoring for TTS lines: were all scripted words said, and did the stress land where asked?

Shared by voice.py (picks the best of N takes) and scripts/qa/measure.py (script match).
Word timings come from Whisper (scripts/qa/transcribe.py), so the score judges what was said.

Stress is estimated per word from three cues, each z-scored within the line:
loudness (90th-percentile RMS), peak pitch above the line's median (semitones), and
duration per letter (stressed words are drawn out). It's a rough proxy for what a listener
hears as stressed, so the winning take still goes to a human ear.
"""
from __future__ import annotations

import difflib
import re
from itertools import pairwise
from pathlib import Path

import numpy as np

def norm(word: str) -> str:
    return re.sub(r"[^a-z0-9']", "", word.lower().replace("’", "'"))


def norm_words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", text.lower().replace("’", "'"))


def _sound(word: str) -> str:
    """A rough sound key: Whisper spells a new name by ear ("Lumic" -> "Lumik"), so compare sounds."""
    w = word.lower()
    for a, b in (("ck", "k"), ("ph", "f"), ("q", "k"), ("x", "ks"), ("z", "s")):
        w = w.replace(a, b)
    w = re.sub(r"c(?=[aou]|$|[^eiy])", "k", w)
    w = re.sub(r"c(?=[eiy])", "s", w)
    return re.sub(r"(.)\1+", r"\1", w)


def name_heard(name: str, script_text: str, heard_text: str) -> tuple[int, int]:
    """(times the name was heard, times the script says it), by sound. Two heard words may form it ("loo mick")."""
    key = _sound("".join(norm_words(name)))
    said = sum(1 for w in norm_words(script_text) if _sound(w) == key)
    hyp = [_sound(w) for w in norm_words(heard_text)]
    heard = sum(1 for w in hyp if w == key) + sum(1 for a, b in pairwise(hyp) if a + b == key)
    return min(heard, said), said


_ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen \
seventeen eighteen nineteen".split()
_TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()


def _spelled(w: str) -> str:
    """Whisper writes "twenty four" as "24": compare numbers spelled out. Plain 0-999 only (scripts spell out
    larger numbers, years and ordinals in words); anything else is left as written."""
    if not w.isdigit() or len(w) > 3:
        return w
    n = int(w)
    out = (_ONES[n // 100] + "hundred") if n >= 100 else ""
    n %= 100
    if n or not out:
        out += _ONES[n] if n < 20 else _TENS[n // 10] + (_ONES[n % 10] if n % 10 else "")
    return out


def _joined(ws: list[str]) -> str:
    """A chunk as one string, numbers spelled out; "a hundred and five" reads as "one hundred five"."""
    if any(w in ("hundred", "thousand") for w in ws):
        ws = [w for w in ws if w != "and"]
        ws = ["one" if w == "a" and nxt in ("hundred", "thousand") else w for w, nxt in zip(ws, [*ws[1:], ""])]
    return "".join(_spelled(w) for w in ws)


def _same(ref: list[str], hyp: list[str]) -> bool:
    """One chunk said as another spelling: split or joined ("nolla frame"), digits ("24"), or a plain plural s
    ("costs"; not "es"). Sounds are compared only for a split or joined word ("NOLA Frame" for "NollaFrame"):
    one real word heard as another ("met" for "meet", "prize" for "price") still differs."""
    a, b = _joined(ref), _joined(hyp)
    short = min(a, b, key=len)  # a plural s only on a longer word: "it"/"its", "let"/"lets" still differ
    return (
        a == b
        or (len(short) >= 4 and (a + "s" == b or a == b + "s"))
        or (len(ref) != len(hyp) and _sound(a) == _sound(b))
    )


def script_match(script_text: str, heard_text: str) -> tuple[float, list[str]]:
    """Share of script words heard, plus the missing chunks. 'acme cloud' counts for 'acmecloud'."""
    ref, hyp = norm_words(script_text), norm_words(heard_text)
    sm = difflib.SequenceMatcher(a=ref, b=hyp, autojunk=False)
    matched, missing = 0, []
    for op, i1, i2, j1, j2 in sm.get_opcodes():
        if op == "equal" or (op == "replace" and _same(ref[i1:i2], hyp[j1:j2])):
            matched += i2 - i1
        elif op in ("delete", "replace"):
            missing.append(" ".join(ref[i1:i2]))
    return round(matched / max(len(ref), 1), 3), missing


def word_prominence(wav: Path, words: list[dict]) -> np.ndarray:
    """One stress score per word (higher = more stressed). `words`: [{"w", "start", "end"}]."""
    import librosa

    y, sr = librosa.load(str(wav), sr=22050, mono=True)
    hop = 256
    rms = 20 * np.log10(librosa.feature.rms(y=y, hop_length=hop)[0] + 1e-6)
    f0, voiced, _ = librosa.pyin(y, fmin=65, fmax=400, sr=sr, hop_length=hop)
    med = np.nanmedian(f0[voiced]) if voiced.any() else np.nan
    loud, pitch, dur = [], [], []
    for w in words:
        a = min(int(w["start"] * sr / hop), len(rms) - 1)
        b = max(a + 1, int(w["end"] * sr / hop))
        loud.append(float(np.percentile(rms[a:b], 90)))
        ff = f0[a:b][voiced[a:b]]
        pitch.append(float(12 * np.log2(np.nanmax(ff) / med)) if len(ff) and med == med else np.nan)
        dur.append((w["end"] - w["start"]) / max(len(norm(w["w"])), 2))

    def z(v):
        v = np.array(v, dtype=float)
        return (v - np.nanmean(v)) / (np.nanstd(v) + 1e-6)

    return z(loud) + np.nan_to_num(z(pitch)) + 0.5 * z(dur)


def stress_score(words: list[dict], prominence: np.ndarray, targets: list[str]) -> tuple[float | None, dict]:
    """1.0 = every target is the most stressed word(s) of the line; 0.0 = the least.

    Each target scores its percentile rank among the line's words; a repeated target uses its
    best occurrence. A target that was not heard scores 0.
    """
    if not targets:
        return None, {}
    order = list(np.argsort(-prominence))
    n = len(words)
    ranks: dict[str, int | None] = {}
    for t in targets:
        idxs = [i for i, w in enumerate(words) if norm(w["w"]) == norm(t)]
        ranks[t] = min(order.index(i) + 1 for i in idxs) if idxs else None
    pct = [0.0 if r is None else (1.0 if n <= 1 else 1 - (r - 1) / (n - 1)) for r in ranks.values()]
    return round(float(np.mean(pct)), 3), ranks


def score_take(wav: Path, transcript: dict, say: str, targets: list[str]) -> dict:
    """transcript: transcribe.py output for this file ({"text", "words": [{"w","start","end","p"}]})."""
    words = transcript.get("words", [])
    match, missing = script_match(say, transcript.get("text", ""))
    clarity = round(float(np.mean([w["p"] for w in words])), 3) if words else 0.0
    stress, ranks = (None, {})
    if words and targets:
        stress, ranks = stress_score(words, word_prominence(wav, words), targets)
    return {"match": match, "missing": missing, "clarity": clarity, "stress": stress,
            "stress_ranks": ranks, "heard": transcript.get("text", "")}


def pick_best(scores: list[dict]) -> int:
    """Most script words heard first, then best stress, then clearest diction.

    A wrong word beats any stress gain: a 0.92-match take that said "Acne Cloud" for "Acme Cloud"
    must lose to a 1.00-match take (2026-12-05). Whisper spelling variants of brand names
    ("Akme Studio") lower every take of a line equally, so they don't change the ranking.
    """
    def key(i: int):
        s = scores[i]
        return (s["match"], s["stress"] if s["stress"] is not None else 0.0, s["clarity"])
    return max(range(len(scores)), key=key)


def _check() -> None:
    """Self-test: python scripts/qa/prosody.py --check (runs in CI)."""
    assert script_match("Acme Cloud is here.", "acme cloud is here") == (1.0, [])
    assert script_match("Acme Cloud is here.", "acmecloud is here")[0] == 1.0, "joined words still count"
    m, missing = script_match("Acme Cloud is here.", "Acne Cloud is here")
    assert m == 0.75 and missing == ["acme"], (m, missing)
    heard = "What if making a video costs nothing? NOLA Frame runs on your own GPU. Every video gets 24 checks."
    said = "What if making a video cost nothing? NollaFrame runs on your own GPU. Every video gets twenty-four checks."
    assert script_match(said, heard) == (1.0, []), script_match(said, heard)
    for said, misheard in (("meet the team", "met the team"), ("a price", "a prize"), ("look at it", "lock at it")):
        assert script_match(said, misheard)[0] < 1, misheard
    assert script_match("one hundred and five", "105")[0] == 1 and script_match("a hundred", "100")[0] == 1
    assert script_match("I am here.", "is am here")[0] < 1 and script_match("it works", "its works")[0] < 1
    assert _spelled("24") == "twentyfour" and _spelled("100") == "onehundred" and _spelled("7") == "seven"
    takes = [
        {"match": 0.92, "stress": 0.95, "clarity": 0.99},  # wrong word, great stress
        {"match": 1.0, "stress": 0.30, "clarity": 0.80},  # every word right
        {"match": 1.0, "stress": None, "clarity": 0.99},  # every word right, no stress asked
    ]
    assert pick_best(takes) == 1, "a wrong word must lose to any take with every word right"
    assert pick_best(takes[:1] + takes[2:]) == 1
    assert pick_best([{"match": 1.0, "stress": 0.5, "clarity": 0.7}, {"match": 1.0, "stress": 0.5, "clarity": 0.9}]) == 1
    script = "Play Lumic now. Lumic is free."
    assert name_heard("Lumic", script, "Play Lumik now. Lumik is free.") == (2, 2), "Whisper's spelling"
    assert name_heard("Lumic", script, "Play lu mick now. Lumic is free.") == (2, 2), "split in two"
    assert name_heard("Lumic", script, "Play Lumen now. Lumik is free.") == (1, 2), "another word"
    assert name_heard("Lumic", "No name here.", "No name here.") == (0, 0)
    print("prosody self-check ok")


if __name__ == "__main__":
    import sys

    if sys.argv[1:] == ["--check"]:
        _check()
    else:
        sys.exit(__doc__)
