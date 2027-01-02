// node --test scripts/studio/
import assert from "node:assert/strict";
import test from "node:test";
import { extractPage, findBrowser } from "../research/local-browser.mjs";
import { pickPages, slugify } from "./project.mjs";
import {
  CATALOG,
  checkStoryboard,
  skeleton,
  storyboardHash,
} from "./storyboard.mjs";
import {
  factProblems,
  renameAssets,
  sceneExamples,
  unbuildable,
} from "./videoscript.mjs";

const good = () => ({
  ...skeleton({ slug: "x" }),
  findings: {
    oneLiner: "A drive for agents",
    audience: "Teams running agents",
    problem: "Disks fill up",
    tone: "calm",
    features: [
      {
        name: "Streams on demand",
        detail: "41.86 GB, zero bytes on disk",
        proofShot: "Get Info panel",
        sources: ["P1"],
      },
    ],
    proofPoints: [{ claim: "9 builds in 10.9 minutes", sources: ["P1"] }],
  },
  story: {
    message: "m",
    hook: "h",
    arc: ["a"],
    cta: "c",
    format: "16:9",
    targetSec: 8,
    styleNotes: "",
  },
  scenes: [
    {
      id: 1,
      say: "Meet SpaceFS, the filesystem for agents.",
      shows: "title",
      proves: "name",
      scene: "sky-opener",
      fit: "template",
      newSceneNeed: "",
    },
    {
      id: 2,
      say: "Open a folder that takes zero bytes on disk.",
      shows: "Finder Get Info",
      proves: "streaming",
      scene: "new",
      fit: "new",
      newSceneNeed: "Finder + Get Info",
    },
  ],
});
const SRC = {
  P1: "Size: 41,862,519,304 bytes (41.86 GB) zero bytes on disk. Nine builds in 10.9 minutes, 9 builds.",
};

test("hash ignores key order and formatting, changes on any edit", () => {
  const a = good();
  const reorder = (v) =>
    Array.isArray(v)
      ? v.map(reorder)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.keys(v)
              .reverse()
              .map((k) => [k, reorder(v[k])]),
          )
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
  assert.ok(
    r.warnings.some((w) => w.includes('"99%"')),
    r.warnings.join("\n"),
  );
});

test("numbers spoken in a voice line must exist in the research", () => {
  const sb = good();
  sb.scenes[1].say =
    "A 48 gigabyte video takes zero bytes; 9 builds in 10.9 minutes.";
  const w = checkStoryboard(sb, SRC).warnings;
  assert.ok(
    w.some((x) => x.includes('"48"')),
    w.join("\n"),
  );
  assert.ok(
    !w.some((x) => x.includes('"9 "') || x.includes('"10.9')),
    w.join("\n"),
  );
});

test("a number only counts as sourced when it stands on its own", () => {
  const sb = good();
  sb.scenes[1].say = "It takes 48 seconds.";
  const only248 = { P1: "Docs 248 MB. 41.86 GB" };
  assert.ok(
    checkStoryboard(sb, only248).warnings.some((x) => x.includes('"48')),
  );
  const has486 = { P1: "A003_C001_4K.mov 48.6 GB" };
  assert.ok(
    !checkStoryboard(sb, has486).warnings.some((x) => x.includes('"48')),
  );
});

const promised = (sb, sources) =>
  checkStoryboard(sb, sources).warnings.filter((w) =>
    w.includes("promises more than the facts"),
  );

test("words that promise more than the facts are flagged with their scene, never blocking", () => {
  const sb = good();
  sb.scenes[1].say = "Recordings become summaries Instantly.";
  sb.scenes[1].screen = { title: "Guaranteed notes", icon: "never" };
  const facts = { P1: "A summary takes 2 minutes." };
  const w = promised(sb, facts);
  assert.equal(w.length, 2, w.join("\n"));
  assert.match(w[0], /^scene 2: "Instantly" /);
  assert.match(w[1], /^scene 2: "Guaranteed" /);
  assert.deepEqual(checkStoryboard(sb, facts).errors, []);
  // Like the numbers: with no research there is nothing to compare with.
  assert.deepEqual(promised(sb, {}), []);
});

test("a promising word the facts use, in any of its forms, is not flagged", () => {
  const sb = good();
  sb.scenes[0].say = "Parcels ship instantly, and labels never expire.";
  const facts = { P1: "Instant labels.", P2: "Labels NEVER expire." };
  assert.deepEqual(promised(sb, facts), []);
  // Another product, whose facts back only one of the two.
  assert.deepEqual(
    promised(sb, { P1: "A plant sensor. Alerts are instant." }).map(
      (w) => w.split(" promises")[0],
    ),
    ['scene 1: "never"'],
  );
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
  assert.ok(
    checkStoryboard(sb, SRC).warnings.some((w) => w.includes("decorative")),
  );
});

test("an app-store listing's own links are the store's pages, never read as product research", () => {
  const links = [
    { url: "https://play.google.com/about/giftcards", text: "Gift cards" },
    {
      url: "https://support.google.com/googleplay/?p=about_play",
      text: "About Google Play",
    },
  ];
  const store = "https://play.google.com/store/apps/details?id=com.example.app";
  assert.deepEqual(pickPages(links, store), []);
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
  assert.deepEqual(got, [
    "https://docs.x.com/docs",
    "https://x.com/about/",
    "https://x.com/pricing",
  ]);
});

test("pickPages judges a page by its path, not by the site's name", () => {
  const pages = (home, ...paths) =>
    pickPages(
      paths.map((p) => ({ url: `${home}${p}`, text: "" })),
      home,
      9,
    ).map((l) => l.url.slice(home.length));
  // "press", "legal" and "jobs" inside a name skipped every page of these sites
  for (const home of [
    "https://www.acmepress.io",
    "https://acmejobs.com",
    "https://legalacme.com",
  ])
    assert.deepEqual(pages(home, "/features", "/pricing", "/press"), [
      "/features",
      "/pricing",
    ]);
  // "product" in a name made every page of the site look like a product page
  assert.deepEqual(
    pages("https://productacme.com", "/team", "/pricing", "/features"),
    ["/features", "/pricing"],
  );
  const home = "https://acme.com";
  assert.deepEqual(
    pages(home, "/features/designing-forms", "/product/compression").sort(),
    ["/features/designing-forms", "/product/compression"],
  );
  assert.deepEqual(
    pages(
      home,
      "/privacy-policy/features",
      "/legal/terms-of-service/features",
      "/sign-up/features",
      "/login.php/features",
      "/features/logo.svg",
    ),
    [],
  );
  const status = { url: "https://status.acme.com/features", text: "" };
  assert.deepEqual(pickPages([status], home), []);
});

test("extractPage keeps same-site links (incl. subdomains), drops others and fragments", () => {
  const html = `<html><head><title>T</title></head><body><h1>Hi</h1>
    <a href="/about#team">About</a><a href="https://docs.x.com/a">Docs</a><a href="https://other.com/">Other</a></body></html>`;
  const p = extractPage(html, "https://x.com/");
  assert.deepEqual(
    p.links.map((l) => l.url),
    ["https://x.com/about", "https://docs.x.com/a"],
  );
});

test("extractPage never takes another owner's site for the product's", () => {
  const found = (home, ...hrefs) =>
    extractPage(
      `<body>${hrefs.map((h) => `<a href="${h}">x</a>`).join("")}</body>`,
      home,
    ).links.map((l) => l.url);
  for (const [home, own, other] of [
    [
      "https://www.acme.co.uk/",
      "https://docs.acme.co.uk/a",
      "https://other.co.uk/a",
    ],
    ["https://acme.com.pk/", "https://acme.com.pk/a", "https://other.com.pk/a"],
    [
      "https://acme.vercel.app/",
      "https://acme.vercel.app/a",
      "https://other.vercel.app/a",
    ],
    ["https://app.acme.com/", "https://docs.acme.com/a", "https://acme.org/a"],
  ])
    assert.deepEqual(found(home, own, other), [own], home);
});

test("every catalog scene has an example to follow, so the converter can fill it", () => {
  const ex = sceneExamples();
  const missing = CATALOG.scenes.map((s) => s.id).filter((id) => !ex[id]);
  assert.deepEqual(missing, []);
});

test("the converter refuses scenes that are still gaps", () => {
  const ex = sceneExamples();
  const sb = good();
  assert.deepEqual(
    unbuildable(sb, ex).map((s) => s.id),
    [2],
  );
  sb.scenes[1].scene = "finder-info";
  sb.scenes[1].fit = "template";
  assert.deepEqual(unbuildable(sb, ex), []);
});

test("AI assets get project-unique names", () => {
  const got = renameAssets(
    {
      aiImage: { outName: "spacefs-x", prompt: "p" },
      windows: [{ aiImage: { outName: "spacefs-y" } }],
    },
    "acme-s3",
  );
  assert.equal(got.aiImage.outName, "acme-s3-1");
  assert.equal(got.windows[0].aiImage.outName, "acme-s3-2");
  assert.equal(got.aiImage.prompt, "p");
});

test("on-screen fact checks: copied example text, unsourced numbers, invented code", () => {
  const research =
    'space branch fork review\nspace mount "Project"\nSize: 41.86 GB, 498,213 items';
  const example = {
    branches: [{ name: "agent-1", label: "fix the tests" }],
    caption: "0 bytes copied",
  };
  const scene = {
    branches: [{ name: "review", label: "fix the tests" }],
    caption: "Done in 1.2s",
    lines: [
      { code: "$ space branch fork review" },
      { code: "from spacefs import mount" },
      { code: "> 498,213 items" },
    ],
    title: "dataset_v1.png",
    prompt: "a 3D folder, 4k render",
  };
  const p = factProblems(scene, example, research);
  assert.ok(
    p.some((x) => x.includes('"fix the tests"') && x.includes("copied")),
    p.join("\n"),
  );
  assert.ok(
    p.some((x) => x.includes('"1.2"')),
    p.join("\n"),
  );
  assert.ok(
    p.some((x) => x.includes("from spacefs import mount")),
    p.join("\n"),
  );
  assert.ok(
    !p.some((x) => x.includes("space branch fork")),
    "a docs command is fine",
  );
  assert.ok(!p.some((x) => x.includes("498,213")), "a sourced number is fine");
  assert.ok(
    !p.some((x) => x.includes("v1") || x.includes('"1"')),
    "digits inside a file name are not numbers",
  );
  assert.ok(!p.some((x) => x.includes("4k")), "art prompts are not on screen");
});

test("slugify", () => {
  assert.equal(slugify("https://www.spacefs.com/"), "spacefs");
  assert.equal(slugify("https://supermemory.ai/"), "supermemory");
});

// ---- on-screen content ("screens") and the approval lock ----
import fs from "node:fs";
import {
  buildScene,
  checkRenderable,
  screenKey,
  screenLeaves,
} from "./compose.mjs";
import { createProject, projectDir, writeJSON } from "./project.mjs";
import { nodeSupported, pythonSupported } from "./doctor.mjs";

