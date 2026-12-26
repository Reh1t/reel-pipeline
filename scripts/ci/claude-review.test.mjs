import assert from "node:assert/strict";
import { test } from "node:test";
import { changedLines, verdict } from "./claude-review.mjs";

const PATCH = `diff --git a/src/a.ts b/src/a.ts
index 1..2 100644
--- a/src/a.ts
+++ b/src/a.ts
@@ -1,2 +1,3 @@
 const untouched = true;
-const total = items.length;
+const total = items.length - 1;
+--- not a file header
diff --git a/old name.md b/old name.md
deleted file mode 100644
--- a/old name.md\t
+++ /dev/null
@@ -1 +0,0 @@
-Goodbye to this page.
diff --git a/logo.png b/logo.png
Binary files a/logo.png and b/logo.png differ
`;
const files = [
  { path: "src/a.ts", quote: "+const total = items.length - 1;", checked: "x" },
  { path: "old name.md", quote: "Goodbye to this page.", checked: "x" },
];
const run = (output, patch = PATCH) =>
  verdict(output === undefined ? "" : JSON.stringify(output), patch);

test("a patch becomes its changed lines per file; files without text changes are left out", () => {
  const lines = changedLines(PATCH);
  assert.deepEqual([...lines.keys()], ["src/a.ts", "old name.md"]);
  assert.deepEqual(lines.get("src/a.ts"), [
    "const total = items.length;",
    "const total = items.length - 1;",
    "--- not a file header",
  ]);
});

test("a review that quotes every changed file passes", () => {
  const v = run({ files, findings: [] });
  assert.equal(v.ok, true);
  assert.match(v.comment, /No problems found/);
});

test("no output, broken output or an empty review is not a review", () => {
  for (const v of [
    run(undefined),
    verdict("{", PATCH),
    run({}),
    run({ files: [], findings: [] }),
    run({ files }),
  ]) {
    assert.equal(v.ok, false);
    assert.match(v.comment, /Not reviewed/);
  }
});

test("a skipped file, or a quote that isn't a changed line, fails and is named", () => {
  const skipped = run({ files: [files[0]], findings: [] });
  assert.equal(skipped.ok, false);
  assert.match(skipped.comment, /old name\.md/);
  for (const quote of [
    "const untouched = true;",
    "made up line here",
    "co",
    "",
  ])
    assert.equal(
      run({ files: [{ ...files[0], quote }, files[1]], findings: [] }).ok,
      false,
      quote,
    );
});

test("a short whole line is proof; a bracket or a short piece is not", () => {
  const patch = `diff --git a/a.ts b/a.ts
--- a/a.ts
+++ b/a.ts
@@ -1 +1,3 @@
-const aVeryLongOldLine = 1;
+      foo();
+}
`;
  const ok = (quote) =>
    run({ files: [{ path: "a.ts", quote, checked: "x" }], findings: [] }, patch)
      .ok;
  assert.equal(ok("+      foo();"), true);
  assert.equal(ok("}"), false);
  assert.equal(ok("const a"), false);
});

test("a file name git has to quote still needs proof", () => {
  const patch = String.raw`diff --git "a/we\"ird.md" "b/we\"ird.md"
--- "a/we\"ird.md"
+++ "b/we\"ird.md"
@@ -1 +1 @@
-The old sentence.
+The new sentence.
`;
  const read = { path: 'we"ird.md', quote: "The new sentence.", checked: "x" };
  assert.equal(run({ files: [], findings: [] }, patch).ok, false);
  assert.equal(run({ files: [read], findings: [] }, patch).ok, true);
});

test("a path may be written from the checkout folder", () => {
  for (const prefix of ["./", "/home/runner/work/repo/"]) {
    const moved = files.map((f) => ({ ...f, path: prefix + f.path }));
    assert.equal(run({ files: moved, findings: [] }).ok, true, prefix);
  }
});

test("a bug turns the check red; a minor finding is only reported", () => {
  const finding = {
    path: "src/a.ts",
    line: 2,
    problem: "Off by one.",
    fix: "Drop - 1.",
  };
  const bug = run({ files, findings: [{ ...finding, severity: "bug" }] });
  assert.equal(bug.ok, false);
  assert.match(bug.comment, /src\/a\.ts:2.*Off by one\./);
  assert.doesNotMatch(bug.comment, /Not reviewed/);
  const minor = run({ files, findings: [{ ...finding, severity: "minor" }] });
  assert.equal(minor.ok, true);
  const scoped = {
    ...finding,
    severity: "minor",
    problem: "Bump @remotion/player.",
  };
  assert.doesNotMatch(run({ files, findings: [scoped] }).comment, /@remotion/);
  assert.match(minor.comment, /Off by one\./);
});

test("a PR with nothing to read passes and says so", () => {
  const v = run({ files: [], findings: [] }, "");
  assert.equal(v.ok, true);
  assert.match(v.comment, /Nothing to review/);
});
