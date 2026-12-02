# Future Creative & Design Skills Notes (Deferred From `DgcbVjyjphk`)

**Status:** Deferred Until After Phase 1 Voice Launch  
**Target Workspace:** `reel-pipeline/`  
**Origin:** Review of the `10 Claude Skills for Content Creators` (`DgcbVjyjphk`) ecosystem audit.

---

## Summary of Immediately Installed vs. Deferred Skills

During Phase 1, we installed the highest-ROI `MIT`-licensed skills directly into `.agents/skills/` for retention scripting, scroll-stopping hooks, human tone, and social distribution (`viral-hooks`, `viral-short-form`, `viral-instagram-reels`, `viral-captions-and-ctas`, `humanizer`, `marketing-psychology`, `social`, `copywriting`, `video-director`, plus custom `reel-hook-strategist`, `reel-scriptwriter`, `reel-director`).

The remaining useful skills from `DgcbVjyjphk` are intentionally parked here so we keep `.agents/skills/` focused right now and activate them cleanly when relevant in Phases 3–6:

---

## 1. `content-strategy` (`coreyhaines31/marketingskills`, `MIT`)
- **What It Does:** Turns product goals into recurring content pillars, topic backlogs, funnel stages, and weekly posting calendars across Instagram, X, Threads, and YouTube.
- **Why Deferred Now:** Our immediate bottleneck is hook retention (`0–2s`), mid-video escalation (`10s`), and final multi-emotion voice quality (`Phase 1`). Topic ideation calendars matter *once* the core template converts consistently.
- **When to Activate:** Start of **Phase 5 (`1,000+` Stars / Growth)** or right after launching `v4`, when moving to a repeatable 3–5 video/week publishing cadence (`npx skills add coreyhaines31/marketingskills --skill content-strategy`).

---

## 2. `copy-editing` (`coreyhaines31/marketingskills`, `MIT`)
- **What It Does:** Tight seven-sweep editing pass specifically for landing pages, READMEs, and marketing copy clarity.
- **Why Deferred Now:** `humanizer` + `copywriting` already cover short-form video `"say"` lines and CTAs cleanly.
- **When to Activate:** **Phase 5–6** when writing the conversion landing page, `v1.0.0` Show HN / Product Hunt launch copy, or `$25` Studio product page.

---

## 3. `canvas-design` (`anthropics/skills/skills/canvas-design`)
- **What It Does:** Generates static print/poster aesthetics exported cleanly as `.png` / `.pdf` graphics (covers, cheat-sheet PDFs, carousel cover images).
- **Why Deferred Now:** `reel-pipeline` renders animated React/Remotion video MP4s; static PDFs/posters are separate deliverables, and `anthropics/skills` uses per-folder `LICENSE.txt` rather than repo-wide MIT (verify terms before bundling).
- **When to Activate:** **Phase 3–5** if building downloadable `"Comment CHEATSHEET"` lead-magnet PDFs or custom static cover thumbnails for Instagram Reels / YouTube explainers.

---

## 4. `theme-factory` (`anthropics/skills/skills/theme-factory`)
- **What It Does:** Curated gallery of `10` preset color & font pairings designed for slide decks, HTML artifacts, and marketing docs.
- **Why Deferred Now:** `src/theme.ts` already defines `5` cohesive animated video palettes (`midnight`, `editorial`, `neon`, `emerald`, `studio-light`).
- **When to Activate:** **Phase 3–5** as aesthetic palette inspiration when seeding the `good first issue` campaign for adding `5–10` extra community video theme presets in `src/theme.ts`.

---

## 5. `skill-creator` (`anthropics/skills/skills/skill-creator`)
- **What It Does:** Structured eval & benchmarking framework for writing, testing, and refining agent `SKILL.md` prompts.
- **Why Deferred Now:** Our 3 core pipeline skills (`reel-hook-strategist`, `reel-scriptwriter`, `reel-director`) are directly grounded in real workspace schemas (`src/types.ts`, `scripts/validate-script.mjs`).
- **When to Activate:** **Phase 5** when finalizing `SKILL.md` + `gemini-extension.json` + MCP prompts to ensure reliable execution across smaller free-tier models (`Gemini CLI`, `OpenCode`, local `Ollama`).

---

## 6. Already Installed Locally (No Action Needed)
- **`remotion-*` (`14` skills in `.agents/skills/`):** Technical Remotion rules, timing, captions, `@remotion/three`, `@remotion/paths`, `@remotion/player`.
- **`frontend-design` (global skill):** Visual polish and typography guidance already available whenever designing new Remotion UI shots.
