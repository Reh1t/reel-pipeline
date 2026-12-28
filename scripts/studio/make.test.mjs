import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  make,
  makeSlug,
  makeStyle,
  planSummary,
  waitForDecision,
} from "./make.mjs";
import { pageFor } from "./review.mjs";

const NOW = new Date(2026, 11, 28, 15, 30); // local time, as the slug uses

test("makeSlug: a short slug from the prompt with a time suffix, never an existing project", () => {
  const prompt =
    "How a mountain house uses solar power to pump water. Doodle style.";
  assert.equal(
    makeSlug(prompt, { now: NOW, exists: () => false }),
    "how-a-mountain-house-uses-solar-20261228-1530",
  );
  const taken = new Set(["why-we-yawn-20261228-1530"]);
  assert.equal(
    makeSlug("Why we yawn", { now: NOW, exists: (s) => taken.has(s) }),
    "why-we-yawn-20261228-1530-2",
  );
  assert.equal(
    makeSlug("How CI/CD works in Node.js", { now: NOW, exists: () => false }),
    "how-ci-cd-works-in-node-20261228-1530",
  );
  assert.equal(
    makeSlug("ہم جمائی کیوں لیتے ہیں", { now: NOW, exists: () => false }),
    "video-20261228-1530",
  );
});

test("planSummary: each shot's spoken line, what is on screen, and the length", () => {
  const plan = {
    music: { bpm: 120 },
    story: { targetSec: 25 },
    shots: [
      {
        id: "1",
        durBeats: 4,
        say: "Water runs uphill.",
        layers: [
          { block: "bg.paper", params: {} },
          {
            block: "char.doodle",
            params: { pose: "shrug", facing: "right", x: 0.5 },
          },
          {
            block: "type.kinetic",
            params: { text: "Uphill?", color: "#111", size: "display" },
          },
          { block: "caption.karaoke", params: { position: "bottom" } },
        ],
      },
      { id: "2", durSec: 3, say: "", layers: [{ block: "prop.icon" }] },
      {
        id: "3",
        durSec: 1,
        say: "Then up.",
        layers: [
          { block: "diagram.process", params: { steps: ["Sun", "Pump"] } },
        ],
      },
    ],
  };
  const text = planSummary(plan);
  assert.match(text, /3 shots, about 6 s \(target 25 s\)/);
  assert.match(text, /1\. "Water runs uphill\." \(2\.0 s\)/);
  assert.match(
    text,
    /on screen: char\.doodle \(shrug\) · type\.kinetic \(Uphill\?\)/,
  );
  assert.doesNotMatch(text, /bg\.paper|caption\.karaoke|#111|right|display/); // backdrop, captions, colours, layout
  assert.match(text, /on screen: diagram\.process \(Sun, Pump\)/);
  assert.match(text, /2\. \(no voice\) \(3\.0 s\)\n {5}on screen: prop\.icon/);
});

test("waitForDecision polls until the person approves or asks for changes", async () => {
  const states = ["in_review", "in_review", "approved"];
  let sleeps = 0;
  const sleep = async () => sleeps++;
  assert.equal(
    await waitForDecision(async () => states.shift(), { sleep }),
    "approved",
  );
  assert.equal(sleeps, 2);
  assert.equal(
    await waitForDecision(async () => "drafting", { sleep }),
    "changes",
  );
  // approved and built in another tab: no endless wait, the build re-checks the approval
  assert.equal(
    await waitForDecision(async () => "built", { sleep }),
    "approved",
  );
  await assert.rejects(
    waitForDecision(async () => "failed", { sleep }),
    /project is failed/,
  );
});

const fakeSteps = (decision, calls) => ({
  write: async (slug, opts) => {
    calls.push(["write", slug, opts.brief, opts.think]);
    return { done: true, plan: "plan.json", problems: [] };
  },
  readPlan: () => ({ shots: [{ id: "1", durSec: 2, say: "Hi.", layers: [] }] }),
  approval: async (slug) => {
    calls.push(["approval", slug]);
    return decision;
  },
  build: async (slug) => calls.push(["build", slug]),
});

test("make writes, asks for approval, then builds; no build when changes are requested", async () => {
  for (const [decision, built] of [
    ["approved", true],
    ["changes", false],
  ]) {
    const calls = [];
    const steps = [];
    const r = await make("Solar pump", {
      slug: "solar",
      writeOpts: { think: false },
      log: () => {},
      at: (name, resume) => steps.push([name, resume]),
      steps: fakeSteps(decision, calls),
    });
    assert.deepEqual(calls.slice(0, 2), [
      ["write", "solar", "Solar pump", false],
      ["approval", "solar"],
    ]);
    assert.equal(
      calls.some((c) => c[0] === "build"),
      built,
    );
    assert.equal(r.built, built);
    assert.deepEqual(
      steps.map((s) => s[0]),
      built ? ["write", "approval", "build"] : ["write", "approval"],
    );
    // each step names the command that resumes it
    assert.match(steps[0][1], /studio\.mjs write solar --no-think/);
    assert.match(steps[1][1], /studio\.mjs review solar/);
  }
});

test("review opens the approve page for a plan project, the review page for a storyboard", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "page-"));
  fs.writeFileSync(path.join(dir, "plan.json"), "{}");
  assert.match(pageFor("p", dir), /\/approve\/p$/);
  fs.writeFileSync(path.join(dir, "storyboard.json"), "{}");
  assert.match(pageFor("p", dir), /\/review\/p\/$/);
});

test("makeStyle: only the styles sequences/ draws; flat has none, so it is refused", () => {
  assert.equal(makeStyle(undefined), "doodle");
  assert.equal(makeStyle("Stickman"), "stickman");
  assert.throws(() => makeStyle("flat"), /doodle, silhouette, stickman/);
});
