// Motion presets of the object-3d scene (src/kit/motion/presets3d.ts). Node strips the TS types itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { pivotShift, preset3d } from "../../src/kit/motion/presets3d.ts";

// Object3D turns a part by rx about its own origin, then adds the part's position offset.
const turn = ([x, y, z], rx, off) => {
  const t = (rx * Math.PI) / 180;
  return [
    x,
    y * Math.cos(t) - z * Math.sin(t) + off.y,
    y * Math.sin(t) + z * Math.cos(t) + off.z,
  ];
};

test("head-dip: the pivot (the neck) stays still at every tilt", () => {
  for (const pivot of [
    [0, 1, 0],
    [0, 0.8, -0.2],
  ])
    for (const rx of [-32, -10, 0, 7]) {
      const p = turn(pivot, rx, pivotShift(rx, pivot));
      p.forEach((v, i) => assert.ok(Math.abs(v - pivot[i]) < 1e-9, `${rx}`));
    }
});

test("head-dip moves only the named parts: up first, down to rest by the middle", () => {
  const p = preset3d("head-dip", 90, { pivot: [0, 1, 0], parts: ["head"] });
  assert.deepEqual(Object.keys(p.parts), ["head"]);
  const keys = p.parts.head;
  assert.equal(keys[0].rx, -32);
  assert.equal(keys.at(-1).rx, 0);
  assert.equal(keys.at(-1).frame, 90);
});

test("spin, rise and swing need no parts; an unknown motion spins", () => {
  for (const m of ["spin", "rise", "swing"]) {
    const p = preset3d(m, 60);
    assert.ok(p.keys.length > 0 && p.parts === undefined, m);
  }
  assert.deepEqual(preset3d("nope", 60), preset3d("spin", 60));
});