function tempProject(fn) {
  const slug = `_test-${process.pid}`;
  const dir = projectDir(slug);
  writeJSON(`${dir}/project.json`, {
    slug,
    product: { url: "", info: "x" },
    idea: "",
    reference: "",
  });
  try {
    return fn(slug);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const withScreen = (s, screen) => ({ ...s, screen, screenKey: screenKey(s) });
const ctaScene = () => ({
  id: 1,
  say: "Fork a drive without copying anything.",
  shows: "Agents branching off main",
  proves: "forking is instant",
  scene: "branch-graph",
  fit: "template",
  newSceneNeed: "",
});

test("Approve stays locked: gaps, missing and stale screens are blockers", () => {
  tempProject((slug) => {
    const sb = good();
    sb.scenes = [
      ctaScene(),
      { ...ctaScene(), id: 2 },
      {
        ...ctaScene(),
        id: 3,
        scene: "new",
        fit: "new",
        newSceneNeed: "a Finder window",
      },
    ];
    sb.scenes[1] = withScreen(sb.scenes[1], {
      trunk: "main",
      branches: [{ name: "review", label: "audit the logs" }],
      caption: "Zero bytes copied",
      rewindLabel: "Rewind any file",
    });
    sb.scenes[1].shows = "Something else"; // the visual changed after the screen was made
    const r = checkRenderable(slug, sb, {
      sources: {
        P1: "main review audit the logs Zero bytes copied Rewind any file",
      },
    });
    assert.equal(r.ready, false);
    assert.ok(
      r.perScene[0][0].includes("isn't made yet"),
      r.perScene[0].join(),
    );
    assert.ok(r.perScene[1][0].includes("out of date"), r.perScene[1].join());
    assert.ok(
      r.perScene[2][0].includes("scene we don't have yet"),
      r.perScene[2].join(),
    );
    assert.equal(r.blockers.length, 3);
  });
});

test("A sourced screen unlocks Approve; an invented number or copied example text locks it again", () => {
  tempProject((slug) => {
    const research =
      "main review audit the logs. Zero bytes copied. Rewind any file. Forks 40 agents.";
    const sb = good();
    sb.scenes = [
      withScreen(ctaScene(), {
        trunk: "main",
        branches: [{ name: "review", label: "audit the logs" }],
        caption: "Zero bytes copied",
        rewindLabel: "Rewind any file",
      }),
    ];
    const ok = checkRenderable(slug, sb, { sources: { P1: research } });
    assert.deepEqual(ok.blockers, []);
    assert.ok(ok.ready);

    sb.scenes[0].screen.caption = "9,000 bytes copied";
    const bad = checkRenderable(slug, sb, { sources: { P1: research } });
    assert.ok(
      bad.blockers.some(
        (b) => b.includes("9,000") && b.includes("not in the research"),
      ),
      bad.blockers.join("\n"),
    );

    sb.scenes[0].screen.branches[0].label = "fix the tests"; // the example's own text
    const copied = checkRenderable(slug, sb, { sources: { P1: research } });
    assert.ok(
      copied.blockers.some((b) => b.includes("copied from the example")),
      copied.blockers.join("\n"),
    );
  });
});

test("editing the voice line keeps the screen; the built scene uses the approved voice and unique asset names", () => {
  const s = withScreen(ctaScene(), {
    trunk: "main",
    aiImage: { outName: "x", prompt: "a folder" },
  });
  const edited = { ...s, say: "Fork it right now." };
  assert.equal(screenKey(edited), s.screenKey);
  const scene = buildScene("acme", edited, { emotion: "crisp" });
  assert.equal(scene.say, "Fork it right now.");
  assert.equal(scene.type, "branch-graph");
  assert.match(scene.aiImage.outName, /^acme-[0-9a-f]{6}-1$/);
  const other = buildScene(
    "acme",
    withScreen(s, {
      trunk: "main",
      aiImage: { outName: "x", prompt: "a rocket" },
    }),
    {},
  );
  assert.notEqual(scene.aiImage.outName, other.aiImage.outName);
});

test("screenLeaves lists editable on-screen strings by path and skips art prompts", () => {
  const leaves = screenLeaves({
    title: "Docs",
    windows: [{ title: "Notes", aiImage: { prompt: "p", outName: "o" } }],
    surface: "dark",
  });
  assert.deepEqual(leaves, [
    ["title", "Docs"],
    ["windows.0.title", "Notes"],
  ]);
});

// ---- reference style brief ----
import { compareToBrief, hookKind, styleBrief, styleText } from "./style.mjs";

const REF = {
  format: "horizontal 16:9",
  duration_sec: 38.6,
  pacing: { shot_count: 7, label: "slow", cuts_per_10s: 1.6 },
  speech: {
    narrated: true,
    words: 101,
    wpm: 157,
    transcript: "Meet Acme, a tool for teams. It does things. Try it today.",
    hook_first_3s: "Meet Acme, a tool for teams.",
  },
  look: { brightness: "mid", top_colors: ["#fafafc"] },
  audio: { has_music_or_beat: true, tempo_bpm: 117.5 },
  shots: [
    { dur: 4, luma: 143 },
    { dur: 8, luma: 220 },
    { dur: 4, luma: 60 },
  ],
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
  assert.equal(
    hookKind("Stop copying files."),
    "a command that rejects the old way",
  );
  assert.equal(hookKind("48 GB in zero bytes."), "a number-led claim");
});

test("the storyboard is compared with the reference's style", () => {
  const b = styleBrief(REF);
  const sb = good();
  sb.scenes = Array.from({ length: 3 }, (_, i) => ({
    id: i + 1,
    say: "Meet it. " + "word ".repeat(10),
    shows: "x",
    proves: "y",
    scene: "stat",
    fit: "template",
    newSceneNeed: "",
  }));
  const rows = compareToBrief(sb, b, 12);
  assert.equal(rows.find((r) => r.label === "Scenes").ok, false);
  assert.equal(rows.find((r) => r.label === "Format").ok, true);
  const warn = checkStoryboard(sb, SRC, REF).warnings;
  assert.ok(
    warn.some((w) => w.startsWith("reference style: Scenes is 3")),
    warn.join("\n"),
  );
});

import { cleanText } from "./compose.mjs";

test("a shortcut on screen must be one the research names", () => {
  const problem = (keys, research) =>
    factProblems({ line: "Open it", keys }, {}, research)[0] ?? "";
  for (const docs of [
    "Press Ctrl + K to search.",
    "Press Ctrl/Cmd+K to search.",
    "Press Control-K to search.",
  ])
    assert.equal(problem(["Ctrl", "K"], docs), "", docs);
  assert.equal(problem(["Cmd", "Shift", "P"], "The palette: ⌘⇧P"), "");
  for (const docs of [
    "Search opens from the menu.",
    "Press Ctrl + Kill to stop.", // K is a whole key, not a letter of a word
    "Press K, or Ctrl + J.",
  ])
    assert.match(problem(["Ctrl", "K"], docs), /^the shortcut Ctrl \+ K is/);
});

test("the shortcut scene takes one to four short key names", async () => {
  const { validate } = await import("./compose.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shortcut-"));
  const file = path.join(dir, "video.json");
  const errors = (keys) => {
    const scenes = [{ ...sceneExamples().shortcut, keys, say: "Press it." }];
    fs.writeFileSync(file, JSON.stringify({ scenes }));
    return validate(file).errors.length;
  };
  try {
    assert.equal(errors(["Ctrl", "Shift", "Alt", "Backspace"]), 0);
    for (const bad of [[], ["A", "B", "C", "D", "E"], ["Ctrl + Shift"], "K"])
      assert.equal(errors(bad), 1, JSON.stringify(bad));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("names from the example videos or their author are flagged unless the research has them", () => {
  // examples/cloud-os-demo.json: brand "Acme Cloud", aliases "Acme Studio" (its studio) and "Jordan" (its user).
  const scene = {
    chat: { user: "Acme Cloud, show the agent", reply: "hello, Jordan!" },
    title: "Mounting your drive",
  };
  const p = factProblems(scene, {}, "mounting a drive");
  assert.equal(p.length, 2, p.join("\n"));
  assert.ok(p.every((x) => x.includes("another product or person")));
  assert.deepEqual(
    factProblems({ title: "Jordan's drive" }, {}, "jordan built it"),
    [],
  );
});

test("model punctuation damage is repaired", () => {
  assert.equal(
    cleanText({ t: "Terminal \u00e2\u20ac\u201d space mount" }).t,
    "Terminal \u2014 space mount",
  );
});

import { dropInventedCode } from "./compose.mjs";

test("invented command lines are dropped while real ones stay", () => {
  const research = "run space mount to attach. space branch fork review";
  const screen = {
    windows: [
      {
        lines: [
          { code: "space mount --path /x" },
          { code: "git status" },
          { code: "space branch fork a" },
        ],
      },
    ],
    commands: ["$ ls -la", "$ space mount x"],
  };
  assert.equal(dropInventedCode(screen, research), 2);
  assert.deepEqual(
    screen.windows[0].lines.map((l) => l.code),
    ["space mount --path /x", "space branch fork a"],
  );
  assert.deepEqual(screen.commands, ["$ space mount x"]);
  const only = { lines: [{ code: "git status" }] };
  assert.equal(dropInventedCode(only, research), 0); // never empties a list
});

import { makeVideoScript } from "./videoscript.mjs";

test("the script step is deterministic, copies the approved voice and screens, and refuses stale approvals", async () => {
  const slug = `_test-script-${process.pid}`;
  const dir = projectDir(slug);
  writeJSON(`${dir}/project.json`, {
    slug,
    product: { url: "", info: "x" },
    idea: "",
    reference: "",
  });
  writeJSON(`${dir}/research/index.json`, {
    sources: [{ id: "P1", kind: "page", url: "", title: "Acme", dir: "p1" }],
    reference: null,
  });
  fs.mkdirSync(`${dir}/research/p1`, { recursive: true });
  fs.writeFileSync(
    `${dir}/research/p1/text.txt`,
    "main review audit the logs. Zero bytes copied. Rewind any file.",
  );
  try {
    const sb = good();
    sb.scenes = [
      withScreen(ctaScene(), {
        trunk: "main",
        branches: [{ name: "review", label: "audit the logs" }],
        caption: "Zero bytes copied",
        rewindLabel: "Rewind any file",
      }),
    ];
    writeJSON(`${dir}/storyboard.json`, sb);
    await assert.rejects(
      () => makeVideoScript(slug, { log: () => {} }),
      /isn't approved/,
    );
    // Simulates the approval the review page writes; the approval itself is the user's click.
    writeJSON(`${dir}/approval.json`, {
      approvedAt: "2026-01-01T00:00:00Z",
      hash: storyboardHash(sb),
    });
    const { script, meta } = await makeVideoScript(slug, { log: () => {} });
    assert.equal(script.scenes.length, 1);
    assert.equal(
      script.scenes[0].say,
      "Fork a drive without copying anything.",
    );
    assert.equal(script.scenes[0].caption, "Zero bytes copied");
    assert.equal(meta.valid, true, meta.problems.join("\n"));
    assert.match(meta.writer, /no model/);
    sb.scenes[0].screen.caption = "Zero bytes moved"; // edited after approval
    writeJSON(`${dir}/storyboard.json`, sb);
    await assert.rejects(
      () => makeVideoScript(slug, { log: () => {} }),
      /changed after it was approved/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("the script step builds from plan.json under the same approval", async () => {
  const slug = `_test-plan-script-${process.pid}`;
  const dir = projectDir(slug);
  writeJSON(`${dir}/project.json`, {
    slug,
    product: { url: "", info: "x" },
    idea: "",
    reference: "",
  });
  writeJSON(`${dir}/research/index.json`, {
    sources: [{ id: "P1", kind: "page", url: "", title: "Acme", dir: "p1" }],
    reference: null,
  });
  fs.mkdirSync(`${dir}/research/p1`, { recursive: true });
  fs.writeFileSync(
    `${dir}/research/p1/text.txt`,
    "main review audit the logs. Zero bytes copied. Rewind any file.",
  );
  try {
    const sb = good();
    sb.scenes = [
      withScreen(ctaScene(), {
        trunk: "main",
        branches: [{ name: "review", label: "audit the logs" }],
        caption: "Zero bytes copied",
        rewindLabel: "Rewind any file",
      }),
    ];
    writeJSON(`${dir}/plan.json`, { stands: "for sb" }); // the export is stubbed: Python is tested on its own
    const planStoryboard = () => structuredClone(sb);
    const opts = { fromPlan: true, planStoryboard, log: () => {} };
    await assert.rejects(() => makeVideoScript(slug, opts), /isn't approved/);
    writeJSON(`${dir}/approval.json`, {
      approvedAt: "2026-01-01T00:00:00Z",
      hash: storyboardHash(sb),
    });
    const { script, meta } = await makeVideoScript(slug, opts);
    assert.equal(
      script.scenes[0].say,
      "Fork a drive without copying anything.",
    );
    assert.equal(meta.valid, true, meta.problems.join("\n"));
    assert.match(meta.writer, /approved plan/);
    sb.scenes[0].say = "Edited in the plan."; // the plan changed after approval
    await assert.rejects(
      () => makeVideoScript(slug, opts),
      /changed after it was approved/,
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("rounded shorthand is sourced; single UI words are not 'copied'; real copies still are", () => {
  const research = "498,213 items. Local engine shared state.";
  const ex = {
    rows: ["Synced", "Local Engine"],
    reply: "sheet ready in Chrome!",
  };
  const p = factProblems(
    {
      rows: ["Synced", "Local Engine"],
      reply: "498k items hydrated",
      cap: "10x faster, 41k files",
    },
    ex,
    research,
  );
  assert.ok(
    !p.some((x) => x.includes("498k") || x.includes('"498"')),
    p.join("\n"),
  );
  assert.ok(!p.some((x) => x.includes('"Synced"')), p.join("\n"));
  assert.ok(
    p.some((x) => x.includes('"10"')),
    p.join("\n"),
  ); // 10x is not in the research
  assert.ok(
    p.some((x) => x.includes('"41"')),
    p.join("\n"),
  ); // 41k is not a rounding of anything there
  assert.ok(
    !p.some((x) => x.includes("Local Engine")),
    "it is in the research, so fine",
  );
  assert.ok(
    factProblems({ reply: "sheet ready in Chrome!" }, ex, research).some((x) =>
      x.includes("copied"),
    ),
  );
});

test("fixEnums: invented style values fall back, other scenes untouched", async () => {
  const { fixEnums } = await import("./compose.mjs");
  assert.deepEqual(
    fixEnums(
      { line: "x", tone: "clean" },
      { type: "tile-line", tone: "paper" },
    ),
    { line: "x", tone: "paper" },
  );
  assert.deepEqual(
    fixEnums({ lines: ["x"], layout: "diagonal" }, { type: "object-line" }),
    { lines: ["x"] },
  );
  assert.deepEqual(fixEnums({ layout: "phone" }, { type: "clip" }), {
    layout: "phone",
  });
});

test("currencyFirst: a currency unit becomes a prefix, other units stay", async () => {
  const { currencyFirst } = await import("./compose.mjs");
  assert.deepEqual(
    currencyFirst({
      value: 0,
      unit: "$",
      stats: [
        { label: "Plan", value: 9, unit: "€" },
        { label: "Memory", value: 8, unit: "GB" },
        { label: "Saved", value: 40, unit: "%" },
      ],
    }),
    {
      value: 0,
      prefix: "$",
      stats: [
        { label: "Plan", value: 9, prefix: "€" },
        { label: "Memory", value: 8, unit: "GB" },
        { label: "Saved", value: 40, unit: "%" },
      ],
    },
  );
});

test("polish: opener title has no button, pauses by position, one object style, zoomed branch graph", async () => {
  const { polish, OBJECT_STYLE } = await import("./compose.mjs");
  const s = polish({
    scenes: [
      {
        type: "end-card",
        say: "Acme. Work that never waits.",
        cta: "Go",
        pauseAfterSec: 2.2,
      },
      {
        type: "object-line",
        say: "Never miss a beat again today.",
        lines: ["Never miss"],
        pauseAfterSec: 2,
        objectAiImage: {
          prompt: "a rusty metal alarm clock, photoreal, dark",
          outName: "x",
        },
      },
      {
        type: "branch-graph",
        say: "Fork it without copying anything at all.",
        branches: [{ name: "a" }],
      },
      {
        type: "end-card",
        say: "Get started today with Acme.",
        cta: "Get started",
      },
    ],
  });
  assert.equal(s.scenes[0].cta, undefined);
  assert.ok(
    s.scenes[0].pauseAfterSec <= 1,
    `opener pause ${s.scenes[0].pauseAfterSec}`,
  );
  assert.ok(s.scenes[1].pauseAfterSec <= 0.6);
  assert.equal(
    s.scenes[1].objectAiImage.prompt,
    `an alarm clock, ${OBJECT_STYLE}`,
  );
  assert.equal(s.scenes[1].objectAiImage.cutout, true);
  assert.equal(s.scenes[2].zoom, 1.12);
  assert.equal(s.scenes[3].cta, "Get started");
  assert.ok(s.scenes[3].pauseAfterSec >= 2.2);
});

test("storyboard check: the same scene more than twice is an error", async () => {
  const { checkStoryboard } = await import("./storyboard.mjs");
  const scene = (id, scene) => ({
    id,
    say: "Agents share one live filesystem today.",
    shows: "x",
    proves: "y",
    scene,
    fit: "template",
  });
  const sb = {
    findings: {},
    story: {},
    scenes: [
      scene(1, "end-card"),
      scene(2, "tile-line"),
      scene(3, "tile-line"),
      scene(4, "tile-line"),
    ],
  };
  const { errors } = checkStoryboard(sb, {}, null);
  assert.ok(
    errors.some((e) => e.includes('"tile-line" is used 3 times')),
    errors.join("\n"),
  );
});

test("polish: neighbours never share a tone, object-lines alternate, closer gets the story CTA", async () => {
  const { polish } = await import("./compose.mjs");
  const ol = (say) => ({
    type: "object-line",
    say,
    lines: ["x"],
    tone: "paper",
    layout: "center",
    motion: "swing",
  });
  const s = polish(
    {
      scenes: [
        ol("One two three four five."),
        ol("Six seven eight nine ten."),
        { type: "tile-line", say: "a b c d e f", line: "x", tone: "paper" },
        { type: "end-card", say: "Try it free today.", name: "Acme" },
      ],
    },
    { cta: "Try Acme free. No card needed." },
  );
  for (let i = 1; i < s.scenes.length; i++)
    assert.notEqual(s.scenes[i].tone, s.scenes[i - 1].tone);
  assert.notEqual(s.scenes[0].layout, s.scenes[1].layout);
  assert.notEqual(s.scenes[0].motion, s.scenes[1].motion);
  assert.equal(s.scenes[3].cta, "Try Acme free");
});

test("storyboard check: branch-graph only for forks/versions; the hook names the product", async () => {
  const { checkStoryboard } = await import("./storyboard.mjs");
  const sc = (id, scene, say, screen) => ({
    id,
    say,
    shows: "x",
    proves: "y",
    scene,
    fit: "template",
    screen,
  });
  const sb = {
    findings: {},
    story: {},
    scenes: [
      sc(1, "type-sky", "Dreading tax season this year?", {
        line: "Dreading tax season?",
      }),
      sc(2, "branch-graph", "Work offline and sync when online."),
    ],
  };
  const { warnings } = checkStoryboard(sb, {}, null);
  assert.ok(
    warnings.some((w) => w.includes("branch-graph")),
    warnings.join("\n"),
  );
  assert.ok(
    warnings.some((w) => w.includes("{chip}")),
    warnings.join("\n"),
  );
});

test("brandNameOf: a product given as text is named from its first sentence", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const os = await import("node:os");
  const { brandNameOf } = await import("./compose.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "brand-"));
  fs.writeFileSync(
    path.join(dir, "project.json"),
    JSON.stringify({
      product: {
        url: "",
        info: "Acme Ledger is a local-first expense tracker.",
      },
    }),
  );
  assert.equal(brandNameOf("ledger-demo", dir), "Acme Ledger");
  fs.writeFileSync(
    path.join(dir, "project.json"),
    JSON.stringify({
      brand: "Northwind",
      product: { url: "", info: "it tracks things" },
    }),
  );
  // A lowercase word before the verb: "Acme studio turns…" → "Acme".
  fs.writeFileSync(
    path.join(dir, "project.json"),
    JSON.stringify({
      product: { url: "", info: "Lumic studio turns a link into a video." },
    }),
  );
  assert.equal(brandNameOf("lumic-run1", dir), "Lumic");
  // An ordinary sentence is not a name: "The app helps…" → research title or slug.
  for (const info of [
    "The app helps you track spending.",
    "This tool lets teams ship.",
    "Our studio turns links into video.",
  ]) {
    fs.writeFileSync(
      path.join(dir, "project.json"),
      JSON.stringify({ product: { url: "", info } }),
    );
    assert.equal(brandNameOf("lumic-run1", dir), "lumic-run1", info);
  }
});

test("end card: the writer's name beats the folder name; a button that repeats the tagline and a name too wide for the frame are problems", () => {
  tempProject((slug) => {
    const endCard = (screen) =>
      withScreen(
        {
          id: 1,
          say: "Ship videos on your own laptop.",
          shows: "the product name and a button",
          proves: "it is free",
          scene: "end-card",
          fit: "template",
          newSceneNeed: "",
        },
        screen,
      );
    const sb = good();
    sb.story = { ...sb.story, cta: "Ship videos fast" };
    sb.scenes = [
      endCard({ name: "Lumic", tagline: "Ship videos fast", tone: "mist" }),
    ];
    const research = "Lumic. Ship videos fast.";
    const r = checkRenderable(slug, sb, { sources: { P1: research } });
    const script = JSON.parse(
      fs.readFileSync(`${projectDir(slug)}/video.preview.json`, "utf8"),
    );
    assert.equal(script.scenes[0].name, "Lumic");
    assert.equal(script.brand.name, "Lumic");
    assert.ok(
      r.perScene[0].some((p) => p.includes("button")),
      r.perScene[0].join("\n"),
    );
    assert.ok(!r.perScene[0].some((p) => p.includes("too wide")));

    sb.scenes = [
      endCard({
        name: "Lumic Extraordinary Studio",
        tagline: "Videos on your laptop",
        tone: "mist",
      }),
    ];
    const wide = checkRenderable(slug, sb, {
      sources: { P1: "Lumic Extraordinary Studio. Videos on your laptop." },
    });
    assert.ok(
      wide.perScene[0].some((p) => p.includes("too wide")),
      wide.perScene[0].join("\n"),
    );
  });
});

test("coreProblems: the core promise must come early, get enough narration and return in the closer", async () => {
  const { coreProblems } = await import("./storyboard.mjs");
  const sc = (role, say) => ({ role, say });
  const bad = {
    story: { corePromise: "Infinite space on any computer" },
    scenes: [
      sc("hook", "Out of room again on this laptop?"),
      sc("support", "Agents share one live drive in milliseconds."),
      sc("support", "Fork a drive for every agent."),
      sc("support", "Revert any file instantly."),
      sc("core", "Zero bytes on disk."),
      sc("cta", "Apply for access today."),
    ],
  };
  const p = coreProblems(bad);
  assert.ok(
    p.some((x) => x.includes("first appears in scene 5")),
    p.join("\n"),
  );
  assert.ok(
    p.some((x) => x.includes("% of the narration")),
    p.join("\n"),
  );
  assert.ok(
    p.some((x) => x.includes("closer")),
    p.join("\n"),
  );
  const good = {
    story: { corePromise: "Infinite space on any computer" },
    scenes: [
      sc("hook", "Out of room again?"),
      sc("core", "SpaceFS gives any computer infinite space."),
      sc("core", "A forty eight gigabyte video uses zero bytes on disk."),
      sc("support", "Agents share one drive."),
      sc("cta", "Infinite space on any computer. Apply for access."),
    ],
  };
  assert.deepEqual(coreProblems(good), []);
  assert.deepEqual(coreProblems({ scenes: [{ say: "old storyboard" }] }), []);
  // A format with beats decides what each scene says, so the 35% share rule doesn't apply; launch keeps it.
  const { loadFormat } = await import("./formats.mjs");
  const share = (f) =>
    coreProblems(bad, f).some((x) => x.includes("% of the narration"));
  assert.equal(share(loadFormat("moment")), false);
  assert.equal(share(loadFormat("launch")), true);
  const { checkStoryboard } = await import("./storyboard.mjs");
  const warns = (f) =>
    checkStoryboard(bad, {}, null, f).warnings.some((x) =>
      x.includes("% of the narration"),
    );
  assert.equal(warns(loadFormat("moment")), false);
  assert.equal(warns(loadFormat("launch")), true);
});

// ---- copy budgets, copy lint and the copy-edit gate ----
import {
  budgetGap,
  copyBudget,
  copyLint,
  narrationSec,
  rawNumbers,
  SCENE_MIN_SEC,
  SCENE_OVERHEAD_SEC,
  WORDS_PER_SEC,
} from "./copy.mjs";
import {
  applyCopy,
  budgetFor,
  copyEditPass,
  copyMetrics,
  judgeCopyEdit,
} from "./copyedit.mjs";
import { numberSourced } from "./storyboard.mjs";

// The edited, accepted copy of a 36 s launch video: the quality bar.
const AGENCY = [
  "Out of disk space. Again?",
  "Meet SpaceFS. Infinite space on any computer.",
  "This video is 48.6 gigabytes. On your disk? Zero bytes.",
  "Your files live in object storage, streamed only when you open them.",
  "It mounts like a regular drive, so your apps just work.",
  "Footage, CAD models, datasets. Open terabytes without filling your disk.",
  "Built for agents too: every machine shares one live drive.",
  "Fork a drive per agent without copying a file, and rewind any file in time.",
  "SpaceFS. Infinite space on any computer. Apply for access.",
];
const ROLES = [
  "hook",
  "core",
  "core",
  "core",
  "core",
  "support",
  "support",
  "support",
  "cta",
];
const copySb = (lines = AGENCY) => ({
  ...good(),
  story: {
    corePromise: "Infinite space on any computer",
    message: "m",
    hook: "h",
    arc: ["a"],
    cta: "Apply for access",
    format: "16:9",
    targetSec: 36,
  },
  scenes: lines.map((say, i) => ({
    id: i + 1,
    role: ROLES[i],
    say,
    shows: `shot ${i + 1}`,
    proves: "p",
    scene: "tile-line",
    fit: "template",
    newSceneNeed: "",
  })),
});
const COPY_SRC = {
  P1: "Infinite space on any computer. A003_C001_4K.mov: 48,601,234,688 bytes, zero bytes on disk. Object storage, streamed on open. Mounts like a drive. Footage, CAD models, datasets, terabytes. Agents share one live drive. Fork a drive per agent; rewind any file. Apply for access.",
};

test("copy budget follows the reference's words per scene, with a hard cap and a ±15% window", () => {
  const b = copyBudget(styleBrief(REF), 36, {
    scenes: 9,
    cta: "Apply for access",
  });
  assert.equal(b.wordsPerScene, 13); // REF: 101 words over 8 scenes
  assert.equal(b.maxWords, 16); // 1.6 × 13 = 21, capped
  assert.equal(b.minSec, 30.6);
  assert.equal(b.maxSec, 41.4);
  assert.equal(b.closerMaxWords, 13);
  const noRef = copyBudget(null, 36, { scenes: 9 });
  assert.equal(noRef.wordsPerScene, 9); // (36 - 9 × 0.6) × 2.6 / 9
  assert.equal(noRef.maxWords, 15);
});

test("copy lint: agency-grade copy is clean", () => {
  const sb = copySb();
  assert.deepEqual(copyLint(sb), []);
  assert.equal(
    budgetGap(sb, copyBudget(null, 36, { scenes: 9, cta: "Apply for access" })),
    0,
  );
  assert.ok(
    !checkStoryboard(sb, COPY_SRC).warnings.some(
      (w) => w.startsWith("copy:") || w.includes("48.6"),
    ),
  );
});

test("copy lint: long lines, filler, raw numbers, repeats, a long hook, a closer without the CTA, the length", () => {
  const sb = copySb([
    "Are you tired of constantly running out of disk space on your laptop?",
    "Meet SpaceFS, a powerful filesystem that allows you to seamlessly get infinite space on any computer you own today.",
    "This video is 48,601,234,688 bytes but zero bytes on your disk.",
    "Your files live in object storage and stream on demand.",
    "Zero bytes on your disk, even for terabytes of footage.",
    "Footage, CAD models, datasets.",
    "Built for agents too.",
    "Fork a drive per agent.",
    "SpaceFS. Infinite space on any computer.",
  ]);
  sb.scenes[6].screen = {
    line: "498213 files",
    tiles: [{ name: "Built for agents too", note: "x" }],
  };
  sb.scenes[5].screen = { line: "Footage, CAD models, datasets." };
  const kinds = (k) => copyLint(sb).filter((p) => p.kind === k);
  assert.deepEqual(
    kinds("hook").map((p) => p.scene),
    [1],
  );
  assert.deepEqual(
    kinds("long-scene").map((p) => p.scene),
    [2],
  );
  assert.match(
    kinds("filler")[0].message,
    /powerful.*that allows you to.*seamlessly/,
  );
  assert.deepEqual(
    kinds("raw-number").map((p) => p.scene),
    [3, 7],
  );
  assert.deepEqual(
    kinds("repeat").map((p) => p.message),
    ['scene 5: repeats "zero bytes on" from scene 3: one fact, one scene'],
  );
  assert.ok(
    kinds("closer").some((p) => p.message.includes("Apply for access")),
  );
  assert.deepEqual(
    kinds("screen-echo"),
    [],
    "four words or fewer may be shown as spoken",
  );
  sb.scenes[5].say = "Footage, CAD models and datasets, all open at once.";
  sb.scenes[5].screen = {
    line: "Footage, CAD models and datasets, all open at once.",
  };
  assert.deepEqual(
    kinds("screen-echo").map((p) => p.scene),
    [6],
  );
  assert.ok(
    checkStoryboard(sb, COPY_SRC).warnings.some((w) =>
      w.startsWith("copy: scene 2: filler"),
    ),
  );
  const long = copySb(AGENCY.map((l) => `${l} ${l}`));
  assert.ok(
    copyLint(long).some(
      (p) => p.kind === "length" && p.message.includes("36 s target"),
    ),
    JSON.stringify(copyLint(long)),
  );
  assert.ok(narrationSec(long) > 41.4);
});

test("raw numbers and human units", () => {
  assert.deepEqual(rawNumbers("48,601,234,688 bytes and 2048 bytes"), [
    "48,601,234,688 bytes",
    "2048 bytes",
  ]);
  assert.deepEqual(rawNumbers("498213 files, 12,000 users, 48.6 GB, 2026"), [
    "498213",
  ]);
  const research =
    "a003_c001_4k.mov: 48601234688 bytes. 498213 items. 41.86 gb";
  assert.ok(numberSourced({ digits: "48.6", unit: "gigabytes" }, research));
  assert.ok(numberSourced({ digits: "498", unit: "k" }, research));
  assert.ok(numberSourced({ digits: "41.86", unit: "gb" }, research));
  assert.ok(!numberSourced({ digits: "49.6", unit: "gigabytes" }, research));
  assert.ok(!numberSourced({ digits: "48.6", unit: "seconds" }, research));
});

const VERBOSE = [
  "Are you tired of constantly running out of disk space on your laptop?",
  "Meet SpaceFS, the filesystem that simply gives you infinite space on any computer you own.",
  "This video is 48,601,234,688 bytes, but it takes up zero bytes on your disk.",
  "Your files live in object storage and are streamed only when you open them up.",
  "It mounts like a regular drive, so all of your apps just work like they always have.",
  "Footage, CAD models and datasets: open terabytes without ever filling up your disk again.",
  "It is built for agents too, so every machine shares one single live drive.",
  "Fork a drive per agent without copying a file, and rewind any file back in time.",
  "SpaceFS. Infinite space on any computer. Apply for access.",
];
const reply = (lines) =>
  JSON.stringify({ scenes: lines.map((say, i) => ({ id: i + 1, say })) });

test("copy-edit gate: a tighter, sourced edit is kept", () => {
  const v = judgeCopyEdit(copySb(VERBOSE), copySb(AGENCY), {
    sources: COPY_SRC,
  });
  assert.equal(v.accept, true, v.reasons.join("; "));
  assert.ok(v.after.words < v.before.words);
  assert.ok(v.after.lint < v.before.lint);
});

test("copy-edit gate: invented numbers, a lost core promise, emptied lines or no improvement are rejected", () => {
  const before = copySb(VERBOSE);
  const invented = judgeCopyEdit(
    before,
    copySb(
      AGENCY.map((l, i) =>
        i === 3 ? "Files stream 10x faster from object storage." : l,
      ),
    ),
    { sources: COPY_SRC },
  );
  assert.equal(invented.accept, false);
  assert.ok(
    invented.reasons.some((r) => r.includes("new numbers") && r.includes("10")),
    invented.reasons.join("; "),
  );
  const lost = judgeCopyEdit(
    before,
    copySb(AGENCY.map((l, i) => (i === 8 ? "Apply for access." : l))),
    { sources: COPY_SRC },
  );
  assert.equal(lost.accept, false);
  assert.ok(
    lost.reasons.some((r) => r.includes("core-promise")),
    lost.reasons.join("; "),
  );
  const same = judgeCopyEdit(before, copySb(VERBOSE), { sources: COPY_SRC });
  assert.deepEqual(same.reasons, ["no measurable improvement"]);
  const emptied = judgeCopyEdit(
    before,
    copySb(AGENCY.map((l, i) => (i === 4 ? "" : l))),
    { sources: COPY_SRC },
  );
  assert.ok(
    emptied.reasons.some((r) => r.includes("storyboard errors")),
    emptied.reasons.join("; "),
  );
});

// A made-up "Lumic" reel on the moment format: 20 words, about 10 s for a 20 s target.
const momentSb = (call = "Six!") => ({
  story: { targetSec: 20, cta: "" },
  scenes: [
    { id: 1, beat: "stakes", say: "Last ball, four runs to win." },
    { id: 2, beat: "result", part: "call", say: call },
    {
      id: 3,
      beat: "result",
      part: "follow",
      say: "Textbook drive, clean over long off.",
    },
    {
      id: 4,
      beat: "ask",
      say: "Could you clear that rope?",
    },
  ],
});

test("copy budget follows the story format's length and slot limits; launch keeps today's", () => {
  const moment = loadFormat("moment");
  const b = budgetFor(momentSb(), null, moment);
  assert.equal(b.minSec, 10);
  assert.equal(b.maxSec, 20);
  const m = copyMetrics(momentSb(), { format: moment });
  assert.equal(m.gap, 0, m.problems.join("; ")); // a 1-word call and short stakes (its dur_sec keeps it to 6 words) are fine
  assert.ok(
    !m.problems.some((p) => /narration|words;|hook is/.test(p)),
    m.problems.join("; "),
  );
  assert.equal(
    copyMetrics(momentSb("Six, what a shot"), { format: moment }).gap,
    2, // a call is 1-2 words
  );
  assert.deepEqual(
    budgetFor(momentSb(), null, loadFormat("launch")),
    budgetFor(momentSb(), null),
  );
  assert.ok(copyMetrics(momentSb()).gap > 0); // 10 s is under today's 17-23 s window
});

test("copy-edit gate says under when the edit is further under the length", () => {
  const shorter = momentSb();
  shorter.scenes[2].say = "Textbook.";
  const v = judgeCopyEdit(momentSb(), shorter);
  const r = v.reasons.find((x) => x.includes("further from the budget"));
  assert.ok(r?.includes("under") && !r.includes("over"), v.reasons.join("; "));
});

test("applyCopy changes only voice lines, by id; ids, roles, scenes and screens stay", () => {
  const sb = copySb(VERBOSE);
  sb.scenes[2].screen = {
    line: "Zero bytes",
    tiles: [{ name: "A003_C001_4K.mov", note: "48.6 GB" }],
  };
  sb.scenes[2].screenKey = "k";
  const out = applyCopy(sb, {
    scenes: [
      { id: 3, say: "48.6 gigabytes. Zero bytes on disk." },
      { id: 99, say: "ignored" },
      { id: 4, say: "  " },
      { id: 5, role: "cta", scene: "end-card", say: "Mounts like a drive." },
    ],
  });
  assert.equal(out.scenes[2].say, "48.6 gigabytes. Zero bytes on disk.");
  assert.equal(
    out.scenes[3].say,
    VERBOSE[3],
    "an empty line keeps the original",
  );
  assert.equal(out.scenes[4].say, "Mounts like a drive.");
  assert.equal(out.scenes[4].role, "core");
  assert.equal(out.scenes[4].scene, "tile-line");
  assert.deepEqual(out.scenes[2].screen, sb.scenes[2].screen);
  assert.equal(out.scenes[2].screenKey, "k");
  assert.equal(out.scenes.length, 9);
  assert.equal(sb.scenes[2].say, VERBOSE[2], "the input is not changed");
  assert.throws(() => applyCopy(sb, { lines: [] }), /no scenes/);
});

test("copyEditPass: calls the editor only when needed and keeps the original when the gate says no", async () => {
  const calls = [];
  const llm = (lines) => async (system, prompt) => {
    calls.push(prompt);
    return reply(lines);
  };
  const kept = await copyEditPass(copySb(VERBOSE), {
    sources: COPY_SRC,
    llm: llm(AGENCY),
  });
  assert.equal(kept.accepted, true);
  assert.deepEqual(
    kept.storyboard.scenes.map((s) => s.say),
    AGENCY,
  );
  assert.equal(calls.length, 1, "clean after one round: no second call");
  assert.match(calls[0], /48,601,234,688 bytes/);
  assert.match(calls[0], /PROBLEMS TO FIX/);

  calls.length = 0;
  const original = copySb(VERBOSE);
  const invented = AGENCY.map((l, i) =>
    i === 2 ? "This video is 99 gigabytes." : l,
  );
  const bad = await copyEditPass(original, {
    sources: COPY_SRC,
    llm: llm(invented),
  });
  assert.equal(bad.accepted, false);
  assert.equal(bad.storyboard, original);
  assert.equal(calls.length, 2, "one retry, then give up");
  assert.ok(
    bad.rounds[0].reasons.some((r) => r.includes("99")),
    bad.rounds[0].reasons.join("; "),
  );
  assert.match(
    calls[1],
    /YOUR LAST EDIT WAS REJECTED[\s\S]*99[\s\S]*This video is 99 gigabytes/,
  );

  // The retry carries the failures; a fixed second answer is kept.
  let n = 0;
  const fixed = await copyEditPass(copySb(VERBOSE), {
    sources: COPY_SRC,
    llm: async () => reply(n++ ? AGENCY : invented),
  });
  assert.equal(fixed.accepted, true);
  assert.deepEqual(
    fixed.storyboard.scenes.map((s) => s.say),
    AGENCY,
  );
  assert.deepEqual(
    fixed.rounds.map((v) => v.accept),
    [false, true],
  );

  const broken = await copyEditPass(copySb(VERBOSE), {
    sources: COPY_SRC,
    llm: async () => "not json",
  });
  assert.equal(broken.accepted, false);
  assert.equal(broken.rounds.length, 2);
  assert.match(broken.rounds[0].reasons[0], /edit failed/);

  calls.length = 0;
  const clean = await copyEditPass(copySb(AGENCY), {
    sources: COPY_SRC,
    llm: llm(VERBOSE),
  });
  assert.equal(calls.length, 0);
  assert.equal(clean.accepted, false);
});

test("the LOOK rule asks for the type-sky opener only in the metaphor look", async () => {
  const { lookRule } = await import("./draft.mjs");
  assert.match(lookRule("metaphor"), /type-sky/);
  assert.doesNotMatch(lookRule("cloud-os"), /type-sky|end-card|object-line/);
  assert.match(
    lookRule("cloud-os"),
    /Name the product on screen in the first scene/,
  );
});

test("end-card always shows the product name; copied text backed by this product's line passes", async () => {
  const { polish, factProblems: fp } = await import("./compose.mjs");
  const s = polish(
    {
      scenes: [
        { type: "type-sky", line: "x", say: "x" },
        { type: "end-card", name: "Identity", tagline: "t", say: "Apply." },
      ],
    },
    { cta: "Apply", brand: "Acme Cloud" },
  );
  assert.equal(s.scenes[1].name, "Acme Cloud");
  const ex = { branches: [{ name: "agent-1" }], caption: "0 bytes copied" };
  assert.deepEqual(
    fp(
      {
        say: "Fork a drive per agent without copying data.",
        branches: [{ name: "agent-1" }],
        caption: "0 bytes copied",
      },
      ex,
      "zero bytes of local disk",
    ),
    [],
  );
  assert.ok(
    fp(
      { say: "Plan your week.", caption: "Prospect Pipeline" },
      { caption: "Prospect Pipeline" },
      "a calendar app",
    ).some((x) => x.includes("copied")),
  );
});

test("two end-cards in a row are a story problem", async () => {
  const { coreProblems: cp } = await import("./storyboard.mjs");
  const sb = {
    story: { corePromise: "infinite space" },
    scenes: [
      {
        scene: "type-sky",
        role: "core",
        say: "Infinite space on any computer.",
      },
      { scene: "end-card", role: "core", say: "Acme. Infinite space." },
      { scene: "end-card", role: "cta", say: "Apply for access." },
    ],
  };
  assert.ok(cp(sb).some((p) => p.includes("both end-cards")));
});

test("branch-graph rewinds only when its own line talks about going back", async () => {
  const { polish } = await import("./compose.mjs");
  const mk = (say) =>
    polish({
      scenes: [
        { type: "type-sky", line: "x", say: "x" },
        { type: "branch-graph", say, rewindLabel: "revert any file" },
      ],
    }).scenes[1];
  assert.equal(
    mk("Fork a drive per agent. Land the work you want.").rewindLabel,
    undefined,
  );
  assert.equal(
    mk("Fork a drive, and rewind any file in time.").rewindLabel,
    "revert any file",
  );
});

test("button text is cut at a word and never ends on a dangling word", async () => {
  const { buttonText } = await import("./compose.mjs");
  assert.equal(
    buttonText("Star NollaFrame on GitHub to get started today."),
    "Star NollaFrame on GitHub",
  );
  assert.equal(buttonText("Apply for access."), "Apply for access");
});

test("library: every file listed and complete; objects match by what they are, never near misses", async () => {
  const { checkLibrary, findObject } = await import("./library.mjs");
  assert.deepEqual(checkLibrary(), []);
  assert.equal(findObject("a cardboard box")?.id, "box");
  assert.equal(findObject("two padlocks")?.id, "padlock");
  assert.equal(findObject("Folders")?.id, "folder");
  assert.equal(findObject("an external hard drive")?.id, "external-drive");
  assert.equal(findObject("a box with a rocket bursting out"), null);
  assert.equal(findObject("data storage"), null); // a theme tag, not what the object is
  assert.equal(findObject("an alarm clock"), null);
});

test("library add: a refused object leaves no file behind", async () => {
  const { addItem, checkLibrary, LIBRARY } = await import("./library.mjs");
  const id = `test-${process.pid}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "library-"));
  const file = path.join(dir, `${id}.png`);
  const copy = path.join(LIBRARY, "objects", `${id}.png`);
  fs.writeFileSync(file, "png");
  try {
    assert.throws(
      () =>
        addItem({ file, kind: "objects", about: "A bell.", license: "MIT" }),
      /--names is required/,
    );
    assert.equal(fs.existsSync(copy), false);
    assert.deepEqual(checkLibrary(), []);
  } finally {
    fs.rmSync(copy, { force: true });
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("polish reuses a library object instead of generating it (and can be told not to)", async () => {
  const { polish } = await import("./compose.mjs");
  const scene = () => ({
    type: "object-line",
    say: "Everything lands in one box today.",
    lines: ["One box"],
    objectAiImage: { prompt: "a cardboard box, glossy", outName: "x" },
  });
  const s = polish({ scenes: [scene()] });
  assert.equal(s.scenes[0].objectImage, "library/objects/box.png");
  assert.equal(s.scenes[0].objectAiImage, undefined);
  const off = polish({ scenes: [scene()] }, { useLibrary: false });
  assert.equal(off.scenes[0].objectImage, undefined);
  assert.ok(off.scenes[0].objectAiImage.prompt.startsWith("a cardboard box, "));
});

test("brand kit: colours, fonts and logo candidates from a page", async () => {
  const k = await import("../brand/brand-kit.mjs");
  const css =
    ":root{--color-primary:#7C3AED;--text:#0F172A} a{color:#2563eb} a:hover{color:#2563eb} body{font-family:'Manrope',system-ui,sans-serif} code{font-family:'Fira Code',monospace} h1{font-family:\"Manrope\"}";
  const { named, used } = k.cssColors(css);
  assert.deepEqual(named, [{ hex: "#7C3AED", from: "--color-primary" }]);
  assert.equal(used[0].hex, "#2563EB");
  assert.deepEqual(k.cssFonts(css), ["Manrope", "Fira Code"]);
  assert.equal(k.closestFont("Manrope"), "Plus Jakarta Sans");
  assert.equal(k.closestFont("Fira Code"), "JetBrains Mono");
  assert.equal(k.closestFont("Playfair Display"), "Instrument Serif");
  assert.equal(k.closestFont("Inter"), "Inter");

  const vivid = k.pickColors({
    named,
    used,
    screens: [{ hex: "#FAFAFA", from: "screens" }],
  });
  assert.equal(vivid.accent.hex, "#7C3AED");
  assert.equal(vivid.background.hex, "#FAFAFA");
  assert.equal(vivid.mono, false);
  const mono = k.pickColors({ used: [{ hex: "#111111" }, { hex: "#EDEDED" }] });
  assert.equal(mono.mono, true);
  assert.equal(mono.ink.hex, "#111111");
  assert.equal(
    k.pickColors({ given: ["#FF5500"], named }).accent.hex,
    "#FF5500",
  );

  const html =
    '<head><link rel="apple-touch-icon" href="/apple.png"><link rel="icon" href="/favicon.ico"></head><header><a href="/" class="brand"><svg viewBox="0 0 240 60"><path d="M0 0h10v10z"/></svg></a></header><img class="partner-logo" src="https://other.example/x.png">';
  const c = k.logoCandidates(html, "https://acme.example/");
  assert.equal(c[0].kind, "svg");
  assert.equal(k.svgAspect(c[0].svg), 4);
  assert.ok(c.some((x) => x.url === "https://acme.example/apple.png"));
  assert.equal(k.brandKey("Acme Ledger!"), "acme-ledger");
});

test("mobile apps: phone-screen must name a FOOTAGE id; the writer is told the list; badges go on the closer", async () => {
  const { footageProblems } = await import("./storyboard.mjs");
  const { footageText } = await import("./draft.mjs");
  const { applyAppProject, screenKey } = await import("./compose.mjs");
  const footage = [
    {
      id: "F1",
      file: "x/home.png",
      shows: "Home screen with the next period",
      abs: "x",
    },
  ];
  const sb = {
    scenes: [
      { id: 1, scene: "phone-screen", shows: "home", footage: "F9" },
      { id: 2, scene: "type-sky", shows: "a question" },
    ],
  };
  assert.equal(footageProblems(sb, footage).length, 1);
  assert.match(footageProblems(sb, [])[0], /has none/);
  sb.scenes[0].footage = "F1";
  assert.deepEqual(footageProblems(sb, footage), []);
  assert.match(footageText(footage), /F1: Home screen/);
  assert.equal(footageText([]), "");
  // A different footage item is a different screen (recomposed), the same one keeps it.
  assert.notEqual(
    screenKey({ scene: "phone-screen", shows: "a", footage: "F1" }),
    screenKey({ scene: "phone-screen", shows: "a", footage: "F2" }),
  );
  assert.equal(screenKey({ scene: "type-sky", shows: "a" }), "type-sky|a");
  const script = {
    scenes: [
      { type: "phone-screen" },
      { type: "end-card", cta: "Get it free" },
    ],
  };
  applyAppProject(
    script,
    { footage: "f.json", stores: ["google-play", "app-store"] },
    { ink: "#0D164B" },
  );
  assert.deepEqual(script.scenes[1].stores, ["google-play", "app-store"]);
  assert.equal(script.scenes[1].tone, "brand");
  // Not an app project: untouched (the gold path).
  const plain = { scenes: [{ type: "end-card", cta: "Go" }] };
  applyAppProject(plain, {}, { ink: "#000" });
  assert.equal(plain.scenes[0].stores, undefined);
  assert.equal(plain.scenes[0].tone, undefined);
});

test("the before-after scene takes two short lists, the second never longer than the first", async () => {
  const { validate } = await import("./compose.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "before-after-"));
  const file = path.join(dir, "video.json");
  const errors = (change) => {
    const sample = sceneExamples()["before-after"];
    const scenes = [{ ...sample, say: "Two steps, not six.", ...change }];
    fs.writeFileSync(file, JSON.stringify({ scenes }));
    return validate(file).errors.length;
  };
  const steps = (n) => Array.from({ length: n }, (_, i) => `Step ${i + 1}`);
  try {
    assert.equal(errors({}), 0);
    assert.equal(errors({ before: steps(12), after: steps(5) }), 0);
    for (const bad of [
      { before: steps(13) },
      { before: ["Only one"], after: ["One"] },
      { before: steps(2), after: steps(3) },
      { after: ["An item far too long to fit its card"] },
      { line: "One two three four five six seven eight" },
      { afterLabel: "" },
    ])
      assert.equal(errors(bad), 1, JSON.stringify(bad));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("catalog: phone-screen is listed with an example", () => {
  const entry = CATALOG.scenes.find((s) => s.id === "phone-screen");
  assert.ok(entry && entry.family === "app" && entry.minSec > 0);
  assert.equal(sceneExamples()["phone-screen"].type, "phone-screen");
});

test("avoid list: whole phrases, any case; footage used once and described alone", async () => {
  const { avoidHits, avoidProblems, footageProblems } =
    await import("./storyboard.mjs");
  assert.deepEqual(
    avoidHits("It is NEVER SENT anywhere. No ads.", [
      "never sent",
      "ads",
      "accurate",
    ]),
    ["never sent", "ads"],
  );
  assert.deepEqual(avoidHits("Loads fast, reads well", ["ads", "ad"]), []);
  assert.equal(
    avoidProblems({ scenes: [{ id: 1, say: "Accurate predictions." }] }, [
      "accurate",
    ]).length,
    1,
  );
  const footage = [
    { id: "F1", shows: "home" },
    { id: "F2", shows: "profile" },
  ];
  const sb = {
    scenes: [
      {
        id: 1,
        scene: "phone-screen",
        footage: "F1",
        shows: "F1 home and F9 policy",
      },
      { id: 2, scene: "phone-screen", footage: "F1", shows: "home again" },
    ],
  };
  const p = footageProblems(sb, footage);
  assert.ok(p.some((x) => /mentions F9/.test(x)));
  assert.ok(p.some((x) => /already shown in scene 1/.test(x)));
});

import { formatterFor } from "../dev/format-touched.mjs";

test("format hook picks the formatter CI checks each file with", () => {
  assert.equal(formatterFor("src/Root.tsx")[1][0], "prettier");
  assert.equal(formatterFor("scripts/studio/review.mjs")[1][0], "prettier");
  assert.deepEqual(formatterFor("studio_api/models.py")[1].slice(-2), [
    "format",
    "studio_api/models.py",
  ]);
  assert.equal(formatterFor("docs/plan.md"), null); // not checked by CI, so left alone
  assert.equal(formatterFor("pipeline/voice.py"), null); // ruff only covers studio_api/ and tests/
});

import { extractJson } from "./json.mjs";

test("extractJson finds JSON in prose, fences and think blocks", () => {
  // The old compose.mjs regex /{[sS]*}/ only matched "{", "s" or "S" characters, so this reply failed.
  assert.deepEqual(
    extractJson('Sure! Here is the plan: {"scenes": [1, 2]} Hope it helps.'),
    { scenes: [1, 2] },
  );
  assert.deepEqual(extractJson('```json\n{"a": "x"}\n```'), { a: "x" });
  assert.deepEqual(
    extractJson('<think>maybe {"no": 1}</think>\n[{"edit": "b"}]'),
    [{ edit: "b" }],
  );
  assert.deepEqual(extractJson({ already: true }), { already: true });
  assert.throws(
    () => extractJson("I could not do that."),
    /no valid JSON: "I could not do that\."/,
  );
});

import http from "node:http";
import os from "node:os";
import path from "node:path";

test("writeJSON never leaves a half-written file", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "writejson-"));
  const p = path.join(dir, "storyboard.json");
  writeJSON(p, { v: 1 });
  writeJSON(p, { v: 2 });
  assert.deepEqual(JSON.parse(fs.readFileSync(p, "utf8")), { v: 2 });
  assert.throws(() => writeJSON(p, { v: 3n })); // fails before touching the file
  assert.deepEqual(JSON.parse(fs.readFileSync(p, "utf8")), { v: 2 });
  assert.deepEqual(fs.readdirSync(dir), ["storyboard.json"]); // no temp files left behind
});

import { hasNumber as hasNumberRaw } from "./storyboard.mjs";
import {
  researchText as researchTextRaw,
  unsourcedNumbers as unsourcedNumbersRaw,
} from "./numbers.mjs";

test("hasNumber treats every regex character in the number literally", () => {
  assert.equal(hasNumberRaw("ages 12) and up", "12)"), true); // used to throw: unmatched ")"
  assert.equal(hasNumberRaw("costs $9.99 a month", "$9.99"), true);
  assert.equal(hasNumberRaw("1x2 faster", "1+2"), false); // "+" is not a regex quantifier here
  assert.equal(hasNumberRaw("48.6 GB", "48.6"), true);
  assert.equal(hasNumberRaw("248 GB", "48"), false);
});

import { spawnSync } from "node:child_process";

test("check.mjs lists spoken numbers the research doesn't contain", () => {
  const repo = path.resolve(import.meta.dirname, "..", "..");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "check-"));
  fs.cpSync(
    path.join(repo, "tests", "fixtures", "tally-demo"),
    path.join(dir, "tally-demo"),
    { recursive: true },
  );
  const sb = JSON.parse(
    fs.readFileSync(path.join(dir, "tally-demo", "storyboard.json"), "utf8"),
  );
  const check = (board) => {
    const r = spawnSync(
      process.execPath,
      [path.join(import.meta.dirname, "check.mjs"), "tally-demo"],
      {
        input: JSON.stringify(board),
        env: { ...process.env, STUDIO_PROJECTS_DIR: dir },
        encoding: "utf8",
      },
    );
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  assert.deepEqual(check(sb).unsourced, []);
  sb.scenes[0].say = "Tally saves 73 hours a year, about 2 seconds a receipt.";
  assert.deepEqual(check(sb).unsourced, [
    { scene: sb.scenes[0].id, text: "73" },
  ]);
  const facts = check(sb);
  assert.deepEqual(facts.words[0], { scene: sb.scenes[0].id, n: 11 });
  assert.ok(facts.est_sec > 0);
});

test("spans go to STUDIO_TRACE; Ollama stats become tokens and ms", async () => {
  const { span, llmSpan, llmErrorCode, stageSpan } =
    await import("./trace.mjs");
  assert.deepEqual(stageSpan("render", 9, 1), {
    stage: "render",
    ms: 9,
    ok: false,
    error_code: "STAGE_FAILED",
  });
  assert.equal(stageSpan("render", 9, 0).error_code, null);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "trace-"));
  const file = path.join(dir, "runs", "r1.trace.jsonl");
  span({ stage: "render", ms: 5 }, {}); // no STUDIO_TRACE: nothing written, no error
  span({ stage: "render", ms: 5 }, { STUDIO_TRACE: file });
  const done = {
    done: true,
    prompt_eval_count: 900,
    eval_count: 300,
    total_duration: 4_200_000_000,
    load_duration: 700_000_000,
  };
  span(llmSpan("qwen3:14b", done, 4300, null), { STUDIO_TRACE: file });
  const rows = fs
    .readFileSync(file, "utf8")
    .trim()
    .split("\n")
    .map((l) => JSON.parse(l));
  assert.deepEqual(rows[0], {
    stage: "render",
    model: null,
    tokens_in: 0,
    tokens_out: 0,
    ms: 5,
    ok: true,
    error_code: null,
  });
  assert.deepEqual(rows[1], {
    stage: "llm",
    model: "qwen3:14b",
    tokens_in: 900,
    tokens_out: 300,
    ms: 4200,
    load_ms: 700,
    ok: true,
    error_code: null,
  });
  const timeout = Object.assign(new Error("x"), { name: "TimeoutError" });
  assert.equal(llmErrorCode(timeout), "LLM_TIMEOUT");
  assert.equal(llmErrorCode(new SyntaxError("bad")), "LLM_INVALID_JSON");
  assert.equal(
    llmErrorCode(new Error("can't reach Ollama")),
    "LLM_UNREACHABLE",
  );
  assert.equal(llmErrorCode(new Error("Ollama HTTP 500")), "LLM_ERROR");
  assert.equal(
    llmSpan("m", null, 1500, "LLM_TIMEOUT").error_code,
    "LLM_TIMEOUT",
  );
});

test("a hot GPU waits until it cools before a local model call", async () => {
  const { waitForCoolGpu } = await import("./ollama.mjs");
  const temps = [91, 84, 74, 60];
  const slept = [];
  const logs = [];
  await waitForCoolGpu({
    readTemp: async () => temps.shift(),
    sleep: async (ms) => slept.push(ms),
    log: (m) => logs.push(m),
    maxC: 88,
  });
  assert.equal(slept.length, 2); // 91 waits, 84 still waits, 74 is cool
  assert.equal(temps.length, 1);
  assert.match(logs[0], /91 °C.*75 °C/);
  // cool, or no NVIDIA GPU / no nvidia-smi: no wait, no error
  for (const t of [87, null]) {
    await waitForCoolGpu({
      readTemp: async () => t,
      sleep: async () => assert.fail("slept"),
      log: () => assert.fail("logged"),
      maxC: 88,
    });
  }
  const { gpuTemp } = await import("./ollama.mjs");
  assert.equal(await gpuTemp("no-such-nvidia-smi"), null);
});

test("each Ollama call adds a span to the build's trace", async () => {
  const replies = ['```json\n{"ok": true}\n```', "sorry, no JSON"];
  const server = http.createServer((req, res) => {
    const final = {
      response: replies.shift(),
      done: true,
      prompt_eval_count: 12,
      eval_count: 3,
      total_duration: 50_000_000,
    };
    res.end(JSON.stringify(final) + "\n");
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "llm-"));
  const before = { ...process.env };
  process.env.OLLAMA_HOST = `127.0.0.1:${server.address().port}`;
  process.env.STUDIO_TRACE = path.join(dir, "t.jsonl");
  process.env.STUDIO_GPU_MAX_C = "999"; // never wait on this machine's real GPU in a test
  try {
    const { generate } = await import("./ollama.mjs?fake-server");
    await generate("m", "s", "p"); // fenced JSON: what the callers accept
    assert.equal(await generate("m", "s", "p"), "sorry, no JSON");
    const rows = fs
      .readFileSync(process.env.STUDIO_TRACE, "utf8")
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l));
    assert.deepEqual(
      rows.map((r) => [r.model, r.tokens_in, r.tokens_out, r.ms, r.error_code]),
      [
        ["m", 12, 3, 50, null],
        ["m", 12, 3, 50, "LLM_INVALID_JSON"],
      ],
    );
  } finally {
    process.env = before;
    server.close();
  }
});

test("the review page only renders: every write goes through the studio API", async () => {
  const src = fs.readFileSync(new URL("./review.mjs", import.meta.url), "utf8");
  for (const write of [
    "writeJSON",
    "writeFileSync",
    "createServer",
    'approval.json",',
  ])
    assert.ok(!src.includes(write), `review.mjs still has ${write}`);
  const { reviewUrl } = await import("./config.mjs");
  assert.equal(
    reviewUrl("tally-demo"),
    "http://127.0.0.1:4318/review/tally-demo/",
  );
});

test("a drafted storyboard keeps only the keys the storyboard schema has", async () => {
  const { pruneStoryboard } = await import("./storyboard.mjs");
  const good = JSON.parse(
    fs.readFileSync(
      new URL(
        "../../tests/fixtures/tally-demo/storyboard.json",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const llm = structuredClone(good); // what a revise reply looked like live: extra keys at every level
  llm.changesMade = [{ request: "shorter hook", change: "…" }];
  llm.story.mood = "upbeat";
  llm.findings.features[0].confidence = 0.9;
  llm.scenes[0].notes = "made up";
  llm.story.constructor = "invented"; // an inherited name must not count as a schema key
  const { sb, dropped } = pruneStoryboard(llm);
  assert.deepEqual(sb, good); // the file the typed API loads, untouched where it was valid
  assert.deepEqual(dropped.sort(), [
    "changesMade",
    "findings.features[0].confidence",
    "scenes[0].notes",
    "story.constructor",
    "story.mood",
  ]);
  const { normalize } = await import("./draft.mjs"); // every draft and repair reply goes through it
  const logged = [];
  const drafted = normalize(llm, "tally-demo", "m", (m) => logged.push(m));
  assert.ok(!("changesMade" in drafted) && !("notes" in drafted.scenes[0]));
  assert.match(logged.join(), /dropped keys.*changesMade/);
});

// --- Format and length the user asks for (start --aspect / --seconds) ---
import { formatProblems, applyFormat } from "./storyboard.mjs";
import { formatText, lengthText } from "./style.mjs";

test("the user's format and length win over the writer's", () => {
  const sb = { story: { format: "16:9", targetSec: 40 }, scenes: [] };
  const out = applyFormat(sb, { format: "9:16", seconds: 20 });
  assert.equal(out.story.format, "9:16");
  assert.equal(out.story.targetSec, 20);
  assert.equal(sb.story.format, "16:9", "input is not changed");
  assert.deepEqual(applyFormat(sb, {}), sb, "no choice, no change");
});

test("a storyboard longer than the user's length is a problem the fix pass sees", () => {
  const line = "one two three four five six seven eight nine ten";
  const sb = { scenes: [1, 2, 3, 4].map((id) => ({ id, say: line })) };
  const [p] = formatProblems(sb, { seconds: 10 });
  assert.match(p, /about \d+ s.*at most 10 s/);
  assert.deepEqual(formatProblems(sb, { seconds: 20 }), [], "18 s fits 20 s");
  assert.deepEqual(formatProblems(sb, {}), [], "no length asked, no problem");
});

test("the writer is told the format and a word budget", () => {
  const t = formatText({ format: "9:16", seconds: 20 });
  assert.match(t, /9:16/);
  assert.match(t, /20 s/);
  assert.match(t, /\d+ spoken words/);
  assert.equal(formatText({}), "");
});

import { footageSound } from "./compose.mjs";

test("the game look shows footage full screen", () => {
  assert.deepEqual(footageSound({ look: "game" }), { fullScreen: true });
  assert.deepEqual(footageSound({ look: "game", footageVolume: 0.6 }), {
    volume: 0.6,
    sfx: false,
    fullScreen: true,
  });
});

test("footage plays its own sound only when the project asks, and then drops the swipe SFX", () => {
  assert.deepEqual(footageSound({}), {});
  assert.deepEqual(footageSound({ footageVolume: 0 }), {});
  assert.deepEqual(footageSound({ footageVolume: 0.6 }), {
    volume: 0.6,
    sfx: false,
  });
});

import { footageFitProblems } from "./storyboard.mjs";

test("a line whose footage fits worse than another clip is sent back (similarities from local embeddings)", () => {
  const sb = {
    scenes: [
      { id: 3, say: "Time it to smash a six.", footage: "F3" },
      { id: 4, say: "Quick gully matches.", footage: "F7" },
      { id: 6, say: "Download now." },
    ],
  };
  const footage = [
    { id: "F1", shows: "Pick your team" },
    { id: "F3", shows: "SIX, textbook" },
    { id: "F7", shows: "Semi-final last over" },
  ];
  // sims[sceneId][footageId]: cosine of the line against each clip's description
  const sims = {
    3: { F1: 0.64, F3: 0.68, F7: 0.67 },
    4: { F1: 0.67, F3: 0.53, F7: 0.55 },
  };
  const out = footageFitProblems(sb, footage, sims);
  assert.equal(out.length, 1);
  assert.match(out[0], /^scene 4: .*F7.*Semi-final last over/);
  assert.deepEqual(
    footageFitProblems(sb, footage, {}),
    [],
    "no similarities, no verdict",
  );
});

test("a line that uses its own clip's words fits, whatever the embedding score", () => {
  const sb = {
    scenes: [
      { id: 2, say: "Inside-out over cover. Six!", footage: "F2" },
      { id: 3, say: "Pick your squad.", footage: "F2" },
    ],
  };
  const footage = [
    { id: "F1", shows: "Pick your squad from the Lumic roster" },
    {
      id: "F2",
      shows:
        "First ball of the last over: inside-out over cover, perfect timing, SIX. Now 163/5, need 3 off 5",
    },
  ];
  const sims = { 2: { F1: 0.7, F2: 0.5 }, 3: { F1: 0.8, F2: 0.5 } };
  const out = footageFitProblems(sb, footage, sims);
  assert.equal(out.length, 1, out.join("\n"));
  assert.match(out[0], /^scene 3: /, "an unrelated line is still flagged");
});

import { footageSims } from "./draft.mjs";

test("the line-to-clip check reads spelled numbers and digits as the same words", async () => {
  // Stand-in for the embedding model: bag of words, so "nine" and "9" only match if normalised.
  const fakeEmbed = async (_model, texts) => {
    const toks = texts.map((t) =>
      t
        .replace(/^search_\w+: /, "")
        .toLowerCase()
        .match(/[a-z0-9]+/g),
    );
    const vocab = [...new Set(toks.flat())];
    return toks.map((ts) => vocab.map((w) => ts.filter((t) => t === w).length));
  };
  const sb = {
    scenes: [
      { id: 1, say: "Need nine off six balls?", footage: "F1" },
      { id: 2, say: "Pick your team.", footage: "F1" },
    ],
  };
  const footage = [
    { id: "F1", shows: "need 9 off 6 balls" },
    { id: "F2", shows: "Six balls, nine runs" },
    { id: "F3", shows: "Pick your team" },
  ];
  const sims = await footageSims(sb, footage, () => {}, fakeEmbed);
  const out = footageFitProblems(sb, footage, sims);
  assert.equal(out.length, 1, out.join("\n"));
  assert.match(out[0], /^scene 2: /, "an unrelated clip is still flagged");
});

import { sharedRun } from "./compose.mjs";

test("on-screen repeats are found inside longer lines, not only as exact copies", () => {
  assert.equal(
    sharedRun(
      "No wifi, no sign-up: pick your shot and smash.",
      "No Wifi. No Sign-Up.",
    ),
    "no wifi no sign up",
  );
  assert.equal(
    sharedRun(
      "Perfect timing sends the ball flying for six.",
      "perfect timing sends the ball flying for six",
    ),
    "perfect timing sends the ball flying for six",
  );
  assert.equal(
    sharedRun(
      "Perfect timing makes every shot a six",
      "Perfect timing sends the ball",
    ),
    "",
    "two shared words are fine",
  );
  assert.equal(
    sharedRun("Offline Play", "Offline Play"),
    "",
    "short labels may repeat",
  );
});

import { lookRule, lookScenes } from "./draft.mjs";

test("the game look writes from footage only and opens on gameplay with the stakes", () => {
  assert.deepEqual(lookScenes("game"), [
    "phone-screen",
    "end-card",
    "object-3d",
  ]);
  const rule = lookRule("game");
  assert.match(rule, /Scene 1 is phone-screen/);
  assert.match(rule, /stakes/);
  assert.match(rule, /end-card/);
  assert.equal(
    lookScenes("metaphor"),
    null,
    "other looks keep their catalog family",
  );
});

import { isStorePage } from "../brand/store-page.mjs";

test("an app-store listing is the store's page, not the product's brand", () => {
  assert.equal(
    isStorePage(
      "https://play.google.com/store/apps/details?id=com.example.app",
    ),
    true,
  );
  assert.equal(
    isStorePage("https://apps.apple.com/us/app/example/id123"),
    true,
  );
  assert.equal(isStorePage("https://example.com"), false);
  assert.equal(isStorePage(""), false);
});

test("the brand kit command loads a project instead of deadlocking on its imports", () => {
  const r = spawnSync(
    process.execPath,
    [
      path.resolve(import.meta.dirname, "..", "brand", "brand-kit.mjs"),
      "--project",
      "no-such-project-for-this-test",
    ],
    { encoding: "utf8" },
  );
  assert.doesNotMatch(r.stderr, /unsettled top-level await/);
  assert.match(r.stderr, /no-such-project-for-this-test/);
});

import { projectHero } from "../brand/brand-kit.mjs";

test("a store listing's research screenshot never feeds the brand palette", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "hero-"));
  fs.mkdirSync(path.join(dir, "research", "p1"), { recursive: true });
  fs.writeFileSync(path.join(dir, "research", "p1", "hero.png"), "");
  assert.equal(projectHero(dir, "https://example.com").length, 1);
  assert.deepEqual(
    projectHero(dir, "https://play.google.com/store/apps/details?id=x"),
    [],
  );
});

test("a storyboard far shorter than the user's length is sent back too", () => {
  const sb = {
    scenes: [{ id: 1, say: "Last over. Nine needed off six balls." }],
  };
  const [p] = formatProblems(sb, { seconds: 20 });
  assert.match(p, /about \d+ s.*about 20 s/);
});

import { screenLimitProblems } from "./compose.mjs";
import { loadFormat } from "./formats.mjs";
const MOMENT = loadFormat("moment");
const LAUNCH = loadFormat("launch");

test("game-look moments after the opener read in five words or fewer", () => {
  const sb = {
    scenes: [
      {
        id: 1,
        scene: "phone-screen",
        screen: { headline: "Nine needed off six balls, last over" },
      },
      {
        id: 2,
        scene: "phone-screen",
        screen: { headline: "Smash it into the crowd for a six." },
      },
      { id: 3, scene: "phone-screen", screen: { headline: "SIX!" } },
      {
        id: 4,
        scene: "end-card",
        screen: {
          name: "Lumic",
          tagline: "Play it free, offline",
        },
      },
    ],
  };
  const out = screenLimitProblems(sb, MOMENT);
  assert.equal(out[0].length, 0, "the opener states the stakes");
  assert.match(out[1][0], /8 words.*at most 5/);
  assert.deepEqual([out[2], out[3]], [[], []]);
  assert.deepEqual(
    screenLimitProblems(sb, LAUNCH).flat(),
    [],
    "other looks unchanged",
  );
});

import { sessionProblems } from "./storyboard.mjs";
import { footageText } from "./draft.mjs";

test("a story that opens on one match doesn't jump to another while that match has clips left", () => {
  const footage = [
    { id: "F1", shows: "Need 9 off 6", session: "final" },
    { id: "F2", shows: "First ball, a dot", session: "final" },
    { id: "F3", shows: "A six in another game", session: "group" },
    { id: "F4", shows: "Menu" },
  ];
  const sb = {
    scenes: [
      { id: 1, scene: "phone-screen", footage: "F1" },
      { id: 2, scene: "phone-screen", footage: "F3" },
      { id: 3, scene: "phone-screen", footage: "F4" },
    ],
  };
  const out = sessionProblems(sb, footage);
  assert.equal(out.length, 1);
  assert.match(out[0], /^scene 2: .*"final".*F2/);
  sb.scenes[1].footage = "F2";
  assert.deepEqual(
    sessionProblems(sb, footage),
    [],
    "same session, or no session, is fine",
  );
  assert.match(footageText(footage), /F1 \(session final\)/);
});

test("a gameplay reel never leaves the opener's match, even when that match has no clips left", () => {
  const footage = [
    { id: "F1", shows: "Need 9 off 6", session: "final" },
    { id: "F2", shows: "Need 5 off 19 in another game", session: "group" },
  ];
  const sb = {
    scenes: [
      { id: 1, scene: "phone-screen", footage: "F1" },
      { id: 2, scene: "phone-screen", footage: "F2" },
    ],
  };
  assert.deepEqual(
    sessionProblems(sb, footage),
    [],
    "a launch tour may mix sessions",
  );
  const [p] = sessionProblems(sb, footage, MOMENT);
  assert.match(p, /^scene 2: .*"final".*"group"/);
});

test("moments of one recording play in the order they happened", () => {
  const footage = [
    {
      id: "F1",
      file: "o.mp4",
      shows: "Need 9 off 6",
      session: "s",
      startAtSec: 11,
    },
    { id: "F2", file: "o.mp4", shows: "SIX", session: "s", startAtSec: 16 },
  ];
  const sb = {
    scenes: [
      { id: 1, scene: "phone-screen", footage: "F2" },
      { id: 2, scene: "phone-screen", footage: "F1" },
    ],
  };
  assert.match(
    sessionProblems(sb, footage, MOMENT)[0],
    /^scene 2: .*before.*F2/,
  );
  sb.scenes.reverse();
  assert.deepEqual(sessionProblems(sb, footage, MOMENT), []);
});

import { footageFields } from "./compose.mjs";

test("a footage moment starts its clip where the moment starts, with its text placement", () => {
  assert.deepEqual(footageFields({ id: "F1", startAtSec: 16, textAt: 0.49 }), {
    startAtSec: 16,
    textAt: 0.49,
  });
  assert.deepEqual(footageFields({ id: "F2" }), {});
});

test("a gameplay reel can't dodge the one-match rule by opening on a menu clip", () => {
  const footage = [
    { id: "F1", shows: "Pick your team" },
    { id: "F3", shows: "A six", session: "match1" },
    { id: "F7d", shows: "Winning six", session: "semi-final" },
  ];
  const sb = {
    scenes: ["F1", "F3", "F7d"].map((f, i) => ({
      id: i + 1,
      scene: "phone-screen",
      footage: f,
    })),
  };
  const out = sessionProblems(sb, footage, MOMENT);
  assert.match(out[0], /^scene 1: .*opens inside one session/);
  assert.match(out[1], /^scene 3: .*"match1".*"semi-final"/);
});

import { shapeProblems } from "./storyboard.mjs";

test("a gameplay reel opens on gameplay and ends on one end card", () => {
  const scenes = (...ids) => ({
    scenes: ids.map((scene, i) => ({ id: i + 1, scene })),
  });
  assert.deepEqual(
    shapeProblems(scenes("phone-screen", "phone-screen", "end-card"), MOMENT),
    [],
  );
  const out = shapeProblems(
    scenes("end-card", "phone-screen", "end-card"),
    MOMENT,
  );
  assert.match(out[0], /^scene 1: .*opens on its evidence/);
  assert.match(
    shapeProblems(
      scenes("phone-screen", "end-card", "phone-screen"),
      MOMENT,
    )[0],
    /^scene 2: .*only.*last/,
  );
  assert.deepEqual(
    shapeProblems(scenes("end-card", "phone-screen"), LAUNCH),
    [],
    "other looks unchanged",
  );
});

test("a gameplay reel doesn't cut from the match to a clip from outside it", () => {
  const footage = [
    { id: "F7b", shows: "SIX", session: "semi-final" },
    { id: "F1", shows: "Menu" },
    { id: "F7d", shows: "Winning six", session: "semi-final" },
  ];
  const sb = {
    scenes: ["F7b", "F1", "F7d"].map((f, i) => ({
      id: i + 1,
      scene: "phone-screen",
      footage: f,
    })),
  };
  const [p] = sessionProblems(sb, footage, MOMENT);
  assert.match(p, /^scene 2: F1 is not part of the "semi-final" session/);
  assert.deepEqual(
    sessionProblems(sb, footage),
    [],
    "launch tours may show a menu",
  );
});

test("a gameplay reel's end card tagline reads at a glance", () => {
  const sb = {
    scenes: [
      { id: 1, scene: "phone-screen", screen: { headline: "Need 9 off 6" } },
      {
        id: 2,
        scene: "end-card",
        screen: {
          name: "Lumic",
          tagline:
            "Offline cricket game: T20 batting, smash sixes and win tournaments",
        },
      },
    ],
  };
  assert.match(
    screenLimitProblems(sb, MOMENT)[1][0],
    /'tagline' has \d+ words/,
  );
  assert.deepEqual(screenLimitProblems(sb, LAUNCH)[1], []);
});

import { treeStamp } from "./preview.mjs";

test("the preview bundle is rebuilt when footage is copied in with an old timestamp", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stamp-"));
  fs.writeFileSync(path.join(dir, "a.mp4"), "a");
  const old = new Date("2026-01-01");
  fs.utimesSync(path.join(dir, "a.mp4"), old, old);
  const before = treeStamp([dir]);
  fs.mkdirSync(path.join(dir, "new-project"));
  fs.writeFileSync(path.join(dir, "new-project", "b.mp4"), "b");
  fs.utimesSync(path.join(dir, "new-project", "b.mp4"), old, old); // a copy keeps its source's time
  assert.notEqual(treeStamp([dir]), before);
  assert.equal(treeStamp([dir]), treeStamp([dir]), "same tree, same stamp");
});

import { sceneResearch } from "./compose.mjs";

test("a number the scene's own footage shows is a fact for that scene, not for others", () => {
  const footage = [
    { id: "F7a", shows: "Last over: chasing 166, need 9 off 6" },
    { id: "F7b", shows: "SIX, now need 3 off 5" },
  ];
  const screen = { type: "phone-screen", headline: "Chasing 166" };
  const own = sceneResearch(
    "Lumic is a cricket game.",
    { scene: "phone-screen", footage: "F7a" },
    footage,
  );
  assert.deepEqual(factProblems(screen, {}, own), []);
  const other = sceneResearch(
    "Lumic is a cricket game.",
    { scene: "phone-screen", footage: "F7b" },
    footage,
  );
  assert.match(
    factProblems(screen, {}, other)[0],
    /"166".*not in the research/,
  );
  assert.equal(sceneResearch("R", { scene: "end-card" }, footage), "R");
});

import { projectFormat } from "./formats.mjs";

test("a project without a format keeps today's checks", () => {
  assert.equal(projectFormat({}).id, "launch");
  assert.equal(projectFormat({ look: "game" }).id, "moment");
  assert.equal(
    projectFormat({ look: "game", storyFormat: "launch" }).id,
    "launch",
  );
  const endCardFirst = {
    scenes: [
      { id: 1, scene: "end-card" },
      { id: 2, scene: "phone-screen" },
    ],
  };
  assert.deepEqual(shapeProblems(endCardFirst, projectFormat({})), []);
  assert.match(shapeProblems(endCardFirst, MOMENT)[0], /^scene 1: .*opens on/);
});

test("length range comes from the format", () => {
  // 22 s of narration (55 words at 2.5 words/s) against a 20 s ask: fine for launch (up to 115 %),
  // too long for moment (voice at most 100 %, so the gameplay breathes).
  const say = Array(55).fill("word").join(" ");
  const sb = { scenes: [{ id: 1, say }] };
  assert.deepEqual(formatProblems(sb, { seconds: 20 }, LAUNCH), []);
  assert.match(formatProblems(sb, { seconds: 20 }, MOMENT)[0], /at most 20 s/);
});

test("draftSummary lists each warning and a missing brand kit with its command", async () => {
  const { draftSummary } = await import("./draft.mjs");
  const lines = draftSummary({
    slug: "lumic-demo",
    scenes: 5,
    check: {
      estSec: 30,
      errors: [],
      warnings: ["s2: no source cited"],
      gaps: [],
    },
    left: ["core promise said once"],
    hasKit: false,
  });
  assert.match(lines[0], /5 scenes.*1 story problems · 2 warnings/);
  assert.ok(lines.includes("[draft]   ! core promise said once"));
  assert.ok(lines.includes("[draft]   ~ s2: no source cited"));
  assert.ok(
    lines.includes(
      "[draft]   ~ no brand kit: the default look is used; run: node scripts/studio.mjs brand lumic-demo",
    ),
  );
  const kitSet = draftSummary({
    slug: "x",
    scenes: 1,
    check: { estSec: 5, errors: [], warnings: [], gaps: [] },
    left: [],
    hasKit: true,
    hasColors: true,
  });
  assert.equal(kitSet.length, 1);
  assert.match(kitSet[0], /0 warnings/);
});

test("storyboard length warning follows the story format; launch keeps today's", () => {
  const lengthWarn = (format) =>
    checkStoryboard(momentSb(), {}, null, format).warnings.filter((w) =>
      w.includes("of narration for a"),
    );
  assert.deepEqual(lengthWarn(loadFormat("moment")), []); // 10 s is inside 10-20 s
  assert.equal(lengthWarn(null).length, 1); // 10 s is under today's 17-23 s window
  assert.deepEqual(lengthWarn(loadFormat("launch")), lengthWarn(null));
});

test("draftSummary doesn't repeat a story problem as a warning", async () => {
  const { draftSummary } = await import("./draft.mjs");
  const lines = draftSummary({
    slug: "acme",
    scenes: 3,
    check: {
      estSec: 20,
      errors: [],
      warnings: ["core promise is 20% of narration", "s2: no source cited"],
      gaps: [],
    },
    left: ["core promise is 20% of narration (aim for 35%)"],
    hasKit: true,
    hasColors: true,
  });
  assert.match(lines[0], /1 story problems · 1 warnings/);
  assert.ok(!lines.includes("[draft]   ~ core promise is 20% of narration"));
  assert.ok(lines.includes("[draft]   ~ s2: no source cited"));
});

test("draftSummary warns when the brand kit has a logo but no colours", async () => {
  const { draftSummary } = await import("./draft.mjs");
  const lines = draftSummary({
    slug: "acme-demo",
    scenes: 1,
    check: { estSec: 5, errors: [], warnings: [], gaps: [] },
    left: [],
    hasKit: true,
    hasColors: false,
  });
  assert.ok(
    lines.includes(
      '[draft]   ~ brand kit has no colours: the default palette is used; run: node scripts/studio.mjs brand acme-demo --colors "#accent,#ink"',
    ),
  );
});

test("draftSummary lists the missing-peaks warning", async () => {
  const { draftSummary } = await import("./draft.mjs");
  const lines = draftSummary({
    slug: "lumic",
    scenes: 1,
    check: { estSec: 5, errors: [], warnings: [], gaps: [] },
    left: [],
    hasKit: true,
    hasColors: true,
    peaks: ["M1 land on-peak but have no peak time"],
  });
  assert.match(lines[0], /1 warnings/);
  assert.ok(
    lines.includes("[draft]   ~ M1 land on-peak but have no peak time"),
  );
});

import { validate } from "./compose.mjs";

test("the validator accepts an object-3d scene and rejects bad fields", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "acme-3d-"));
  let n = 0;
  const check = (scene) => {
    const file = path.join(dir, `v${n++}.json`);
    fs.writeFileSync(file, JSON.stringify({ scenes: [scene] }));
    return validate(file);
  };
  const ok = {
    type: "object-3d",
    say: "Last over.",
    src: "library/models/padlock.glb",
    headline: "Last over",
    motion: "head-dip",
    pivot: [0, 1, 0],
    parts: ["shackle"],
  };
  assert.deepEqual(check(ok).errors, []);
  const bad = check({
    ...ok,
    src: "library/models/none.glb",
    motion: "wobble",
    pivot: [0, 1],
    parts: "shackle",
  }).errors.join("\n");
  for (const k of ["src", "motion", "pivot", "parts"])
    assert.match(bad, new RegExp(`'${k}'`));
});

import { modelFields } from "./compose.mjs";

test("an object-3d scene takes the project's model, never a made-up path", () => {
  const models = [
    {
      id: "mascot",
      file: "motion/lumic/mascot.glb",
      pivot: [0, 1, 0],
      parts: ["head"],
    },
    { id: "cup", file: "motion/lumic/cup.glb" },
  ];
  assert.deepEqual(modelFields(models, "cup"), { src: "motion/lumic/cup.glb" });
  assert.deepEqual(modelFields(models), {
    src: "motion/lumic/mascot.glb",
    pivot: [0, 1, 0],
    parts: ["head"],
  });
  assert.deepEqual(modelFields(models, "nope"), {});
  assert.deepEqual(modelFields(undefined), {});
});

import { glFor } from "./gl.mjs";

test("only videos with an object-3d scene render with --gl=angle", () => {
  assert.equal(glFor({ scenes: [{ type: "end-card" }] }), null);
  assert.equal(glFor({ scenes: [{ type: "object-3d" }] }), "angle");
  assert.equal(glFor({ scenes: [{ type: "product-assemble" }] }), null);
});

test("the validator accepts a product-assemble scene and rejects bad fields", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "acme-assemble-"));
  let n = 0;
  const check = (scene) => {
    const file = path.join(dir, `v${n++}.json`);
    fs.writeFileSync(file, JSON.stringify({ scenes: [scene] }));
    return validate(file);
  };
  const ok = {
    type: "product-assemble",
    say: "Every part clicks into place.",
    src: "library/models/padlock.glb",
    words: ["Every part in place.", "Built to last."],
    axis: "x",
    clip: `build/blender/_test-${process.pid}`,
    fps: 30,
    first: 0,
    last: 119,
  };
  const clipDir = path.join(import.meta.dirname, "..", "..", "public", ok.clip);
  assert.match(check(ok).errors.join("\n"), /'clip' must be an existing/);
  for (const clip of ["https://x/y", "build/blender/../../secret"])
    assert.match(check({ ...ok, clip }).errors.join("\n"), /'clip'/);
  fs.mkdirSync(clipDir, { recursive: true });
  try {
    assert.deepEqual(check(ok).errors, []);
  } finally {
    fs.rmSync(clipDir, { recursive: true, force: true });
  }
  const bad = check({
    ...ok,
    src: "library/models/none.glb",
    words: ["one", "two", "three"],
    axis: "w",
    clip: 7,
    fps: "30",
  }).errors.join("\n");
  for (const k of ["src", "words", "axis", "clip", "fps"])
    assert.match(bad, new RegExp(`'${k}'`));
  const notGlb = check({ ...ok, src: "library/models/notes.txt" }).errors.join(
    "\n",
  );
  assert.match(notGlb, /'src'/);
  assert.match(
    check({ ...ok, src: "https://example.com/a.glb" }).errors.join("\n"),
    /'src'/,
  );
  for (const frames of [
    { first: 50, last: 10 },
    { last: 119.5 },
    { last: undefined },
    { fps: 0 },
  ])
    assert.match(check({ ...ok, ...frames }).errors.join("\n"), /'(last|fps)'/);
});

test("full-screen gameplay carries the brand from the start, only with a real logo", async () => {
  const { markGameplay } = await import("./compose.mjs");
  const scenes = () => [
    { type: "phone-screen", fullScreen: true },
    { type: "phone-screen" },
    { type: "end-card" },
  ];
  const marks = (brand) => {
    const s = scenes();
    markGameplay(s, brand);
    return s.map((x) => x.brandMark);
  };
  const logo = "brands/lumic/logo.png";
  assert.deepEqual(marks({ logo }), [true, undefined, undefined]);
  assert.deepEqual(marks({ name: "Lumic" }), [undefined, undefined, undefined]);
  assert.deepEqual(marks(undefined), [undefined, undefined, undefined]);
});

test("a written-out number needs a source, the same as digits", () => {
  const missing = (say, facts = "Reads a receipt.") =>
    unsourcedNumbersRaw(say, researchTextRaw({ facts })).map((n) => n.text);
  assert.deepEqual(missing("Save ten hours a week."), ["ten"]);
  assert.deepEqual(missing("Free for fifty receipts."), ["fifty"]);
  assert.deepEqual(missing("Trusted by a million people."), ["million"]);
  assert.deepEqual(missing("Twenty-five thousand teams."), [
    "Twenty-five thousand",
  ]);
  assert.deepEqual(missing("It is twice as fast."), ["twice"]);
  assert.deepEqual(missing("Only 10 thousand left."), ["10"]);

  // The research may write the same number another way.
  assert.deepEqual(missing("Save ten hours.", "Saves 10 hours."), []);
  assert.deepEqual(missing("Fifty receipts.", "Fifty receipts free."), []);
  assert.deepEqual(missing("A million people.", "1,000,000 users"), []);
  assert.deepEqual(missing("Ten thousand teams.", "10k teams"), []);
  assert.deepEqual(missing("A million people.", "1 user"), ["million"]);
  assert.deepEqual(missing("Twice as fast.", "2x faster"), []);

  // Decimals, years and "24/7" are spoken in parts.
  assert.deepEqual(missing("One point five seconds.", "1.5 seconds"), []);
  assert.deepEqual(missing("Three point one four.", "3.14"), []);
  assert.deepEqual(missing("One point five seconds.", "2 seconds"), [
    "One point five",
  ]);
  assert.deepEqual(missing("Since twenty twenty-six.", "Since 2026"), []);
  assert.deepEqual(missing("Since nineteen ninety.", "Since 2026"), [
    "nineteen ninety",
  ]);
  assert.deepEqual(missing("Open twenty-four seven.", "24/7 support"), []);

  // Prices are spoken in parts, with or without "cents".
  const price = "Pro costs $19.99 a month, Lite $4.99, Team $149.99.";
  assert.deepEqual(missing("Just nineteen ninety-nine a month.", price), []);
  assert.deepEqual(missing("Only four ninety-nine.", price), []);
  assert.deepEqual(missing("One forty-nine ninety-nine a year.", price), []);
  assert.deepEqual(
    missing("Nineteen dollars and ninety-nine cents.", price),
    [],
  );
  assert.deepEqual(missing("Just twenty-nine ninety-nine.", price), [
    "twenty-nine ninety-nine",
  ]);
  assert.deepEqual(missing("Only fifty cents.", price), ["fifty"]);

  // Halves and decimals of a large number.
  assert.deepEqual(missing("Half a million users.", "500,000 users"), []);
  assert.deepEqual(missing("A half million users.", "500k users"), []);
  assert.deepEqual(missing("Half a million users.", "1 million users"), [
    "Half a million",
  ]);
  assert.deepEqual(missing("Two and a half million.", "2.5 million"), []);
  assert.deepEqual(missing("Two point three million.", "2.3 million"), []);
  assert.deepEqual(missing("A million and a half.", "1.5 million"), []);
  assert.deepEqual(missing("Two million and a half.", "2,500,000"), []);
  assert.deepEqual(missing("A half-million users.", "500k users"), []);
  assert.deepEqual(missing("Two-and-a-half hours."), ["Two-and-a-half"]);
  assert.deepEqual(missing("One and a half hours.", "2 hours"), [
    "One and a half",
  ]);
  assert.deepEqual(missing("One point zero five.", "1.05"), []);
  assert.deepEqual(missing("One point zero five.", "1.5"), [
    "One point zero five",
  ]);

  // The line may use digits where the research uses words.
  assert.deepEqual(missing("50 receipts.", "fifty receipts free"), []);
  assert.deepEqual(missing("20,000 teams.", "twenty thousand teams"), []);
  assert.deepEqual(missing("25 thousand.", "twenty-five thousand"), []);
  assert.deepEqual(missing("60 receipts.", "fifty receipts free"), ["60"]);

  // Everyday words and cricket's "six" are not claims.
  for (const say of [
    "All in one place.",
    "Smash it for a six.",
    "Six! Back to back.",
    "A six over cover.",
    "The two of you.",
    "Zero in on it.",
    "A two-way sync.",
    "Two-factor login.",
    "The twenty-first release.",
    "The twenty first of May.",
    "Built for the twenty first century.",
    "It ships on the twenty first.",
    "A 2-way sync.",
    "Two factor login.",
    "Split it fifty-fifty.",
    "Split it fifty fifty.",
    "The two that matter.",
    "Pick two, then go.",
  ])
    assert.deepEqual(missing(say), [], say);
  // Close to those, but still claims.
  assert.deepEqual(missing("A two-minute setup."), ["two"]);
  assert.deepEqual(missing("A ten-fold gain."), ["ten"]);
  assert.deepEqual(missing("Three are free."), ["Three"]);
  assert.deepEqual(missing("Five who tried it."), ["Five"]);
  assert.deepEqual(missing("Now 40 way faster."), ["40"]);
  assert.deepEqual(missing("Fifty first-time users."), ["Fifty"]);
  assert.deepEqual(missing("Fifty first time users."), ["Fifty"]);
  assert.deepEqual(missing("Thirty third parties."), ["Thirty"]);
  assert.deepEqual(missing("Fifty first responders."), ["Fifty"]);
  assert.deepEqual(missing("50 first time users."), ["50"]);
  assert.deepEqual(missing("300 third party tools."), ["300"]);
  assert.deepEqual(missing("Ten third party apps."), ["Ten"]);
  assert.deepEqual(missing("A sixty-forty split."), ["sixty-forty"]);
  assert.deepEqual(missing("Since twenty twenty."), ["twenty twenty"]);
  assert.deepEqual(missing("A twenty-second clip."), ["twenty"]);
});

test("a new project refuses a reference video that isn't there, and says how to go on", () => {
  const name = `test-ref-${process.pid}`;
  const make = (reference) =>
    createProject({ info: "A notes app.", name, reference });
  assert.throws(() => make("no-such-video.mp4"), /no-such-video\.mp4/);
  assert.equal(fs.existsSync(projectDir(name)), false); // nothing half-made is left behind
  try {
    for (const link of ["https://example.com/v", "HTTPS://Example.com/v"]) {
      assert.equal(make(link).reference, link); // a link in capitals is no file
      assert.throws(() => make(""), /already exists.*another --name/s);
      fs.rmSync(projectDir(name), { recursive: true, force: true });
    }
  } finally {
    fs.rmSync(projectDir(name), { recursive: true, force: true });
  }
});

test("a product link works without https://, and a product described in words names the project", () => {
  const id = `t${process.pid}`;
  const made = (product) => {
    const p = createProject({ product });
    fs.rmSync(projectDir(p.slug), { recursive: true, force: true });
    return p;
  };
  for (const [typed, url] of [
    [`${id}.example`, `https://${id}.example`],
    [`www.${id}.example/pricing`, `https://www.${id}.example/pricing`],
    [`https://${id}.example`, `https://${id}.example`],
  ]) {
    const p = made(typed);
    assert.deepEqual([p.slug, p.product.url, p.product.info], [id, url, ""]);
  }
  const words = made(`${id} plant sensor for balconies.`);
  assert.equal(words.slug, `${id}-plant-sensor`); // was "video" for every such product
  assert.equal(words.product.url, "");
  assert.equal(words.product.info, `${id} plant sensor for balconies.`);
});

test("doctor accepts the Node versions package.json asks for", () => {
  for (const v of ["22.18.0", "22.20.1", "24.0.0", "25.1.0"])
    assert.equal(nodeSupported(v), true, v);
  for (const v of ["20.19.0", "22.17.9", "23.11.0"])
    assert.equal(nodeSupported(v), false, v);
});

test("doctor accepts Python 3.11 only, as the README asks", () => {
  for (const v of ["3.11.0", "3.11.15", "3.11.0rc1"])
    assert.equal(pythonSupported(v), true, v);
  for (const v of ["3.10.14", "3.12.1", "3.1.1", "3.110.0", "2.7.18", ""])
    assert.equal(pythonSupported(v), false, v);
});

test("the script checker takes exactly the voices pipeline/voice.py has", async () => {
  const { validate } = await import("./compose.mjs");
  const voices = fs
    .readFileSync(path.join(ROOT, "pipeline", "voice.py"), "utf8")
    .match(/^TTS_BACKENDS = \((.*)\)/m)[1]
    .match(/[a-z0-9]+/g);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "voices-"));
  const errors = (tts) => {
    const file = path.join(dir, "video.json");
    const scenes = [{ type: "end-card", name: "Acme", say: "Try Acme." }];
    fs.writeFileSync(file, JSON.stringify({ tts, scenes }));
    return validate(file).errors;
  };
  try {
    for (const tts of voices) assert.deepEqual(errors(tts), [], tts);
    assert.deepEqual(errors("orpheus"), ["Invalid tts backend 'orpheus'."]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

import { previewScene } from "./preview.mjs";

test("only a preview still carries the note about the object to come", () => {
  const scene = { type: "object-line", lines: ["Works offline."] };
  assert.equal(previewScene(scene, 3).previewNote, true);
  assert.equal(
    scene.previewNote,
    undefined,
    "the video's own scene is untouched",
  );
});

import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readJSON } from "./project.mjs";

const METER = {
  line: "A summary in 2 minutes",
  file: { name: "meeting.mp3", size: "45 MB footage", kind: "doc" },
  tone: "sky",
};

/** A project whose facts have no file size, with a scene that can't be made without one. */
function sizelessProject(root) {
  const dir = path.join(root, "acme-notes");
  fs.mkdirSync(path.join(dir, "research"), { recursive: true });
  const info =
    "Acme Notes turns a meeting recording into a one-page summary in 2 minutes. Every action item has an owner.";
  fs.writeFileSync(path.join(dir, "research", "user-info.txt"), info);
  writeJSON(path.join(dir, "research", "index.json"), {
    sources: [
      { id: "U1", kind: "user", title: "Facts", file: "user-info.txt" },
    ],
  });
  writeJSON(path.join(dir, "project.json"), {
    slug: "acme-notes",
    brand: "Acme Notes",
    product: { url: "", info },
    look: "metaphor",
  });
  const meter = {
    id: 1,
    role: "core",
    say: "A recording becomes a summary in two minutes.",
    shows: "A glass file card.",
    proves: "The speed.",
    scene: "file-meter",
    fit: "template",
    screen: METER,
  };
  const end = {
    ...meter,
    id: 2,
    say: "Acme Notes.",
    scene: "end-card",
    screen: { name: "Acme Notes", tagline: "Notes for teams", tone: "mist" },
  };
  for (const s of [meter, end]) s.screenKey = screenKey(s);
  writeJSON(path.join(dir, "storyboard.json"), {
    version: 1,
    project: "acme-notes",
    findings: {
      ...good().findings,
      features: [{ ...good().findings.features[0], sources: ["U1"] }],
      proofPoints: [],
    },
    story: { ...good().story, format: "16:9", targetSec: 30 },
    scenes: [meter, end],
    openQuestions: [],
  });
  return dir;
}

/** Runs `code` in its own process: the projects folder and Ollama's address are read when the modules load. */
const inProjects = async (root, code, env = {}) =>
  (
    await promisify(execFile)(
      process.execPath,
      ["--input-type=module", "-e", code],
      {
        cwd: import.meta.dirname,
        env: { ...process.env, STUDIO_PROJECTS_DIR: root, ...env },
      },
    )
  ).stdout;

test("a revision replaces a scene that only works with an invented number", async () => {
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      const answer = body.includes("EXAMPLE (tile-line")
        ? {
            // the real model's first try was too long for this scene
            line: body.includes("requires 'line'")
              ? "A summary in 2 minutes"
              : "Acme Notes turns recordings into one-page summaries in two minutes.",
            tiles: [
              { name: "Summary", note: "7 parts" },
              { name: "Action items" },
            ],
            tone: "paper",
          }
        : METER;
      res.end(
        JSON.stringify({ response: JSON.stringify(answer), done: true }) + "\n",
      );
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "invented-"));
  const dir = sizelessProject(root);
  try {
    const stdout = await inProjects(
      root,
      `import { composeScreens } from "./compose.mjs";
       const own = await composeScreens("acme-notes", { model: "m", only: [0], log() {} });
       const r = await composeScreens("acme-notes", { model: "m", draft: true, log() {} });
       console.log(JSON.stringify([own.left.length, r.left]));`,
      {
        OLLAMA_HOST: `127.0.0.1:${server.address().port}`,
        STUDIO_GPU_MAX_C: "999",
      },
    );
    // Recompose keeps the scene a person chose; a revision leaves nothing to fix by hand.
    assert.deepEqual(JSON.parse(stdout), [1, []]);
    const sb = readJSON(path.join(dir, "storyboard.json"));
    assert.equal(sb.scenes[0].scene, "tile-line");
    assert.notEqual(
      sb.scenes[0].proves,
      "The speed.",
      "the old visual's proof",
    );
    assert.deepEqual(sb.scenes[0].screen.tiles, [
      { name: "Summary" }, // the invented "7 parts" is gone, the tile stays
      { name: "Action items" },
    ]);
    assert.equal(sb.scenes[1].scene, "end-card", "a good scene is not touched");
    const { changesMade } = readJSON(path.join(dir, "feedback.json"));
    assert.match(changesMade[0].change, /tile-line/, "the new visual is named");
    assert.match(changesMade[1].change, /"45 MB footage"/, "and what went");
    assert.doesNotMatch(changesMade[1].change, /"sky"/, "a style is no text");
    assert.deepEqual(
      fs.readdirSync(dir).filter((f) => /preview\.\d+/.test(f)),
      [],
    );
  } finally {
    server.close();
  }
});

test("Compose keeps the scene types a person picked, picks up a repair, and keeps its notes out of Last revision", async () => {
  let fixed = false;
  let asked = 0;
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d));
    req.on("end", () => {
      asked++;
      const answer = fixed
        ? { ...METER, file: { ...METER.file, size: "Audio" } }
        : METER;
      res.end(
        JSON.stringify({ response: JSON.stringify(answer), done: true }) + "\n",
      );
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const env = {
    OLLAMA_HOST: `127.0.0.1:${server.address().port}`,
    STUDIO_GPU_MAX_C: "999",
  };
  const compose = (root, opts) =>
    inProjects(
      root,
      `import { composeScreens } from "./compose.mjs";
       await composeScreens("acme-notes", { model: "m", log() {}, ...${JSON.stringify(opts)} });`,
      env,
    );
  try {
    // the model can't fix the invented size: a plain Compose and --all still keep the person's file-meter
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "picked-"));
    const dir = sizelessProject(root);
    await compose(root, {});
    assert.ok(asked > 0, "the kept scene with a problem is tried again");
    await compose(root, { all: true });
    const sb = readJSON(path.join(dir, "storyboard.json"));
    assert.equal(sb.scenes[0].scene, "file-meter");
    // a repair that works: its note is the Compose's own, not the revision's
    fixed = true;
    const root2 = fs.mkdtempSync(path.join(os.tmpdir(), "repair-"));
    const dir2 = sizelessProject(root2);
    const rows = [{ request: "shorter hook", change: "Shorter now" }];
    writeJSON(path.join(dir2, "feedback.json"), {
      notes: "shorter hook",
      changesMade: rows,
    });
    await compose(root2, {});
    const fb = readJSON(path.join(dir2, "feedback.json"));
    assert.deepEqual(fb.changesMade, rows);
    assert.match(fb.composeChanges[0].change, /"45 MB footage"/);
    const page = await inProjects(
      root2,
      `import { renderReview } from "./review.mjs"; console.log(renderReview("acme-notes"));`,
    );
    assert.match(page, /Last Compose[\s\S]*45 MB footage/);
    await compose(root2, {}); // nothing left to change: the old rows are not this run's
    assert.equal(
      readJSON(path.join(dir2, "feedback.json")).composeChanges,
      undefined,
    );
    assert.doesNotMatch(
      page.split("Last Compose")[0],
      /45 MB footage<\/td>/,
      "not under Last revision",
    );
  } finally {
    server.close();
  }
});

test("a scene that only misses its footage file is not sent to the writer", async () => {
  const { NOT_TEXT } = await import("./compose.mjs");
  assert.ok(
    NOT_TEXT.test(
      "requires 'src': a screen recording or screenshot under public/.",
    ),
  );
  assert.ok(!NOT_TEXT.test("requires 'line': at most 9 words."));
});

test("a locked Approve button says how many things to fix and leads to them", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "locked-"));
  const file = path.join(sizelessProject(root), "storyboard.json");
  const page = () =>
    inProjects(
      root,
      `import { renderReview } from "./review.mjs"; console.log(renderReview("acme-notes"));`,
    );
  const locked = await page();
  assert.match(
    locked,
    /onclick="showProblem\(\)"[^>]*>Fix 1 thing to approve</,
  );
  assert.doesNotMatch(locked, /onclick="approve\(\)"/);
  assert.match(locked, /class="leaf bad first"><small>file · size</);
  assert.match(locked, /msg\("First: Scene 1: .*45 MB/);
  const sb = readJSON(file);
  sb.scenes[0].screen.file.size = "Audio";
  writeJSON(file, sb);
  assert.match(await page(), /onclick="approve\(\)"[^>]*>Approve storyboard</);
});

test("removing invented numbers keeps the other tiles and never leaves a tile without its name", async () => {
  const { dropInventedNumbers } = await import("./compose.mjs");
  const run = (tiles, ...invented) => {
    const scene = { screen: { tiles } };
    const notIn = (t) =>
      t.match(/\d+/g).map((n) => `"${n}" in "${t}" (x) is not in the research`);
    dropInventedNumbers(scene, () =>
      scene.screen.tiles.flatMap((t) => [
        ...(t.name ? [] : ["each tile needs a 'name'"]), // one message for all of them, like the validator
        ...Object.values(t).flatMap((v) =>
          invented.includes(v) ? notIn(v) : [],
        ),
      ]),
    );
    return scene.screen.tiles;
  };
  const one = { name: "Summary" };
  // the last tile has two texts with digits: once it is gone, its other text must not be looked up
  assert.deepEqual(
    run([one, { note: "45 MB", name: "7 parts" }], "45 MB", "7 parts"),
    [one],
  );
  // a tile after it moves up and stays whole
  const plan = { name: "Plan", note: "v 2" };
  assert.deepEqual(run([{ note: "v 3", name: "7 parts" }, plan], "7 parts"), [
    plan,
  ]);
  // a tile that is already broken is no excuse to break another one
  assert.deepEqual(run([one, { note: "x" }, { name: "7 parts" }], "7 parts"), [
    one,
    { note: "x" },
  ]);
  // only the invented text goes: a true number beside it does not cost the tile
  assert.deepEqual(run([one, { note: "45 MB", name: "Plan 3" }], "45 MB"), [
    one,
    { name: "Plan 3" },
  ]);
  // two numbers in one name: dropping only the name would swap them for a missing name
  assert.deepEqual(run([one, { name: "7 of 8" }], "7 of 8"), [one]);
  // a text typed with a line break is still found
  assert.deepEqual(run([one, { name: "7 of\n8" }], "7 of\n8"), [one]);
});

test("a repair may not move its problem to a scene that was fine", async () => {
  const { isBetter } = await import("./compose.mjs");
  assert.ok(isBetter([["a"], []], [[], []], 0));
  assert.ok(!isBetter([["a", "b"], []], [[], ["repeats"]], 0));
  assert.ok(!isBetter([["a"], []], [["c"], []], 0));
});

test("only the text a problem is about is marked on the review page", async () => {
  const { problemIsAbout } = await import("./review.mjs");
  const p = '"5" in "Save 5 files" (note) is not in the research';
  assert.ok(problemIsAbout(p, "tiles.0.note", "Save 5 files\n")); // as typed on the page
  assert.ok(!problemIsAbout(p, "tiles.1.note", "5"));
  const says = `'name' says "no \\"1\\"", "best", which this product must never say`;
  assert.ok(problemIsAbout(says, "tiles.0.name", "The Best plan"));
  assert.ok(!problemIsAbout(says, "tiles.1.name", "Summary"));
  assert.ok(!problemIsAbout(says, "tiles.1.name", "Bestow"));
  assert.ok(problemIsAbout(says, "tiles.1.name", "Best2")); // as avoidHits reads it
  const two = `'name' says "best plan", which this product must never say`;
  assert.ok(!problemIsAbout(two, "tiles.0.name", "Best-plan"));
  const missing = "each tile needs a 'name'"; // about a tile without a text to mark
  assert.ok(!problemIsAbout(missing, "tiles.0.name", "Summary"));
  const dash = `'name' says "-", which this product must never say`;
  assert.ok(!problemIsAbout(dash, "tiles.0.name", "Summary"));
  assert.ok(problemIsAbout(dash, "tiles.0.name", "-"));
  const line = "requires 'line': at most 9 words.";
  assert.ok(problemIsAbout(line, "line", "A long line"));
  assert.ok(!problemIsAbout(line, "file.size", "45 MB"));
  // the example's text is JSON-quoted: read all of it, quotes inside included
  const ex = (t) =>
    `'note' is the example's text (${JSON.stringify(t)}): write it for this scene, or leave it out if it is optional`;
  const quoted = ex('Save 5 "quick" files');
  assert.ok(problemIsAbout(quoted, "tiles.0.note", 'Save 5 "quick" files'));
  assert.ok(!problemIsAbout(quoted, "tiles.1.note", "Save 5 apples"));
  assert.ok(problemIsAbout(ex('"Fast" notes'), "note", '"Fast" notes'));
  assert.ok(!problemIsAbout(ex('""'), "note", "Summary"));
});

test("an object prompt never asks the image model for words on the object", async () => {
  const { objectSubject } = await import("./compose.mjs");
  assert.equal(
    objectSubject(
      "a floating padlock with the text 'No API keys' appearing on its surface",
    ),
    "a floating padlock",
  );
  assert.equal(objectSubject("a box labeled FAST, glossy"), "a box");
  assert.equal(objectSubject('a sign saying "hello"'), "a sign");
  assert.equal(objectSubject("a robot with labels"), "a robot");
  assert.equal(objectSubject("a note saying it works"), "a note");
  assert.equal(objectSubject("a padlock with a label"), "a padlock");
  assert.equal(
    objectSubject("a kid's laptop"),
    "a kid's laptop",
    "an apostrophe is not a quote",
  );
  for (const plain of [
    "a reading lamp",
    "an engraved key",
    "a labeled jar",
    "a rock 'n' roll guitar",
    "a box with sign-up form",
    "an engraved Victorian key",
  ])
    assert.equal(
      objectSubject(plain),
      plain,
      "a describing word is not text on the object",
    );
});

test("setup picks the writer from VRAM, else from memory", async () => {
  const { writerFor, FLUX_FILES } = await import("./models.mjs");
  const vae =
    "Comfy-Org/flux2-klein-4B/resolve/main/split_files/vae/flux2-vae.safetensors";
  assert.equal(FLUX_FILES[2].url, `https://huggingface.co/${vae}`);
  assert.equal(writerFor({ vramGB: 8, ramGB: 16 }).model, "qwen3.5:9b");
  assert.equal(
    writerFor({ vramGB: 8, ramGB: 8 }).model,
    "qwen3.5:2b",
    "8 GB of memory caps it",
  );
  assert.equal(
    writerFor({ vramGB: 3, ramGB: 16 }).model,
    "qwen3.5:4b",
    "a small card counts as none",
  );
  assert.equal(writerFor({ ramGB: 8, mac: true }).model, "qwen3.5:2b");
  assert.equal(writerFor({ vramGB: 6, ramGB: 32 }).model, "qwen3.5:4b");
  assert.equal(writerFor({ ramGB: 16, mac: true }).model, "qwen3.5:9b");
  assert.equal(
    writerFor({ ramGB: 16 }).model,
    "qwen3.5:4b",
    "a PC with no NVIDIA card runs it on the processor",
  );
  assert.equal(writerFor({ ramGB: 8 }).model, "qwen3.5:2b");
  assert.equal(
    writerFor({ ramGB: 14.7 }).model,
    "qwen3.5:4b",
    "16 GB as Windows reports it",
  );
  assert.equal(
    writerFor({ vramGB: 8, ramGB: 4 }),
    null,
    "4 GB: the mini-studio",
  );
});

test("a short video gets few scenes and a word budget that fits its length", () => {
  for (const sec of [8, 15, 30]) {
    const [, n, w] = lengthText(sec)
      .match(/at most (\d+) scenes and (\d+) spoken words/)
      .map(Number);
    const est = w / WORDS_PER_SEC + n * SCENE_OVERHEAD_SEC; // the studio's own speech estimate
    assert.ok(
      Math.abs(est - sec) <= sec * 0.15,
      `${sec} s budget reads ${est.toFixed(1)} s`,
    );
    assert.ok(
      n * SCENE_MIN_SEC <= sec,
      `${n} scenes cannot render in ${sec} s`,
    );
  }
  assert.match(formatText({ seconds: 8 }), /at most 2 scenes/);
});

test("the brand kit keeps a logo already in its folder instead of drawing the initial", async () => {
  const { makeBrandKit } = await import("../brand/brand-kit.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kit-"));
  const mark =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10" fill="#222"/></svg>';
  fs.writeFileSync(path.join(dir, "logo-mark.svg"), mark);
  const kit = await makeBrandKit({ name: "Kit Test", outDir: dir });
  assert.equal(kit.sources.logo, "your file logo-mark.svg");
  assert.match(kit.logo, /logo\.svg$/);
  assert.ok(
    fs.existsSync(path.join(dir, "logo-mark.svg")),
    "the hand-made mark is never deleted",
  );
});

test("a rerun reuses the logo the last kit chose, with its first source, and never a stale file", async () => {
  const { makeBrandKit } = await import("../brand/brand-kit.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kit-"));
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 10"><rect width="20" height="10" fill="#222"/></svg>';
  fs.writeFileSync(path.join(dir, "logo.svg"), svg);
  fs.writeFileSync(path.join(dir, "logo.png"), "stale, not a picture");
  const prev = {
    logo: "brands/x/logo.svg",
    sources: { logo: "inline SVG marked logo" },
  };
  fs.writeFileSync(path.join(dir, "brand.json"), JSON.stringify(prev));
  const kit = await makeBrandKit({ name: "Kit Rerun", outDir: dir });
  assert.equal(kit.sources.logo, "inline SVG marked logo");
  assert.match(kit.logo, /logo\.svg$/);
  assert.ok(fs.existsSync(path.join(dir, "logo.png")), "nothing is deleted");
});

test("the user's own saved logo beats the page's guess; the page's old guess does not", async () => {
  const { makeBrandKit } = await import("../brand/brand-kit.mjs");
  const svg = (w) =>
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} 10"><rect width="${w}" height="10" fill="#222"/></svg>`;
  const dom = `<html><body><header><a href="/">${svg(30).replace("<svg ", '<svg class="logo" ')}</a></header></body></html>`;
  const run = async (from) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "kit-"));
    fs.writeFileSync(path.join(dir, "logo.svg"), svg(10));
    fs.writeFileSync(
      path.join(dir, "brand.json"),
      JSON.stringify({ logo: "b/k/logo.svg", sources: { logo: from } }),
    );
    return makeBrandKit({ name: "Kit Order", outDir: dir, dom });
  };
  assert.equal(
    (await run("your file mark.svg")).sources.logo,
    "your file mark.svg",
  );
  assert.equal(
    (await run("inline SVG marked logo")).logoAspect,
    3,
    "the page's new logo wins over its old one",
  );
  const odd = fs.mkdtempSync(path.join(os.tmpdir(), "kit-"));
  fs.writeFileSync(path.join(odd, "logo.svg"), svg(10));
  fs.writeFileSync(path.join(odd, "brand.json"), JSON.stringify({ logo: 5 }));
  const kit = await makeBrandKit({ name: "Kit Odd", outDir: odd });
  assert.equal(
    kit.sources.logo,
    "your file logo.svg",
    "a hand-dropped logo counts; a bad brand.json doesn't crash",
  );
});

