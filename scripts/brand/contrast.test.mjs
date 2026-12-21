// Text on an accent fill picks its colour by WCAG contrast (src/theme.ts). Node strips the TS types itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  contrastRatio,
  needsDarkText,
  resolvePalette,
  SHADE_ALPHA,
} from "../../src/theme.ts";

test("contrast ratio follows WCAG relative luminance", () => {
  assert.equal(contrastRatio("#FFFFFF", "#000000").toFixed(1), "21.0");
  assert.ok(contrastRatio("#FFFFFF", "#C4F52D") < 1.5); // the unreadable built reel
});

test("a light accent gets dark text, a dark accent keeps white", () => {
  assert.equal(needsDarkText("#C4F52D"), true);
  assert.equal(needsDarkText("#38BDF8"), true);
  assert.equal(needsDarkText("#1B79B8"), false);
  assert.equal(needsDarkText("#2563EB"), false);
  assert.equal(needsDarkText("#0B0F17"), false);
});

test("an accent-surface scene uses the same rule for its text", () => {
  for (const accent of ["#38BDF8", "#22C55E", "#C4F52D", "#2563EB"]) {
    const p = resolvePalette({ accent, surface: "accent" });
    assert.ok(contrastRatio(p.textPrimary, p.background) >= 3, accent);
    assert.ok(contrastRatio(p.accent, p.onAccent) >= 3, accent);
  }
});

test("the shade under a footage headline keeps white text at 4.5:1 even over white footage", () => {
  const grey = Math.round(255 * (1 - SHADE_ALPHA))
    .toString(16)
    .padStart(2, "0");
  assert.ok(contrastRatio("#FFFFFF", `#${grey.repeat(3)}`) >= 4.5);
});
