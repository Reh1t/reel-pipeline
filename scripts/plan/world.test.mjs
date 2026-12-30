// world.cutaway's ledger and camera (src/plan/world/world.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cameraAt,
  DEFAULT_CAMERA,
  movesOf,
  resolveWorlds,
  tweened,
} from "../../src/plan/world/world.ts";

const shot = (id, params, block = "world.cutaway") => ({
  id,
  layers: [{ block, params }],
});
const worldOf = (plan, i) => plan.shots[i].layers[0].params;

test("each shot states only its changes; the world carries them forward", () => {
  const { plan, problems } = resolveWorlds({
    shots: [
      shot("1", {
        soil: "#7A4E2D",
        add: [{ id: "hole", kind: "hole", x: 0, depth: 100 }],
      }),
      shot("2", {
        add: [{ id: "man", kind: "person", x: 10 }],
        change: { hole: { depth: 300, at: 0.5 } },
      }),
      shot("3", { remove: ["man"] }),
    ],
  });
  assert.deepEqual(problems, []);
  assert.deepEqual(
    worldOf(plan, 0).pieces.map((p) => [p.id, p._new]),
    [["hole", true]],
  );
  const two = worldOf(plan, 1);
  assert.equal(two.soil, "#7A4E2D", "settings carry over");
  const hole = two.pieces.find((p) => p.id === "hole");
  assert.equal(hole.depth, 300);
  assert.deepEqual(hole._from, { depth: 100 });
  assert.equal(hole._at, 0.5);
  assert.equal(hole._new, undefined, "only new this shot is new");
  assert.deepEqual(
    worldOf(plan, 2).pieces.map((p) => p.id),
    ["hole"],
  );
  assert.equal(worldOf(plan, 2).pieces[0]._from, undefined);
  assert.equal(worldOf(plan, 2).add, undefined, "ledger keys are consumed");
});

test("a piece added and changed in one shot moves within it", () => {
  const { plan } = resolveWorlds({
    shots: [
      shot("1", {
        add: [{ id: "hole", kind: "hole", depth: 0 }],
        change: { hole: { depth: 250, at: 1 } },
      }),
    ],
  });
  const hole = worldOf(plan, 0).pieces[0];
  assert.equal(hole._new, true);
  assert.deepEqual([hole.depth, hole._from, hole._at], [250, { depth: 0 }, 1]);
});

test("other blocks pass through and a list of pieces starts afresh", () => {
  const { plan } = resolveWorlds({
    shots: [
      shot("1", { add: [{ id: "a", kind: "hole" }] }),
      shot("2", { text: "hi" }, "type.kinetic"),
      shot("3", { pieces: [{ id: "b", kind: "slab" }] }),
    ],
  });
  assert.deepEqual(plan.shots[1].layers[0].params, { text: "hi" });
  assert.deepEqual(
    worldOf(plan, 2).pieces.map((p) => p.id),
    ["b"],
  );
});

test("bad ledger entries are named, never thrown", () => {
  const { plan, problems } = resolveWorlds({
    shots: [
      shot("1", {
        add: [{ id: "", kind: "x" }, "nope"],
        change: { ghost: { x: 1 } },
        remove: ["gone"],
      }),
    ],
  });
  assert.equal(problems.length, 4);
  assert.match(problems.join("\n"), /no piece "ghost"/);
  assert.deepEqual(worldOf(plan, 0).pieces, []);
});

test("the camera starts where the last world shot ended", () => {
  const a = { x: 0, y: 0, w: 1000 };
  const b = { x: 100, y: 200, w: 500 };
  const c = { x: -50, y: 300, w: 400 };
  const { plan } = resolveWorlds({
    shots: [
      shot("1", {
        camera: a,
        moves: [
          { at: 1, ...b },
          { at: -1, ...a },
        ],
      }),
      shot("2", {}),
      shot("3", { camera: c }),
    ],
  });
  assert.equal(worldOf(plan, 0).cameraFrom, undefined);
  assert.deepEqual(worldOf(plan, 0).moves, [{ at: 1, ...b }]);
  assert.deepEqual(worldOf(plan, 1).cameraFrom, b);
  assert.deepEqual(
    worldOf(plan, 1).camera,
    a,
    "a shot without a camera keeps the last one set",
  );
  assert.deepEqual(worldOf(plan, 2).cameraFrom, a);
  assert.deepEqual(
    resolveWorlds({ shots: [shot("1", {})] }).plan.shots[0].layers[0].params
      .camera,
    DEFAULT_CAMERA,
  );
});

test("cameraAt eases between framings and drifts in", () => {
  const from = { x: 0, y: 0, w: 1000 };
  const start = { x: 100, y: 0, w: 500 };
  const moves = movesOf([{ at: 2, x: 200, y: 100, w: 400 }]);
  assert.deepEqual(cameraAt(from, start, moves, 0, 4, 0.5, 0), from);
  assert.deepEqual(cameraAt(from, start, moves, 0.5, 4, 0.5, 0), start);
  assert.deepEqual(cameraAt(null, start, moves, 0, 4, 0.5, 0), start);
  const mid = cameraAt(from, start, moves, 2.25, 4, 0.5, 0);
  assert.equal(mid.x, 150);
  assert.deepEqual(cameraAt(from, start, moves, 3, 4, 0.5, 0), {
    x: 200,
    y: 100,
    w: 400,
  });
  // drift: the width shrinks over each framing's span
  assert.ok(cameraAt(from, start, moves, 1.9, 4, 0.5, 0.1).w < 500);
});

test("tweened moves a changed number from its old value after _at", () => {
  const p = {
    id: "h",
    kind: "hole",
    depth: 300,
    _from: { depth: 100 },
    _at: 1,
  };
  assert.equal(tweened(p, 0.5, 1).depth, 100);
  assert.equal(tweened(p, 1.5, 1).depth, 200);
  assert.equal(tweened(p, 3, 1).depth, 300);
});
