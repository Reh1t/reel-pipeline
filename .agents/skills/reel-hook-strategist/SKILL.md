---
name: reel-hook-strategist
description: Design and critique scroll-stopping 3-layer opening hooks (Frame-0 visual, 0-2s spoken line, 3-6 word on-screen text) and high-converting Share/Save/DM CTAs specifically for reel-pipeline social videos. Use before writing any video.json when turning a raw topic, feature, or devlog into a high-retention vertical reel or launch video.
license: MIT
---

# Reel Hook & Marketing Strategist

Prevent the `0–2s` scroll-off by designing the **visual opening frame, spoken opener, and on-screen hook text** as one synchronized unit—before touching later scenes.

Use alongside `viral-hooks`, `viral-instagram-reels`, and `marketing-psychology`.

---

## Core Rules (Non-Negotiable)

1. **Frame `0` Must Stop Autoplay With Sound OFF:**
   - Never start with `"Hi, I am..."`, logo intros, or empty dark boxes.
   - Pair the opening line with an instant-impact `reel-pipeline` visual:
     - `hook` with `style: "slam"` (Swiss poster giant words + red accent punch from Frame `0`)
     - `split` (Before/After wipe showing dull `$99/mo` pain vs crisp local `$0` result)
     - `stat` (`startValue: 99 -> value: 0`, big tangible number change)
     - `beats` (`0.6s` rapid visual shock cuts)
2. **Every Hook Uses All 3 Layers Simultaneously (`0.0s – 2.5s`):**
   - **Visual Layer:** What occupies center stage on Frame `0` (must communicate tension in `< 0.5s`).
   - **Verbal Layer (`say`):** `6–11` punchy spoken words, active present tense, zero filler, delivered with `emotion: "hyped"` or `"suspense"`.
   - **On-Screen Text Layer:** `3–6` crisp words (`*italic*` or color punch on the sharpest contrast word).
3. **Always Generate `6–8` Hook Candidates Across `>= 3` Archetypes:**
   - Never settle for the first line. Offer at least:
     - **Cost / Metric Shock** (e.g., `$99/mo vs $0 locally on 8GB VRAM`)
     - **Contrarian / Mistake Exposed** (e.g., `Stop editing reels by hand.`)
     - **Visual Proof / Before-After** (e.g., `Plain JSON in. Studio reel out.`)
     - **Pain -> Relief Curiosity** (e.g., `Spent 4 hours cutting captions? Watch this.`)
4. **Engineer the Closing CTA for Sends per Reach & Saves:**
   - Optimize the closing `cta` scene (`style: "dm-funnel"` or `"liquid-glass"`) for **DM shares, Saves, and keyword comments** (`"Comment REPO"` / `"Save this"`), matching the creator handle in `branding.json`.
   - Keep the promised payoff cleanly aligned with the hook—no misleading bait-and-switch.

---

## Critique Checklist for Weak Hooks

Reject and rewrite if any candidate commits these anti-patterns:
- Passive autobiography (`"I built a tool..."`, `"In this video I'll show..."`)
- Vague hype (`"This AI changes everything"`, `"You won't believe..."`) without a concrete noun, dollar figure, time delta, or visible proof
- Hook takes longer than `3.0` seconds to state the stake
- Visual frame shows the same generic rounded box as every later scene

---

## Output Format (Pass to `reel-scriptwriter`)

1. Ranked table of `6–8` 3-layer hook concepts across `>= 3` archetypes with archetype labels and recommended winner `#1`.
2. Recommended **Closing Conversion CTA** (`style`, `comment` keyword, DM preview, `emotion: "hyped"`).
