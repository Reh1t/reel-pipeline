// node --test scripts/studio/
import assert from "node:assert/strict";
import test from "node:test";
import { extractPage } from "../research/local-browser.mjs";
import { pickPages, slugify } from "./project.mjs";
import { CATALOG, checkStoryboard, skeleton, storyboardHash } from "./storyboard.mjs";
import { factProblems, renameAssets, sceneExamples, unbuildable } from "./videoscript.mjs";

const good = () => ({
  ...skeleton({ slug: "x" }),
  findings: {
    oneLiner: "A drive for agents",
    audience: "Teams running agents",
    problem: "Disks fill up",
    tone: "calm",
    features: [{ name: "Streams on demand", detail: "41.86 GB, zero bytes on disk", proofShot: "Get Info panel", sources: ["P1"] }],
    proofPoints: [{ claim: "9 builds in 10.9 minutes", sources: ["P1"] }],
  },
  story: { message: "m", hook: "h", arc: ["a"], cta: "c", format: "16:9", targetSec: 8, styleNotes: "" },
  scenes: [
    { id: 1, say: "Meet SpaceFS, the filesystem for agents.", shows: "title", proves: "name", scene: "sky-opener", fit: "template", newSceneNeed: "" },
    { id: 2, say: "Open a folder that takes zero bytes on disk.", shows: "Finder Get Info", proves: "streaming", scene: "new", fit: "new", newSceneNeed: "Finder + Get Info" },
  ],
});
const SRC = { P1: "Size: 41,862,519,304 bytes (41.86 GB) zero bytes on disk. Nine builds in 10.9 minutes, 9 builds." };

test("hash ignores key order and formatting, changes on any edit", () => {
  const a = good();
  const reorder = (v) =>
    Array.isArray(v) ? v.map(reorder)
      : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).reverse().map((k) => [k, reorder(v[k])]))
        : v;
  const b = reorder(a);
  assert.notEqual(JSON.stringify(a), JSON.stringify(b));
  assert.equal(storyboardHash(a), storyboardHash(b));
  const c = good();
  c.scenes[0].say += "!";
  assert.notEqual(storyboardHash(a), storyboardHash(c));
});

test("a sourced storyboard has no errors and lists the new scene as a gap", () => {
  const r = checkStoryboard(good(), SRC);
  assert.deepEqual(r.errors, []);
  assert.equal(r.gaps.length, 1);
  assert.equal(r.gaps[0].need, "Finder + Get Info");
});

test("numbers missing from the cited source are flagged", () => {
  const sb = good();
  sb.findings.proofPoints[0].claim = "99% faster than local disk";
  const r = checkStoryboard(sb, SRC);
  assert.ok(r.warnings.some((w) => w.includes('"99%"')), r.warnings.join("\n"));
});

test("numbers spoken in a voice line must exist in the research", () => {
  const sb = good();
  sb.scenes[1].say = "A 48 gigabyte video takes zero bytes; 9 builds in 10.9 minutes.";
  const w = checkStoryboard(sb, SRC).warnings;
  assert.ok(w.some((x) => x.includes('"48"')), w.join("\n"));
  assert.ok(!w.some((x) => x.includes('"9 "') || x.includes('"10.9')), w.join("\n"));
});

test("a number only counts as sourced when it stands on its own", () => {
  const sb = good();
  sb.scenes[1].say = "It takes 48 seconds.";
  const only248 = { P1: "Docs 248 MB. 41.86 GB" };
  assert.ok(checkStoryboard(sb, only248).warnings.some((x) => x.includes('"48')));
  const has486 = { P1: "A003_C001_4K.mov 48.6 GB" };
  assert.ok(!checkStoryboard(sb, has486).warnings.some((x) => x.includes('"48')));
});

test("unknown sources and unknown scenes are errors; empty visuals are errors", () => {
  const sb = good();
  sb.findings.features[0].sources = ["P9"];
  sb.scenes[0].scene = "fancy-scene";
  sb.scenes[1].shows = "";
  const r = checkStoryboard(sb, SRC);
  assert.ok(r.errors.some((e) => e.includes('unknown source "P9"')));
  assert.ok(r.errors.some((e) => e.includes('unknown scene "fancy-scene"')));
  assert.ok(r.errors.some((e) => e.includes("nothing on screen")));
});

