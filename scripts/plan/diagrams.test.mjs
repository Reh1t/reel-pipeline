// The diagram blocks' pure parts (src/plan/diagramMath.ts) and their defaults in src/plan/blocks.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  boxGap,
  calloutLabel,
  clampTo,
  diagramArea,
  fitSize,
  chartRows,
  decimalsOf,
  staggerStarts,
  strings,
} from "../../src/plan/diagramMath.ts";
import { withDefaults } from "../../src/plan/registry.ts";

const { blocks } = JSON.parse(readFileSync("src/plan/blocks.json", "utf8"));
const diagrams = blocks.filter((b) => b.id.startsWith("diagram."));

test("list params: wrong shapes fall back, long lists are cut", () => {
  assert.deepEqual(strings(["a", "b", "c"], ["x"], 2), ["a", "b"]);
  assert.deepEqual(strings("a", ["x"], 5), ["x"]);
  assert.deepEqual(strings([], ["x"], 5), ["x"]);
  assert.deepEqual(strings(["a", 2, " "], ["x"], 5), ["a"]); // keeps the good ones
  assert.equal(clampTo(140, 0, 100), 100);
  assert.equal(clampTo(-3, 0, 100), 0);
  assert.equal(clampTo(NaN, 0, 100), 0);
});

test("the drawing area stays in the safe zone, above the caption, text at least 4% of frame height", () => {
  const a = diagramArea(1080, 1920);
  assert.equal(a.portrait, true);
  assert.ok(a.top >= 240 && a.bottom <= 1920 * 0.62, "clear of the caption");
  assert.ok(a.left >= 80 && a.right <= 1000);
  assert.ok(a.label >= 1920 * 0.04);
  assert.equal(diagramArea(1920, 1080).portrait, false);
  for (const [w, h] of [
    [1920, 1080],
    [1080, 1080],
    [1080, 1350],
  ])
    assert.ok(
      diagramArea(w, h).bottom <= h * 0.62,
      `${w}x${h} clear of the caption`,
    );
});

test("one-line labels shrink to fit down to 75%; box gaps shrink for many steps", () => {
  assert.equal(fitSize(400, 500, 80), 80);
  assert.equal(fitSize(1000, 900, 80), 72);
  assert.equal(fitSize(3000, 900, 80), 60); // then CSS ellipsizes
  const L = diagramArea(1080, 1920).label;
  const span = 1920 * 0.45;
  const g5 = boxGap(span, 5, L * 1.4, L * 0.5, L * 1.6);
  assert.ok(g5 < L * 1.6 && g5 >= L * 0.5);
  assert.ok((span - 4 * g5) / 5 >= L * 1.4, "five one-line boxes fit in 9:16");
  const wide = diagramArea(1920, 1080); // 16:9 past 3 steps goes down the frame too
  const g = boxGap(
    wide.bottom - wide.top,
    5,
    wide.label * 1.4,
    wide.label * 0.5,
    wide.label * 1.6,
  );
  assert.ok((wide.bottom - wide.top - 4 * g) / 5 >= wide.label * 1.35);
  assert.equal(boxGap(span, 2, L * 1.4, L * 0.5, L * 1.6), L * 1.6);
});

test("parts appear in order over the first 60% of the shot, at most 0.7 s apart", () => {
  const s = staggerStarts(3, 90, 30);
  assert.deepEqual(s, [6, 22, 38]); // (54 - 6) / 3 = 16 frames apart
  assert.deepEqual(staggerStarts(2, 300, 30), [6, 27]); // capped at 21 frames
  assert.ok(staggerStarts(5, 10, 30).every((f) => f === 6)); // a very short shot: all at once
});

test("chart rows: a bad value drops its own row only, labels stay on their bars, numbers keep their decimals", () => {
  const rows = chartRows(
    [10, "20", 30, null, 0.25, "lots", " "],
    ["a", "b", 2024, "d"],
    6,
  );
  assert.deepEqual(rows, [
    { value: 10, label: "a" },
    { value: 20, label: "b" }, // a number in quotes counts, as in the gauge
    { value: 30, label: "2024" },
    { value: 0.25, label: "" },
  ]);
  assert.deepEqual(chartRows("x", [], 6), []); // nothing made up
  assert.equal(chartRows([1, 2, 3, 4, 5, 6, 7], [], 6).length, 6);
  assert.deepEqual(
    [0.25, 4.6, 1200, 1 / 3, 0.001].map(decimalsOf),
    [2, 1, 0, 2, 3],
  );
});

test("the callout label sits on the roomier side, below the point when it is near the top", () => {
  const a = diagramArea(1080, 1920);
  const right = calloutLabel(0.2, 0.5, a, 1080, 1920, 1);
  assert.ok(right.x > 0.2 * 1080 && right.y < 0.5 * 1920);
  const left = calloutLabel(0.8, 0.5, a, 1080, 1920, 1);
  assert.ok(left.x < 0.8 * 1080);
  assert.ok(calloutLabel(0.5, 0.18, a, 1080, 1920, 1).y > 0.18 * 1920);
  for (const x of [0, 0.5, 1]) {
    const c = calloutLabel(x, 0.5, a, 1080, 1920, 1).x;
    assert.ok(
      c - 0.22 * 1080 >= a.left - 1e-9 && c + 0.22 * 1080 <= a.right + 1e-9,
      "label box in the safe area",
    );
  }
});

test("the callout's whole label stays in the drawing area and off its point, at any height and up to 3 lines", () => {
  for (const [w, h] of [
    [1080, 1920],
    [1920, 1080],
    [1080, 1080],
    [1080, 1350],
  ]) {
    const a = diagramArea(w, h);
    for (const lines of [1, 2, 3])
      for (let y = 0; y <= 1.001; y += 0.01) {
        const c = calloutLabel(0.5, y, a, w, h, lines);
        // As the callout draws it: 0.3 of a line past the end of the leader line, then lines 1.1 apart.
        const away = c.y < y * h ? -1 : 1;
        const near = c.y + away * a.label * 0.3;
        const far = near + away * a.label * 1.1 * lines;
        const at = `${w}x${h}, ${lines} lines, y ${y.toFixed(2)}`;
        assert.ok(Math.min(near, far) >= a.top - 1e-6, `${at}: too high`);
        assert.ok(Math.max(near, far) <= a.bottom + 1e-6, `${at}: too low`);
        assert.ok((near - y * h) * away > 0, `${at}: over its point`);
      }
  }
});

test("diagram defaults: brand greys only, and wrong types in a plan fall back to them", () => {
  assert.ok(diagrams.length >= 2);
  for (const b of diagrams) {
    assert.equal(b.params.ink, "#1C1C1E", b.id);
    assert.equal(b.params.accent, "#8E8E93", b.id);
    const p = withDefaults(b.params, { ink: 5, accent: null });
    assert.deepEqual(p, b.params, b.id);
  }
});

test("every diagram block lists the text it draws, so the plan's glyph check (studio_api/typefaces.py) reads it", () => {
  for (const { id, params, draws } of diagrams) {
    const texts = Object.keys(params).filter(
      (k) =>
        !["ink", "accent", "winner", "value", "values", "x", "y"].includes(k),
    );
    assert.deepEqual(Object.keys(draws).sort(), texts.sort(), id);
  }
});
