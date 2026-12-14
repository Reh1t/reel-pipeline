// review_pr.mjs with a fake `gh` and a fake reviewer: no GPU, no network.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { MARKER, reviewPr } from "./review_pr.mjs";

const DIFF = "diff --git a/a.py b/a.py\n+q = f'SELECT {u}'\n";
const FINDING = {
  severity: "HIGH",
  vulnerability_type: "SQL Injection",
  file_path: "a.py",
  line_number: 1,
  suggested_fix_comment:
    "Use a bound parameter | not @maintainer's f-string\nsecond line",
  agent_category: "Security",
};

/** A reviewer clone on disk, and a runner that answers like `gh` and `python -m app.cli`. */
function fake({
  findings = [FINDING],
  reviewer = 0,
  comments = [],
  diff = DIFF,
} = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reviewer-"));
  fs.mkdirSync(path.join(dir, "app"));
  fs.writeFileSync(path.join(dir, "app", "cli.py"), "");
  const calls = [];
  const run = (cmd, args, opts = {}) => {
    calls.push({ cmd, args, input: opts.input, cwd: opts.cwd });
    if (cmd === "gh" && args[0] === "pr" && args[1] === "diff")
      return { status: 0, stdout: diff, stderr: "" };
    if (cmd !== "gh") {
      return reviewer === 0
        ? {
            status: 0,
            stdout: JSON.stringify({ model: "qwen2.5-coder", findings }),
            stderr: "",
          }
        : {
            status: 1,
            stdout: "",
            stderr: "review failed: ConnectError: Ollama is not running",
          };
    }
    if (args[0] === "api" && args[1] === "user")
      return { status: 0, stdout: "me\n", stderr: "" };
    if (args[0] === "api" && !args.includes("-X"))
      return { status: 0, stdout: JSON.stringify(comments), stderr: "" };
    return { status: 0, stdout: "", stderr: "" };
  };
  return { dir, calls, run };
}

const posted = (calls) =>
  calls.filter(
    (c) =>
      c.cmd === "gh" &&
      c.args.join(" ").match(/comment|-X PATCH|label|--add-label/),
  );

test("posts one comment with the findings, the model and the cost, and labels the PR", () => {
  const f = fake();
  const out = reviewPr({
    pr: "12",
    reviewerDir: f.dir,
    model: "qwen2.5-coder",
    run: f.run,
  });
  const reviewer = f.calls.find((c) => c.cmd !== "gh");
  assert.equal(reviewer.input, DIFF);
  assert.equal(reviewer.cwd, f.dir);
  assert.deepEqual(reviewer.args.slice(-4), [
    "app.cli",
    "review",
    "--model",
    "qwen2.5-coder",
  ]);
  const comment = f.calls.find(
    (c) => c.args[0] === "pr" && c.args[1] === "comment",
  );
  const body = comment.input;
  assert.ok(body.startsWith(MARKER));
  assert.match(body, /qwen2\.5-coder, local, \$0/);
  assert.match(
    body,
    /\| HIGH \| SQL Injection \| `a\.py:1` \| Use a bound parameter \\\| not @\u200bmaintainer's f-string second line \|/,
  );
  assert.ok(
    f.calls.some(
      (c) => c.args.join(" ") === "pr edit 12 --add-label ai-reviewed",
    ),
  );
  assert.equal(out.findings, 1);
});

test("a second run edits its earlier comment instead of adding another", () => {
  const f = fake({
    comments: [
      { id: 7, body: "a person's comment", user: { login: "someone" } },
      { id: 9, body: `${MARKER}\nold review`, user: { login: "me" } },
    ],
  });
  reviewPr({ pr: "12", reviewerDir: f.dir, run: f.run });
  assert.ok(
    !f.calls.some((c) => c.args[0] === "pr" && c.args[1] === "comment"),
  );
  const edit = f.calls.find((c) => c.args.includes("PATCH"));
  assert.ok(edit.args.includes("repos/{owner}/{repo}/issues/comments/9"));
  assert.ok(edit.input.startsWith(MARKER));
});

test("a comment by someone else that copies the marker is left alone", () => {
  const f = fake({
    comments: [
      { id: 5, body: `${MARKER}\nquoted`, user: { login: "someone" } },
    ],
  });
  reviewPr({ pr: "12", reviewerDir: f.dir, run: f.run });
  assert.ok(!f.calls.some((c) => c.args.includes("PATCH")));
  assert.ok(f.calls.some((c) => c.args[0] === "pr" && c.args[1] === "comment"));
});

test("the clone's virtualenv python is called by its absolute path", (t) => {
  const f = fake();
  const rel = fs.mkdtempSync(".reviewer-test-"); // relative to the working folder, like PR_REVIEWER_DIR=tools/x
  t.after(() => fs.rmSync(rel, { recursive: true, force: true }));
  fs.cpSync(f.dir, rel, { recursive: true });
  const venv = path.join(
    rel,
    ".venv",
    process.platform === "win32" ? "Scripts" : "bin",
  );
  fs.mkdirSync(venv, { recursive: true });
  fs.writeFileSync(
    path.join(venv, process.platform === "win32" ? "python.exe" : "python"),
    "",
  );
  reviewPr({ pr: "12", reviewerDir: rel, run: f.run });
  const reviewer = f.calls.find((c) => c.cmd !== "gh");
  assert.ok(path.isAbsolute(reviewer.cmd), reviewer.cmd);
});

test("no findings still says so, with the model", () => {
  const f = fake({ findings: [] });
  reviewPr({ pr: "12", reviewerDir: f.dir, run: f.run });
  const body = f.calls.find((c) => c.args[1] === "comment").input;
  assert.match(body, /No findings\./);
});

test("a failed review posts and labels nothing, and says why", () => {
  const f = fake({ reviewer: 1 });
  assert.throws(
    () => reviewPr({ pr: "12", reviewerDir: f.dir, run: f.run }),
    /Ollama is not running/,
  );
  assert.deepEqual(posted(f.calls), []);
});

test("a missing reviewer clone posts nothing", () => {
  const f = fake();
  assert.throws(
    () =>
      reviewPr({ pr: "12", reviewerDir: path.join(f.dir, "nope"), run: f.run }),
    /PR_REVIEWER_DIR/,
  );
  assert.deepEqual(f.calls, []);
});

test("an empty diff is not sent to the model", () => {
  const f = fake({ diff: "" });
  const out = reviewPr({ pr: "12", reviewerDir: f.dir, run: f.run });
  assert.equal(out.skipped, "empty diff");
  assert.ok(!f.calls.some((c) => c.cmd !== "gh"));
  assert.deepEqual(posted(f.calls), []);
});
