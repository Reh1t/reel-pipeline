/**
 * studio write: a brief becomes plan.json, one small schema-constrained model call at a time.
 *
 * studio_api.write says what to ask next (it reads the answers saved in <project>/write/); this file asks the
 * local model and saves each answer there. A crash or a stopped run resumes at the first unanswered step.
 * Each call has a timeout and 3 tries with backoff (critique 2, C6).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { generate } from "./ollama.mjs";
import { modelPicker } from "./writer-models.mjs";
import {
  createProject,
  projectDir,
  readJSON,
  ROOT,
  slugify,
  writeJSON,
} from "./project.mjs";

const STEPS_MAX = 16; // 5 steps (outline, script, choose, slots, fix) x 3 tries, then one more to finish

/** The next request from studio_api.write (a JSON line), whatever its exit code. */
export function nextStep(dir) {
  try {
    return JSON.parse(
      execFileSync(
        "uv",
        ["run", "python", "-m", "studio_api.write", "next", dir],
        { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] },
      ),
    );
  } catch (err) {
    if (err.stdout?.trim().startsWith("{")) return JSON.parse(err.stdout);
    throw new Error(`studio_api.write failed: ${err.stderr || err.message}`);
  }
}

/** fn() with up to `tries` tries, waiting 10 s, 20 s, … between them. */
export async function withRetries(
  fn,
  {
    tries = 3,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    log = (m) => console.error(m),
  } = {},
) {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (err) {
      // a 4xx (unknown model, bad schema) won't go away by waiting
      if (i >= tries || /Ollama HTTP 4\d\d/.test(err.message)) throw err;
      log(
        `[write] model call failed (${err.message}); try ${i + 1} of ${tries}`,
      );
      await sleep(10_000 * i);
    }
  }
}

/** "--style Doodle" -> a look the sequence library knows (Style in studio_api/sequences.py), else an error. */
export function styleArg(v) {
  if (v === undefined) return "product";
  const styles = ["product", "doodle", "silhouette", "stickman", "flat"];
  const s = String(v).toLowerCase();
  if (v !== true && styles.includes(s)) return s;
  throw new Error(`--style must be one of ${styles.join(", ")} (got ${v})`);
}

/** Does the sequence library (sequences/*.json) have this style for the hook and the close? */
export function styleHasSequences(style, dir = path.join(ROOT, "sequences")) {
  const fits = new Set();
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".json"))) {
    const s = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    if ((s.styles || ["product"]).includes(style))
      (s.fits || []).forEach((r) => fits.add(r));
  }
  return fits.has("hook") && fits.has("close");
}

export async function write(
  slug,
  {
    brief = "",
    aspect = "", // "": the project's format, else 9:16
    seconds = null,
    seed = "",
    style = "product", // the look: only sequences drawn in it are offered (doodle, silhouette, stickman, flat)
    model,
    timeoutMin = 10,
    ask = generate,
    gpu = {}, // modelPicker's health, freeVram and unload (tests)
    next = nextStep,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    log = (m) => console.error(m),
  } = {},
) {
  brief = brief.trim();
  slug = slugify(slug); // "Why We Yawn" finds the same project every time
  // A project made by `new` gives its idea and facts; a bare brief makes the project.
  const project = readJSON(path.join(projectDir(slug), "project.json"));
  if (project) {
    brief ||= [project.idea, project.product?.info].filter(Boolean).join("\n");
    aspect ||= project.format;
    seconds ||= project.seconds || null;
  } else if (brief) {
    if (!styleHasSequences(style))
      // before anything is written, so a fixed --style starts clean
      throw new Error(
        `no "${style}" sequences for the hook and close yet: add them to sequences/`,
      );
    createProject({
      info: brief,
      idea: brief,
      name: slug,
      format: aspect,
      seconds: seconds || 0,
    });
    log(`[write] new project ${slug}`);
  }
  const dir = path.join(projectDir(slug), "write");
  const briefFile = path.join(dir, "brief.json");
  const saved = readJSON(briefFile);
  if (saved) {
    log(
      `[write] resuming with ${briefFile} (its brief, model and length; other flags are ignored)`,
    );
    model = saved.model ?? ""; // "": writer.models.json, as it started
  } else if (!brief) {
    throw new Error(`no brief yet: run studio write ${slug} --brief "…"`);
  } else
    writeJSON(briefFile, {
      brief,
      aspect: aspect || "9:16",
      seconds,
      seed,
      model,
      style,
    });
  const t0 = Date.now();
  const pick = modelPicker({ override: model, log, ...gpu }); // "" model: writer.models.json per step
  try {
    return await steps(dir, { pick, ask, next, timeoutMin, sleep, log, t0 });
  } finally {
    await pick.done();
  }
}

async function steps(dir, { pick, ask, next, timeoutMin, sleep, log, t0 }) {
  for (let i = 0; i < STEPS_MAX; i++) {
    const req = next(dir);
    if (req.error) throw new Error(req.error);
    if (req.done) {
      log(`[write] ${req.plan} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      for (const p of req.problems) log(`[write]   still open: ${p}`);
      return req;
    }
    const t = Date.now();
    const { model, numCtx } = await pick(req.step);
    const out = await withRetries(
      () =>
        ask(model, req.system, req.prompt, {
          json: req.schema,
          timeoutMin,
          numCtx,
        }),
      { sleep, log },
    );
    const file = path.join(dir, req.file);
    fs.writeFileSync(`${file}.tmp`, out); // then renamed: a crash mid-write leaves no cut-off answer
    fs.renameSync(`${file}.tmp`, file);
    const used = path.join(dir, "models.json"); // which model answered each step, for draftedBy
    writeJSON(used, { ...readJSON(used), [req.step]: model });
    log(
      `[write] ${req.step} (try ${req.attempt}, ${model}) ${((Date.now() - t) / 1000).toFixed(1)} s`,
    );
  }
  throw new Error(`write: no plan after ${STEPS_MAX} steps`);
}
