#!/usr/bin/env node
/**
 * The reusable asset library (public/library/): sound effects, music beds, backgrounds, objects, clips.
 *
 *   node scripts/library.mjs list [kind]        what's there (kind: sfx, music, backgrounds, objects, clips)
 *   node scripts/library.mjs add <file> --kind objects --id box --names "box,parcel" --tags "storage,delivery" \
 *        --about "Open cardboard box." --license "MIT" [--prompt "…"] [--by "FLUX.2 klein 4B"]
 *   node scripts/library.mjs check              every file listed, every entry complete (CI runs this)
 *
 * Only add things any video can reuse and that you made or may share. One video's voice or
 * product images belong in public/build/, which is never published.
 */
import {
  addItem,
  checkLibrary,
  KINDS,
  loadLibrary,
} from "./studio/library.mjs";

const [cmd, ...rest] = process.argv.slice(2);
const opts = {};
const pos = [];
for (let i = 0; i < rest.length; i += 1) {
  if (rest[i].startsWith("--"))
    opts[rest[i].slice(2)] =
      rest[i + 1] && !rest[i + 1].startsWith("--") ? rest[++i] : "";
  else pos.push(rest[i]);
}

if (cmd === "list") {
  const kind = pos[0];
  if (kind && !KINDS[kind]) {
    console.error(
      `Unknown kind "${kind}". Kinds: ${Object.keys(KINDS).join(", ")}`,
    );
    process.exit(2);
  }
  for (const k of kind ? [kind] : Object.keys(KINDS)) {
    const items = loadLibrary().items.filter((i) => i.kind === k);
    console.log(`\n${k} (${items.length})`);
    for (const i of items)
      console.log(
        `  ${i.file.padEnd(42)} ${i.about}${i.tags?.length ? `  [${i.tags.join(", ")}]` : ""}`,
      );
  }
} else if (cmd === "add") {
  try {
    const tags = String(opts.tags || "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const names = String(opts.names || "")
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);
    const e = addItem({
      file: pos[0],
      kind: opts.kind,
      id: opts.id,
      names,
      tags,
      about: opts.about,
      prompt: opts.prompt,
      by: opts.by,
      license: opts.license,
    });
    console.log(`Added ${e.file}`);
  } catch (err) {
    console.error(`library: ${err.message}`);
    process.exit(1);
  }
} else if (cmd === "check") {
  const problems = checkLibrary();
  if (problems.length) {
    console.error(
      `Library check failed:\n${problems.map((p) => `  - ${p}`).join("\n")}`,
    );
    process.exit(1);
  }
  console.log(`Library OK (${loadLibrary().items.length} items).`);
} else {
  console.log(
    "Usage: node scripts/library.mjs list [kind] | add <file> --kind … --about … --license … | check",
  );
  process.exit(cmd ? 2 : 0);
}
