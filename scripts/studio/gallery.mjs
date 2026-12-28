#!/usr/bin/env node
/**
 * The scene gallery: a picture of every catalog scene that has sample content (scene-examples.json), and the page
 * that shows them. Run it when a scene is added or looks different, and commit what it writes.
 *
 *   npm run gallery                 every scene
 *   npm run gallery -- checklist    only the scenes named
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { topLevel } from "./compose.mjs";
import { stillRenderer } from "./preview.mjs";
import { readJSON, ROOT } from "./project.mjs";

export const GALLERY = path.join(ROOT, ".github", "media", "scenes");
export const MAX_BYTES = 60_000;

const read = (f) => readJSON(path.join(ROOT, "scripts", "studio", f));
export const CATALOG = read("scene-catalog.json").scenes;

/** Library items in place of the pictures a build would generate. */
const STAND_INS = {
  "object-line": { objectImage: "library/objects/stopwatch.png" },
  "sky-rail": { backgroundVideo: "library/clips/painted-dusk-pan.mp4" },
  "type-sky": { skyImage: "library/backgrounds/painted-sky-hills.jpg" },
};

/** How far into the scene (0-1) its picture is taken: late, so every word is in, but before a camera moves off. */
const momentOf = (id) =>
  id === "finder-info" || id === "type-sky" ? 0.72 : 0.9;

/** Why a scene gets no picture, or null. */
export function skipReason(id, sample) {
  if (!sample) return "no sample content";
  if (id === "customizer-split") return "it draws a real company's logo";
  if (id === "product-assemble") return "its shot is a Blender render";
  if (sample.src && !fs.existsSync(path.join(ROOT, "public", sample.src)))
    return "it needs a recording of an app";
  return null;
}

/** The gallery page, for the scenes that have a picture. */
export function galleryPage(scenes, hasPicture, samples) {
  const cell = (text) => text.replaceAll("|", "\\|");
  const shown = scenes.filter((s) => hasPicture(s.id));
  const rest = scenes.filter((s) => !hasPicture(s.id));
  return `# The scenes

<!-- Written by \`npm run gallery\`. Change scene-catalog.json or scene-examples.json, not this page. -->

One still of each scene in the [catalog](../../../scripts/studio/scene-catalog.json), with sample content for a
made-up product. In a video they move, and the words come in with the voice.

| Scene | What it's for |
| --- | --- |
${shown.map((s) => `| <img src="${s.id}.jpg" alt="The ${s.id} scene" width="420"> | **${s.id}**<br>${cell(s.proves)}<br><br>Shows: ${cell(s.shows)} |`).join("\n")}

## No picture yet

${rest.map((s) => `- **${s.id}:** ${cell(s.proves)} (${skipReason(s.id, samples[s.id]) ?? "run `npm run gallery`"})`).join("\n")}
`;
}

/** Saves the still as a JPG of at most 60 KB, giving up quality before size. */
async function picture(still, script, scene, file, at) {
  for (const jpegQuality of [85, 75, 65, 55, 45]) {
    await still(script, scene, file, {
      at,
      imageFormat: "jpeg",
      jpegQuality,
    });
    if (fs.statSync(file).size <= MAX_BYTES) return;
  }
  fs.rmSync(file);
  throw new Error(`more than ${MAX_BYTES / 1000} KB at the lowest quality`);
}

async function main(only) {
  const unknown = only.filter((id) => !CATALOG.some((s) => s.id === id));
  if (unknown.length) throw new Error(`no such scene: ${unknown.join(", ")}`);
  const samples = read("scene-examples.json");
  const script = topLevel({ slug: "gallery" }, {}, "Acme");
  // The demo's name, never the one in branding.local.json: these pictures are published.
  const branding = readJSON(path.join(ROOT, "branding.json"));
  const still = await stillRenderer(branding, console.log);
  fs.mkdirSync(GALLERY, { recursive: true });
  const file = (id) => path.join(GALLERY, `${id}.jpg`);
  const skipped = [];
  for (const { id } of CATALOG) {
    if (only.length && !only.includes(id)) continue;
    const reason = skipReason(id, samples[id]);
    if (reason) {
      skipped.push(`${id} (${reason})`);
      continue;
    }
    const scene = {
      ...samples[id],
      ...STAND_INS[id],
      say: "A voice line of about this many words.", // only its length counts here
    };
    await picture(still, script, scene, file(id), momentOf(id));
    console.log(`${id}: ${Math.round(fs.statSync(file(id)).size / 1000)} KB`);
  }
  fs.writeFileSync(
    path.join(GALLERY, "README.md"),
    galleryPage(CATALOG, (id) => fs.existsSync(file(id)), samples),
  );
  console.log(`Wrote ${path.relative(ROOT, GALLERY)}`);
  if (skipped.length)
    console.log(`Skipped ${skipped.length}:\n  ${skipped.join("\n  ")}`);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    await main(process.argv.slice(2));
  } catch (err) {
    console.error(`gallery: ${err.message}`);
    process.exit(1);
  }
}
