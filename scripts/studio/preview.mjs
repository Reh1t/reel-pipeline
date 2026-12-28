/**
 * One still frame per scene, rendered BEFORE approval, so the user sees what each scene will look
 * like with the real on-screen text, not just a scene name.
 *
 * Cheap on purpose: no voice, no music, no AI images. Each scene is rendered alone as a still, with
 * a duration estimated from its voice line. AI images show as the scene's CSS placeholders until the
 * asset step runs after approval; the review page says so. The bundle is built once and reused until
 * src/ changes. Everything is local (Remotion's own headless browser).
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderStill, selectComposition } from "@remotion/renderer";
import {
  assemble,
  brandNameOf,
  contentId,
  sceneExamples,
  sceneSeconds,
  screenKey,
} from "./compose.mjs";
import { glFor } from "./gl.mjs";
import {
  loadProject,
  projectDir,
  readJSON,
  ROOT,
  writeJSON,
} from "./project.mjs";

const FPS = 30;
const BUNDLE_DIR = path.join(ROOT, "out", "preview-bundle");

/**
 * A stamp of every file under `dirs`: path, size and modification time. Paths count too, because a
 * copied file keeps its source's time (Windows), so new footage can be older than the last bundle.
 */
export function treeStamp(dirs) {
  const parts = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else {
        const st = fs.statSync(p);
        parts.push(`${p}|${st.size}|${Math.round(st.mtimeMs)}`);
      }
    }
  };
  for (const d of dirs) if (fs.existsSync(d)) walk(d);
  return crypto
    .createHash("sha1")
    .update(parts.sort().join("\n"))
    .digest("hex");
}

/** src/, the public/ folders the bundle copies, and branding(.local).json: when any changes, rebundle. */
function sourceStamp() {
  // The bundle carries a copy of public/: new brand kits, library items or project footage need a rebundle.
  const tree = treeStamp([
    path.join(ROOT, "src"),
    ...["brands", "library", path.join("build", "footage")].map((d) =>
      path.join(ROOT, "public", d),
    ),
  ]);
  const branding = ["branding.json", "branding.local.json"]
    .filter((f) => fs.existsSync(path.join(ROOT, f)))
    .map((f) => Math.round(fs.statSync(path.join(ROOT, f)).mtimeMs));
  return `${tree}|${branding.join(",")}`;
}

async function serveUrl(log) {
  const stampFile = path.join(BUNDLE_DIR, ".stamp");
  const stamp = sourceStamp();
  if (
    fs.existsSync(stampFile) &&
    fs.readFileSync(stampFile, "utf8") === stamp &&
    fs.existsSync(path.join(BUNDLE_DIR, "index.html"))
  ) {
    return BUNDLE_DIR;
  }
  log("[preview] Bundling the scenes (once, until src/ changes)…");
  fs.rmSync(BUNDLE_DIR, { recursive: true, force: true });
  await bundle({
    entryPoint: path.join(ROOT, "src", "index.ts"),
    rootDir: ROOT,
    outDir: BUNDLE_DIR,
    rspack: true,
    enableCaching: true,
  });
  fs.writeFileSync(stampFile, stamp, "utf8");
  return BUNDLE_DIR;
}

/** The scene as a still shows it: no voice, and a note for the reviewer where an object is still to be made. */
export const previewScene = (scene, seconds) => ({
  ...scene,
  seconds,
  audio: "",
  previewNote: true,
});

/** What a preview image was rendered from; the review page shows it only while this still matches. */
export const previewKey = (s) =>
  contentId({ scene: s.scene, screen: s.screen, model: s.model });

/** { [sceneIndex]: true } for previews that exist and match the scene's current content. */
export function freshPreviews(slug, sb) {
  const index = readJSON(
    path.join(projectDir(slug), "previews", "index.json"),
    {},
  );
  const out = {};
  sb.scenes.forEach((s, i) => {
    if (
      s.screen &&
      s.screenKey === screenKey(s) &&
      index[i + 1] === previewKey(s) &&
      fs.existsSync(
        path.join(projectDir(slug), "previews", `scene-${i + 1}.png`),
      )
    )
      out[i] = true;
  });
  return out;
}

