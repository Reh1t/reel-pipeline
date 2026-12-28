import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { briefFileArgs, briefTitle } from "./brieffile.mjs";
import { ROOT } from "./project.mjs";
import { briefArgs } from "./write.mjs";

const TEMPLATE = fs.readFileSync(
  path.join(ROOT, "docs", "templates", "brief-2d.md"),
  "utf8",
);

test("the empty template gives no flags: every section falls back to today's behaviour", () => {
  assert.deepEqual(briefFileArgs(TEMPLATE), {});
});

test("a filled brief maps onto the flags write already takes (brief v2)", () => {
  const filled = TEMPLATE.replace(
    "## Idea\n",
    "## Idea\n\nSunlight can lift water uphill.\n",
  )
    .replace("## Format\n", "## Format\n\nhow-to\n")
    .replace("style:\n", "style: doodle\n")
    .replace("seconds:\n", "seconds: 30\n")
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
      "## Must not say\n\n- free forever\n- never breaks\n",
    )
    .replace(
      "## Reference\n",
      "## Reference\n\nhttps://youtube.example/watch?v=ref\n",
    )
    .replace("## Voice notes\n", "## Voice notes\n\nCalm and warm.\n");
  const flags = briefFileArgs(filled);
  assert.equal(flags.format, "explainer"); // brief v2 has no how-to
  assert.equal(flags.style, "doodle");
  assert.equal(flags.seconds, "30");
  assert.equal(flags.aspect, undefined); // left empty: the default
  assert.equal(flags["must-say"], undefined);
  assert.equal(flags["must-not-say"], "free forever|never breaks");
  assert.equal(
    flags.sources,
    "A pump can run on solar panels. https://example.org/pump",
  );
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
  assert.equal(briefTitle(flags), "Sunlight can lift water uphill.");
  const v2 = briefArgs(flags); // the same checks as the command-line flags
  assert.deepEqual(v2.must_not_say, ["free forever", "never breaks"]);
  assert.equal(v2.format, "explainer");
});