test("decorative scenes carrying a feature are warned about", () => {
  const sb = good();
  sb.scenes[0].scene = "dot-orbit";
  assert.ok(checkStoryboard(sb, SRC).warnings.some((w) => w.includes("decorative")));
});

test("pickPages prefers docs/about/faq and skips legal and login pages", () => {
  const links = [
    { url: "https://x.com/privacy/", text: "Privacy" },
    { url: "https://x.com/login", text: "Log in" },
    { url: "https://x.com/about/", text: "About" },
    { url: "https://docs.x.com/docs", text: "Documentation" },
    { url: "https://x.com/blog/some-post", text: "A post" },
    { url: "https://x.com/pricing", text: "Pricing" },
  ];
  const got = pickPages(links, "https://x.com/", 3).map((l) => l.url);
  assert.deepEqual(got, ["https://docs.x.com/docs", "https://x.com/about/", "https://x.com/pricing"]);
});

test("extractPage keeps same-site links (incl. subdomains), drops others and fragments", () => {
  const html = `<html><head><title>T</title></head><body><h1>Hi</h1>
    <a href="/about#team">About</a><a href="https://docs.x.com/a">Docs</a><a href="https://other.com/">Other</a></body></html>`;
  const p = extractPage(html, "https://x.com/");
  assert.deepEqual(p.links.map((l) => l.url), ["https://x.com/about", "https://docs.x.com/a"]);
});

test("every catalog scene has an example to follow, so the converter can fill it", () => {
  const ex = sceneExamples();
  const missing = CATALOG.scenes.map((s) => s.id).filter((id) => !ex[id]);
  assert.deepEqual(missing, []);
});

test("the converter refuses scenes that are still gaps", () => {
  const ex = sceneExamples();
  const sb = good();
  assert.deepEqual(unbuildable(sb, ex).map((s) => s.id), [2]);
  sb.scenes[1].scene = "finder-info";
  sb.scenes[1].fit = "template";
  assert.deepEqual(unbuildable(sb, ex), []);
});

test("AI assets get project-unique names", () => {
  const got = renameAssets({ aiImage: { outName: "spacefs-x", prompt: "p" }, windows: [{ aiImage: { outName: "spacefs-y" } }] }, "acme-s3");
  assert.equal(got.aiImage.outName, "acme-s3-1");
  assert.equal(got.windows[0].aiImage.outName, "acme-s3-2");
  assert.equal(got.aiImage.prompt, "p");
});

test("on-screen fact checks: copied example text, unsourced numbers, invented code", () => {
  const research = "space branch fork review\nspace mount \"Project\"\nSize: 41.86 GB, 498,213 items";
  const example = { branches: [{ name: "agent-1", label: "fix the tests" }], caption: "0 bytes copied" };
  const scene = {
    branches: [{ name: "review", label: "fix the tests" }],
    caption: "Done in 1.2s",
    lines: [{ code: "$ space branch fork review" }, { code: "from spacefs import mount" }, { code: "> 498,213 items" }],
    title: "dataset_v1.png",
    prompt: "a 3D folder, 4k render",
  };
  const p = factProblems(scene, example, research);
  assert.ok(p.some((x) => x.includes('"fix the tests"') && x.includes("copied")), p.join("\n"));
  assert.ok(p.some((x) => x.includes('"1.2"')), p.join("\n"));
  assert.ok(p.some((x) => x.includes("from spacefs import mount")), p.join("\n"));
  assert.ok(!p.some((x) => x.includes("space branch fork")), "a docs command is fine");
  assert.ok(!p.some((x) => x.includes("498,213")), "a sourced number is fine");
  assert.ok(!p.some((x) => x.includes("v1") || x.includes('"1"')), "digits inside a file name are not numbers");
  assert.ok(!p.some((x) => x.includes("4k")), "art prompts are not on screen");
});

test("slugify", () => {
  assert.equal(slugify("https://www.spacefs.com/"), "spacefs");
  assert.equal(slugify("https://supermemory.ai/"), "supermemory");
});

// ---- on-screen content ("screens") and the approval lock ----
import fs from "node:fs";
import { buildScene, checkRenderable, screenKey, screenLeaves } from "./compose.mjs";
import { projectDir, writeJSON } from "./project.mjs";