/**
 * Renders single scenes as stills: `await still(script, scene, output, { at, ...options })`. `script` gives the
 * look (theme, brand, format), `at` how far into the scene (0-1); the other options go to renderStill.
 */
export async function stillRenderer(branding, log) {
  const url = await serveUrl(log);
  return async (script, scene, output, { at = 0.72, ...options } = {}) => {
    // The same length the real render will have, so a scene that is too short fails here, not in the build.
    const seconds = Math.round(sceneSeconds(scene, {}).seconds * 10) / 10;
    const inputProps = {
      branding: {
        name: branding.name,
        title: branding.title,
        handle: branding.handle,
      },
      script: {
        ...script,
        scenes: [previewScene(scene, seconds)],
      },
    };
    const gl = glFor(inputProps.script);
    const chromiumOptions = gl ? { gl } : {};
    const composition = await selectComposition({
      serveUrl: url,
      id: "Reel",
      inputProps,
      chromiumOptions,
    });
    await renderStill({
      composition,
      serveUrl: url,
      frame: Math.min(
        composition.durationInFrames - 1,
        Math.round(seconds * FPS * at),
      ),
      output,
      inputProps,
      chromiumOptions,
      scale: 0.5,
      ...options,
    });
  };
}

export async function renderPreviews(
  slug,
  { only = null, log = (m) => process.stderr.write(`${m}\n`) } = {},
) {
  const dir = projectDir(slug);
  const sb = readJSON(path.join(dir, "storyboard.json"));
  if (!sb) throw new Error("No storyboard yet.");
  const project = loadProject(slug);
  const { script, map } = assemble(
    project,
    sb,
    brandNameOf(slug, dir),
    sceneExamples(),
  );
  const todo = script.scenes
    .map((scene, j) => ({ scene, i: map[j] }))
    .filter(({ i }) => !only || only.includes(i));
  if (!todo.length) {
    log("[preview] no scene has current on-screen content yet; compose first");
    return [];
  }
  // branding.local.json (gitignored) holds your own name and handle; branding.json is the demo default.
  const branding = {
    ...readJSON(path.join(ROOT, "branding.json"), {}),
    ...readJSON(path.join(ROOT, "branding.local.json"), {}),
  };
  const still = await stillRenderer(branding, log);
  const outDir = path.join(dir, "previews");
  fs.mkdirSync(outDir, { recursive: true });
  // Stills of scenes that no longer exist (the storyboard got shorter) would show on the review page.
  for (const f of fs.readdirSync(outDir)) {
    const n = Number(/^scene-(\d+)\.png$/.exec(f)?.[1]);
    if (n > sb.scenes.length) fs.rmSync(path.join(outDir, f));
  }
  const index = readJSON(path.join(outDir, "index.json"), {});
  const errors = readJSON(path.join(outDir, "errors.json"), {});
  const done = [];
  for (const { scene, i } of todo) {
    log(`[preview] scene ${i + 1}/${sb.scenes.length} ${scene.type} …`);
    try {
      await still(script, scene, path.join(outDir, `scene-${i + 1}.png`), {
        imageFormat: "png",
      });
      index[i + 1] = previewKey(sb.scenes[i]);
      delete errors[i + 1];
      done.push(i);
    } catch (err) {
      // One scene that can't render must not hide the others; the review page shows why.
      errors[i + 1] = String(err.message).split("\n")[0].slice(0, 200);
      log(`[preview]   scene ${i + 1} could not be rendered: ${errors[i + 1]}`);
    }
  }
  writeJSON(path.join(outDir, "index.json"), index);
  writeJSON(path.join(outDir, "errors.json"), errors);
  log(`[preview] ${done.length} still(s) in ${outDir}`);
  return done;
}
