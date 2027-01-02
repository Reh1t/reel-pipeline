/**
 * Story formats (formats/<id>.json): a story's shape as data. Code builds the skeleton from a format and
 * the evidence; the local model only writes the slot text. See formats/README.md.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
  "formats",
);

/** A storyboard video's formats (src/theme.ts has a canvas for each). Square (1:1) is only for plan videos. */
export const STORYBOARD_ASPECTS = ["9:16", "16:9"];

const NEEDS = ["moment", "screen", "fact", "quote", "metric", "none"];
const PICKS = ["first", "in-order", "strongest"];
const LANDS = ["during", "on-peak", "before"];
const FIRST_FRAME = ["evidence", "any"];
const BOOL_RULES = ["one_session", "chronological", "numbers_from_evidence"];

let cache = null;
function all() {
  if (cache) return cache;
  cache = new Map(
    fs
      .readdirSync(DIR)
      .filter((f) => f.endsWith(".json"))
      .map((f) => JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")))
      .filter((x) => Array.isArray(x.beats))
      .map((x) => [x.id, x]),
  );
  return cache;
}

export const listFormats = () =>
  [...all().values()].map(({ id, fits }) => ({ id, fits }));

export function loadFormat(id) {
  const f = all().get(id);
  if (!f)
    throw new Error(
      `unknown format "${id}"; known: ${[...all().keys()].sort().join(", ")}`,
    );
  return f;
}

/** The format a project uses when it names none: the game look keeps its rules as the moment format. */
export const formatForLook = (look) => (look === "game" ? "moment" : "launch");

const isRange = (r) =>
  Array.isArray(r) &&
  r.length === 2 &&
  r.every(Number.isFinite) &&
  r[0] <= r[1];

/** Problems with a format file ([] when valid). */
export function formatErrors(f) {
  const out = [];
  if (!f?.id) out.push("id is missing");
  if (!Array.isArray(f?.beats)) out.push("beats must be a list");
  for (const b of f?.beats || []) {
    const at = `beat ${b.id ?? "?"}`;
    if (!b.id) out.push(`${at}: id is missing`);
    if (!NEEDS.includes(b.needs))
      out.push(`${at}: needs must be one of ${NEEDS.join(", ")}`);
    if (!isRange(b.count) || b.count[0] < 0)
      out.push(`${at}: count must be [min, max]`);
    if (!PICKS.includes(b.pick))
      out.push(`${at}: pick must be one of ${PICKS.join(", ")}`);
    if (!LANDS.includes(b.voice?.lands))
      out.push(`${at}: voice.lands must be one of ${LANDS.join(", ")}`);
    if (!(b.voice?.max_words > 0))
      out.push(`${at}: voice.max_words must be > 0`);
    if (b.needs === "none" && !b.scene)
      out.push(`${at}: a beat with no evidence names its scene`);
    if (b.dur_sec !== undefined && !isRange(b.dur_sec))
      out.push(`${at}: dur_sec must be [min, max]`);
  }
  const r = f?.rules || {};
  for (const k of BOOL_RULES)
    if (typeof r[k] !== "boolean") out.push(`rules.${k} must be true or false`);
  if (!FIRST_FRAME.includes(r.first_frame))
    out.push(`rules.first_frame must be one of ${FIRST_FRAME.join(", ")}`);
  if (!(Number.isInteger(r.end_cards) && r.end_cards >= 0))
    out.push("rules.end_cards must be a whole number (0 = not checked)");
  if (!isRange(r.length)) out.push("rules.length must be [lo, hi]");
  for (const k of ["voice_profile", "mix_profile"])
    if (typeof f?.[k] !== "string") out.push(`${k} must be a name`);
  if (typeof f?.qa !== "object" || f?.qa === null)
    out.push("qa must be an object");
  return out;
}

/** A project's story format: the one it names, else the one its look implies (older projects). */
export const projectFormat = (project) =>
  loadFormat(project?.storyFormat || formatForLook(project?.look));

let profiles = null;
/** A format's voice settings (formats/voice-profiles.json); "default" is {} (today's voice). */
export function voiceProfile(name) {
  profiles ||= JSON.parse(
    fs.readFileSync(path.join(DIR, "voice-profiles.json"), "utf8"),
  );
  if (name.startsWith("_") || !profiles[name])
    throw new Error(`unknown voice profile "${name}"`);
  return profiles[name];
}
