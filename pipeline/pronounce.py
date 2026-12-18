# ruff: noqa: RUF001, RUF002  (IPA letters in the Kokoro phoneme examples are intended)
"""How the voice says names it would get wrong ("Lumic" read as "Lumik").

video.json "pronounce": {"Lumic": "/lˈumɪk/"} (Kokoro phonemes, misaki's [word](/…/) markup) or
{"Lumic": "Loo mick"} (a respelling, for any engine). Only the text sent to the TTS engine changes;
captions and word timings keep the approved line.
"""

import re
import sys


def tts_text(say: str, pronounce: dict[str, str] | None, engine: str) -> str:
    """The line as the engine should read it."""
    out = say
    for word, how in (pronounce or {}).items():
        if not word or not how:
            continue
        phonemes = how.startswith("/") and how.endswith("/") and len(how) > 2
        if phonemes and engine != "kokoro":
            continue  # only Kokoro reads phoneme markup; other engines get the word as written
        pattern = re.compile(rf"(?<![\w-]){re.escape(word)}(?![\w-])", re.IGNORECASE)
        out = pattern.sub(lambda m, h=how, ph=phonemes: f"[{m.group(0)}]({h})" if ph else h, out)
    return out


def check() -> None:
    p = {"Lumic": "/lˈumɪk/"}
    assert tts_text("Lumic. Play lumic now.", p, "kokoro") == "[Lumic](/lˈumɪk/). Play [lumic](/lˈumɪk/) now."
    assert tts_text("Lumic now.", p, "chatterbox") == "Lumic now.", "phonemes are Kokoro-only"
    assert tts_text("Lumic now.", {"Lumic": "Loo mick"}, "chatterbox") == "Loo mick now."
    same = "Lumics are not Lumic-like"
    assert tts_text(same, p, "kokoro") == same, "whole words only"
    assert tts_text("Same line.", None, "kokoro") == "Same line."
    print("pronounce self-check ok")


if __name__ == "__main__":
    if sys.argv[1:] == ["--check"]:
        check()
