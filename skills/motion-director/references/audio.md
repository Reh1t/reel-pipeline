# Audio direction

Sound is half the perceived quality. A beautiful film with a flat voice and no SFX reads as amateur;
a simple one with a tight mix reads as an agency.

## 1. Voice

- **Pace:** 2.2–3.2 words per second (130–190 wpm); the voiced pro reels we measured all sit in that band,
  calm films near 2.2, punchy creator voices near 3.0. Kokoro's speed 1.08 default gives about 2.5.
  Leave 0.15 s before and 0.3–0.4 s after each line (`layoutBeats` defaults) so lines breathe.
- **Pauses carry something.** Between sentences leave 0.4–0.9 s, and fill each pause with a hit, a cut or a
  visual change: the pause is where the picture talks. A pause with nothing in it is dead air.
- **A calm voice over a dense picture** reads as confident; a fast voice over a fast picture reads as frantic.
  When the cut rate is high (the `dense` profile), slow the voice, don't speed it up.
- **Tone:** confident and warm, conversational, like telling a friend, not announcing. Avoid the
  "advert voice" (rising, over-excited). Short sentences.
- **One line per beat.** Long lines force long holds. If a line is over ~12 words, split it into two beats.
- **Even density.** Beats of the same length get about the same number of words; otherwise the voice rushes
  one beat and drags the next. If one line needs more words, give it a longer beat (or ask the user to split it).
- **Stress:** Kokoro can't be told which word to stress. For a line where stress matters, use Qwen3
  with `voiceTakes` and `stress` words in `lines.json` (the take where the stress lands is picked;
  all takes are kept in `out/voice-takes/`); the user listens and chooses.
- **No voice?** Many of the strongest social motion pieces are music-only: the type carries the message. Then
  every line must be readable in its beat (words × 0.25 s + 0.5 s), and music + SFX carry the rhythm.

Local voices: Kokoro (`af_heart`, `af_bella`, `am_michael`, … fast, clean), Qwen3-TTS (more
expressive, slower), Chatterbox. All run on this machine.

**Emotion in a chosen timbre:** audition Kokoro voices, record ~10 s of the one the user likes as a
reference, then give `lines.json` a `"voice": { "tts": "chatterbox", "ref": "<reference.wav>", "takes": 4 }`
and per line `exaggeration` (0.6–0.9 = more energy), `cfg` (0.5) and `temperature` (~0.8). `vo.mjs` then runs
`scripts/motion/vo_takes.py`: takes are scored (words heard right, pitch movement, pace, no long pause), the
best is levelled and word-aligned. `"force": { "<id>": <take> }` overrides a pick after the user listens.

## 2. Music

- **Tempo:** 100–130 BPM for most product films; 120 is the safe default (a beat every 15 frames at 30 fps).
  Calm/trust films 90–105; energetic launches 125–140.
- **Shape:** intro (filtered, light) under the hook → the groove drops at the product reveal → a
  break (drums out) just before the close → the final hit on the logo, ringing out.
- **Library:** `public/library/music/` (`launch-120bpm.wav`, `space-120bpm.wav`, `minimal-pulse.wav`).
  Measure an unknown track's BPM with `scripts/refs/breakdown.py` (`audio.tempo_bpm` in summary.json).
  Use only music you have the rights to; never a reference video's track.
- **Downbeat:** set `MusicBed startFrom` so the track's first downbeat lands at frame 0 (or at the reveal).
- **Leave the top for the SFX.** Low-pass the bed at about 10–12 kHz (ffmpeg `lowpass=f=11000` when preparing the
  track) so whooshes, clicks and shimmers own the top octave and stay clear at a low gain. Seen on the Poster reel's
  spectrogram: the bed stops at ~12 kHz, every whoosh sits above it.
- **Filter dip before a key line:** sweep the bed's low-pass down to ~1–2 kHz over 0.3–0.5 s just before the line
  that matters, then open it again on the word. The ear notices the change and leans in.
