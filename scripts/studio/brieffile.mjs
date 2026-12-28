/**
 * --brief-file: a brief the person writes from docs/templates/brief-2d.md, read into the same brief v2 fields
 * `write` already takes, so there is one brief format and one set of checks.
 */

/** "## Facts" sections of a markdown brief -> { facts: ["line", …] }: comments, bullets and blank lines dropped.
 * A repeated heading adds to its section; a comment left open is an error, so no section is lost unseen. */
function sections(text) {
  const out = new Map(); // not a plain object: a "## __proto__" or "## Constructor" heading is just a name
  let lines = null;
  // cut each "<!--" to its "-->", which must come before the next "<!--" (no nesting); a BOM some editors add goes too
  const [first, ...rest] = text.replace(/^\uFEFF/, "").split("<!--");
  let seen = first;
  for (const p of rest) {
    const end = p.indexOf("-->");
    if (end < 0)
      throw new Error(
        `--brief-file: line ${seen.split("\n").length}: a <!-- is never closed with -->, so it would hide what follows`,
      );
    seen += `<!--${p}`;
  }
  const plain = [first, ...rest.map((p) => p.slice(p.indexOf("-->") + 3))].join(
    "",
  );
  for (const raw of plain.split(/\r?\n/)) {
    const head = raw.match(/^##\s+(.+?)\s*#*\s*$/); // "## Idea ##" closes with hashes
    if (head) {
      // "## Must-not say:" is "must not say"
      const name = head[1]
        .toLowerCase()
        .replace(/\s*\([^)]*\)\s*/g, " ") // "## Story beats (in order)"
        .replace(/:$/, "")
        .replace(/[-\s]+/g, " ")
        .trim();
      if (!out.has(name)) out.set(name, []);
      lines = out.get(name);
      continue;
    }
    // "- x", "+ x", "1. x", "1) x" (one or two digits: "2023. Acme…" keeps its year); a bare marker left by an editor is an empty line
    const line = raw.replace(/^\s*(?:[-*+]|\d{1,2}[.)])(?:\s+|$)/, "").trim();
    if (lines && line) lines.push(line);
  }
  return out;
}

/** The brief write and make send: a typed brief first, then the file's text, so neither hides the other. */
export const joinBrief = (typed, file) =>
  [typed, file].filter(Boolean).join("\n\n");

/** The template's sections; a filled section under another heading is reported, not silently lost. */
const KNOWN = [
  "idea",
  "format",
  "style",
  "story beats",
  "facts",
  "must say",
  "must not say",
  "objects and characters to show",
  "reference",
  "voice notes",
];

/** A filled brief -> `flags` as the command line gives them (brief, format, style, aspect, seconds), `lists` for
 * brief v2 (kept whole, so a "|" inside a line stays) and the idea as `title`. An empty section gives nothing. */
export function briefFileArgs(text) {
  const s = sections(text);
  const get = (k) => s.get(k) || [];
  // Style takes only "style: …", "aspect: …" and "seconds: …"; any other line is reported, never guessed from
  const style = {};
  const odd = [];
  for (const l of get("style")) {
    const m = l.match(/^(style|aspect|seconds)\s*:\s*(.*)$/i);
    if (!m) odd.push(`style: ${l}`);
    else if (m[2]) style[m[1].toLowerCase()] = m[2]; // as written: the flag's own check names a bad value
  }
  if (style.seconds) {
    const n = style.seconds.match(/^(\d+(?:\.\d+)?)\s*(?:s|secs?|seconds?)?$/i);
    if (!n)
      throw new Error(
        `--brief-file: "seconds: ${style.seconds}" under ## Style is not a number of seconds (write e.g. "seconds: 30")`,
      );
    style.seconds = n[1];
  }
  const format = get("format")[0];
  const idea = get("idea").join(" "); // an idea written over two lines is one idea
  // the parts the writer reads as the brief; the Reference link is for the person and is left out
  const told = [
    ["Idea", idea ? [idea] : []],
    ["Facts (only these may be said)", get("facts")],
    ["Objects and characters to show", get("objects and characters to show")],
    ["Voice notes", get("voice notes")],
  ].filter(([, lines]) => lines.length);
  const flags = {
    brief: told
      .map(([h, lines]) => `${h}:\n${lines.map((l) => `- ${l}`).join("\n")}`)
      .join("\n\n"),
    format,
    ...style,
  };
  return {
    flags: Object.fromEntries(Object.entries(flags).filter(([, v]) => v)),
    lists: {
      must_say: get("must say"),
      must_not_say: get("must not say"),
      sources: get("facts"), // each fact with its link: where the facts come from
      beats: get("story beats"), // brief v2's beats: they drive the outline, in order
    },
    title: idea,
    unknown: [
      ...[...s.keys()].filter((k) => get(k).length && !KNOWN.includes(k)),
      ...odd,
    ],
  };
}
