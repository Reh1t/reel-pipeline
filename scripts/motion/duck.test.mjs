// Ducking under the voice (src/kit/audio/duck.ts): SFX and the footage's own sound share it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { duckFactor } from "../../src/kit/audio/duck.ts";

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
