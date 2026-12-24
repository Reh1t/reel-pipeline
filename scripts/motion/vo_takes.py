"""Voice a film with Chatterbox cloning a reference voice: several takes per line, scored, the best
one trimmed, levelled and word-aligned -> public/motion/<slug>/vo.json (same shape as vo.mjs).

  .venv/Scripts/python.exe scripts/motion/vo_takes.py <slug> <lines.json>      (or: node scripts/motion/vo.mjs ...)
  .venv/Scripts/python.exe scripts/motion/vo_takes.py --check                 (self-test of the scoring)

lines.json:
  { "voice": { "tts": "chatterbox", "ref": "path/to/reference.wav", "takes": 4, "force": { "<id>": 3 } },
    "lines": [ { "id": "hook", "say": "...", "exaggeration": 0.7, "cfg": 0.5, "temperature": 0.8 }, ... ] }

Score per take (0-95): words heard right (wav2vec2 letter error rate, 55), pitch movement in semitones
(25; wild swings on short lines count as unstable), pace (15), minus 15 for a pause over 0.8 s.
"force" overrides the pick for a line (the scorer under-weights pace on long lines; your ears decide).
Takes are kept in out/films/<slug>/takes/ with scores.json. Existing takes are reused, not regenerated.
"""
import json
import re
import subprocess
import sys
import warnings
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def cer(ref: str, hyp: str) -> float:
    """Letter error rate, letters only: fairer than word error rate on short words."""
    r = re.sub(r"[^a-z]", "", ref.lower())
    h = re.sub(r"[^a-z]", "", hyp.lower())
    d = list(range(len(h) + 1))
    for i, rc in enumerate(r, 1):
        nd = [i] + [0] * len(h)
        for j, hc in enumerate(h, 1):
            nd[j] = min(d[j] + 1, nd[j - 1] + 1, d[j - 1] + (rc != hc))
        d = nd
    return d[-1] / max(1, len(r))


def score(c: float, semis: float, rate: float, gap: float) -> float:
    semis_c = min(semis, 5.5) if semis < 7.5 else 3
    return (1 - min(1, c * 5)) * 55 + semis_c / 5.5 * 25 + min(rate, 3.4) / 3.4 * 15 - (15 if gap > 0.8 else 0)


def pick(rows: list[dict], forced: int | None) -> dict:
    return next((r for r in rows if r["take"] == forced), None) or max(rows, key=lambda r: r["score"])


def owners(say: str) -> list[int]:
    """For each spoken (ASR) word, the index of the script word it belongs to ("heads-up" -> HEADS, UP -> one word)."""
    out = []
    for i, w in enumerate(say.split()):
        out += [i] * len(re.sub(r"[^A-Za-z' ]", " ", w).split())
    return out


def check() -> None:
    assert owners("Plus a heads-up two days.") == [0, 1, 2, 2, 3, 4]
    assert cer("Hello there.", "HELLO THERE") == 0
    assert abs(cer("abcd", "abed") - 0.25) < 1e-9
    clean_lively = score(0.0, 4.0, 3.0, 0.2)
    assert clean_lively > score(0.15, 5.5, 3.4, 0.2), "a misread take must lose to a clean one"
    assert clean_lively > score(0.0, 1.0, 3.0, 0.2), "a flat take must lose to a lively one"
    assert clean_lively > score(0.0, 4.0, 3.0, 1.2), "a long pause costs the take"
    rows = [{"take": 1, "score": 50}, {"take": 2, "score": 80}]
    assert pick(rows, None)["take"] == 2 and pick(rows, 1)["take"] == 1
    print("vo_takes self-check ok")