- **Silence before a reveal** (two kinds, `motion-system.md` §10): a *drop* of 2–4 frames before a hit, or a
  *reset* of 0.2–0.7 s of full silence before the payoff (the product's name, the price, Publish). Six of 17 pro
  reels use the reset. One reset per film; the picture keeps moving through it.

## 3. Mix levels

| Layer | Level | Notes |
|---|---|---|
| Voice | 1.0 (reference) | always on top, intelligible on phone speakers |
| Music under voice | `duck` 0.18–0.25 | ramps 0.15 s in, 0.3 s out so it breathes, not pumps |
| Music alone | `level` 0.5–0.65 | between lines and in music-only films |
| SFX | `gain` 0.5–0.7 | felt, not heard; a UI click should never be louder than a word |
| Whoosh / riser | 0.35–0.5 | under transitions |
| Final hit / chime | 0.7–0.9 | the loudest SFX, on the logo |

Mastering (`scripts/master_audio.py`) then takes the whole mix to −14 LUFS integrated, true peak ≤ −1.5 dBTP.

## 4. SFX map (`public/library/sfx/`)

One cue per visible action, starting on the action's frame (or 1–2 frames before for a whoosh).

| Action | SFX |
|---|---|
| tap / button press | `click.wav` (or `ui-tick.wav` for light taps) |
| toggle flips | `ui-tick.wav` |
| typing | `key.wav` every 2–4 characters, varied volume (0.4–0.7) |
| card / sheet lands | `pop.wav` (soft) or `droplet-pop.wav` |
| chip selected, badge appears | `droplet-pop.wav` |
| stamp, "done", approval | `stamp.wav` |
| transition, camera travel | `whoosh.wav`, `blur-swipe.wav` |
| push-in / zoom | `macro-pull.wav`, `lens-swell.wav` |
| line draws / underline | `marker-zip.wav` |
| reveal, success | `chime.wav`, `sky-chime.wav` |
| logo lockup | the music's final hit; `lockup-chime.wav` only if the music has none |
| flash cut | `white-flash.wav` |
| big hit on a downbeat | `daw-kick.wav` (under the music) |

Don't stack more than two SFX in the same 4 frames. Leave some actions to the music when the beat is dense.

Music strategies (pick one in the treatment; with time, render two and let the user choose):
- **One track:** the energetic track from frame 0, offset so a downbeat lands on frame 0; short fade in, fade out over the last bar. Best for feeds.
- **Calm to hit:** a quiet or tense bed under the hook, then a hard switch to the energetic track exactly on the turn, covered by one soft impact. The strongest story shape.
- **Bookend:** the body track, then a one-bar crossfade into a calmer brand phrase that resolves on the last frame.

Verify the tempo and downbeats yourself (beat tracking on the file, then a look at the waveform around the first downbeats), and set `bpm` and the offset in `layoutBeats`; a track's stated BPM is often wrong.

**Timbre follows the world.** Pick SFX that belong to what is on screen: glitches and bit-crushed ticks for pixel
and CRT props, paper and soft taps for an editorial film, glassy chimes for glass, wood and cloth for clay. One
palette per act, so the sound changes when the world does.

**Density.** Count every audible accent (music hits, SFX, hard consonants): the 17 reels we measured sit at
3.2–4.0 per second (`audio.onsets_per_sec` in the breakdown, checked as `accent-density`). Under 3 the film
feels empty between words; over 4.5 it gets busy.

Taste: few, short, dry, quiet. The transient (the click's attack) lands on the visual event's frame, not
near it. A sound that is louder than it is useful, or decorative (a sparkle on every word), reads as cheap.
The turn and the ending are carried by the music, not by a whoosh or a chime.

## 5. Checks

- Listen once on headphones and once on a phone speaker.
- Every voice line intelligible over the bed; no word masked by a whoosh.
- `qa/motion-targets.json` checks loudness and true peak after mastering.
