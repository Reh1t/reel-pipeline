# Brief: the prompt that starts a motion-director film

Paste this into a new session, filled in. Everything in **Decisions** is already decided: the director does not
ask about it again. It keeps the session short: one approval stop, a fixed number of polish rounds, local tools
only. Keep a real product's filled brief in `out/projects/<product>/briefs/` (git-ignored), never in the repo.

````markdown
/motion-director

## Job
- Slug: <short-name>            (folders: out/films/<slug>, src/motion/films/<slug>)
- Product: <name> · Brand kit: public/brands/<key>/brand.json
- Facts file (the only source of claims): <path>
- Real UI to rebuild from: <screens folder or file list>
- Format: 9:16 (1080×1920) · Length: <20–30> s · Platform: <Instagram Reels / TikTok / YouTube>

## Idea
- One promise (what the viewer believes after): <one sentence>
- Audience: <who>
- Hook moment (what is on screen at frame 0): <a concrete moment>
- Feature shown: <one feature, as verb + object + result>
- Ending: <promise ≤ 5 words> + <CTA as an action> + <end card items>

## Script (final, don't rewrite)
| id | Voice line (exact) | On screen (≤ 6 words, *accent*) |
|---|---|---|
| hook | … | … |
| … | … | … |
(Or: "Draft the script first from the facts file, max <n> words, one round, then stop.")

## Decisions (already made, don't ask)
- Style: <editorial-light / clay-metaphor / glass-gradient / … from references/styles.md>, one dark beat: <beat n / none>
- Pacing profile: <standard / dense>
- Voice: <kokoro af_heart / chatterbox <speaker> / qwen3 <speaker> / none>, <3> takes per line, best take auto-picked
- Captions: <ghost captions / none>
- Music: <public/library/music/<file>>, <BPM>, strategy <one track / calm to hit / bookend>
- Accent: <serif italic / colour / highlight>, one per line
- 3D object: <none / one: what> · Generated plates: <none / which beats>
- Allowed patterns: <the familiar looks kept on purpose, with the reason / none>
- Never show or say: <claim rules>

## Process and budget
- Local only: Remotion, Kokoro / Chatterbox / Qwen3, ComfyUI FLUX, public/library. No cloud services.
- Stop once for my approval: treatment + blockout storyboard together. After that, build without asking.
- Drafts at --scale=0.5; stills only at key frames; strips only at joins and key actions.
- Max <2> polish rounds after the first full render. Review: <self only / one independent reviewer>.
- Reuse kit components and library SFX; build new parts only if the kit lacks them.
- Report: ≤ 15 lines: file path, QA pass/warn/fail lines, rubric score, mean beat, what is still weak.
````

## Example (fictional product)

````markdown
/motion-director
## Job
- Slug: acme-ledger-scan · Product: Acme Ledger · Brand kit: public/brands/acme-ledger/brand.json
- Facts file: out/projects/acme-ledger/research/facts.txt · Real UI: out/projects/acme-ledger/screens/
- Format: 9:16 · Length: ~20 s · Platform: Instagram Reels
## Idea
- One promise: a receipt photo becomes a filed expense in one tap.
- Audience: freelancers who do their own books.
- Hook moment: frame 0, a crumpled receipt on the empty "Expenses" list.
- Feature: tap Scan → the receipt's total, date and shop fill the form → the expense lands in March.
- Ending: "Receipts, handled." + the Save button pressed + store badges.
## Script: draft it first from the facts file, max 50 words, first person, calm; one round, then stop.
## Decisions
- Style editorial-light, one dark beat (the totals) · profile standard
- Voice kokoro af_heart, 3 takes · ghost captions · music public/library/music/minimal-pulse.wav, calm to hit
- Accent serif italic · no 3D, no plates · Allowed patterns: none
- Never: "accountant-approved", "never makes mistakes"
## Process and budget
- (as in the template)
````

## What keeps the session cheap

1. A finished script, or a draft with a word cap and one round: rewrites cost the most.
2. Paths instead of pasted screenshots and copied facts.
3. The Decisions block: every choice made there is a question not asked.
4. One approval stop (treatment + storyboard together).
5. Half-scale drafts and key-frame stills: looking at images is the biggest cost; full sheets once at the end.
6. No subagents unless the film matters; an independent reviewer is a second full context.
7. A round limit: after it, the director reports what is still weak instead of tweaking.
8. A short report.

Voice, images, render, mastering and measuring all run on this machine; only planning, code and looking at
frames use the model.