// ---- the writer leaves the GPU before the build ----
import { unloadModels } from "./ollama.mjs";

test("unloadModels asks Ollama to drop every loaded model, and is quiet when Ollama is down", async () => {
  const real = globalThis.fetch;
  const sent = [];
  globalThis.fetch = async (url, init) => {
    sent.push([String(url), init?.body]);
    return { json: async () => ({ models: [{ name: "qwen3.5:9b" }] }) };
  };
  try {
    assert.deepEqual(await unloadModels(), ["qwen3.5:9b"]);
    assert.match(sent[1][0], /\/api\/generate$/);
    assert.deepEqual(JSON.parse(sent[1][1]), {
      model: "qwen3.5:9b",
      keep_alive: 0,
    });
    globalThis.fetch = async () => {
      throw new Error("ECONNREFUSED");
    };
    assert.deepEqual(await unloadModels(), []);
  } finally {
    globalThis.fetch = real;
  }
});

test("findBrowser knows snap Chromium on Linux and Chromium.app on macOS", () => {
  for (const p of [
    "/snap/bin/chromium",
    "/usr/bin/google-chrome-stable",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
  ])
    assert.equal(
      findBrowser((c) => c === p),
      p,
    );
});

test("compose reads the same example files on every clone unless local ones are asked for", async () => {
  const { exampleFiles } = await import("./compose.mjs");
  const files = [
    "product-launch.json",
    "acme-gold.json",
    "x.local.json",
    "duolingo.json",
    "spacefs-metaphor-v2.json",
    "bugfix-reel.json",
    "generated-1.json",
  ];
  assert.deepEqual(exampleFiles(files, false), [
    "bugfix-reel.json",
    "product-launch.json",
  ]);
  assert.deepEqual(exampleFiles(files, true), [
    "acme-gold.json",
    "duolingo.json",
    "x.local.json",
    "bugfix-reel.json",
    "product-launch.json",
  ]);
});

