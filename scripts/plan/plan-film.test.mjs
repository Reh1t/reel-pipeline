// PlanFilm's pure parts (src/plan/timing.ts, src/plan/registry.ts): shot timing and block lookup.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  canvasFor,
  musicTrack,
  planTiming,
  voiceCues,
} from "../../src/plan/timing.ts";
import {
  legacyBlockIds,
  lookupBlock,
  sameIds,
  withDefaults,
} from "../../src/plan/registry.ts";

const shot = (id, dur) => ({ id, layers: [], ...dur });

test("shots run back to back: durSec at the plan's fps, durBeats at its bpm", () => {
  const t = planTiming({
    format: { aspect: "9:16", fps: 30 },
    music: { bpm: 120 },
    shots: [shot("a", { durSec: 2 }), shot("b", { durBeats: 3 })],
  });
  assert.deepEqual(t.shots, [
    { id: "a", from: 0, durationInFrames: 60 },
    { id: "b", from: 60, durationInFrames: 45 }, // 3 beats at 120 bpm = 1.5 s
  ]);
  assert.equal(t.durationInFrames, 105);
});

test("frames round per shot, never below 1; fps defaults to 30", () => {
  const t = planTiming({
    format: { aspect: "16:9" },
    shots: [shot("a", { durSec: 0.01 }), shot("b", { durSec: 1.02 })],
  });
  assert.deepEqual(
    t.shots.map((s) => s.durationInFrames),
    [1, 31],
  );
  assert.equal(t.durationInFrames, 32);
});

test("a null length counts as missing, as in the Python model", () => {
  const t = planTiming({
    format: { aspect: "9:16" },
    music: { bpm: 120 },
    shots: [shot("a", { durSec: null, durBeats: 4 })],
  });
  assert.equal(t.durationInFrames, 60);
  assert.throws(
    () =>
      planTiming({
        format: { aspect: "9:16" },
        shots: [shot("b", { durSec: null, durBeats: null })],
      }),
    /shot b: needs durSec or durBeats/,
  );
});

test("an empty plan still has one frame", () => {
  assert.equal(
    planTiming({ format: { aspect: "1:1" }, shots: [] }).durationInFrames,
    1,
  );
});

test("durBeats without music.bpm is an error that names the shot", () => {
  assert.throws(
    () =>
      planTiming({
        format: { aspect: "9:16" },
        shots: [shot("drop", { durBeats: 4 })],
      }),
    /shot drop.*bpm/,
  );
});

test("canvas size per aspect", () => {
  assert.deepEqual(canvasFor("9:16"), { width: 1080, height: 1920 });
  assert.deepEqual(canvasFor("16:9"), { width: 1920, height: 1080 });
  assert.deepEqual(canvasFor("1:1"), { width: 1080, height: 1080 });
  assert.deepEqual(canvasFor("4:5"), { width: 1080, height: 1350 });
});

test("every catalog scene is a legacy block; lookup ignores inherited keys", () => {
  const catalog = JSON.parse(
    readFileSync("scripts/studio/scene-catalog.json", "utf8"),
  );
  const ids = legacyBlockIds(catalog);
  assert.equal(ids.length, catalog.scenes.length);
  assert.ok(ids.includes("legacy.end-card"));
  const registry = Object.fromEntries(ids.map((id) => [id, id]));
  assert.equal(lookupBlock(registry, "legacy.end-card"), "legacy.end-card");
  assert.equal(lookupBlock(registry, "legacy.new"), null); // a scene still to be built
  assert.equal(lookupBlock(registry, "constructor"), null);
  assert.equal(lookupBlock(registry, "toString"), null);
});

test("voice cues: each shot's own audio starts with the shot; silent shots and URLs get none", () => {
  const plan = {
    format: { aspect: "9:16", fps: 30 },
    shots: [
      { ...shot("a", { durSec: 1 }), audio: "build/plan-voice/t/line-00.wav" },
      shot("b", { durSec: 2 }),
      { ...shot("c", { durSec: 1 }), audio: "build/plan-voice/t/line-02.wav" },
    ],
  };
  assert.deepEqual(voiceCues(plan), [
    {
      id: "a",
      from: 0,
      durationInFrames: 30,
      src: "build/plan-voice/t/line-00.wav",
    },
    {
      id: "c",
      from: 90,
      durationInFrames: 30,
      src: "build/plan-voice/t/line-02.wav",
    },
  ]);
  assert.throws(
    () =>
      voiceCues({
        ...plan,
        shots: [{ ...shot("x", { durSec: 1 }), audio: "https://e.x/a.wav" }],
      }),
    /public\//,
  );
});

test("the new blocks: one shared list, unique, none legacy; drift throws", () => {
  const { blocks } = JSON.parse(readFileSync("src/plan/blocks.json", "utf8"));
  const ids = blocks.map((b) => b.id);
  assert.deepEqual([...ids].sort(), [
    "bg.gradient",
    "bg.paper",
    "bg.sky",
    "bg.solid",
    "caption.karaoke",
    "char.crowd",
    "char.doodle",
    "char.silhouette",
    "char.stickman",
    "diagram.callout",
    "diagram.chart",
    "diagram.compare",
    "diagram.flow",
    "diagram.gauge",
    "diagram.process",
    "fx.bubble",
    "fx.doodle",
    "fx.sound",
    "media.image",
    "prop.icon",
    "type.kinetic",
    "type.quote",
    "world.cutaway",
  ]);
  assert.ok(ids.every((id) => !id.startsWith("legacy.")));
  assert.doesNotThrow(() => sameIds(ids, [...ids].reverse()));
  assert.throws(() => sameIds(ids, ids.slice(1)), /bg\.solid/);
  assert.throws(() => sameIds(ids, [...ids, "fx.extra"]), /fx\.extra/);
});

test("params: a value of the wrong type falls back to the block's default", () => {
  const defaults = { text: "", push: 0.08, shadow: false };
  assert.deepEqual(
    withDefaults(defaults, { text: 5, push: "0.1", shadow: true, extra: 1 }),
    { text: "", push: 0.08, shadow: true },
  );
  assert.deepEqual(withDefaults(defaults, { text: "Hi", push: null }), {
    text: "Hi",
    push: 0.08,
    shadow: false,
  });
});

test("music track: a path under public/, none when unset, URLs refused", () => {
  const base = { format: { aspect: "9:16" }, shots: [] };
  assert.equal(musicTrack(base), null);
  assert.equal(musicTrack({ ...base, music: { track: "" } }), null);
  assert.equal(
    musicTrack({
      ...base,
      music: { track: "library/music/launch-120bpm.wav" },
    }),
    "library/music/launch-120bpm.wav",
  );
  assert.throws(
    () => musicTrack({ ...base, music: { track: "C:/m.wav" } }),
    /public\//,
  );
});
