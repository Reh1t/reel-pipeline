/**
 * --brief-file: a brief the person writes from docs/templates/brief-2d.md, read into the same brief v2 fields
 * `write` already takes, so there is one brief format and one set of checks.
 */

/** "## Facts" sections of a markdown brief -> { facts: ["line", …] }: comments, bullets and blank lines dropped.
 * A repeated heading adds to its section; an unclosed comment runs to the end, as in a markdown viewer. */
function sections(text) {
  const out = {};
  let name = null;
  const plain = text
    .replace(/^\uFEFF/, "") // a byte-order mark some Windows editors add
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<!--[\s\S]*$/, "");
  for (const raw of plain.split(/\r?\n/)) {
    const head = raw.match(/^##\s+(.+?)\s*$/);
    if (head) {
      // "## Must-not say:" is "must not say"
      name = head[1]
        .toLowerCase()
        .replace(/:$/, "")
        .replace(/[-\s]+/g, " ")
        .trim();
      out[name] ||= [];
      continue;
    }
    const line = raw.replace(/^\s*(?:[-*]|\d+\.)\s+/, "").trim();
    if (name && line) out[name].push(line);
  }
  return out;
}

/** "How to." -> "how-to", "about 30 s" -> "30", "1 minute" -> "60", "vertical 9:16" -> "9:16": as the flag expects.
 * Anything else is passed on as written, so the flag's own check names it. */
function tidy(key, v) {
  if (key === "aspect") return v.match(/\d+:\d+/)?.[0] ?? v;
  if (key === "seconds") {
    const m = v.match(/(\d+)\s*(min|minutes?|m\b)?/i);
    return m ? String(Number(m[1]) * (m[2] ? 60 : 1)) : v;
  }
  return v
    .toLowerCase()
    .replace(/[.!]+$/, "")
    .trim()
    .replace(/\s+/g, "-");
}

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
  const get = (k) => s[k] || [];
  const style = Object.fromEntries(
    get("style")
      .map((l) => l.match(/^(style|aspect|seconds)\s*:\s*(.*)$/i))
      .filter((m) => m && m[2].trim())
      .map((m) => [m[1].toLowerCase(), tidy(m[1].toLowerCase(), m[2].trim())]),
  );
  const format = get("format")[0] && tidy("format", get("format")[0]);
  const idea = get("idea").join(" "); // an idea written over two lines is one idea
  // the parts the writer reads as the brief; the Reference link is for the person and is left out
  const told = [
    ["Idea", idea ? [idea] : []],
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
  };
  return {
    flags: Object.fromEntries(Object.entries(flags).filter(([, v]) => v)),
    lists: {
      must_say: get("must say"),
      must_not_say: get("must not say"),
      sources: get("facts"), // each fact with its link: where the facts come from
    },
    title: idea,
    unknown: Object.keys(s).filter((k) => s[k].length && !KNOWN.includes(k)),
  };
}