test("missing ComfyUI doesn't block a video; a missing writer or tool does", async () => {
  const { blockingRows } = await import("./doctor.mjs");
  const row = (level, ok) => ({ level, ok, name: level });
  assert.deepEqual(
    blockingRows([
      row("images", false),
      row("optional", false),
      row("required", true),
    ]),
    [],
  );
  assert.equal(
    blockingRows([row("writer", false), row("required", false)]).length,
    2,
  );
});

test("a clock time sets a scene, it isn't a claim; a number next to it still is", async () => {
  const { findNumbers } = await import("./numbers.mjs");
  const digits = (s) => findNumbers(s).map((n) => n.digits);
  assert.deepEqual(digits("It's 3 AM. Your pager goes off."), []);
  assert.deepEqual(digits("At 11:30 p.m. the build breaks."), []);
  assert.deepEqual(digits("Up at 7 o'clock, shipped by 9pm."), []);
  assert.deepEqual(digits("3 AM alerts, fixed in 40 seconds"), ["40"]);
  assert.deepEqual(digits("Cuts 3 amps of draw"), ["3"]);
});

test("copyEditPass asks the editor to fix an invented number even when the length is fine, and keeps the fix", async () => {
  const invented = AGENCY.map((l, i) =>
    i === 0 ? "You lost the last five minutes of work. Again?" : l,
  );
  const prompts = [];
  const out = await copyEditPass(copySb(invented), {
    sources: COPY_SRC,
    llm: async (system, prompt) => {
      prompts.push(prompt);
      return reply(AGENCY);
    },
  });
  assert.equal(prompts.length, 1);
  assert.match(prompts[0], /"five" is not in the FACTS/);
  assert.equal(out.accepted, true);
  assert.equal(out.storyboard.scenes[0].say, AGENCY[0]);
});

