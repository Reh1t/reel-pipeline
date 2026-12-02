---
name: reel-scriptwriter
description: Transform a chosen hook and topic into a high-retention, human-sounding reel-pipeline narration arc with 4-second escalation re-hooks, strict per-scene spoken word budgets, TTS pronunciation cues, and dynamic emotion curves (hyped, crisp, story, suspense). Use after reel-hook-strategist and before reel-director creates video.json.
license: MIT
---

# Reel Retention Scriptwriter

Turn a winning hook into a **complete spoken narration & emotional pacing script** engineered to defeat the `10`-second mid-video drop-off.

Use alongside `viral-short-form`, `copywriting`, and **`humanizer`** (`MIT`).

---

## 4-Stage Retention Arc (`22–28s` Target for Social Reels)

Never let `5–6` feature cards drone along at flat intensity. Structure every script around deliberate tension resets:

1. **`0.0s – 2.5s` | Context Lean Hook:** Start right in the conflict or proof. Zero `"Hey guys"` or throat-clearing. Tag `emotion: "hyped"` or `"suspense"`.
2. **`2.5s – 5.5s` | Snapback Proof:** Immediately show *why* the claim is real (`beats` rapid proof stack or `split` Before/After slider). Earn the next `10` seconds fast.
3. **`5.5s – 21.0s` | Escalating Velocity Body (Mandatory `4s` Re-Hooks):**
   - Every `3–5` seconds must introduce a **new proof, contrast twist, or escalation** (*"Watch what happens when..."*, *"Wait—what about voice tone?"*, *"Here is the catch..."*).
   - Vary `emotion` intentionally across beats (`hyped -> crisp -> story/suspense -> hyped`) instead of keeping one flat voice energy.
   - Keep each scene's spoken `say` text to **`7–15` words** (`~2.5–4.5s`).
4. **`21.0s – 26.5s` | Tight Payoff + Share/Save CTA:**
   - Deliver the strongest concrete payoff (`$99 -> $0`, `58% faster`, `1 command`) cleanly into the closing CTA (`3.0–4.0s`) without lingering goodbye chatter.

*(For explicit long-form `"explainer"` mode `2–5 min`, expand section 3 cleanly into `15–20s` mini-chapters each ending with a forward open loop into the next chapter.)*

---

## Anti-AI Prose Pass (Apply `humanizer` Rules to Every `say` Line)

Before finalizing `say` text, strip AI tells:
- Remove forced *"It's not X, it's Y"* formulas.
- Replace stock AI words (*"delve", "elevate", "unlock", "game-changer", "seamless", "revolutionize"*) with plain spoken verbs (*"cuts", "runs", "clones", "exports"*).
- Read every `say` line aloud mentally at conversational speed: shorten clunky multi-clause sentences into punchy spoken rhythms.
- Spell technical tokens cleanly for Chatterbox TTS (`"video dot json"`, `"dot P S one"`, `"P 95"`, `"eight gigabytes"` instead of raw `"8GB"` or `"make.ps1"` in `say`).

---

## Output Format (Pass to `reel-director`)

Produce a scene-by-scene **Beat & Audio Sheet**:
- Scene `#` | Target Duration (`s`) | Retention Role (`Hook`, `Snapback`, `Re-Hook`, `Proof`, `Payoff`, `CTA`) | `emotion` (`hyped`/`crisp`/`story`/`suspense`/`urgent`) | Exact TTS-clean `"say"` line (`<= 15` words in fast mode).
