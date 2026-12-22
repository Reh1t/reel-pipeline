/**
 * Decides the tick of the "claude-review" check. Green means every changed file was read and no bug was found.
 * The reviewer must quote one changed line per file, and each quote is looked up in the diff, so a review that was
 * skipped or cut short can't pass.
 *
 *   REVIEW='<structured output>' node scripts/ci/claude-review.mjs <patch file>   prints the PR comment; exit 1 = red
 */
import fs from "node:fs";
import { pathToFileURL } from "node:url";

const tidy = (s) =>
  String(s ?? "")
    .replace(/\s+/g, " ")
    .trim();

/** Path → its added and removed lines. Files without any (binary, renamed, blank lines only) are left out. */
export function changedLines(patch) {
  const files = new Map();
  for (const part of patch.split(/^diff --git /m).slice(1)) {
    const [head, ...hunks] = part.split(/^@@.*$/m);
    const name =
      head.match(/^\+\+\+ "?b\/(.*)$/m) ?? head.match(/^--- "?a\/(.*)$/m);
    // Git quotes names with special characters. A name we can't read keeps its raw header, so it counts as unread.
    const path = name
      ? name[1]
          .trimEnd()
          .replace(/"$/, "")
          .replace(/\\(["\\])/g, "$1")
      : head.split("\n")[0];
    const lines = hunks
      .flatMap((h) => h.split("\n"))
      .filter((l) => /^[+-]/.test(l))
      .map((l) => tidy(l.slice(1)))
      .filter(Boolean);
    if (lines.length) files.set(path, lines);
  }
  return files;
}

/** Is this quote a whole changed line, or a long piece of one? A lone bracket proves nothing. */
function isChangedLine(quote, lines) {
  const short = Math.min(4, Math.max(...lines.map((l) => l.length)));
  return [tidy(quote), tidy(String(quote ?? "").replace(/^[+-]/, ""))].some(
    (q) =>
      q.length >= short &&
      lines.some((l) => l === q || (q.length >= 12 && l.includes(q))),
  );
}

function parse(output) {
  try {
    const review = JSON.parse(output);
    return Array.isArray(review.files) && Array.isArray(review.findings)
      ? review
      : null;
  } catch {
    return null;
  }
}

export function verdict(output, patch) {
  const changed = changedLines(patch);
  if (!changed.size)
    return {
      ok: true,
      comment:
        "**Nothing to review.** This PR only changes files the review skips.",
    };
  const review = parse(output);
  if (!review)
    return {
      ok: false,
      comment:
        "**Not reviewed.** The reviewer returned no result. Re-run the check, or read its log.",
    };
  const unread = [...changed.keys()].filter(
    (path) =>
      !review.files.some(
        (f) =>
          `/${f.path}`.endsWith(`/${path}`) &&
          isChangedLine(f.quote, changed.get(path)),
      ),
  );
  const bugs = review.findings.filter((f) => f.severity === "bug");
  const list = review.findings.map(
    (f) =>
      `- **${f.severity === "bug" ? "Bug" : "Minor"}** \`${f.path}:${f.line}\` ${tidy(f.problem)} Fix: ${tidy(f.fix)}`.replace(
        /@/g,
        "@\u200b",
      ), // "@remotion/player" must not notify anyone,
  );
  return {
    ok: !unread.length && !bugs.length,
    comment: [
      unread.length
        ? `**Not reviewed in full.** No proof that these files were read: ${unread.map((p) => `\`${p}\``).join(", ")}. Re-run the check.`
        : `**Reviewed all ${changed.size} changed file(s).**`,
      list.length ? list.join("\n") : "No problems found.",
    ].join("\n\n"),
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { ok, comment } = verdict(
    process.env.REVIEW ?? "",
    fs.readFileSync(process.argv[2], "utf8"),
  );
  console.log(`## Claude review\n\n${comment}`);
  process.exitCode = ok ? 0 : 1;
}