test("a clock time written in words isn't a claim either", async () => {
  const { findNumbers } = await import("./numbers.mjs");
  assert.deepEqual(findNumbers("It's three AM. The pager screams."), []);
  assert.deepEqual(findNumbers("Back at twelve o'clock"), []);
  assert.deepEqual(
    findNumbers("three hours saved").map((n) => n.digits),
    ["3"],
  );
});

test("expectedSha follows Hugging Face's own redirects to the published SHA-256, and gives up off-site", async () => {
  const { expectedSha } = await import("./models.mjs");
  const sha = "a".repeat(64);
  const res = (h) => ({ headers: { get: (k) => h[k] ?? null } });
  const seen = [];
  const hf = async (u) => {
    seen.push(u);
    return u.endsWith("/old/f.bin")
      ? res({ location: "/new/f.bin" })
      : res({ "x-linked-etag": `"${sha}"`, location: "https://cdn.example/x" });
  };
  assert.equal(await expectedSha("https://huggingface.co/old/f.bin", hf), sha);
  assert.deepEqual(seen, [
    "https://huggingface.co/old/f.bin",
    "https://huggingface.co/new/f.bin",
  ]);
  assert.equal(
    await expectedSha("https://x.example/f", async () =>
      res({ location: "https://cdn.example/y" }),
    ),
    null,
  );
  assert.equal(
    await expectedSha("https://x.example/f", async () =>
      res({ "x-linked-etag": '"abc"' }),
    ),
    null,
  );
});

