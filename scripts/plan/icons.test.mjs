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
    ["right arrow", "ArrowRight"], // all the words, any order
    ["up arrow", "ArrowUp"], // short words count when every word must match
    ["up right arrow", "ArrowUpRight"],
    ["up down arrow", "ArrowDownUp"], // Lucide's name for it
    ["Wi-Fi", "Wifi"], // the name with its separators removed
    ["clock 3", "Clock3"],
  ])
    assert.equal(resolveIcon(name).lucide, lucide, name);
  assert.deepEqual(resolveIcon("mountain house"), { own: "house" }); // our drawn icon before a Lucide one
  // a Lucide alias of an icon we draw ("home" is Lucide's House) uses ours: one house style per film
  assert.deepEqual(resolveIcon("home"), { own: "house" });
  for (const n of ["SolarPanel", "solarPanel"])
    assert.equal(resolveIcon(n).lucide, "SolarPanel", n);
  // nothing fits: the lightbulb, never a guess from one shared word
  // a multi-word name never guesses from one word alone ("hot dog" is not Dog)
  for (const n of [
    "2",
    "a",
    "to",
    "magnifying glass zz",
    "water pump",
    "hot dog",
    "power plant",
    "rocket ship",
  ])
    assert.deepEqual(resolveIcon(n), { own: "lightbulb" }, n);
});

test("a plural finds our own icon by its singular", () => {
  for (const [n, own] of [
    ["books", "book"],
    ["hearts", "heart"],
    ["houses", "house"],
    ["old books", "book"],
  ])
    assert.deepEqual(resolveIcon(n), { own }, n);
});

test("solid never fills a Lucide icon (its inner marks would vanish)", () => {
  const scene2 = scene.slice(scene.indexOf("if (choice.lucide)"));
  assert.match(scene2.slice(0, scene2.indexOf("/>")), /fill="none"/);
});

test("a name nothing matches falls back to the lightbulb, never a crash", () => {
  for (const bad of ["zzqx-nothing", "", null, 7, { a: 1 }])
    assert.deepEqual(resolveIcon(bad), { own: "lightbulb" });
});

test("every icon a chain shot card may pick is drawn (studio_api/chain_cards.py)", () => {
  const py = readFileSync(
    new URL("../../studio_api/chain_cards.py", import.meta.url),
    "utf8",
  );
  const block = py.slice(py.indexOf("_NAMES = ("), py.indexOf("ICONS ="));
  const names = [...block.matchAll(/"([^"]*)"/g)]
    .flatMap((m) => m[1].split(" "))
    .filter(Boolean);
  assert.ok(names.length > 50, names.join());
  const blank = names.filter(
    (n) => n !== "lightbulb" && resolveIcon(n).own === "lightbulb",
  );
  assert.deepEqual(blank, []);
});
