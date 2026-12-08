# Sources

The skill's method is our own, built from reference analysis of social product reels. These open-source
projects shaped parts of it. Ideas are paraphrased; no text or code was copied. Checked 2026-12-08. Repositories without a licence were only read for ideas, paraphrased.

| Project (licence) | What we took | What we left out, and why |
|---|---|---|
| wrong-nebula/sculta (GPL-3.0) | the 3D modelling tool itself (`scripts/motion/model.mjs`), run as an external CLI | its code: GPL can't be vendored into this MIT repo |
| win4r/video-director (MIT) | gated phases, "measure, then look", an independent critic, `qa_video.py` (used from `.agents/skills/video-director/`) | its engine-agnostic HTML/GSAP paths: we build in Remotion only |
| Leonxlnx/cinetic (MIT) | the story spine (want, cost, turn, steps, payoff), joins that carry the subject, the join test, composition variety, the poster frame, a clean ground over filters, the 20-point pass/fail rubric with a bug cap, two motion passes, lockup rules | its online sound and logo fetching (we stay local, $0) and its blanket bans on serif accents (our references use one, as a style choice) |
| Vincentwei1021/video-shotcraft (Apache-2.0) | the move-card format (job, length, energy, core, feel, traps) behind `moves.md`; the crash-zoom feel numbers; "the film's look grows from the product's own design tokens" | real page screenshots as the main material: rejected for our films (actions, not pages) |
| Alisa0808/vox-director (MIT) | the arc library (PAS, BAB, how it works, myth buster, list, loop close), anti-monotony of camera moves, element motion as a separate axis from the camera | cloud generation (Atlas Cloud) and paper-collage image prompts |
| kaomei/stickman-video-director (MIT) | styles as packages with a status, judged against an approved sample; the 3-second rule for the principal picture; "technical checks are not acceptance" | model-engine (cloud video model) styles and stick-figure rigs |
| s1dashu/director (MIT) | each shot ends in a new state and the next continues from it (no replays); not presenting an unproven mode as supported; even narration density per segment | Seedance / LibTV cloud generation |
| HKUDS/ViMax (MIT) | describing each shot as first frame, last frame and the motion between | the multi-agent cloud generation pipeline |
| video-db/Director (MIT) | nothing directly: it is an agent framework built on a hosted video database | cloud service, not a directing method |
| DotanVG/video-director-skill (MIT) | footage camera math (framing a focus point with clamped zoom, the source-quality zoom limit, checking the subject at both ends of a shot), cut-on-action shot lengths, the pacing-by-length table, the readable-time rule, the three music strategies (one track, calm to hit, bookend), judging the rendered file rather than previews | HyperFrames/GSAP build specifics; "zoom into the real UI, never redraw it" (ours: rebuild the action) |
| andrebrito16/skill-reels-editor (MIT) | talking-head cutting (edges from the audio envelope, keep word tails, short fades, no sub-0.3 s cuts), captions from the final cut, the caption style, "measure, don't guess", mattes as PNG sequences in Remotion | camera-specific S-Log3 grading, the maintainer's brand and language defaults |
| tsetse012/ad-reel-director (MIT) | an append-only decision log in the treatment; people choose tone from pictures, so show stills before asking for approval (matches our stills step) | cloud video-model generation (Seedance on Atlas Cloud) and paid image generation |
| hoodini/ai-agents-skills `director` (no licence: ideas only) | beats chained by *but / therefore*, not *and then*; decide the ending first; the peak-end rule; discard the first obvious idea; challenge a weak brief instead of agreeing | AI image/video model prompting, its 28-chapter reference set |
| tenfoldmarc/video-edit-skill (no licence: ideas only) | kinetic words behind a person (cover only the lower part of the letters), the wide/close alternation from a 4K source, its list of looks that tested badly | the HyperFrames build, Apify (a cloud service), its fixed yellow accent |
