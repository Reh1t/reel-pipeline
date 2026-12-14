#!/usr/bin/env node
/**
 * Local AI review of a pull request: advisory, local, $0.
 *
 *   PR_REVIEWER_DIR=../AI-Powered_PR_Reviewer node scripts/review_pr.mjs <pr> [--model qwen2.5-coder]
 *
 * Gets the PR's diff with `gh`, runs the AI-Powered_PR_Reviewer agents on it from a local clone
 * (`python -m app.cli review`, on Ollama), posts one comment (or edits its earlier one) and adds the
 * label `ai-reviewed`. If the review fails, it posts and labels nothing: a review that never ran must
 * not look like a clean one. A person decides what to act on; this is not a merge gate.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

export const MARKER = "<!-- ai-review:local -->";
const LABEL = "ai-reviewed";
const REVIEWER = "https://github.com/Reh1t/AI-Powered_PR_Reviewer";

/** Run a program with an argument array (no shell); return {status, stdout, stderr}. Tests pass a fake. */
function runCommand(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    timeout: 30 * 60 * 1000, // four model calls on a laptop GPU take minutes, not half an hour
    ...opts,
  });
  return {
    status: r.error ? 1 : r.status,
    stdout: r.stdout ?? "",
    stderr: r.error ? String(r.error) : (r.stderr ?? ""),
  };
}

function must(r, what) {
  if (r.status !== 0)
    throw new Error(
      `${what} failed: ${r.stderr.trim().split("\n").slice(-3).join(" ")}`,
    );
  return r.stdout;
}

/** The clone's own virtualenv if it has one, else python on PATH. */
function pythonIn(dir) {
  const found = [".venv", "venv"]
    .flatMap((v) => [
      path.join(dir, v, "Scripts", "python.exe"),
      path.join(dir, v, "bin", "python"),
    ])
    .find((p) => fs.existsSync(p));
  return found ? path.resolve(found) : "python"; // absolute: spawn resolves a relative path from cwd
}

/** Model output is untrusted text in a table cell: no row breaks, no HTML, no @-mentions that notify people. */
function cell(text) {
  return String(text ?? "")
    .replace(/\s+/g, " ")
    .replace(/</g, "&lt;")
    .replace(/\|/g, "\\|")
    .replace(/@/g, "@\u200b")
    .trim();
}

export function body(model, findings) {
  const lines = [
    MARKER,
    "## Local AI review (advisory)",
    "",
    `Model ${cell(model)}, local, $0, via [AI-Powered_PR_Reviewer](${REVIEWER}): security, performance and style ` +
      "agents, then an aggregator. A person decides what to act on.",
    "",
  ];
  if (!findings.length) return [...lines, "No findings."].join("\n") + "\n";
  lines.push(
    "| severity | type | where | suggested fix |",
    "|---|---|---|---|",
  );
  for (const f of findings) {
    const where = `\`${cell(f.file_path).replace(/`/g, "")}:${Number(f.line_number) || 0}\``;
    lines.push(
      `| ${cell(f.severity)} | ${cell(f.vulnerability_type)} | ${where} | ${cell(f.suggested_fix_comment)} |`,
    );
  }
  return lines.join("\n") + "\n";
}

export function reviewPr({ pr, reviewerDir, model = "", run = runCommand }) {
  if (!reviewerDir || !fs.existsSync(path.join(reviewerDir, "app", "cli.py"))) {
    throw new Error(
      `set PR_REVIEWER_DIR to a clone of ${REVIEWER} (with app/cli.py)`,
    );
  }
  const diff = must(run("gh", ["pr", "diff", pr]), "gh pr diff");
  if (!diff.trim()) return { skipped: "empty diff" };

  const args = [
    "-m",
    "app.cli",
    "review",
    ...(model ? ["--model", model] : []),
  ];
  const out = must(
    run(pythonIn(reviewerDir), args, { input: diff, cwd: reviewerDir }),
    "the review",
  );
  const result = JSON.parse(out);
  const text = body(result.model, result.findings);

  const me = must(
    run("gh", ["api", "user", "--jq", ".login"]),
    "gh api user",
  ).trim();
  const listed = must(
    run("gh", [
      "api",
      "--paginate",
      "--slurp",
      `repos/{owner}/{repo}/issues/${pr}/comments`,
    ]),
    "listing comments",
  );
  const earlier = JSON.parse(listed)
    .flat()
    .find(
      (c) => c.user?.login === me && String(c.body ?? "").startsWith(MARKER),
    ); // only our own comment
  if (earlier) {
    const url = `repos/{owner}/{repo}/issues/comments/${earlier.id}`;
    must(
      run("gh", ["api", "-X", "PATCH", url, "-F", "body=@-"], { input: text }),
      "editing the review comment",
    );
  } else {
    must(
      run("gh", ["pr", "comment", pr, "--body-file", "-"], { input: text }),
      "posting the review comment",
    );
  }
  must(
    run("gh", [
      "label",
      "create",
      LABEL,
      "--color",
      "ededed",
      "--description",
      "Reviewed by the local AI reviewer",
      "--force",
    ]),
    "creating the label",
  );
  must(run("gh", ["pr", "edit", pr, "--add-label", LABEL]), "labelling the PR");
  return {
    findings: result.findings.length,
    model: result.model,
    edited: Boolean(earlier),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { model: { type: "string" } },
  });
  if (positionals.length !== 1) {
    console.error(
      "usage: PR_REVIEWER_DIR=<clone> node scripts/review_pr.mjs <pr> [--model <ollama model>]",
    );
    process.exit(2);
  }
  try {
    const r = reviewPr({
      pr: positionals[0],
      reviewerDir: process.env.PR_REVIEWER_DIR,
      model: values.model,
    });
    console.log(
      r.skipped
        ? `[review] skipped: ${r.skipped}`
        : `[review] ${r.findings} finding(s) by ${r.model}; ${r.edited ? "edited" : "posted"} the comment, labelled ${LABEL}`,
    );
  } catch (e) {
    console.error(`[review] ${e.message}`);
    process.exit(1);
  }
}
