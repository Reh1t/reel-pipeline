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

// a chain format (write_chain.py): bible, beats, then up to 20 lines and their pads, each up to 3 tries
const STEPS_MAX = 130;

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

/** Brief v2 flags (Brief in studio_api/write.py), checked before anything is written. Lists split on "|". */
/** As Brief.beats: none or 3-8, each up to 200 characters; checked before brief.json is written, so a
 * bad list never leaves a brief the writer refuses on every resume. */
export function checkBeats(beats, where) {
  if (
    (beats.length && beats.length < 3) ||
    beats.length > 8 ||
    beats.some((b) => [...b].length > 200)
  )
    throw new Error(
      `${where} takes 3 to 8 beats, each up to 200 characters (got ${beats.length})`,
    );
  return beats;
}

export function briefArgs(args) {
  const one = (flag, choices, dflt) => {
    const v = args[flag];
    if (v === undefined) return dflt;
    const s = String(v).toLowerCase();
    if (v !== true && choices.includes(s)) return s;
    throw new Error(
      `--${flag} must be one of ${choices.join(", ")} (got ${v})`,
    );
  };
  const text = (flag) => (args[flag] === true ? "" : String(args[flag] || ""));
  const list = (flag) =>
    text(flag)
      .split("|")
      .map((s) => s.trim())
      .filter(Boolean);
  const beats = checkBeats(list("beats"), "--beats");
  return {
    // "": the writer guesses the format and says so
    format: one("format", FORMATS, ""),
    language: one("language", ["en", "ur", "ar"], "en"),
    audience: text("audience"),
    must_say: list("must-say"),
    must_not_say: list("must-not-say"),
    cta: text("cta"),
    sources: list("sources"),
    beats,
  };
}

const FORMATS = [
  "explainer",
  "story",
  "launch",
  "app-promo",
  "reminder",
  "how-made",
  "how-to",
  "build-chain",
  "twist",
];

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

/** One file per model call in <write>/trace/: what the step was given, the model's thinking and its answer. */
function traceCall(dir, req, { model, think, record, answer, error = null }) {
  const traceDir = path.join(dir, "trace");
  fs.mkdirSync(traceDir, { recursive: true });
  const n =
    fs.readdirSync(traceDir).filter((f) => f.endsWith(".json")).length + 1;
  const name = `${String(n).padStart(2, "0")}-${req.step}-try${req.attempt}.json`;
  writeJSON(path.join(traceDir, name), {
    n,
    step: req.step,
    attempt: req.attempt,
    retryBecause: req.error_before ?? null, // why the step's previous answer was rejected
    model,
    think,
    given: { system: req.system, prompt: req.prompt, schema: req.schema },
    thinking: record.thinking ?? "",
    answer,
    error, // the model call failed: no answer
    ms: record.ms ?? null,
    tokensIn: record.tokensIn ?? null,
    tokensOut: record.tokensOut ?? null,
    at: new Date().toISOString(),
  });
}

const readTrace = (dir) => {
  const traceDir = path.join(dir, "trace");
  if (!fs.existsSync(traceDir)) return [];
  return fs
    .readdirSync(traceDir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => readJSON(path.join(traceDir, f)))
    .sort((a, b) => a.n - b.n); // by call number: file names sort wrong from the 100th call
};

/** A readable account of one writing run, for review: the brief, how the work was split, and per model call what
 * it was given, how it reasoned, what it answered and whether the checks kept it. */
