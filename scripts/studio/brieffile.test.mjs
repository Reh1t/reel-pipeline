import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { briefFileArgs, joinBrief } from "./brieffile.mjs";
import { ROOT } from "./project.mjs";

const TEMPLATE = fs.readFileSync(
  path.join(ROOT, "docs", "templates", "brief-2d.md"),
  "utf8",
);

test("the empty template gives no flags: every section falls back to today's behaviour", () => {
  assert.deepEqual(briefFileArgs(TEMPLATE), {
    flags: {},
    lists: { must_say: [], must_not_say: [], sources: [], beats: [] },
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
      "## Story beats\n\n1. A dry mountain house.\n2. Panels on the roof.\n3. Water at night.\n",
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
  assert.deepEqual(lists.beats, [
    "A dry mountain house.",
    "Panels on the roof.",
    "Water at night.",
  ]); // brief v2's beats drive the outline, so the brief's text doesn't repeat them
  assert.doesNotMatch(flags.brief, /Story beats|dry mountain/);
  assert.match(
    flags.brief,
    /Facts \(only these may be said\):\n- A pump can run/,
  );
  assert.match(flags.brief, /Voice notes:\n- Calm and warm\./);
  assert.doesNotMatch(flags.brief, /youtube|Copy this file/); // the reference and the comments stay out
  assert.equal(title, "Sunlight can lift water uphill."); // two lines, one idea
});

test("a repeated heading adds to its section", () => {
  const { lists } = briefFileArgs(
    "## Facts\n- one\n## Idea\nX\n## Facts\n- two",
  );
  assert.deepEqual(lists.sources, ["one", "two"]);
});

test("headings as people write them: colons, hyphens, closing hashes, parentheses", () => {
  const { flags, lists, unknown } = briefFileArgs(
    "\uFEFF## Idea ##\nX\n## Format:\nhow-to\n## Story beats (in order)\n- a\n## Must-not say:\n- free\n+ cheap\n-\n## Notes\nhi",
  );
  assert.equal(flags.format, "how-to");
  assert.equal(flags.brief, "Idea:\n- X");
  assert.deepEqual(lists.beats, ["a"]); // "(in order)" is the same section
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

test("comments are cut by their markers, back to back too", () => {
  const { title } = briefFileArgs("## Idea\nA <!-- x --> B <!--a--><!--b--> C");
  assert.equal(title, "A  B  C");
});

test("no nesting: an open comment is an error even when a closed one follows", () => {
  assert.throws(
    () =>
      briefFileArgs(
        "## Idea\nX\n<!-- check this\n## Must not say\n- free\n## Voice notes\n<!-- calm -->",
      ),
    /line 3/,
  );
});

test("a list marker is one or two digits: a leading year stays", () => {
  const { lists } = briefFileArgs(
    "## Facts\n2023. Acme launched in Paris.\n1990) Founded in Ohio\n12. twelfth",
  );
  assert.deepEqual(lists.sources, [
    "2023. Acme launched in Paris.",
    "1990) Founded in Ohio",
    "twelfth",
  ]);
});

test("a comment left open is an error naming its line, never a silent cut", () => {
  assert.throws(
    () => briefFileArgs("## Idea\nX\n<!-- check this\n## Must not say\n- free"),
    /line 3.*<!--.*-->/,
  );
});

test("joinBrief: a typed brief goes first, the file's text still follows (write and make alike)", () => {
  assert.equal(joinBrief("typed", "Idea:\n- X"), "typed\n\nIdea:\n- X");
  assert.equal(joinBrief("", "Idea:\n- X"), "Idea:\n- X");
  assert.equal(joinBrief("typed", undefined), "typed");
  const studio = fs.readFileSync(
    path.join(ROOT, "scripts", "studio.mjs"),
    "utf8",
  );
  assert.equal(
    studio.match(/joinBrief\(/g)?.length,
    2,
    "write and make both use it",
  );
});
