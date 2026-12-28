// prop.icon names: our own drawn icons first, then the open Lucide set (ISC), looked up loosely.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveIcon as resolve } from "../../src/plan/char2d/icons.ts";

// our drawn icons, read from ICONS in scene.tsx (a .tsx file node can't import)
const scene = readFileSync(
  new URL("../../src/plan/char2d/scene.tsx", import.meta.url),
  "utf8",
);
const block = scene.slice(
  scene.indexOf("export const ICONS"),
  scene.indexOf("};", scene.indexOf("export const ICONS")),
);
const OWN = [...block.matchAll(/^ {2}([a-z]+):/gm)].map((m) => m[1]);
const resolveIcon = (name) => resolve(name, OWN);

test("the drawn icon names are read from scene.tsx", () => {
  assert.ok(
    OWN.includes("lightbulb") && OWN.includes("mosque") && OWN.length >= 10,
    OWN.join(),
  );
});

test("our own icons win; any Lucide icon resolves by a loose name", () => {
  assert.deepEqual(resolveIcon("lightbulb"), { own: "lightbulb" });
  assert.deepEqual(resolveIcon("House"), { own: "house" }); // ours, though Lucide has one too
  for (const [name, lucide] of [
    ["solar-panel", "SolarPanel"],
    ["solar panel", "SolarPanel"],
    ["Solar_Panel", "SolarPanel"],
    ["droplet", "Droplet"],
    ["battery", "Battery"],
    ["mountain house", "House"], // ours is "house", but a two-word name looks up Lucide by its words, last first
  ])
    assert.equal(
      resolveIcon(name).lucide ?? resolveIcon(name).own,
      lucide === "House" ? "house" : lucide,
      name,
    );
  // no "pump" icon: the shortest icon with "water" as a whole word beats the lightbulb
  assert.match(resolveIcon("water pump").lucide ?? "", /Water/);
  // aliases count ("home" is Lucide's alias of House; ours is "house") ...
  assert.equal(resolveIcon("home").lucide, "Home");
  // ... and a word only matches whole words: "gear" never finds PackageArrowBendUpLeft, "bank" never Banknote
  for (const w of ["gear", "bank"])
    assert.doesNotMatch(resolveIcon(w).lucide ?? "", /Package|Banknote/, w);
});

test("a name nothing matches falls back to the lightbulb, never a crash", () => {
  for (const bad of ["zzqx-nothing", "", null, 7, { a: 1 }])
    assert.deepEqual(resolveIcon(bad), { own: "lightbulb" });
});
