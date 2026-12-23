// The Blender shot runner (scripts/motion/blender.mjs) and the frame picker of <Shot3D>. No Blender needed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { blenderArgs, findBlender, parseShot, verdict } from "./blender.mjs";
import { shotFrame } from "../../src/kit/motion/overlayMath.ts";

test("parseShot reads the frame range and settings", () => {
  const s = parseShot(["a.py", "out/x", "--frames", "10-43", "--alpha"]);
  assert.deepEqual([s.first, s.last, s.alpha, s.samples], [10, 43, true, 96]);
  assert.equal(s.size, "1920x1080");
  assert.deepEqual(parseShot(["a.py", "o", "--frames", "7"]).last, 7);
});

test("parseShot refuses bad input instead of guessing", () => {
  for (const bad of [
    [],
    ["a.py"],
    ["a.py", "o", "--frames", "9-3"],
    ["a.py", "o", "--frames", "x"],
    ["a.py", "o", "--samples", "0"],
    ["a.py", "o", "--size", "big"],
    ["a.py", "o", "--sampels", "9"],
    ["a.py", "o", "--props"],
  ])
    assert.throws(() => parseShot(bad), /./, bad.join(" "));
});

test("findBlender: BLENDER_PATH wins, a wrong one is not hidden, newest install next", () => {
  const files = [
    "C:\\Program Files\\Blender Foundation\\Blender 4.5\\blender.exe",
    "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe",
  ];
  const at = (env) =>
    findBlender({ env, installed: files, exists: (p) => files.includes(p) });
  assert.equal(at({ BLENDER_PATH: files[0] }), files[0]);
  assert.equal(at({ BLENDER_PATH: "D:\\nope.exe" }), "");
  assert.equal(at({}), files[1]);
  assert.equal(
    findBlender({ env: {}, installed: [], exists: () => false }),
    "",
  );
});

test("blenderArgs: script errors fail the run and settings follow --", () => {
  const a = blenderArgs(parseShot(["a.py", "o", "--frames", "0-3"]));
  assert.ok(a.indexOf("--python-exit-code") < a.indexOf("--python"));
  assert.ok(a.includes("--factory-startup"));
  const shot = JSON.parse(a[a.indexOf("--") + 1]);
  assert.deepEqual([shot.first, shot.last], [0, 3]);
});

test("verdict tells heat, mixed versions and real errors apart", () => {
  assert.match(verdict(99), /too hot/i);
  assert.match(verdict(98), /new folder/i);
  assert.match(verdict(1), /failed/i);
  assert.equal(verdict(0), "");
});

test("shotFrame follows time, starts at `first` and holds the last frame", () => {
  const at = (frame, fps = 30) =>
    shotFrame({ frame, fps, first: 57, last: 60, shotFps: 30 });
  assert.deepEqual(
    [-5, 0, 2, 3, 99].map((f) => at(f)),
    [57, 57, 59, 60, 60],
  );
  assert.equal(at(4, 60), 59); // a 60 fps film shows each 30 fps frame twice
});
