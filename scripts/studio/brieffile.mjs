/**
 * --brief-file: a brief the person writes from docs/templates/brief-2d.md, read into the same command-line
 * flags `write` already takes (brief v2), so there is one brief format and one set of checks.
 */

/** "## Facts" sections of a markdown brief -> { facts: ["line", …] }: comments, bullets and blank lines dropped. */
function sections(text) {
  const out = {};
  let name = null;
  for (const raw of text.replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/)) {
    const head = raw.match(/^##\s+(.+?)\s*$/);
    if (head) {
      name = head[1].toLowerCase();
      out[name] = [];
      continue;
    }
    const line = raw.replace(/^\s*(?:[-*]|\d+\.)\s+/, "").trim();
    if (name && line) out[name].push(line);
  }
  return out;
}

/** A filled brief -> flags as `write` reads them (lists joined with "|"); an empty section gives no flag. */
export function briefFileArgs(text) {
  const s = sections(text);
  const get = (k) => s[k] || [];
  const style = Object.fromEntries(
    get("style")
      .map((l) => l.match(/^(style|aspect|seconds)\s*:\s*(.*)$/i))
      .filter((m) => m && m[2].trim())
      .map((m) => [m[1].toLowerCase(), m[2].trim()]),
  );
  const format = get("format")[0]?.toLowerCase();
  // the parts the writer reads as the brief; the Reference link is for the person and is left out
  const told = [
    ["Idea", get("idea")],
    ["Story beats, in order", get("story beats")],
    ["Facts (only these may be said)", get("facts")],
    ["Objects and characters to show", get("objects and characters to show")],
    ["Voice notes", get("voice notes")],
  ].filter(([, lines]) => lines.length);
  const flags = {
    brief: told
      .map(([h, lines]) => `${h}:\n${lines.map((l) => `- ${l}`).join("\n")}`)
      .join("\n\n"),
    format: format === "how-to" ? "explainer" : format, // brief v2 has no how-to: a how-to explains
    ...style,
    "must-say": get("must say").join("|"),
    "must-not-say": get("must not say").join("|"),
    sources: get("facts").join("|"), // each fact with its link: where the facts come from
  };
  return Object.fromEntries(Object.entries(flags).filter(([, v]) => v));
}

/** The idea line (for the project's name), else the brief's first words. */
export const briefTitle = (flags) =>
  (flags.brief || "")
    .split("\n")
    .find((l) => l.startsWith("- "))
    ?.slice(2) || "";
