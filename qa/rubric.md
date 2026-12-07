# Launch video rubric (v0.1, 2026-12-05)

Every check is one of three types:
- **auto:** measured by `scripts/qa/measure.py` and enforced by `qa/targets.json`.
- **vision:** judged from frame sheets, first by the local vision model, then by Claude during development.
- **human:** the project owner's call.

**must** items block release. **should** items get a fix card.

## Hook (first 3 s)
| # | Check | Type | Level |
|---|---|---|---|
| H1 | Opens with the viewer's problem, wish or a question. Not the product name, not a logo. | human | must |
| H2 | Something moves from frame 1; nothing sits still more than 1 s in the first 3 s | auto (`hook_window_alive`, `motion_from_frame_one`) | must |
| H3 | Voice or typed text starts within 0.8 s | auto (`voice_starts_fast`) | should |
| H4 | The opening frame reads as premium on its own (a frame grab would work as a thumbnail) | vision | should |

## Story
| # | Check | Type | Level |
|---|---|---|---|
| S1 | Arc is clear: problem/wish → reveal → demo → turn ("doesn't just…") → payoff → benefits → name + CTA | human | must |
| S2 | Product named by ~30% of runtime at the latest, and named again at the end | auto (transcript) + human | should |
| S3 | Every benefit has its own visual moment. No scene is only a block of text. | vision | must |
| S4 | Copy is specific to this product: it couldn't be pasted onto a competitor | human | must |
| S5 | No placeholder or leftover text from another product (e.g. default chat bubbles) | auto (leak test, Phase 2) + vision | must |

## Motion design
| # | Check | Type | Level |
|---|---|---|---|
| M1 | No still stretch over 3 s anywhere; aim for 1.2 s or less | auto (`no_long_still_mid_video`, `still_holds_tight`) | must / should |
| M2 | Transitions are motivated: they carry an element or idea into the next scene, not a generic whip | vision | should |
| M3 | Light/dark rhythm: at least one dark beat mid-video, and the sequence follows the recipe | auto (`light_dark_rhythm`) + vision | should |
| M4 | Text on screen is readable for long enough: ≥ 0.3 s per word for display lines | vision | must |
| M5 | UI and text are rendered as code (crisp), never as generated images | vision | must |
| M6 | Generated images: no warped hands or objects, no fake text, consistent mascot | vision → human | must |
| M7 | Ending: logo/CTA holds 1.5–3.5 s and the final frame isn't black | auto (`end_card_hold`, `last_frame_not_black`) | must |

## Sound
| # | Check | Type | Level |
|---|---|---|---|
| A1 | −14 LUFS ±1, true peak ≤ −1.0 dBTP (target −1.5) | auto | must |
| A2 | SFX at least 6 dB under the voice while speaking; none on a word onset | auto (stems) | must |
| A3 | Every scripted word is spoken clearly | auto (`script_fully_spoken`) | must |
| A4 | Voice sounds warm and human, not robotic; acting notes come through | human | must |
| A5 | Music fits the brand's energy and sits clearly under the voice | auto (`music_under_voice`) + human | should |
| A6 | Pauses feel intentional; no dead air over 1 s without a visual beat | auto (`no_dead_air`) + human | should |

## Brand
| # | Check | Type | Level |
|---|---|---|---|
| B1 | Product name uses the brand's own casing and spelling everywhere | auto (text check) + vision | must |
| B2 | Accent colour used sparingly (one word or element per scene) | vision | should |
| B3 | Logo is the real asset, undistorted | vision | must |
| B4 | Tone matches the brand's voice samples (emoji or kaomoji only if the brand uses them) | human | should |
