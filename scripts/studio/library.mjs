/**
 * The reusable asset library: public/library/ + its manifest, library.json.
 *
 * Every item is something any video can use again: a sound effect, a music bed, a background,
 * an object, a clip. Each entry records what it is (tags, about), how it was made and its license,
 * so the library stays safe to publish. Per-video files (voice, generated images) live in
 * public/build/ instead and are never published.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
  "..",
);
export const PUBLIC = path.join(ROOT, "public");
export const LIBRARY = path.join(PUBLIC, "library");
export const MANIFEST = path.join(LIBRARY, "library.json");

/** Folder per kind, and the file types each one takes. */
export const KINDS = {
  sfx: [".wav"],
  music: [".wav"],
  backgrounds: [".jpg", ".jpeg", ".png", ".webp"],
  objects: [".png", ".webp"],
  clips: [".mp4", ".webm"],
};
const MAX_BYTES = 8 * 1024 * 1024;

export function loadLibrary(file = MANIFEST) {
  if (!fs.existsSync(file)) return { about: "", items: [] };
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

const WORD = (w) =>
  w
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const singular = (w) =>
  w
    .replace(/(ches|shes|xes|ses)$/, (m) => m.slice(0, -2))
    .replace(/([^s])s$/, "$1");

/**
 * A library object that IS the thing the writer asked for, or null.
 * Matches only a plain subject ("a cardboard box", "two padlocks"), never one with extra parts
 * ("a box with a rocket", "a box of tools"): the object must prove the line, so near misses don't count.
 */
export function findObject(subject, lib = loadLibrary()) {
  const s = WORD(String(subject || ""))
    .replace(
      /^(a|an|the|one|two|three|single|small|big|large|tiny|giant)\s+/g,
      "",
    )
    .trim();
  if (
    !s ||
    /\b(with|of|and|holding|full|inside|on|in|that|which|from|into|made)\b/.test(
      s,
    )
  )
    return null;
  const words = s.split(" ").map(singular);
  if (words.length > 3) return null;
  const head = words.at(-1);
  const phrase = words.join(" ");
  for (const item of lib.items || []) {
    if (item.kind !== "objects") continue;
    // "names" = what the object IS (box, parcel); tags are looser themes (storage, delivery) and never match.
    const names = (item.names || []).map((t) =>
      WORD(t).split(" ").map(singular).join(" "),
    );
    if (names.includes(phrase) || names.includes(head)) return item;
  }
  return null;
}

/** Problems that would make the library unsafe or broken to publish ([] = fine). */
export function checkLibrary(file = MANIFEST) {
  const problems = [];
  const lib = loadLibrary(file);
  const listed = new Set();
  const ids = new Set();
  for (const item of lib.items || []) {
    const where = `library item "${item.id}"`;
    if (!item.id || !/^[a-z0-9-]+$/.test(item.id))
      problems.push(`${where}: id must be lowercase-with-dashes`);
    if (ids.has(`${item.kind}/${item.id}`))
      problems.push(`${where}: duplicate id`);
    ids.add(`${item.kind}/${item.id}`);
    if (!KINDS[item.kind])
      problems.push(
        `${where}: unknown kind "${item.kind}" (${Object.keys(KINDS).join(", ")})`,
      );
    if (!item.about) problems.push(`${where}: say what it is ("about")`);
    if (!item.license) problems.push(`${where}: missing license`);
    if (!item.made?.by)
      problems.push(`${where}: say how it was made ("made.by")`);
    if (
      ["backgrounds", "objects", "clips"].includes(item.kind) &&
      !(item.tags || []).length
    )
      problems.push(`${where}: needs tags`);
    if (item.kind === "objects" && !(item.names || []).length)
      problems.push(
        `${where}: needs names (what the object is, e.g. ["box", "parcel"])`,
      );
    const rel = String(item.file || "");
    if (!rel.startsWith(`library/${item.kind}/`))
      problems.push(`${where}: file must be under library/${item.kind}/`);
    const abs = path.join(PUBLIC, rel);
    if (!fs.existsSync(abs)) problems.push(`${where}: file ${rel} is missing`);
    else if (fs.statSync(abs).size > MAX_BYTES)
      problems.push(`${where}: ${rel} is over 8 MB; compress it`);
    listed.add(rel);
  }
  for (const kind of Object.keys(KINDS)) {
    const dir = path.join(LIBRARY, kind);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) {
      if (f.startsWith(".") || f === "README.md") continue;
      const rel = `library/${kind}/${f}`;
      if (!listed.has(rel))
        problems.push(
          `${rel} is not in library.json (add it with: node scripts/library.mjs add)`,
        );
      if (!KINDS[kind].includes(path.extname(f).toLowerCase()))
        problems.push(`${rel}: ${kind} takes ${KINDS[kind].join(", ")}`);
    }
  }
  return problems;
}

/** Copy a file into the library and record it. Returns the new entry. */
export function addItem({
  file,
  kind,
  id,
  names = [],
  tags = [],
  about,
  prompt = "",
  by = "",
  license = "",
}) {
  if (!KINDS[kind])
    throw new Error(`--kind must be one of: ${Object.keys(KINDS).join(", ")}`);
  if (!file || !fs.existsSync(file)) throw new Error(`file not found: ${file}`);
  const ext = path.extname(file).toLowerCase();
  if (!KINDS[kind].includes(ext))
    throw new Error(`${kind} takes ${KINDS[kind].join(", ")}, not ${ext}`);
  const name = String(id || path.basename(file, ext))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (!about)
    throw new Error(
      "--about is required: one sentence saying what it is and when to use it",
    );
  if (!license)
    throw new Error(
      "--license is required (only add what you made or may share)",
    );
  const lib = loadLibrary();
  if (lib.items.some((i) => i.kind === kind && i.id === name))
    throw new Error(`${kind}/${name} already exists`);
  const rel = `library/${kind}/${name}${ext}`;
  const dest = path.join(PUBLIC, rel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  if (path.resolve(file) !== path.resolve(dest)) fs.copyFileSync(file, dest);
  if (kind === "objects" && !names.length)
    throw new Error(
      '--names is required for objects: what it is, e.g. --names "box,parcel"',
    );
  const entry = {
    id: name,
    kind,
    file: rel,
    ...(kind === "objects" ? { names } : {}),
    tags,
    about,
    made: { by: by || "added by hand", ...(prompt ? { prompt } : {}) },
    license,
  };
  lib.items.push(entry);
  fs.writeFileSync(MANIFEST, `${JSON.stringify(lib, null, 2)}\n`);
  return entry;
}
