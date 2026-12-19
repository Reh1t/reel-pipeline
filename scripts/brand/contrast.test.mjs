// Text on an accent fill picks its colour by WCAG contrast (src/theme.ts). Node strips the TS types itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { contrastRatio, needsDarkText } from "../../src/theme.ts";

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
