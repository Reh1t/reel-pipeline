---
name: reel-director
description: Direct retention-focused visual choreography inside reel-pipeline: translate a Beat & Audio Sheet into schema-valid video.json using varied shot primitives (slam, split, bento, dm-funnel, beats, card-shine, audio-card, diff, repo, terminal, timeline, chat), contrast flips, camera moves, still checks at Frame 0/2s/10s/CTA, and critic QA fixes before rendering the full MP4.
license: MIT
---

# Reel Visual & Scene Director

Direct **what hits the eye every single second** so `reel-pipeline` renders look like intentional motion design rather than uniform dark text boxes.

Use alongside `video-director`, `remotion-best-practices`, `AGENTS.md`, and `scripts/validate-script.mjs`.

---

## Directing Rules for Maximum Watch Time

1. **Zero Visual Flatlines (`<= 1.2s` Static Hold Rule):**
   - Use `"pacing": "fast"` for `< 30s` social reels (`0.08s` tail pads, `push-fast` camera zoom).
   - Never put two identical scene layouts or dark surfaces back-to-back without contrast (`surface: "dark"` <-> `"paper"` <-> `"light"` <-> `"accent"`, or `autoContrast: true`).
2. **Match Scene Primitives to Content Function (`src/types.ts`):**
   - **Scroll-Stopper Opener:** `hook` (`style: "slam"` for bold kinetic text, `"selection"` for cursor box) OR `split` (`BEFORE / AFTER` wipe) OR `stat` (`startValue: 99 -> value: 0`).
   - **Fast Rapid-Fire Claims:** `beats` with `flipSurface: true` and `stamp` drops (`0.7s–1.1s` per micro-cut).
   - **Comparison / Upgrade Proof:** `split` (visual UI before/after) or `diff` (code `-` strike-through -> `+` highlight glow).
   - **Multi-Metric Credibility:** `stat` with `variant: "bento"` (hero number + animated SVG sparkline + 3 bento KPIs).
   - **CLI / Execution Proof:** `terminal` (live typing + `%` animated build bar ticker).
   - **Voice / Audio Feature Proof:** `audio-card` (frosted EQ player widget) or `timeline` (live preview screen synced above `V1/A1/SFX`).
   - **Real Screen Recordings & Video Clips:** `clip` (`layout: "phone" | "window" | "split-video" | "card"`, supports `.mp4`, `.mov`, `.mkv`, `.webm`, `.avi`, `.png` staged automatically via `clips.py`).
   - **Social / Community Proof or Creator Card:** `chat` (comment/reply thread) or `card-shine` (tilted metallic specular badge).
   - **High-Converting Closer:** `cta` with `style: "dm-funnel"` (for `"Comment REPO"` links) or `style: "liquid-glass"` (frosted glass button over vibrant blur).
   - **Captions:** Use `"captionStyle": "block"` or `"kinetic"` for high-energy vertical reels.
3. **No Fake Chrome or Unchecked Overflows:**
   - Keep `headerStyle: "glass-tag"` or `"default"` synced cleanly to `branding.json`.
   - Honor mobile safe zones (`y = 240..1492px`, `CONTENT_WIDTH = 920px`): concise headlines (`3–7` words), concise bullet cards (`<= 4` bento tiles, `4–7` diff/repo lines).

---

## Mandatory Critic & Verification Workflow

Before running a slow full MP4 render:
1. Run `npm run validate` on the authored `video.json` (must exit `0`).
2. Run `npx remotion still Reel out/stills/f0.png --frame=0` (and check key checkpoint frames around **second `2`**, **second `10`**, and **CTA**) using resolved or preview timings.
3. **Inspect rendered PNGs with adversarial eyes:**
   - Does Frame `0` read sharply with sound OFF and zero blank fade?
   - Is text clipping, cramped, or touching caption area (`y >= 1196px`)?
   - Does every cut shift polarity, camera scale, or visual layout cleanly?
4. Fix any visual weakness in `video.json` before running `.\make.ps1` / `./make.sh`.