def main(slug: str, lines_path: str) -> None:
    warnings.filterwarnings("ignore")
    import librosa
    import numpy as np
    import soundfile as sf
    import torch
    import torchaudio

    spec = json.loads(Path(lines_path).read_text(encoding="utf-8"))
    voice, lines = spec["voice"], spec["lines"]
    ref = ROOT / voice["ref"]
    n_takes, force = int(voice.get("takes", 4)), voice.get("force", {})
    takes = ROOT / "out/films" / slug / "takes"
    out_dir = ROOT / "public/motion" / slug / "vo"
    takes.mkdir(parents=True, exist_ok=True)
    out_dir.mkdir(parents=True, exist_ok=True)
    dev = "cuda" if torch.cuda.is_available() else "cpu"

    need = [ln for ln in lines if not (takes / f"{ln['id']}-take{n_takes}.wav").exists()]
    if need:
        sys.path.insert(0, str(ROOT / "pipeline"))
        from chatterbox_voice import load_chatterbox

        cb = load_chatterbox(dev)
        for ln in need:
            for k in range(n_takes):
                torch.manual_seed(300 + k)
                w = cb.generate(ln["say"], audio_prompt_path=str(ref), exaggeration=ln.get("exaggeration", 0.7),
                                cfg_weight=ln.get("cfg", 0.5), temperature=ln.get("temperature", 0.8))
                sf.write(takes / f"{ln['id']}-take{k + 1}.wav", np.clip(w.squeeze(0).cpu().numpy(), -1, 1), cb.sr)
            print("gen", ln["id"], flush=True)
        del cb
        if dev == "cuda":
            torch.cuda.empty_cache()

    bundle = torchaudio.pipelines.WAV2VEC2_ASR_LARGE_960H
    model = bundle.get_model().to(dev).eval()
    labels = bundle.get_labels()
    idx = {c: i for i, c in enumerate(labels)}

    def emissions(y, sr):
        w = torch.tensor(librosa.resample(y, orig_sr=sr, target_sr=16000), dtype=torch.float32)[None].to(dev)
        with torch.inference_mode():
            em, _ = model(w)
        return w, em

    def heard(y, sr):
        _, em = emissions(y, sr)
        out, prev = [], None
        for i in em[0].argmax(-1).tolist():
            if i != prev and labels[i] != "-":
                out.append(labels[i])
            prev = i
        return "".join(out).replace("|", " ").strip()

    scores, result = {}, []
    for ln in lines:
        id_, say = ln["id"], ln["say"]
        rows = []
        for k in range(1, n_takes + 1):
            y, sr = sf.read(takes / f"{id_}-take{k}.wav")
            hyp = heard(y, sr)
            c = cer(say, hyp)
            f0, _, _ = librosa.pyin(y, fmin=120, fmax=420, sr=sr)
            f0 = f0[~np.isnan(f0)]
            semis = float(np.std(12 * np.log2(f0 / np.median(f0)))) if len(f0) > 10 else 0.0
            nz = librosa.effects.split(y, top_db=35)
            dur = (nz[-1][1] - nz[0][0]) / sr
            gaps = [(nz[i + 1][0] - nz[i][1]) / sr for i in range(len(nz) - 1)]
            gap = max(gaps) if gaps else 0.0
            rate = len(say.split()) / dur
            rows.append(dict(take=k, cer=round(c, 3), pitch=round(semis, 2), rate=round(rate, 2), gap=round(gap, 2),
                             dur=round(dur, 2), score=round(score(c, semis, rate, gap), 1), hyp=hyp))
        best = pick(rows, force.get(id_))
        scores[id_] = dict(best=best["take"], rows=rows)
        print("pick", id_, best["take"], best["cer"], best["pitch"], best["rate"], best["dur"], "|", best["hyp"], flush=True)

        # trim, level to -16 LUFS / -2 dBTP at 48 kHz, then align words
        y, sr = sf.read(takes / f"{id_}-take{best['take']}.wav")
        nz = librosa.effects.split(y, top_db=38)
        y = y[max(0, nz[0][0] - int(0.04 * sr)): min(len(y), nz[-1][1] + int(0.1 * sr))]
        tmp, final = out_dir / f"_{id_}.wav", out_dir / f"{id_}.wav"
        sf.write(tmp, y, sr)
        tempo = float(voice.get("tempo", 1.0))  # pitch-preserving speed-up for the whole voice (1.0 = as generated)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(tmp), "-af", (f"atempo={tempo}," if tempo != 1.0 else "") + "loudnorm=I=-16:TP=-2:LRA=7",
                        "-ar", "48000", str(final)], check=True)
        tmp.unlink()
        y, sr = sf.read(final)
        y = y if y.ndim == 1 else y.mean(1)
        seq = "|".join(re.sub(r"[^A-Za-z' ]", " ", say).upper().split())
        w, em = emissions(y, sr)
        al, _ = torchaudio.functional.forced_align(torch.log_softmax(em, -1),
                                                    torch.tensor([[idx[ch] for ch in seq]], dtype=torch.int32).to(dev), blank=0)
        al = al[0].tolist()
        ratio = w.shape[1] / em.shape[1] / 16000
        spans, ti, prev = [], -1, 0
        for f, t in enumerate(al):
            if t != 0 and (t != prev or prev == 0):
                ti += 1
                spans.append([ti, f, f])
            elif t != 0:
                spans[-1][2] = f
            prev = t
        disp, own = say.split(), owners(say)
        words, k = [], -1
        for ti, f0_, f1 in spans:
            if seq[ti] == "|":
                continue
            if ti == 0 or seq[ti - 1] == "|":
                k += 1  # a new spoken word starts; the second part of "heads-up" extends the first
                if not words or words[-1]["i"] != own[k]:
                    words.append({"i": own[k], "word": disp[own[k]], "start": round(f0_ * ratio, 3)})
            words[-1]["end"] = round(f1 * ratio, 3)
        words = [{x: w[x] for x in ("word", "start", "end")} for w in words]
        disp = [disp[i] for i in sorted(set(own))]
        assert len(words) == len(disp), f"{id_}: aligned {len(words)} of {len(disp)} words"
        result.append({"id": id_, "say": say, "src": f"motion/{slug}/vo/{id_}.wav",
                       "durationSec": round(len(y) / sr, 3), "words": words})

    (takes / "scores.json").write_text(json.dumps(scores, indent=1), encoding="utf-8")
    (ROOT / "public/motion" / slug / "vo.json").write_text(json.dumps({"lines": result}, indent=1), encoding="utf-8")
    print(f"-> public/motion/{slug}/vo.json  ({len(result)} lines, {sum(r['durationSec'] for r in result):.1f}s)")


if __name__ == "__main__":
    if sys.argv[1:] == ["--check"]:
        check()
    elif len(sys.argv) == 3 and re.fullmatch(r"[a-z0-9-]+", sys.argv[1]):
        main(sys.argv[1], sys.argv[2])
    else:
        sys.exit(__doc__)
