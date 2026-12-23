"""Load a Qwen3-TTS model with transformers 5 (the one place that knows about its quirks)."""

import os
from typing import Any
from unittest import mock


def _rename_cache(_module: Any, args: Any, kwargs: dict[str, Any]) -> Any:
    # transformers 5.25 passes the memory of earlier steps as `cache`. qwen-tts only knows the old name, and
    # without it every step after the first forgets the sentence: the voice turns into babble, with no error.
    if "cache" in kwargs:
        kwargs["past_key_values"] = kwargs.pop("cache")
    return args, kwargs


def load_qwen3(model_id: str) -> Any:
    """A CustomVoice or VoiceDesign model. Not Base: cloning needs the audio encoder, which is left out here.

    One text per call: a padded batch would need the attention mask that transformers 5.25 no longer passes on.
    """
    if model_id.rstrip("/\\").lower().endswith("-base"):
        raise ValueError(f"{model_id} clones voices; use Chatterbox for that (tts: chatterbox)")
    # transformers 5 can download and run extra GPU code from the Hub while loading; everything here stays local.
    os.environ["USE_HUB_KERNELS"] = "NO"
    import torch
    from qwen_tts import Qwen3TTSModel, Qwen3TTSTokenizer
    from qwen_tts.core.tokenizer_12hz import modeling_qwen3_tts_tokenizer_v2 as codec

    load_tokenizer = Qwen3TTSTokenizer.from_pretrained

    def without_auto_flag(path: str, **kwargs: Any) -> Any:
        # transformers marks its own Auto* calls with this; qwen-tts passes it on and the second call refuses it.
        kwargs.pop("_from_auto", None)
        return load_tokenizer(path, **kwargs)

    # qwen-tts builds its encoder on transformers' Mimi model, whose layers were renamed in 5.23: its weights
    # would not load and it would encode noise without an error. Only cloning uses it.
    no_encoder = mock.patch.object(
        codec.Qwen3TTSTokenizerV2Encoder, "_from_config", lambda _config: None
    )
    with (
        no_encoder,
        mock.patch.object(Qwen3TTSTokenizer, "from_pretrained", without_auto_flag),
    ):
        model = Qwen3TTSModel.from_pretrained(
            model_id, device_map="cuda:0", dtype=torch.bfloat16
        )
    talker = model.model.talker
    for part in (talker, talker.code_predictor):
        part.register_forward_pre_hook(_rename_cache, with_kwargs=True)
    return model


if __name__ == "__main__":  # python pipeline/qwen_voice.py --check
    renamed = _rename_cache(None, (), {"cache": 1, "use_cache": True})
    assert renamed == ((), {"past_key_values": 1, "use_cache": True})
    assert _rename_cache(None, (), {"past_key_values": 2})[1] == {"past_key_values": 2}
    try:
        load_qwen3("Qwen/Qwen3-TTS-12Hz-1.7B-Base")
    except ValueError:
        print("qwen_voice self-check ok")
    else:
        raise AssertionError("a Base model must be refused")
