# Story formats

A format is a story's shape as data: its beats in order, what each beat needs from the evidence, voice and on-screen limits, rules, and QA targets. Code builds the skeleton from a format and the user's evidence; the local model only writes the slot text. Any format can use any look (scene catalog family).

| id       | fits                                                                            | beats                                          |
| -------- | ------------------------------------------------------------------------------- | ---------------------------------------------- |
| `launch` | product launches and explainers shaped freely from research (today's behaviour) | free-form                                      |
| `moment` | one real moment with stakes from one recording (games, sports, live demos)      | stakes → action → result (call + follow) → ask |
| `trailer` | a short app or game trailer: 3D hook, stakes, payoff, brand, features in play, end card | hook (3D) → stakes → payoff (on-peak) → brand (3D) → feature ×2-3 → ask |

Experimental (written as data, not yet run end to end): `before-after`, `episode`, `explainer`, `play-along`, `top-n`, `tutorial`.

Fields: see `scripts/studio/formats.mjs` (`formatErrors` is the validator). `end_cards: 0` means not checked.
