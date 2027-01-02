// world.cutaway's ledger and camera (src/plan/world/world.ts).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cameraAt,
  backdropRect,
  DEFAULT_CAMERA,
  imageRect,
  keepInside,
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

test("timed keys belong to the shot that wrote them", () => {
  const { plan } = resolveWorlds({
    shots: [
      shot("1", {
        add: [{ id: "bob", kind: "person", poses: [{ at: 1, pose: "stand" }] }],
      }),
      shot("2", { change: { bob: { pose: "sit" } } }),
    ],
  });
  assert.equal(worldOf(plan, 0).pieces[0].poses.length, 1);
  assert.equal(worldOf(plan, 1).pieces[0].poses, undefined);
  assert.equal(worldOf(plan, 1).pieces[0].pose, "sit");
  const given = resolveWorlds({
    shots: [
      shot("1", {
        pieces: [
          { id: "bob", kind: "person", poses: [{ at: 1, pose: "sit" }] },
        ],
      }),
    ],
  });
  assert.equal(
    worldOf(given.plan, 0).pieces[0].poses.length,
    1,
    "a list given this shot keeps its poses",
  );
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

test("the camera starts where the last world shot ended, drift and all", () => {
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
      { ...shot("3", { camera: c, drift: 0.1 }), durSec: 2 },
      shot("4", {}),
    ],
  });
  assert.equal(worldOf(plan, 0).cameraFrom, undefined);
  assert.deepEqual(worldOf(plan, 0).moves, [{ at: 1, ...b }]);
  const end1 = { ...b, w: 500 * 0.96 }; // no durSec: the last move, drifted
  assert.deepEqual(worldOf(plan, 1).cameraFrom, end1);
  assert.deepEqual(
    worldOf(plan, 1).camera,
    end1,
    "no camera: hold the framing",
  );
  assert.deepEqual(worldOf(plan, 2).camera, c);
  // with durSec, the next shot starts exactly where this one's camera is at its last frame
  const last = cameraAt(worldOf(plan, 2).cameraFrom, c, [], 2, 2, 0.6, 0.1);
  assert.deepEqual(worldOf(plan, 3).cameraFrom, last);
  assert.ok(Math.abs(last.w - 360) < 1e-9);
  assert.deepEqual(
    resolveWorlds({ shots: [shot("1", {})] }).plan.shots[0].layers[0].params
      .camera,
    DEFAULT_CAMERA,
  );
});

test("cameraAt eases between framings and never jumps", () => {
  const from = { x: 0, y: 0, w: 1000 };
  const start = { x: 100, y: 0, w: 500 };
  const moves = movesOf([{ at: 2, x: 200, y: 100, w: 400 }]);
  assert.deepEqual(cameraAt(from, start, moves, 0, 4, 0.5, 0), from);
  assert.deepEqual(cameraAt(from, start, moves, 0.5, 4, 0.5, 0), start);
  assert.deepEqual(cameraAt(null, start, moves, 0, 4, 0.5, 0), start);
  assert.equal(cameraAt(from, start, moves, 2.25, 4, 0.5, 0).x, 150);
  assert.deepEqual(cameraAt(from, start, moves, 3, 4, 0.5, 0), {
    x: 200,
    y: 100,
    w: 400,
  });
  // with drift, the width is continuous across the move
  const before = cameraAt(from, start, moves, 2 - 1e-6, 4, 0.5, 0.1).w;
  const after = cameraAt(from, start, moves, 2, 4, 0.5, 0.1).w;
  assert.ok(Math.abs(before - after) < 1e-3);
  assert.ok(after < 500);
  // a move that starts before the last one ends starts from where the camera got
  const quick = movesOf([{ at: 0.25, x: 100, y: 0, w: 500 }]);
  const atMove = cameraAt(
    from,
    { x: 0, y: 0, w: 0.001 },
    quick,
    0.25,
    4,
    0.5,
    0,
  );
  assert.ok(atMove.w < 1000 && atMove.w > 1);
});

