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
    .replace("## Format\n", "## Format\n\nhow-to\n")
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

test("headings as people write them: colons, hyphens, closing hashes, parentheses", () => {
  const { flags, lists, unknown } = briefFileArgs(
    "\uFEFF## Idea ##\nX\n## Format:\nhow-to\n## Story beats (in order)\n- a\n## Must-not say:\n- free\n+ cheap\n-\n## Notes\nhi",
  );
  assert.equal(flags.format, "how-to");
  assert.match(flags.brief, /^Idea:\n- X\n\nStory beats, in order:\n- a/);
  assert.deepEqual(lists.must_not_say, ["free", "cheap"]); // a bare bullet is no item
  assert.deepEqual(unknown, ["notes"]); // reported, not silently lost
});

test("Style takes only style:, aspect: and seconds: lines; values pass on as written", () => {
  const style = (body) => briefFileArgs(`## Style\n${body}`);
  const { flags, unknown } = style(
    "style: Stickman\naspect: 9:16\nseconds: 30 sec\nmood: calm\nDoodle, vertical",
  );
  assert.deepEqual(flags, { style: "Stickman", aspect: "9:16", seconds: "30" });
  assert.deepEqual(unknown, ["style: mood: calm", "style: Doodle, vertical"]); // never guessed from
  for (const v of ["45", "45s", "45 seconds", "45 Sec"])
    assert.equal(style(`seconds: ${v}`).flags.seconds, "45", v);
  for (const v of ["30-45 seconds", "1:30", "about 30", "1 minute"])
    assert.throws(() => style(`seconds: ${v}`), new RegExp(`seconds: ${v}`));
});

test("a heading named like an Object property is just an unknown section", () => {
  const { unknown } = briefFileArgs(
    "## __proto__\nx\n## Constructor\ny\n## toString\nz",
  );
  assert.deepEqual(unknown, ["__proto__", "constructor", "tostring"]);
});

test("comments are cut by their markers: nested, back to back, or left open", () => {
  const { title } = briefFileArgs(
    "## Idea\nA <!-- x <!-- y --> B <!--a--><!--b--> C <!-- open\n## Facts\n- gone",
  );
  assert.equal(title, "A  B  C");
});
