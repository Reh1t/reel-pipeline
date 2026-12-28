import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { briefFileArgs } from "./brieffile.mjs";
import { ROOT } from "./project.mjs";

const TEMPLATE = fs.readFileSync(
  path.join(ROOT, "docs", "templates", "brief-2d.md"),
  "utf8",
);

test("the empty template gives no flags: every section falls back to today's behaviour", () => {
  assert.deepEqual(briefFileArgs(TEMPLATE), {
    flags: {},
    lists: { must_say: [], must_not_say: [], sources: [] },
    title: "",
    unknown: [],
  });
});

test("a filled brief maps onto the flags write already takes (brief v2)", () => {
  const filled = TEMPLATE.replace(
    "## Idea\n",
    "## Idea\n\nSunlight can lift\nwater uphill.\n",
  )
    .replace("## Format\n", "## Format\n\nHow-to.\n")
    .replace("style:\n", "style: doodle\n")
    .replace("seconds:\n", "seconds: 30 seconds\n")
    .replace(
      "## Story beats\n",
      "## Story beats\n\n1. A dry mountain house.\n2. Panels on the roof.\n",
    )
    .replace(
      "## Facts\n",
      "## Facts\n\n- A pump can run on solar panels. https://example.org/pump\n",
    )
    .replace(
      "## Must not say\n",
      "## Must not say\n\n- free forever\n- never breaks | ever\n",
    )
    .replace(
      "## Reference\n",
      "## Reference\n\nhttps://youtube.example/watch?v=ref\n",
    )
    .replace("## Voice notes\n", "## Voice notes\n\nCalm and warm.\n");
  const { flags, lists, title } = briefFileArgs(filled);
  assert.equal(flags.format, "how-to"); // a format of its own since #452
  assert.equal(flags.style, "doodle");
  assert.equal(flags.seconds, "30");
  assert.equal(flags.aspect, undefined); // left empty: the default
  assert.deepEqual(lists.must_say, []);
  assert.deepEqual(lists.must_not_say, ["free forever", "never breaks | ever"]); // kept whole
  assert.deepEqual(lists.sources, [
    "A pump can run on solar panels. https://example.org/pump",
  ]);
  assert.match(flags.brief, /^Idea:\n- Sunlight can lift water uphill\.\n/);
  assert.match(
    flags.brief,
    /Story beats, in order:\n- A dry mountain house\.\n- Panels on the roof\./,
  );
  assert.match(
    flags.brief,
    /Facts \(only these may be said\):\n- A pump can run/,
  );
  assert.match(flags.brief, /Voice notes:\n- Calm and warm\./);
  assert.doesNotMatch(flags.brief, /youtube|Copy this file/); // the reference and the comments stay out
  assert.equal(title, "Sunlight can lift water uphill."); // two lines, one idea
});

test("a repeated heading adds to its section; an unclosed comment is dropped to the end", () => {
  const { flags, lists } = briefFileArgs(
    "## Facts\n- one\n## Idea\nX\n## Facts\n- two\n<!-- left open\n## Voice notes\nloud",
  );
  assert.deepEqual(lists.sources, ["one", "two"]);
  assert.doesNotMatch(flags.brief, /left open|loud/);
});

test("headings and values as people write them: colons, hyphens, spaces, units", () => {
  const { flags, lists, unknown } = briefFileArgs(
    "\uFEFF## Idea\nX\n## Format:\nHow to\n## Style\naspect: vertical 9:16.\nseconds: 1 minute\n## Must-not say:\n- free\n## Notes\nhi",
  );
  assert.equal(flags.format, "how-to"); // "How to" as people write it
  assert.equal(flags.aspect, "9:16");
  assert.equal(flags.seconds, "60");
  assert.deepEqual(lists.must_not_say, ["free"]);
  assert.deepEqual(unknown, ["notes"]); // reported, not silently lost
});

test("lengths and aspects in the shapes people write; a bare bullet is not an item", () => {
  const len = (v) => briefFileArgs(`## Style\nseconds: ${v}`).flags.seconds;
  assert.equal(len("1:30"), "90");
  assert.equal(len("1 min 30 sec"), "90");
  assert.equal(len("1.5 minutes"), "90");
  assert.equal(len("about 30"), "30");
  assert.equal(len("long"), "long"); // passed on: the --seconds check names it
  assert.equal(briefFileArgs("## Style\naspect: 16x9").flags.aspect, "16:9");
  const { lists } = briefFileArgs("## Must not say\n-\n+ free\n1) cheap");
  assert.deepEqual(lists.must_not_say, ["free", "cheap"]);
});

test("ranges, closing hashes, parentheses, key-less style lines and format words", () => {
  const { flags, unknown } = briefFileArgs(
    "## Idea ##\nX\n## Format\nExplainer video\n## Style\nStickman, vertical, 30-45 seconds\n## Story beats (in order)\n- a",
  );
  assert.equal(flags.seconds, "30"); // a range is not a sum (it was 75)
  assert.equal(flags.style, "stickman");
  assert.equal(flags.aspect, "9:16");
  assert.equal(flags.format, "explainer");
  assert.match(flags.brief, /^Idea:\n- X/);
  assert.match(flags.brief, /Story beats, in order:\n- a/);
  assert.deepEqual(unknown, []);
});