test("bad ledger entries are named, never thrown", () => {
  const { plan, problems } = resolveWorlds({
    shots: [
      shot("1", {
        add: [{ id: "", kind: "x" }, "nope", { id: " hole", kind: "hole" }],
        change: { ghost: { x: 1 } },
        remove: ["gone"],
      }),
    ],
  });
  assert.equal(problems.length, 5);
  assert.match(problems.join("\n"), /no piece "ghost"/);
  assert.deepEqual(worldOf(plan, 0).pieces, []);
  const more = resolveWorlds({
    shots: [
      shot("1", {
        add: { id: "a", kind: "hole" },
        remove: "man",
        change: [],
        pieces: "x",
        camera: { x: 0, y: 0 },
        moves: [{ at: 1, x: 5, y: 0 }],
        drift: 1.5,
      }),
    ],
  });
  assert.equal(more.problems.length, 7);
  assert.equal(
    more.plan.shots[0].layers[0].params.drift,
    0.04,
    "a bad drift falls back to the default",
  );
});

test("a shot timed in beats hands over its real last camera", () => {
  const { plan } = resolveWorlds({
    music: { bpm: 120 },
    shots: [
      {
        ...shot("1", {
          camera: { x: 0, y: 0, w: 1000 },
          moves: [{ at: 1.8, x: 500, y: 0, w: 500 }],
        }),
        durBeats: 4,
      },
      shot("2", {}),
    ],
  });
  const end = cameraAt(
    null,
    { x: 0, y: 0, w: 1000 },
    movesOf([{ at: 1.8, x: 500, y: 0, w: 500 }]),
    2,
    2,
    0.6,
    0.04,
  );
  assert.deepEqual(worldOf(plan, 1).cameraFrom, end);
  assert.ok(end.x < 200);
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

test("a backdrop image covers the set with its ground line on world y = 0", () => {
  const r = backdropRect({ backdropW: 1400, backdropAr: 0.5, groundAt: 0.4 });
  assert.deepEqual(r, { x: -700, y: -1120, w: 1400, h: 2800 });
  assert.equal(backdropRect({}).w, 1400); // defaults: a 9:16-ish image, ground at 45%
  assert.equal(imageRect({ x: 10, y: 0, h: 100, ar: 2 }).w, 200);
  assert.equal(backdropRect({ backdropAr: 0 }).h, 1400 / (768 / 1344)); // a size of 0 or less: the default
  assert.equal(imageRect({ h: -5, ar: 0 }).w, 100);
  assert.deepEqual(imageRect({ x: 10, y: 0, h: 100, ar: 2 }), {
    x: -90,
    y: -100,
    w: 200,
    h: 100,
  });
});

test("with a backdrop the camera stays inside the picture", () => {
  const r = backdropRect({ backdropW: 1400, backdropAr: 0.5, groundAt: 0.4 }); // 1400 x 2800, top at -1120
  const wide = keepInside({ x: 500, y: 0, w: 1400 }, r, 9 / 16);
  assert.deepEqual([wide.x, wide.w], [0, 1400]); // centred: the view is as wide as the picture
  assert.ok(Math.abs(wide.y - (-1120 + (1400 * 16) / 9 / 2)) < 1e-9); // moved down: its top was above it
  const c = keepInside({ x: 900, y: -1500, w: 600 }, r, 9 / 16);
  assert.deepEqual([c.x, c.w], [400, 600]);
  assert.ok(Math.abs(c.y - (-1120 + (600 * 16) / 9 / 2)) < 1e-9); // its top edge on the picture's top
  assert.equal(keepInside({ x: 0, y: 0, w: 3000 }, r, 9 / 16).w, 1400); // never wider than the picture
});

test("a new backdrop remembers the one before, so it can grow in over it", () => {
  const { plan } = resolveWorlds({
    shots: [
      shot("1", { backdrop: "a.png" }),
      shot("2", {}),
      shot("3", { backdrop: "b.png" }),
    ],
  });
  assert.equal(worldOf(plan, 0).backdropFrom, undefined); // the first picture has nothing before it
  assert.equal(worldOf(plan, 1).backdropFrom, undefined); // the same picture: nothing grows
  assert.equal(worldOf(plan, 2).backdropFrom, "a.png");
  assert.equal(worldOf(plan, 2).backdrop, "b.png");
});