test("doctor counts the render browser only when the download finished", async () => {
  const { renderBrowserReady } = await import("./doctor.mjs");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shell-"));
  const v = path.join(dir, "158.0-remotion-v3");
  fs.mkdirSync(v);
  fs.writeFileSync(path.join(v, "chromium-headless-shell-win-x64.zip"), "");
  fs.writeFileSync(path.join(v, "download.lock"), "");
  assert.equal(renderBrowserReady(dir), false, "a cut-off download");
  fs.mkdirSync(path.join(v, "chrome-headless-shell-win64"));
  fs.writeFileSync(
    path.join(v, "chrome-headless-shell-win64", "chrome-headless-shell.exe"),
    "",
  );
  fs.writeFileSync(path.join(v, "VERSION"), "158.0");
  assert.equal(renderBrowserReady(dir), true);
  assert.equal(renderBrowserReady(path.join(dir, "missing")), false);
});

test("a scene that needs FLUX or LTX is spotted, so Approve can lock without an image generator", async () => {
  const { needsGeneratedImage } = await import("./compose.mjs");
  assert.equal(
    needsGeneratedImage({
      type: "object-line",
      objectAiImage: { prompt: "a box" },
    }),
    true,
  );
  assert.equal(
    needsGeneratedImage({
      type: "clip",
      clip: { aiVideo: { prompt: "waves" } },
    }),
    true,
  );
  assert.equal(
    needsGeneratedImage({
      type: "object-line",
      objectImage: "library/objects/box.png",
    }),
    false,
  );
  assert.equal(
    needsGeneratedImage({
      type: "end-card",
      say: "aiImage is just a word here",
    }),
    false,
  );
  assert.equal(
    needsGeneratedImage({ type: "type-sky", skyAiImage: { prompt: "dawn" } }),
    true,
  );
  assert.equal(
    needsGeneratedImage({ type: "orb", orbAiVideo: { prompt: "glow" } }),
    true,
  );
  assert.equal(
    needsGeneratedImage({ type: "image", aiImage: "a cat on a desk" }),
    true,
  );
  assert.equal(needsGeneratedImage({ type: "image", aiImage: "" }), false);
});

