# Recipes (video templates)

A **recipe** is a frozen piece of art direction: the scene order, what each scene is for, timing ranges, transitions, motion beats, style rules and sound rules. It also defines **slots**: the only places where a new product's content goes. Each slot states its limits (words, characters, count) and gives a worked example.

Per-video content (copy, voice, images) fills those slots. A local LLM fills copy slots through schema-enforced output, and code assembles `video.json`. The LLM never writes a whole video freely.

| Recipe | Status | Look | Fits |
|---|---|---|---|
| `cloud-os-launch` (A, Soft Sky OS) | draft 0.1 | sky + pearl UI, mascot, one dark beat, navy studio outro | friendly consumer/prosumer software |

Planned: B Metaphor Objects, C Problem → Offer (B2B long-form), D Product-as-narrator (vertical).

## Slot kinds
- **copy:** text, with `max_words` / `max_chars` / `count` and a `rule`.
- **asset:** an image or loop made by FLUX/LTX (or supplied by the brand), with a prompt rule.
- **structure:** a list of sub-items (windows, rail cards).
- **choice:** pick from a set (stickers, icons).
- **acting:** the TTS `instruct` note.

## Adding a recipe (contribution bar)
1. `recipe.json` following the shape of `cloud-os-launch`.
2. A demo `video.json` for a made-up product. No real brands or third-party footage.
3. The demo renders and passes `scripts/qa/check.py` against `qa/targets.json` with zero `must` failures.
4. The leak test passes: the demo shows no text or art from another recipe's example brand.
5. A preview GIF or contact sheet of your own render. Never frames from the reference video that inspired it.
