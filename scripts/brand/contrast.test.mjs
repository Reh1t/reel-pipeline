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

test("a blank product name counts as no name, so it never draws an empty logo tile", async () => {
  // Node can't load JSX, so brand.tsx is bundled in memory first.
  const { build } = await import("esbuild");
  const out = await build({
    entryPoints: ["src/brand.tsx"],
    bundle: true,
    format: "esm",
    platform: "node",
    write: false,
    logLevel: "silent",
    define: { "process.env.NODE_ENV": '"production"' },
  });
  const code = Buffer.from(out.outputFiles[0].contents).toString("base64");
  const { strokeMarkOf, DEMO_STROKE_MARK } = await import(
    `data:text/javascript;base64,${code}`
  );
  for (const name of [undefined, "", "  "])
    assert.equal(strokeMarkOf({ name }), DEMO_STROKE_MARK);
  assert.equal(strokeMarkOf({ name: "Acme Notes" }), null);
});
