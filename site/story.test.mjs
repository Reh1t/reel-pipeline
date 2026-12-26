import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { DEMO, OBJECTS, problems, SKIES, toScript } from "./story.ts";

test("the demo product can be approved as it is", () => {
  assert.deepEqual(problems(DEMO), []);
});

test("a number that isn't in the facts blocks approval; adding the fact clears it", () => {
  const edited = { ...DEMO, line1: "Read in 7 seconds." };
  assert.deepEqual(problems(edited), ['"7" is not in your facts.']);
  assert.deepEqual(problems({ ...DEMO, line1: "Save ten hours." }), [
    '"ten" is not in your facts.',
  ]);
  const facts = `${DEMO.facts} It takes 7 seconds.`;
  assert.deepEqual(problems({ ...edited, facts }), []);
});

test("every on-screen line is checked for numbers", () => {
  for (const field of ["hook", "line1", "line2", "tagline", "cta"])
    assert.equal(problems({ ...DEMO, [field]: "Save 987" }).length, 1, field);
});

test("an empty field blocks approval", () => {
  assert.deepEqual(problems({ ...DEMO, hook: "  " }), ["Fill in the hook."]);
});

test("the form becomes four scenes, with the product name as the chip in the hook", () => {
  const { scenes, brand } = toScript({
    ...DEMO,
    name: "C++ Kit",
    hook: "What if C++ Kit did it?",
  });
  assert.deepEqual(
    scenes.map((s) => s.type),
    ["type-sky", "object-line", "object-line", "end-card"],
  );
  assert.equal(scenes[0].line, "What if {chip} did it?");
  assert.equal(scenes[0].chip, "C++ Kit");
  assert.equal(brand.name, "C++ Kit");
});

test("a name that touches punctuation stays plain text", () => {
  assert.equal(
    toScript({ ...DEMO, name: "Tally", hook: "Why Tally?" }).scenes[0].line,
    "Why Tally?",
  );
});

test("every object and sky on offer is in the library", () => {
  const files = [
    ...Object.keys(OBJECTS).map((id) => `objects/${id}.png`),
    ...Object.keys(SKIES).map((id) => `backgrounds/${id}.jpg`),
  ];
  for (const f of files) assert.ok(fs.existsSync(`public/library/${f}`), f);
});