function tempProject(fn) {
  const slug = `_test-${process.pid}`;
  const dir = projectDir(slug);
  writeJSON(`${dir}/project.json`, { slug, product: { url: "", info: "x" }, idea: "", reference: "" });
  try {
    return fn(slug);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const withScreen = (s, screen) => ({ ...s, screen, screenKey: screenKey(s) });
const ctaScene = () => ({ id: 1, say: "Fork a drive without copying anything.", shows: "Agents branching off main", proves: "forking is instant", scene: "branch-graph", fit: "template", newSceneNeed: "" });

test("Approve stays locked: gaps, missing and stale screens are blockers", () => {
  tempProject((slug) => {
    const sb = good();
    sb.scenes = [ctaScene(), { ...ctaScene(), id: 2 }, { ...ctaScene(), id: 3, scene: "new", fit: "new", newSceneNeed: "a Finder window" }];
    sb.scenes[1] = withScreen(sb.scenes[1], { trunk: "main", branches: [{ name: "review", label: "audit the logs" }], caption: "Zero bytes copied", rewindLabel: "Rewind any file" });
    sb.scenes[1].shows = "Something else"; // the visual changed after the screen was made
    const r = checkRenderable(slug, sb, { sources: { P1: "main review audit the logs Zero bytes copied Rewind any file" } });
    assert.equal(r.ready, false);
    assert.ok(r.perScene[0][0].includes("isn't made yet"), r.perScene[0].join());
    assert.ok(r.perScene[1][0].includes("out of date"), r.perScene[1].join());
    assert.ok(r.perScene[2][0].includes("scene we don't have yet"), r.perScene[2].join());
    assert.equal(r.blockers.length, 3);
  });
});

test("A sourced screen unlocks Approve; an invented number or copied example text locks it again", () => {
  tempProject((slug) => {
    const research = "main review audit the logs. Zero bytes copied. Rewind any file. Forks 40 agents.";
    const sb = good();
    sb.scenes = [withScreen(ctaScene(), { trunk: "main", branches: [{ name: "review", label: "audit the logs" }], caption: "Zero bytes copied", rewindLabel: "Rewind any file" })];
    const ok = checkRenderable(slug, sb, { sources: { P1: research } });
    assert.deepEqual(ok.blockers, []);
    assert.ok(ok.ready);

    sb.scenes[0].screen.caption = "9,000 bytes copied";
    const bad = checkRenderable(slug, sb, { sources: { P1: research } });
    assert.ok(bad.blockers.some((b) => b.includes("9,000") && b.includes("not in the research")), bad.blockers.join("\n"));

    sb.scenes[0].screen.branches[0].label = "fix the tests"; // the example's own text
    const copied = checkRenderable(slug, sb, { sources: { P1: research } });
    assert.ok(copied.blockers.some((b) => b.includes("copied from the example")), copied.blockers.join("\n"));
  });
});

test("editing the voice line keeps the screen; the built scene uses the approved voice and unique asset names", () => {
  const s = withScreen(ctaScene(), { trunk: "main", aiImage: { outName: "x", prompt: "a folder" } });
  const edited = { ...s, say: "Fork it right now." };
  assert.equal(screenKey(edited), s.screenKey);
  const scene = buildScene("acme", edited, { emotion: "crisp" });
  assert.equal(scene.say, "Fork it right now.");
  assert.equal(scene.type, "branch-graph");
  assert.match(scene.aiImage.outName, /^acme-[0-9a-f]{6}-1$/);
  const other = buildScene("acme", withScreen(s, { trunk: "main", aiImage: { outName: "x", prompt: "a rocket" } }), {});
  assert.notEqual(scene.aiImage.outName, other.aiImage.outName);
});

test("screenLeaves lists editable on-screen strings by path and skips art prompts", () => {
  const leaves = screenLeaves({ title: "Docs", windows: [{ title: "Notes", aiImage: { prompt: "p", outName: "o" } }], surface: "dark" });
  assert.deepEqual(leaves, [["title", "Docs"], ["windows.0.title", "Notes"]]);
});

// ---- reference style brief ----
import { compareToBrief, hookKind, styleBrief, styleText } from "./style.mjs";

const REF = {
  format: "horizontal 16:9",
  duration_sec: 38.6,
  pacing: { shot_count: 7, label: "slow", cuts_per_10s: 1.6 },
  speech: { narrated: true, words: 101, wpm: 157, transcript: "Meet Acme, a tool for teams. It does things. Try it today.", hook_first_3s: "Meet Acme, a tool for teams." },
  look: { brightness: "mid", top_colors: ["#fafafc"] },
  audio: { has_music_or_beat: true, tempo_bpm: 117.5 },
  shots: [{ dur: 4, luma: 143 }, { dur: 8, luma: 220 }, { dur: 4, luma: 60 }],
};

test("a reference becomes numbers: scene count, words per scene, hook, rhythm", () => {
  const b = styleBrief(REF);
  assert.equal(b.format, "16:9");
  assert.equal(b.scenes.target, 8);
  assert.equal(b.wordsPerScene, 13);
  assert.equal(b.hook.kind, "a name-the-product introduction");
  assert.deepEqual(b.rhythm, ["mid", "light", "dark"]);
  assert.deepEqual(b.beats, [6, 3, 3]);
  assert.equal(styleBrief(null), null);
  assert.match(styleText(b), /8 scenes/);
  assert.match(styleText(b), /mid → light → dark/);
});

test("hook kinds", () => {
  assert.equal(hookKind("Why is your drive full?"), "a question");
  assert.equal(hookKind("Stop copying files."), "a command that rejects the old way");
  assert.equal(hookKind("48 GB in zero bytes."), "a number-led claim");
});

test("the storyboard is compared with the reference's style", () => {
  const b = styleBrief(REF);
  const sb = good();
  sb.scenes = Array.from({ length: 3 }, (_, i) => ({ id: i + 1, say: "Meet it. " + "word ".repeat(10), shows: "x", proves: "y", scene: "stat", fit: "template", newSceneNeed: "" }));
  const rows = compareToBrief(sb, b, 12);
  assert.equal(rows.find((r) => r.label === "Scenes").ok, false);
  assert.equal(rows.find((r) => r.label === "Format").ok, true);
  const warn = checkStoryboard(sb, SRC, REF).warnings;
  assert.ok(warn.some((w) => w.startsWith("reference style: Scenes is 3")), warn.join("\n"));
});

import { cleanText } from "./compose.mjs";

test("names from the example videos or their author are flagged unless the research has them", () => {
  // examples/cloud-os-demo.json: brand "Acme Cloud", aliases "Acme Studio" (its studio) and "Jordan" (its user).
  const scene = { chat: { user: "Acme Cloud, show the agent", reply: "hello, Jordan!" }, title: "Mounting your drive" };
  const p = factProblems(scene, {}, "mounting a drive");
  assert.equal(p.length, 2, p.join("\n"));
  assert.ok(p.every((x) => x.includes("another product or person")));
  assert.deepEqual(factProblems({ title: "Jordan's drive" }, {}, "jordan built it"), []);
});

test("model punctuation damage is repaired", () => {
  assert.equal(cleanText({ t: "Terminal \u00e2\u20ac\u201d space mount" }).t, "Terminal \u2014 space mount");
});

import { dropInventedCode } from "./compose.mjs";

test("invented command lines are dropped while real ones stay", () => {
  const research = "run space mount to attach. space branch fork review";
  const screen = { windows: [{ lines: [{ code: "space mount --path /x" }, { code: "git status" }, { code: "space branch fork a" }] }], commands: ["$ ls -la", "$ space mount x"] };
  assert.equal(dropInventedCode(screen, research), 2);
  assert.deepEqual(screen.windows[0].lines.map((l) => l.code), ["space mount --path /x", "space branch fork a"]);
  assert.deepEqual(screen.commands, ["$ space mount x"]);
  const only = { lines: [{ code: "git status" }] };
  assert.equal(dropInventedCode(only, research), 0); // never empties a list
});

import { makeVideoScript } from "./videoscript.mjs";

test("the script step is deterministic, copies the approved voice and screens, and refuses stale approvals", async () => {
  const slug = `_test-script-${process.pid}`;
  const dir = projectDir(slug);
  writeJSON(`${dir}/project.json`, { slug, product: { url: "", info: "x" }, idea: "", reference: "" });
  writeJSON(`${dir}/research/index.json`, { sources: [{ id: "P1", kind: "page", url: "", title: "Acme", dir: "p1" }], reference: null });
  fs.mkdirSync(`${dir}/research/p1`, { recursive: true });
  fs.writeFileSync(`${dir}/research/p1/text.txt`, "main review audit the logs. Zero bytes copied. Rewind any file.");
  try {
    const sb = good();
    sb.scenes = [withScreen(ctaScene(), { trunk: "main", branches: [{ name: "review", label: "audit the logs" }], caption: "Zero bytes copied", rewindLabel: "Rewind any file" })];
    writeJSON(`${dir}/storyboard.json`, sb);
    await assert.rejects(() => makeVideoScript(slug, { log: () => {} }), /isn't approved/);
    // Simulates the approval the review page writes; the approval itself is the user's click.
    writeJSON(`${dir}/approval.json`, { approvedAt: "2026-01-01T00:00:00Z", hash: storyboardHash(sb) });
    const { script, meta } = await makeVideoScript(slug, { log: () => {} });
    assert.equal(script.scenes.length, 1);
    assert.equal(script.scenes[0].say, "Fork a drive without copying anything.");
    assert.equal(script.scenes[0].caption, "Zero bytes copied");
    assert.equal(meta.valid, true, meta.problems.join("\n"));
    assert.match(meta.writer, /no model/);
    sb.scenes[0].screen.caption = "Zero bytes moved"; // edited after approval
    writeJSON(`${dir}/storyboard.json`, sb);
    await assert.rejects(() => makeVideoScript(slug, { log: () => {} }), /changed after it was approved/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("rounded shorthand is sourced; single UI words are not 'copied'; real copies still are", () => {
  const research = "498,213 items. Local engine shared state.";
  const ex = { rows: ["Synced", "Local Engine"], reply: "sheet ready in Chrome!" };
  const p = factProblems({ rows: ["Synced", "Local Engine"], reply: "498k items hydrated", cap: "10x faster, 41k files" }, ex, research);
  assert.ok(!p.some((x) => x.includes("498k") || x.includes('"498"')), p.join("\n"));
  assert.ok(!p.some((x) => x.includes('"Synced"')), p.join("\n"));
  assert.ok(p.some((x) => x.includes('"10"')), p.join("\n")); // 10x is not in the research
  assert.ok(p.some((x) => x.includes('"41"')), p.join("\n")); // 41k is not a rounding of anything there
  assert.ok(!p.some((x) => x.includes("Local Engine")), "it is in the research, so fine");
  assert.ok(factProblems({ reply: "sheet ready in Chrome!" }, ex, research).some((x) => x.includes("copied")));
});

test("fixEnums: invented style values fall back, other scenes untouched", async () => {
  const { fixEnums } = await import("./compose.mjs");
  assert.deepEqual(fixEnums({ line: "x", tone: "clean" }, { type: "tile-line", tone: "paper" }), { line: "x", tone: "paper" });
  assert.deepEqual(fixEnums({ lines: ["x"], layout: "diagonal" }, { type: "object-line" }), { lines: ["x"] });
  assert.deepEqual(fixEnums({ layout: "phone" }, { type: "clip" }), { layout: "phone" });
});

test("polish: opener title has no button, pauses by position, one object style, zoomed branch graph", async () => {
  const { polish, OBJECT_STYLE } = await import("./compose.mjs");
  const s = polish({
    scenes: [
      { type: "end-card", say: "Acme. Work that never waits.", cta: "Go", pauseAfterSec: 2.2 },
      { type: "object-line", say: "Never miss a beat again today.", lines: ["Never miss"], pauseAfterSec: 2, objectAiImage: { prompt: "a rusty metal alarm clock, photoreal, dark", outName: "x" } },
      { type: "branch-graph", say: "Fork it without copying anything at all.", branches: [{ name: "a" }] },
      { type: "end-card", say: "Get started today with Acme.", cta: "Get started" },
    ],
  });
  assert.equal(s.scenes[0].cta, undefined);
  assert.ok(s.scenes[0].pauseAfterSec <= 1, `opener pause ${s.scenes[0].pauseAfterSec}`);
  assert.ok(s.scenes[1].pauseAfterSec <= 0.6);
  assert.equal(s.scenes[1].objectAiImage.prompt, `an alarm clock, ${OBJECT_STYLE}`);
  assert.equal(s.scenes[1].objectAiImage.cutout, true);
  assert.equal(s.scenes[2].zoom, 1.12);
  assert.equal(s.scenes[3].cta, "Get started");
  assert.ok(s.scenes[3].pauseAfterSec >= 2.2);
});

test("storyboard check: the same scene more than twice is an error", async () => {
  const { checkStoryboard } = await import("./storyboard.mjs");
  const scene = (id, scene) => ({ id, say: "Agents share one live filesystem today.", shows: "x", proves: "y", scene, fit: "template" });
  const sb = { findings: {}, story: {}, scenes: [scene(1, "end-card"), scene(2, "tile-line"), scene(3, "tile-line"), scene(4, "tile-line")] };
  const { errors } = checkStoryboard(sb, {}, null);
  assert.ok(errors.some((e) => e.includes('"tile-line" is used 3 times')), errors.join("\n"));
});

test("polish: neighbours never share a tone, object-lines alternate, closer gets the story CTA", async () => {
  const { polish } = await import("./compose.mjs");
  const ol = (say) => ({ type: "object-line", say, lines: ["x"], tone: "paper", layout: "center", motion: "swing" });
  const s = polish(
    { scenes: [ol("One two three four five."), ol("Six seven eight nine ten."), { type: "tile-line", say: "a b c d e f", line: "x", tone: "paper" }, { type: "end-card", say: "Try it free today.", name: "Acme" }] },
    { cta: "Try Acme free. No card needed." },
  );
  for (let i = 1; i < s.scenes.length; i++) assert.notEqual(s.scenes[i].tone, s.scenes[i - 1].tone);
  assert.notEqual(s.scenes[0].layout, s.scenes[1].layout);
  assert.notEqual(s.scenes[0].motion, s.scenes[1].motion);
  assert.equal(s.scenes[3].cta, "Try Acme free");
});

test("storyboard check: branch-graph only for forks/versions; the hook names the product", async () => {
  const { checkStoryboard } = await import("./storyboard.mjs");
  const sc = (id, scene, say, screen) => ({ id, say, shows: "x", proves: "y", scene, fit: "template", screen });
  const sb = { findings: {}, story: {}, scenes: [sc(1, "type-sky", "Dreading tax season this year?", { line: "Dreading tax season?" }), sc(2, "branch-graph", "Work offline and sync when online.")] };
  const { warnings } = checkStoryboard(sb, {}, null);
  assert.ok(warnings.some((w) => w.includes("branch-graph")), warnings.join("\n"));
  assert.ok(warnings.some((w) => w.includes("{chip}")), warnings.join("\n"));
});

test("brandNameOf: a product given as text is named from its first sentence", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const os = await import("node:os");
  const { brandNameOf } = await import("./compose.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "brand-"));
  fs.writeFileSync(path.join(dir, "project.json"), JSON.stringify({ product: { url: "", info: "Tally is a local-first expense tracker." } }));
  assert.equal(brandNameOf("tally-demo", dir), "Tally");
  fs.writeFileSync(path.join(dir, "project.json"), JSON.stringify({ brand: "Northwind", product: { url: "", info: "it tracks things" } }));
  assert.equal(brandNameOf("x", dir), "Northwind");
});

test("coreProblems: the core promise must come early, get enough narration and return in the closer", async () => {
  const { coreProblems } = await import("./storyboard.mjs");
  const sc = (role, say) => ({ role, say });
  const bad = { story: { corePromise: "Infinite space on any computer" }, scenes: [sc("hook", "Out of room again on this laptop?"), sc("support", "Agents share one live drive in milliseconds."), sc("support", "Fork a drive for every agent."), sc("support", "Revert any file instantly."), sc("core", "Zero bytes on disk."), sc("cta", "Apply for access today.")] };
  const p = coreProblems(bad);
  assert.ok(p.some((x) => x.includes("first appears in scene 5")), p.join("\n"));
  assert.ok(p.some((x) => x.includes("% of the narration")), p.join("\n"));
  assert.ok(p.some((x) => x.includes("closer")), p.join("\n"));
  const good = { story: { corePromise: "Infinite space on any computer" }, scenes: [sc("hook", "Out of room again?"), sc("core", "SpaceFS gives any computer infinite space."), sc("core", "A forty eight gigabyte video uses zero bytes on disk."), sc("support", "Agents share one drive."), sc("cta", "Infinite space on any computer. Apply for access.")] };
  assert.deepEqual(coreProblems(good), []);
  assert.deepEqual(coreProblems({ scenes: [{ say: "old storyboard" }] }), []);
});
