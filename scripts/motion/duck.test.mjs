// Ducking under the voice (src/kit/audio/duck.ts): SFX and the footage's own sound share it.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  duckFactor,
  FOOTAGE_HOLD_FRAMES,
  footageWindows,
  holdShortGaps,
} from "../../src/kit/audio/duck.ts";

const speech = [{ startFrame: 30, endFrame: 60 }];

test("full level away from speech, the duck level while someone speaks", () => {
  assert.equal(duckFactor(0, speech, 0.25), 1);
  assert.equal(duckFactor(45, speech, 0.25), 0.25);
  assert.equal(duckFactor(200, speech, 0.25), 1);
  assert.equal(duckFactor(45, [], 0.25), 1, "no voice, no duck");
});

test("ramps down just before a line and back up after it", () => {
  const down = duckFactor(28, speech, 0.25); // inside the 3-frame pre-roll
  assert.ok(down < 1 && down > 0.25);
  const up = duckFactor(62, speech, 0.25);
  assert.ok(up > 0.25 && up < 1);
});

test("footage stays ducked through a short breath between two lines", () => {
  // Line A ends at 60, line B starts at 72 (0.4 s scene padding): the game sound must not swell
  // back up in between, or it lands louder than the voice tail next to it (#129).
  const lines = [
    { startFrame: 30, endFrame: 60 },
    { startFrame: 72, endFrame: 100 },
  ];
  const held = holdShortGaps(lines, FOOTAGE_HOLD_FRAMES);
  for (let f = 61; f < 72; f++)
    assert.equal(duckFactor(f, held, 0.25), 0.25, `frame ${f}`);
  // A real pause (about a second, e.g. after a result call) still lets the game sound through.
  const pause = [
    { startFrame: 30, endFrame: 60 },
    { startFrame: 90, endFrame: 120 },
  ];
  assert.equal(
    duckFactor(75, holdShortGaps(pause, FOOTAGE_HOLD_FRAMES), 0.25),
    1,
  );
  assert.deepEqual(
    holdShortGaps([], FOOTAGE_HOLD_FRAMES),
    [],
    "no voice, no duck",
  );
});

test("footage is down before the first word and stays down through the last word's tail", () => {
  // A real build (#164): the crowd roar sat at full level 0.13 s before a line's first word, and came
  // back up 0.1 s after a line while its last syllable was still decaying (+4.4 dB over the voice).
  const w = footageWindows(speech);
  for (let f = 26; f <= 66; f++)
    assert.equal(duckFactor(f, w, 0.25), 0.25, `frame ${f}`);
  // A hit placed 0.25 s (pipeline/timing.py CALL_AFTER_SEC) before the call keeps its full level.
  assert.equal(duckFactor(30 - 8, w, 0.25), 1);
  assert.equal(duckFactor(80, w, 0.25), 1, "a real pause still opens up");
});