test("STUDIO_IMAGES reads the usual yes and no words", async () => {
  const { hasImageGenerator } = await import("./doctor.mjs");
  const before = process.env.STUDIO_IMAGES;
  try {
    for (const v of ["1", "true", "YES", "on"]) {
      process.env.STUDIO_IMAGES = v;
      assert.equal(hasImageGenerator(), true, v);
    }
    for (const v of ["0", "false", "No", "off"]) {
      process.env.STUDIO_IMAGES = v;
      assert.equal(hasImageGenerator(), false, v);
    }
  } finally {
    if (before === undefined) delete process.env.STUDIO_IMAGES;
    else process.env.STUDIO_IMAGES = before;
  }
});

test("without an image generator the writer never sees scenes that always generate an image", async () => {
  const { catalogText } = await import("./draft.mjs");
  const { NOT_TEXT } = await import("./compose.mjs");
  const before = process.env.STUDIO_IMAGES;
  try {
    process.env.STUDIO_IMAGES = "0";
    const off = catalogText("");
    assert.doesNotMatch(off, /^- (type-sky|sky-rail|customizer-split) /m);
    assert.match(off, /^- end-card /m);
    process.env.STUDIO_IMAGES = "1";
    assert.match(catalogText(""), /^- type-sky /m);
  } finally {
    if (before === undefined) delete process.env.STUDIO_IMAGES;
    else process.env.STUDIO_IMAGES = before;
  }
  assert.match(
    "needs a generated image, and no image generator (ComfyUI) is installed",
    NOT_TEXT,
    "rewriting text can't fix it",
  );
});

test("needsImages in the catalog matches the scene examples that generate an image", async () => {
  const { sceneExamples, needsGeneratedImage } = await import("./compose.mjs");
  const { CATALOG } = await import("./storyboard.mjs");
  const ex = sceneExamples();
  // object-line is the one exception: compose swaps in a library object when one matches.
  const generating = Object.keys(ex)
    .filter((id) => id !== "object-line" && needsGeneratedImage(ex[id]))
    .sort();
  const flagged = CATALOG.scenes
    .filter((s) => s.needsImages)
    .map((s) => s.id)
    .sort();
  assert.deepEqual(flagged, generating);
  assert.equal(
    needsGeneratedImage({ aiImage: {} }),
    false,
    "no prompt, nothing generated",
  );
  assert.equal(
    needsGeneratedImage({ backgroundAiImage: { prompt: "x" } }),
    false,
    "assets.py doesn't read it",
  );
});

test("the scene gallery: small pictures, each one on the page, and a reason for every scene without one", async () => {
  const { CATALOG, GALLERY, galleryPage, MAX_BYTES } =
    await import("./gallery.mjs");
  const page = fs.readFileSync(path.join(GALLERY, "README.md"), "utf8");
  const pictures = fs.readdirSync(GALLERY).filter((f) => f.endsWith(".jpg"));
  assert.ok(pictures.length > 0);
  for (const f of pictures) {
    assert.ok(fs.statSync(path.join(GALLERY, f)).size <= MAX_BYTES, f);
    assert.ok(page.includes(`src="${f}"`), `${f} is not on the page`);
  }
  for (const [, f] of page.matchAll(/src="([^"]+)"/g))
    assert.ok(pictures.includes(f), `the page shows ${f}, which is not there`);

  const [first, second] = CATALOG;
  const small = galleryPage([first, second], (id) => id === first.id, {});
  assert.match(small, new RegExp(`src="${first.id}\\.jpg"`));
  assert.match(
    small,
    new RegExp(`- \\*\\*${second.id}:.*\\(no sample content\\)`),
  );
});

test("hardware profiles: each card and system gets the right profile and PyTorch build, without the hardware", async () => {
  const h = await import("./hardware.mjs");
  // Real output from the tested laptop (Ryzen built-in graphics + RTX 3070 Ti).
  const win = `[{"Name":"AMD Radeon(TM) Graphics","AdapterRAM":536870912},{"Name":"NVIDIA GeForce RTX 3070 Ti Laptop GPU","AdapterRAM":4293918720}]`;
  const fake = (outs) => (cmd) => ({
    status: outs[cmd] ? 0 : 1,
    stdout: outs[cmd] || "",
  });
  const at = (platform, arch, outs, ramGB = 16) =>
    h.detectHardware({ run: fake(outs), platform, arch, ramGB });

  const nv = at("win32", "x64", {
    "nvidia-smi": "NVIDIA GeForce RTX 3070 Ti Laptop GPU, 8192\n",
    powershell: win,
  });
  assert.equal(nv.profile, "cuda");
  assert.equal(nv.gpu.vramGB, 8);
  assert.match(h.torchPackages("cuda").join(" "), /\+cu124 .*whl\/cu124/);

  const amdWin = at("win32", "x64", { powershell: win }); // no NVIDIA driver: the built-in Radeon
  assert.equal(amdWin.gpu.vendor, "amd");
  assert.equal(amdWin.profile, "cpu", "no ROCm PyTorch on Windows");

  const rocm = at("linux", "x64", {
    "rocm-smi": `{"card0":{"Card series":"Radeon RX 7900 XTX","VRAM Total Memory (B)":"25753026560"}}`,
  });
  assert.deepEqual(
    [rocm.profile, rocm.gpu.name, Math.round(rocm.gpu.vramGB)],
    ["rocm", "Radeon RX 7900 XTX", 24],
  );
  assert.match(
    h.torchPackages("rocm").join(" "),
    /\+rocm6\.2\.4 .*whl\/rocm6\.2\.4/,
  );

  const amdNoRocm = at("linux", "x64", {
    lspci:
      "03:00.0 VGA compatible controller: Advanced Micro Devices, Inc. [AMD/ATI] Navi 31 [Radeon RX 7900 XTX]",
  });
  assert.deepEqual([amdNoRocm.gpu.vendor, amdNoRocm.profile], ["amd", "cpu"]);

  const mac = at("darwin", "arm64", {}, 24);
  assert.deepEqual([mac.profile, mac.gpu.vramGB], ["mps", 24]);
  assert.deepEqual(h.torchPackages("mps"), [
    "torch==2.6.0",
    "torchaudio==2.6.0",
    "torchvision==0.21.0",
  ]);

  const arc = at("win32", "x64", {
    powershell: `{"Name":"Intel(R) Arc(TM) A770 Graphics","AdapterRAM":4293918720}`,
  });
  assert.equal(arc.profile, "xpu");

  const none = at("linux", "x64", {});
  assert.deepEqual([none.gpu, none.profile], [null, "cpu"]);
  assert.match(
    h.torchPackages("cpu", { platform: "linux", arch: "x64" }).join(" "),
    /\+cpu .*whl\/cpu/,
  );
  assert.match(h.describeHardware(none), /processor only/);
  assert.equal(h.parseRocmSmi("not json"), null);
  // lspci: the Arc beats the built-in Intel graphics, and "Corporation" is not "ATI".
  const lspci = [
    "00:02.0 VGA compatible controller: Intel Corporation Raptor Lake-S GT1 [UHD Graphics 770]",
    "03:00.0 VGA compatible controller: Intel Corporation DG2 [Arc A770]",
  ].join("\n");
  assert.equal(h.parseLspci(lspci).name, "Intel Corporation DG2 [Arc A770]");
  assert.equal(
    h.parseLspci(
      "01:00.0 VGA compatible controller: NVIDIA Corporation GA104 [GeForce RTX 3070]",
    ),
    null,
  );
  assert.deepEqual(
    h.torchPackages("cpu", { platform: "linux", arch: "arm64" }),
    h.torchPackages("mps"),
  );
  assert.match(h.hardwareHint(amdWin), /No PyTorch build uses this card/);
  assert.match(
    h.hardwareHint({ gpu: { vendor: "nvidia" }, profile: "cuda" }),
    /Less than 8 GB/,
  );
});

