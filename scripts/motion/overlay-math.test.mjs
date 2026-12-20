// Timing logic of the game overlays (src/kit/motion/overlayMath.ts). Node strips the TS types itself (22.18+, see engines).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  countdownAt,
  dotStatesAt,
  freezeSegments,
  sceneTransition,
} from "../../src/kit/motion/overlayMath.ts";

test("countdown starts at its first number and ticks down once per step", () => {
  assert.deepEqual(countdownAt(0, 10, 3, 24), { value: 3, p: 0 }); // before start
  assert.equal(countdownAt(10, 10, 3, 24).value, 3);
  assert.equal(countdownAt(33, 10, 3, 24).value, 3);
  assert.equal(countdownAt(34, 10, 3, 24).value, 2);
  assert.equal(countdownAt(58, 10, 3, 24).value, 1);
  assert.equal(countdownAt(82, 10, 3, 24).value, 0);
  assert.equal(countdownAt(500, 10, 3, 24).value, 0); // never negative
  assert.equal(countdownAt(22, 10, 3, 24).p, 0.5); // progress inside the step
});

test("dots fill in the order of their results, each from its own frame", () => {
  const results = [
    { at: 10, state: "hit" },
    { at: 30, state: "miss" },
  ];
  assert.deepEqual(dotStatesAt(results, 5, 3), ["empty", "empty", "empty"]);
  assert.deepEqual(dotStatesAt(results, 10, 3), ["hit", "empty", "empty"]);
  assert.deepEqual(dotStatesAt(results, 40, 3), ["hit", "miss", "empty"]);
  assert.deepEqual(dotStatesAt(results, 40, 1), ["hit"]); // more results than dots: extra ignored
});

test("a freeze splits one clip into play, hold and resume, end to end", () => {
  const s = freezeSegments({
    inFrame: 30,
    freezeAt: 66,
    hold: 72,
    outFrame: 114,
  });
  assert.deepEqual(s.play, { from: 0, durationInFrames: 36, startFrom: 30 });
  assert.deepEqual(s.hold, { from: 36, durationInFrames: 72, frame: 66 });
  assert.deepEqual(s.resume, {
    from: 108,
    durationInFrames: 48,
    startFrom: 66,
  });
  assert.equal(s.total, 156);
});

test("a freeze outside its clip range is refused", () => {
  assert.throws(
    () => freezeSegments({ inFrame: 30, freezeAt: 20, hold: 10, outFrame: 90 }),
    /freezeAt/,
  );
  assert.throws(
    () => freezeSegments({ inFrame: 30, freezeAt: 95, hold: 10, outFrame: 90 }),
    /freezeAt/,
  );
  assert.throws(
    () => freezeSegments({ inFrame: 30, freezeAt: 60, hold: -1, outFrame: 90 }),
    /hold/,
  );
});

test("a dissolve between two phone-screens becomes a cut, so two headlines never share a frame", () => {
  const call = { type: "phone-screen", headline: "Two in a row!", slam: true };
  const follow = {
    type: "phone-screen",
    headline: "Acme wins the final!",
    transition: "dissolve",
    continues: true,
  };
  assert.equal(sceneTransition(follow, call, "none"), "none");
  // Other transitions are unchanged.
  assert.equal(
    sceneTransition({ ...follow, type: "end-card" }, call),
    "dissolve",
  );
  assert.equal(sceneTransition(follow, { type: "end-card" }), "dissolve");
  assert.equal(sceneTransition(follow, undefined), "dissolve");
  assert.equal(
    sceneTransition({ type: "phone-screen" }, call, "orb-zoom"),
    "orb-zoom",
  );
  assert.equal(sceneTransition({ type: "hook" }, undefined), "pop");
});