export function writerReport(brief, trace, done) {
  const steps = [...new Set(trace.map((t) => t.step))];
  // a try is rejected when the same step was asked again, or when it is the last call of a run that stopped
  const kept = (t, i) =>
    t.error
      ? "failed"
      : trace.slice(i + 1).some((u) => u.step === t.step) ||
          (done?.byChecks && i === trace.length - 1)
        ? "rejected"
        : "kept";
  const block = (s) => {
    const text = String(s ?? "").trim();
    // a fence longer than any run of backticks inside, so text holding ``` can't close it early
    const longest = Math.max(
      0,
      ...(text.match(/`+/g) || []).map((m) => m.length),
    );
    const fence = "`".repeat(Math.max(3, longest + 1));
    return `${fence}\n${text}\n${fence}`;
  };
  const lines = [
    "# Writer report",
    "",
    `Brief: ${brief?.brief ?? ""}`,
    `Style: ${brief?.style ?? ""} · aspect: ${brief?.aspect ?? ""} · seconds: ${brief?.seconds ?? "auto"} · model: ${brief?.model ?? ""}`,
    "",
    `How the task was split: ${steps.join(" → ")} (${trace.length} model calls).`,
    "",
  ];
  trace.forEach((t, i) => {
    lines.push(
      `## ${t.n}. ${t.step}, try ${t.attempt}: ${kept(t, i)}`,
      "",
      `${t.model} · thinking ${t.think ? "on" : "off"} · ${t.ms ? (t.ms / 1000).toFixed(1) + " s" : "?"} · ${t.tokensOut ?? "?"} tokens out`,
      "",
    );
    if (t.error) lines.push(`The model call failed: ${t.error}`, "");
    if (t.retryBecause)
      lines.push(
        `Retried because the last answer failed: ${t.retryBecause}`,
        "",
      );
    lines.push(
      "### Given",
      "",
      block(`${t.given?.system ?? ""}\n\n${t.given?.prompt ?? ""}`),
      "",
      "### Thinking",
      "",
      block(t.thinking || "(none recorded)"),
      "",
      "### Answer",
      "",
      block(t.answer),
      "",
    );
  });
  lines.push(
    "## Result",
    "",
    done?.stopped ? `Stopped: ${done.stopped}` : `Plan: ${done?.plan ?? ""}`,
    "",
    ...(done?.problems?.length
      ? ["Still open:", ...done.problems.map((p) => `- ${p}`)]
      : ["No open problems."]),
    "",
  );
  return lines.join("\n");
}

export async function write(
  slug,
  {
    brief = "",
    aspect = "", // "": the project's format, else 9:16
    seconds = null,
    seed = "",
    v2 = {}, // brief v2 fields from briefArgs
    style = "product", // the look: only sequences drawn in it are offered (doodle, silhouette, stickman, flat)
    model,
    timeoutMin = 10,
    think = true, // the model reasons before each answer; the trace keeps its reasoning for review
    ask = generate,
    gpu = {}, // modelPicker's health, freeVram and unload (tests)
    next = nextStep,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
    log = (m) => console.error(m),
  } = {},
) {
  brief = brief.trim();
  slug = slugify(slug); // "Why We Yawn" finds the same project every time
  // before anything is written (project or brief.json), so a fixed --style starts clean
  if (
    !readJSON(path.join(projectDir(slug), "write", "brief.json")) &&
    !styleHasSequences(style)
  )
    throw new Error(
      `no "${style}" sequences for the hook and close yet: add them to sequences/`,
    );
  // A project made by `new` gives its idea and facts; a bare brief makes the project.
  const project = readJSON(path.join(projectDir(slug), "project.json"));
  if (project) {
    brief ||= [project.idea, project.product?.info].filter(Boolean).join("\n");
    aspect ||= project.format;
    seconds ||= project.seconds || null;
  } else if (brief) {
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
      ...v2,
    });
  const t0 = Date.now();
  const pick = modelPicker({ override: model, log, ...gpu }); // "" model: writer.models.json per step
  let result = null;
  try {
    result = await steps(dir, {
      pick,
      ask,
      next,
      timeoutMin,
      think,
      sleep,
      log,
      t0,
    });
    return result;
  } catch (err) {
    // byChecks: the writer's checks refused the last answer; otherwise a model call or the tool failed
    result = { stopped: err.message, byChecks: !!err.byChecks, problems: [] };
    throw err;
  } finally {
    // also when a step fails: the stopped run is the one most worth reading
    if (fs.existsSync(path.join(dir, "trace")))
      fs.writeFileSync(
        path.join(dir, "REPORT.md"),
        writerReport(readJSON(briefFile), readTrace(dir), result),
      );
    await pick.done();
  }
}

async function steps(
  dir,
  { pick, ask, next, timeoutMin, think, sleep, log, t0 },
) {
  const noThinking = new Set(); // models that said they can't think
  for (let i = 0; i < STEPS_MAX; i++) {
    const req = next(dir);
    if (req.error)
      throw Object.assign(new Error(req.error), { byChecks: true });
    if (req.done) {
      log(`[write] ${req.plan} in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
      for (const p of req.problems) log(`[write]   still open: ${p}`);
      return req;
    }
    const t = Date.now();
    const { model, numCtx } = await pick(req.step);
    const record = {};
    const call = (thinking) =>
      withRetries(
        () =>
          ask(model, req.system, req.prompt, {
            json: req.schema,
            timeoutMin,
            numCtx,
            think: thinking,
            record,
          }),
        { sleep, log },
      );
    let thinking = think && !noThinking.has(model);
    let out;
    try {
      out = await call(thinking);
    } catch (err) {
      if (!thinking || !/does not support thinking/i.test(err.message)) {
        traceCall(dir, req, {
          model,
          think: thinking,
          record,
          answer: null,
          error: err.message,
        });
        throw err;
      }
      noThinking.add(model);
      thinking = false;
      log(
        `[write] ${model} has no thinking: thinking off for it this run (pass --no-think to skip this try)`,
      );
      try {
        out = await call(false);
      } catch (err2) {
        // the retry without thinking failed too: that call stopped the run, so it goes in the trace
        traceCall(dir, req, {
          model,
          think: false,
          record,
          answer: null,
          error: err2.message,
        });
        throw err2;
      }
    }
    traceCall(dir, req, { model, think: thinking, record, answer: out });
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