test("a revision that rewrites a line gets a new screen; an unchanged scene keeps its screen", async () => {
  const { keepScreens } = await import("./draft.mjs");
  const old = withScreen(
    { ...ctaScene(), say: "Fifty times a second." },
    { lines: ["Urban noise."] },
  );
  const same = withScreen(
    { ...ctaScene(), say: "Ship it." },
    { lines: ["Ship it."] },
  );
  const next = {
    scenes: [
      { ...ctaScene(), say: "Folds flat. Goes anywhere." }, // same visual, new line
      { ...ctaScene(), say: "Ship it." }, // unchanged
    ],
  };
  keepScreens(next, { scenes: [old, same] });
  assert.equal(
    next.scenes[0].screen,
    undefined,
    "the old text must not stay under the new voice",
  );
  assert.deepEqual(next.scenes[1].screen, { lines: ["Ship it."] });
});

import {
  clipCacheReady,
  clipFrames,
  clipModelPath,
  clipSize,
  ensureBlenderClip,
  planBlenderClip,
  renderBlenderClips,
} from "./blender-clips.mjs";
import { missingBlenderMessage } from "../motion/blender.mjs";
import { ROOT } from "./project.mjs";

function blenderTempRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "acme-blender-"));
  fs.mkdirSync(path.join(root, "pipeline", "blender"), { recursive: true });
  for (const f of ["parts_assemble.py", "kit3d.py", "assemble_plan.py"])
    fs.writeFileSync(path.join(root, "pipeline", "blender", f), `# ${f}\n`);
  fs.mkdirSync(path.join(root, "public", "library", "models"), {
    recursive: true,
  });
  fs.writeFileSync(
    path.join(root, "public", "library", "models", "gadget.glb"),
    "glb-one",
  );
  return root;
}

test("product-assemble clips use the canvas size, frame range and cache key of the model, words, timing and scripts", () => {
  const root = blenderTempRoot();
  try {
    const scene = {
      type: "product-assemble",
      src: "library/models/gadget.glb",
      words: ["Snap. Click. Done."],
      axis: "y",
      seconds: 4.2,
    };
    assert.deepEqual(clipFrames(2), {
      fps: 30,
      first: 0,
      last: 119,
      seconds: 4,
    });
    assert.equal(clipFrames(4.2).last, 125);
    assert.equal(clipFrames(8.3).last, 248);
    assert.equal(clipSize("16:9"), "1920x1080");
    assert.equal(clipSize("9:16"), "1080x1920");
    // no aspect renders portrait, the same fallback as getCanvasDimensions() in src/theme.ts
    assert.equal(clipSize(undefined), "1080x1920");
    assert.equal(planBlenderClip(scene, { root }).size, "1080x1920");
    assert.throws(() => clipFrames(0), /no resolved seconds/);
    assert.throws(
      () => clipModelPath("library/models/gadget.obj", root),
      /\.glb/,
    );
    assert.throws(
      () => clipModelPath("../secret.glb", root),
      /stay under public/,
    );
    const base = planBlenderClip(scene, { root, aspect: "16:9" });
    assert.match(base.clip, /^build\/blender\/[0-9a-f]{16}$/);
    assert.equal(base.size, "1920x1080");
    assert.equal(base.props.model, "model.glb");
    assert.equal(base.props.seconds, 4.2);
    assert.equal(base.scale, 100);
    assert.equal(base.samples, 96);
    const quick = planBlenderClip(scene, {
      root,
      aspect: "16:9",
      quality: "quick",
    });
    assert.equal(quick.scale, 25);
    assert.ok(quick.samples < base.samples);
    assert.notEqual(quick.hash, base.hash);
    assert.throws(
      () => planBlenderClip(scene, { root, quality: "best" }),
      /unknown clip quality/,
    );
    assert.throws(
      () => planBlenderClip(scene, { root, quality: "constructor" }),
      /unknown clip quality/,
    );
    assert.throws(
      () => planBlenderClip({ ...scene, words: ["a", "b", "c"] }, { root }),
      /up to 2 lines/,
    );
    assert.throws(
      () => planBlenderClip({ ...scene, words: [1] }, { root }),
      /up to 2 lines/,
    );
    assert.throws(
      () => planBlenderClip({ ...scene, axis: "Y" }, { root }),
      /x, y or z/,
    );
    const changed = [
      planBlenderClip(
        { ...scene, words: ["Snap. Click.", "Done."] },
        { root, aspect: "16:9" },
      ).hash,
      planBlenderClip({ ...scene, axis: "x" }, { root }).hash,
      planBlenderClip({ ...scene, seconds: 5 }, { root }).hash,
      planBlenderClip(scene, { root, aspect: "9:16" }).hash,
    ];
    for (const h of changed) assert.notEqual(h, base.hash);
    fs.writeFileSync(
      path.join(root, "public", "library", "models", "gadget.glb"),
      "glb-two",
    );
    const newModel = planBlenderClip(scene, { root, aspect: "16:9" }).hash;
    assert.notEqual(newModel, base.hash);
    fs.writeFileSync(
      path.join(root, "pipeline", "blender", "assemble_plan.py"),
      "# edited\n",
    );
    assert.notEqual(
      planBlenderClip(scene, { root, aspect: "16:9" }).hash,
      newModel,
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a product-assemble clip cache is ready only when the manifest and every frame match", () => {
  const root = blenderTempRoot();
  try {
    const scene = {
      type: "product-assemble",
      src: "library/models/gadget.glb",
      seconds: 4,
    };
    const plan = planBlenderClip(scene, { root });
    fs.mkdirSync(plan.dir, { recursive: true });
    assert.equal(clipCacheReady(plan.dir, plan.manifestPath, plan), false);
    const frames = {};
    for (let i = plan.frames.first; i <= plan.frames.last; i++) {
      const name = `${String(i).padStart(4, "0")}.png`;
      fs.writeFileSync(path.join(plan.dir, name), "png");
      frames[name] = 3;
    }
    const manifest = { version: 1, hash: plan.hash, ...plan.frames, frames };
    fs.writeFileSync(plan.manifestPath, JSON.stringify(manifest));
    assert.equal(clipCacheReady(plan.dir, plan.manifestPath, plan), true);
    fs.writeFileSync(path.join(plan.dir, "0003.png"), "longer png");
    assert.equal(clipCacheReady(plan.dir, plan.manifestPath, plan), false);
    fs.writeFileSync(path.join(plan.dir, "0003.png"), "png");
    fs.writeFileSync(
      plan.manifestPath,
      JSON.stringify({ ...manifest, hash: "other" }),
    );
    assert.equal(clipCacheReady(plan.dir, plan.manifestPath, plan), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("a product-assemble scene takes the project's model, keeps its words, and needs a model to approve", () => {
  const slug = `_test-assemble-${process.pid}`;
  const dir = projectDir(slug);
  const project = {
    slug,
    product: { url: "", info: "A gadget made of parts." },
    idea: "",
    reference: "",
    models: [{ id: "gadget", file: "library/models/padlock.glb" }],
  };
  writeJSON(`${dir}/project.json`, project);
  try {
    const s = withScreen(
      {
        id: 1,
        role: "feature",
        say: "Three parts snap together.",
        shows: "Three parts landing and closing into a gadget.",
        proves: "the gadget is built from parts",
        scene: "product-assemble",
        fit: "template",
        model: "gadget",
      },
      {
        type: "product-assemble",
        src: "library/models/example-wrong.glb",
        words: ["Snap. Click. Done.", "Made to go."],
      },
    );
    const sb = { ...good(), scenes: [s] };
    const ok = checkRenderable(slug, sb, {
      sources: { P1: "Three parts snap together. Made to go." },
    });
    assert.deepEqual(ok.blockers, []);
    const script = JSON.parse(
      fs.readFileSync(`${dir}/video.preview.json`, "utf8"),
    );
    assert.equal(script.scenes[0].src, "library/models/padlock.glb");
    assert.deepEqual(script.scenes[0].words, [
      "Snap. Click. Done.",
      "Made to go.",
    ]);
    assert.equal(script.scenes[0].clip, undefined);

    writeJSON(`${dir}/project.json`, { ...project, models: [] });
    const noModel = checkRenderable(slug, sb, {
      sources: { P1: "Three parts snap together. Made to go." },
    });
    assert.ok(
      noModel.blockers.some((b) => /'src' must be a \.glb/.test(b)),
      noModel.blockers.join("\n"),
    );
    assert.equal(noModel.ready, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("catalog: product-assemble is listed with an example and a 4 second minimum", () => {
  const entry = CATALOG.scenes.find((s) => s.id === "product-assemble");
  assert.ok(entry);
  assert.equal(entry.family, "app");
  assert.ok(entry.minSec >= 4);
  const ex = sceneExamples()["product-assemble"];
  assert.equal(ex.type, "product-assemble");
  assert.ok(fs.existsSync(path.join(ROOT, "public", ex.src)));
});

test("product-assemble clips render once through Blender, reuse the cache and explain a missing Blender", () => {
  const root = blenderTempRoot();
  try {
    const scene = {
      type: "product-assemble",
      src: "library/models/gadget.glb",
      words: ["Snap. Click. Done."],
      axis: "y",
      seconds: 4.2,
    };
    const resolvedFile = path.join(root, "resolved.json");
    fs.writeFileSync(
      resolvedFile,
      JSON.stringify({
        // no aspect: portrait, the same as getCanvasDimensions()
        scenes: [scene, { type: "end-card" }],
      }),
    );
    assert.equal(
      missingBlenderMessage({}),
      "Blender not found. Install it (free, blender.org) or set BLENDER_PATH to its program file.",
    );
    assert.throws(
      () =>
        renderBlenderClips(resolvedFile, {
          root,
          blender: null,
          env: {},
          log: () => {},
          spawn: () => {
            throw new Error("must not spawn");
          },
        }),
      /Blender not found\. Install it \(free, blender\.org\) or set BLENDER_PATH to its program file\..*product-assemble/s,
    );
    assert.throws(
      () =>
        renderBlenderClips(resolvedFile, {
          root,
          blender: null,
          env: { BLENDER_PATH: "C:/nope/blender.exe" },
          log: () => {},
        }),
      /BLENDER_PATH must be the full path of Blender's program file/,
    );
    const calls = [];
    const spawn = (program, args) => {
      calls.push(program);
      assert.equal(program, "C:/fake/blender.exe");
      const shot = JSON.parse(args[args.indexOf("--") + 1]);
      for (let f = shot.first; f <= shot.last; f++)
        fs.writeFileSync(
          path.join(shot.out, `${String(f).padStart(4, "0")}.png`),
          `frame-${f}`,
        );
      return { status: 0, signal: null };
    };
    const patched = renderBlenderClips(resolvedFile, {
      root,
      blender: "C:/fake/blender.exe",
      log: () => {},
      spawn,
    });
    const plan = planBlenderClip(scene, { root, aspect: "9:16" });
    assert.equal(calls.length, 1);
    assert.equal(patched.scenes[0].clip, plan.clip);
    assert.equal(patched.scenes[0].fps, 30);
    assert.equal(patched.scenes[0].first, 0);
    assert.equal(patched.scenes[0].last, 125);
    assert.equal(patched.scenes[1].clip, undefined);
    assert.ok(fs.existsSync(plan.propsPath));
    assert.ok(fs.existsSync(path.join(plan.dir, "model.glb")));
    const manifest = JSON.parse(fs.readFileSync(plan.manifestPath, "utf8"));
    assert.equal(manifest.hash, plan.hash);
    assert.equal(Object.keys(manifest.frames).length, 126);

    const again = renderBlenderClips(resolvedFile, {
      root,
      blender: null,
      env: {},
      log: () => {},
      spawn: () => {
        calls.push("spawned");
        return { status: 1 };
      },
    });
    assert.equal(calls.length, 1);
    assert.equal(again.scenes[0].last, 125);

    fs.writeFileSync(
      path.join(plan.dir, "0003.png"),
      "tampered-frame-with-longer-content",
    );
    assert.throws(
      () =>
        ensureBlenderClip(scene, {
          root,
          aspect: "9:16",
          blender: null,
          env: {},
          log: () => {},
        }),
      /Blender not found/,
    );
    const resumed = ensureBlenderClip(scene, {
      root,
      aspect: "9:16",
      blender: "C:/fake/blender.exe",
      log: () => {},
      spawn: (program, args) => {
        assert.ok(!fs.existsSync(path.join(plan.dir, "0003.png")));
        return spawn(program, args);
      },
    });
    assert.equal(resumed.clip, plan.clip);
    assert.equal(calls.length, 2);

    let quickShot;
    ensureBlenderClip(scene, {
      root,
      aspect: "9:16",
      quality: "quick",
      blender: "C:/fake/blender.exe",
      log: () => {},
      spawn: (program, args) => {
        quickShot = JSON.parse(args[args.indexOf("--") + 1]);
        return spawn(program, args);
      },
    });
    assert.equal(quickShot.size, "1080x1920");
    assert.equal(quickShot.scale, 25);
    assert.equal(quickShot.samples, 16);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

import { captionCues, toSrt, toVtt } from "../captions.mjs";

/** Word timings as voice.py writes them: 0.3 s a word, and a 0.5 s silence after "|". */
const timedScene = (line) => {
  let t = 0;
  const wordTimings = [];
  for (const word of line.split(" ")) {
    if (word === "|") t += 0.5;
    else wordTimings.push({ word, start: t, end: (t += 0.3) });
  }
  const say = line.replaceAll(" |", "");
  return { type: "hook", say, audio: "a.wav", seconds: 4, wordTimings };
};

test("captions follow the video: a new one at each scene and pause, late where the voice waits for a transition", () => {
  const script = {
    voiceLeadSec: 0.25, // the second scene has a transition, so its voice starts 0.25 s after the cut
    scenes: [
      timedScene("Meet Acme. | It sorts your files."),
      timedScene("Try <it> now."),
    ],
  };
  const cues = captionCues(script);
  assert.equal(
    toSrt(cues),
    `1
00:00:00,000 --> 00:00:01,000
Meet Acme.

2
00:00:01,100 --> 00:00:02,300
It sorts your files.

3
00:00:04,250 --> 00:00:05,250
Try <it> now.
`,
  );
  assert.match(toVtt(cues), /^WEBVTT\n\n00:00:00\.000 --> 00:00:01\.000\n/);
  assert.match(toVtt(cues), /\nTry &lt;it> now\.\n$/);
});

test("a long line becomes captions of at most two lines of 42 characters, with every word once", () => {
  const say =
    "Your disk is full again, and you have no idea which of the forty folders in there is the one that ate all of it " +
    "this week. https://acme.example/a-link-that-is-longer-than-one-line-of-a-caption";
  const cues = captionCues({ scenes: [{ ...timedScene(say), seconds: 20 }] });
  assert.equal(cues.flatMap((c) => c.lines).join(" "), say);
  for (const [i, { start, end, lines }] of cues.entries()) {
    assert.ok(lines.length <= 2, lines.join(" / "));
    for (const l of lines) assert.ok(l.length <= 42 || !l.includes(" "), l);
    assert.ok(start < end && end <= (cues[i + 1]?.start ?? 20), `${i}`);
  }
});

test("a video built without word timings says so", () => {
  const scenes = [timedScene("Meet Acme."), { say: "Hi.", seconds: 2 }];
  assert.throws(() => captionCues({ scenes }), /scene 2 has no word timings/);
});

test("npm run validate checks the avatar in the branding files", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "branding-"));
  const me = { name: "Jo", title: "Maker", handle: "@jo" };
  const write = (file, data) =>
    fs.writeFileSync(path.join(dir, file), JSON.stringify(data));
  const check = () =>
    spawnSync(
      process.execPath,
      [path.join(ROOT, "scripts", "validate-script.mjs")],
      { cwd: dir, encoding: "utf8" },
    );
  try {
    fs.mkdirSync(path.join(dir, "public", "brands"), { recursive: true });
    fs.writeFileSync(path.join(dir, "public", "brands", "me.jpg"), "");
    write("branding.json", me);
    write("branding.local.json", { avatar: "brands/me.jpg" }); // your own file holds only what it changes
    assert.equal(check().status, 0, check().stderr);
    for (const [avatar, problem] of [
      ["brands/you.jpg", /avatar.*public\/brands\/you\.jpg does not exist/],
      ["https://example.com/me.jpg", /avatar.*picture under public/],
      ["../me.jpg", /avatar.*picture under public/],
      ["brands/me.txt", /avatar.*picture under public/],
      [7, /avatar.*picture under public/],
    ])
      for (const [file, data] of [
        ["branding.json", { ...me, avatar }],
        ["branding.local.json", { avatar }],
      ]) {
        write("branding.json", me);
        write("branding.local.json", {});
        write(file, data);
        assert.match(check().stderr, problem, `${file} ${avatar}`);
      }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

import { STORYBOARD_ASPECTS } from "./formats.mjs";

test("storyboard videos are 9:16 or 16:9: the CLI, review page and checker agree; 1:1 is refused at the start (#477)", async () => {
  assert.deepEqual(STORYBOARD_ASPECTS, ["9:16", "16:9"]);
  const { styleBrief } = await import("./style.mjs");
  const square = styleBrief({ duration_sec: 20, format: "square 1:1" });
  assert.equal(square.format, "9:16", "a square reference is closest to 9:16");
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aspects-"));
  const sbFile = path.join(sizelessProject(root), "storyboard.json");
  const old = readJSON(sbFile);
  writeJSON(sbFile, { ...old, story: { ...old.story, format: "1:1" } });
  assert.match(
    await inProjects(
      root,
      `import { renderReview } from "./review.mjs"; console.log(renderReview("acme-notes"));`,
    ),
    /<option selected disabled>1:1 \(not allowed\)<\/option>/,
    "an old square storyboard shows its format, not 9:16",
  );
  writeJSON(sbFile, old);
  const page = await inProjects(
    root,
    `import { renderReview } from "./review.mjs"; console.log(renderReview("acme-notes"));`,
  );
  const select = page.match(/<select data-path="story.format">(.*?)<\/select>/);
  assert.deepEqual(
    [...select[1].matchAll(/value="([^"]+)"/g)].map((m) => m[1]),
    STORYBOARD_ASPECTS,
  );
  const cli = spawnSync(
    process.execPath,
    [
      path.join(ROOT, "scripts", "studio.mjs"),
      "new",
      "--info",
      "facts",
      "--aspect",
      "1:1",
    ],
    { env: { ...process.env, STUDIO_PROJECTS_DIR: root }, encoding: "utf8" },
  );
  assert.equal(cli.status, 1);
  assert.match(cli.stderr, /square \(1:1\) is only for plan videos/);
  assert.deepEqual(fs.readdirSync(root), ["acme-notes"], "no project is made");
  const video = path.join(root, "video.json");
  writeJSON(video, { aspect: "1:1", scenes: [] });
  const checker = spawnSync(
    process.execPath,
    [path.join(ROOT, "scripts", "validate-script.mjs"), video],
    { encoding: "utf8" },
  );
  assert.match(
    checker.stderr,
    new RegExp(`Expected one of: ${STORYBOARD_ASPECTS.join(", ")}`),
  );
});
