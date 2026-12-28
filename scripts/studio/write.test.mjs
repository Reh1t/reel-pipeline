import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { projectDir, writeJSON } from "./project.mjs";
import {
  briefArgs,
  checkBeats,
  styleArg,
  styleHasSequences,
  withRetries,
  write,
  writerReport,
} from "./write.mjs";
import { freeVramGB } from "./ollama.mjs";
import {
  healthCheck,
  modelPicker,
  stepModel,
  WRITER_MODELS,
} from "./writer-models.mjs";

// No Ollama or GPU in tests: no health check, no VRAM reading, nothing to unload.
const GPU = {
  health: async () => ({ tokensPerSec: 20, sizeGB: 1, vramGB: 1 }),
  freeVram: async () => null,
  unload: async () => {},
};

test("write saves each answer where the next step reads it, retries a failed call and stops at done", async () => {
  const slug = `test-write-${process.pid}`;
  const dir = path.join(projectDir(slug), "write");
  const steps = [
    {
      step: "outline",
      file: "outline.json",
      attempt: 1,
      system: "s",
      prompt: "p",
      schema: { type: "object" },
    },
    { done: true, plan: "plan.json", problems: [] },
  ];
  const steps0 = { ...steps[0] };
  const calls = [];
  let fail = 1;
  try {
    const done = await write(`Test Write ${process.pid}`, {
      // the name is made a slug
      brief: "why do we yawn?",
      model: "stub",
      gpu: GPU,
      next: (d) => {
        assert.equal(d, dir);
        return steps.shift();
      },
      ask: async (model, system, prompt, opts) => {
        calls.push(opts.json);
        if (fail-- > 0) throw new Error("Ollama crashed");
        return '{"ok":1}';
      },
      sleep: async () => {},
      log: () => {},
    });
    assert.equal(done.done, true);
    assert.deepEqual(calls, [{ type: "object" }, { type: "object" }]); // the schema is Ollama's format
    assert.equal(
      fs.readFileSync(path.join(dir, "outline.json"), "utf8"),
      '{"ok":1}',
    );
    assert.equal(
      JSON.parse(fs.readFileSync(path.join(dir, "brief.json"), "utf8")).brief,
      "why do we yawn?",
    );
    assert.ok(fs.existsSync(path.join(projectDir(slug), "project.json"))); // a bare brief makes the project
    const models = [];
    await write(slug, {
      model: "other",
      gpu: GPU,
      next: () =>
        models.length ? { done: true, plan: "p", problems: [] } : steps0,
      ask: async (model) => models.push(model) && "{}",
      log: () => {},
    });
    assert.deepEqual(models, ["stub"]); // a resumed run keeps the model it started with
  } finally {
    fs.rmSync(projectDir(slug), { recursive: true, force: true }); // the test's own scratch project
  }
});

test("withRetries gives up after 3 tries and reports the last error", async () => {
  let n = 0;
  await assert.rejects(
    withRetries(
      async () => {
        n++;
        throw new Error(`down ${n}`);
      },
      { sleep: async () => {}, log: () => {} },
    ),
    /down 3/,
  );
  assert.equal(n, 3);
});

test("write stops on the writer's error (a step failed its checks 3 times)", async () => {
  await assert.rejects(
    write(`test-write-err-${process.pid}`, {
      brief: "x",
      next: () => ({ error: "script: 3 answers failed" }),
      log: () => {},
    }),
    /3 answers failed/,
  );
  fs.rmSync(projectDir(`test-write-err-${process.pid}`), {
    recursive: true,
    force: true,
  });
});

test("write takes an existing project's format and length; a 4xx is not retried", async () => {
  const slug = `test-write-proj-${process.pid}`;
  writeJSON(path.join(projectDir(slug), "project.json"), {
    slug,
    product: { url: "", info: "yawning facts" },
    idea: "why we yawn",
    format: "16:9",
    seconds: 20,
  });
  let calls = 0;
  try {
    await assert.rejects(
      write(slug, {
        model: "nope",
        gpu: GPU,
        next: () => ({
          step: "outline",
          file: "outline.json",
          attempt: 1,
          schema: {},
        }),
        ask: async () => {
          calls++;
          throw new Error("Ollama HTTP 404: model not found");
        },
        log: () => {},
      }),
      /404/,
    );
    const saved = JSON.parse(
      fs.readFileSync(
        path.join(projectDir(slug), "write", "brief.json"),
        "utf8",
      ),
    );
    assert.equal(saved.style, "product"); // the default look
    assert.deepEqual(
      [saved.aspect, saved.seconds, saved.brief, calls],
      ["16:9", 20, "why we yawn\nyawning facts", 1],
    );
  } finally {
    fs.rmSync(projectDir(slug), { recursive: true, force: true }); // the test's own scratch project
  }
});

test("--style takes a known look in any case and refuses others before anything is written", () => {
  assert.equal(styleArg(undefined), "product");
  assert.equal(styleArg("Doodle"), "doodle");
  assert.throws(() => styleArg("comic"), /--style must be one of/);
  assert.throws(() => styleArg(true), /--style must be one of/);
});

test("a style without hook and close sequences is refused before a project exists", () => {
  assert.equal(styleHasSequences("product"), true);
  assert.equal(styleHasSequences("no-such-style"), false);
});

test("a project made by new is checked for its style before brief.json is written", async () => {
  const slug = `test-write-style-${process.pid}`;
  try {
    writeJSON(path.join(projectDir(slug), "project.json"), { idea: "why?" });
    await assert.rejects(
      write(slug, { style: "no-such-style", log: () => {} }),
      /no "no-such-style" sequences/,
    );
    assert.ok(
      !fs.existsSync(path.join(projectDir(slug), "write", "brief.json")),
    );
  } finally {
    fs.rmSync(projectDir(slug), { recursive: true, force: true }); // the test's own scratch project
  }
});

test("each step gets its kind's model and context; --model overrides every step", () => {
  assert.deepEqual(stepModel("choose"), {
    kind: "classify",
    ...WRITER_MODELS.kinds.classify,
  });
  assert.equal(stepModel("a-new-step").kind, "write"); // unlisted steps write
  const cfg = {
    steps: { script: "classify" },
    kinds: { classify: { model: "m" }, write: { model: "w" } },
  };
  assert.equal(stepModel("script.b2", "", cfg).kind, "classify"); // a beat line is a script step
  const o = stepModel("choose", "gemma2:9b");
  assert.deepEqual(
    [o.model, o.fallback, o.numCtx],
    ["gemma2:9b", "", WRITER_MODELS.kinds.classify.numCtx],
  );
});

test("the picker checks each model once, reports a spill, falls back when asked and unloads between models", async () => {
  const config = {
    vramShare: 0.85,
    onTooBig: "warn",
    steps: { outline: "write", choose: "classify" },
    kinds: {
      write: { model: "big", fallback: "small", numCtx: 16384 },
      classify: { model: "tiny", fallback: "tiny", numCtx: 8192 },
    },
  };
  const checked = [];
  const unloaded = [];
  const logs = [];
  const deps = {
    config,
    health: async (m, ctx) => {
      checked.push(`${m}@${ctx}`);
      return { tokensPerSec: 22, sizeGB: 7.3, vramGB: 5.7 };
    },
    freeVram: async () => 7.1,
    unload: async (m) => unloaded.push(m),
    log: (m) => logs.push(m),
  };
  const pick = modelPicker(deps);
  assert.deepEqual(await pick("outline"), { model: "big", numCtx: 16384 });
  assert.deepEqual(await pick("outline"), { model: "big", numCtx: 16384 });
  assert.match(
    logs.join("\n"),
    /big needs 7\.3 GB, more than 85% of the 7\.1 GB free; 22% of it runs on the CPU/,
  );
  unloaded.length = 0;
  assert.equal((await pick("choose")).model, "tiny");
  assert.deepEqual(unloaded, ["big", "tiny"]); // the last model, then tiny before its VRAM is read
  await pick.done();
  assert.deepEqual(unloaded.at(-1), "tiny");
  assert.deepEqual(checked, ["big@16384", "tiny@8192"]);

  const fallback = modelPicker({
    ...deps,
    config: { ...config, onTooBig: "fallback" },
  });
  checked.length = 0;
  assert.equal((await fallback("outline")).model, "small");
  assert.equal((await fallback("outline")).model, "small");
  assert.deepEqual(checked, ["big@16384", "small@16384"]); // the fallback is sized too
  const fits = modelPicker({ ...deps, freeVram: async () => 12 });
  assert.equal((await fits("outline")).model, "big");
  const down = modelPicker({
    ...deps,
    health: async () => {
      throw new Error("can't reach Ollama");
    },
  });
  assert.equal((await down("outline")).model, "big"); // the step's own retries decide
  assert.match(logs.at(-1), /health check of big failed/);
  const missing = modelPicker({
    ...deps,
    defaultModel: "old",
    health: async () => {
      throw new Error('Ollama HTTP 404: {"error":"model not found"}');
    },
  });
  assert.equal((await missing("choose")).model, "old"); // not installed: the single model of before
  const typo = modelPicker({
    ...deps,
    override: "typo",
    defaultModel: "old",
    health: async () => {
      throw new Error("Ollama HTTP 404: model not found");
    },
  });
  assert.equal((await typo("choose")).model, "typo"); // a model the person named: its 404 stops the run
  const unlisted = modelPicker({
    ...deps,
    health: async () => ({ tokensPerSec: 9, sizeGB: null, vramGB: 0 }),
  });
  assert.equal((await unlisted("outline")).model, "big");
  assert.match(logs.at(-1), /size is unchecked/);
});

test("the health check finds an untagged model under :latest", async () => {
  const get = async (url) => ({
    ok: true,
    json: async () =>
      url.endsWith("/api/ps")
        ? { models: [{ name: "gemma2:latest", size: 6e9, size_vram: 5e9 }] }
        : { eval_count: 10, eval_duration: 5e8 },
  });
  assert.deepEqual(await healthCheck("gemma2", 8192, get), {
    tokensPerSec: 20,
    sizeGB: 6,
    vramGB: 5,
  });
});

test("write asks each step's model with its context", async () => {
  const slug = `test-write-models-${process.pid}`;
  const reqs = ["outline", "choose"].map((step) => ({
    step,
    file: `${step}.json`,
    attempt: 1,
    schema: {},
  }));
  const asked = [];
  try {
    await write(slug, {
      brief: "why?",
      gpu: GPU,
      next: () => reqs.shift() || { done: true, plan: "p", problems: [] },
      ask: async (model, s, p, opts) =>
        asked.push([model, opts.numCtx]) && "{}",
      log: () => {},
    });
    const { write: w, classify: c } = WRITER_MODELS.kinds;
    assert.deepEqual(asked, [
      [w.model, w.numCtx],
      [c.model, c.numCtx],
    ]);
    const used = path.join(projectDir(slug), "write", "models.json");
    assert.deepEqual(JSON.parse(fs.readFileSync(used, "utf8")), {
      outline: w.model,
      choose: c.model,
    });
  } finally {
    fs.rmSync(projectDir(slug), { recursive: true, force: true }); // the test's own scratch project
  }
  assert.equal(await freeVramGB("no-such-nvidia-smi"), null);
});

test("each model call is traced: what it was given, its thinking, its answer and why a retry happened; REPORT.md sums it up", async () => {
  const slug = `test-write-trace-${process.pid}`;
  const dir = path.join(projectDir(slug), "write");
  const steps = [
    {
      step: "outline",
      file: "outline.json",
      attempt: 1,
      system: "sys",
      prompt: "brief: yawns",
      schema: { type: "object" },
    },
    {
      step: "outline",
      file: "outline.json",
      attempt: 2,
      error_before: "hook missing",
      system: "sys",
      prompt: "brief: yawns",
      schema: { type: "object" },
    },
    { done: true, plan: "plan.json", problems: ["shot 3: too short"] },
  ];
  const thinks = [];
  try {
    await write(slug, {
      brief: "why do we yawn?",
      model: "stub",
      next: () => steps.shift(),
      ask: async (model, system, prompt, opts) => {
        thinks.push(opts.think);
        opts.record.thinking = `thought ${thinks.length}`;
        opts.record.tokensOut = 7;
        return `{"try":${thinks.length}}`;
      },
      log: () => {},
      gpu: GPU,
    });
    assert.deepEqual(thinks, [true, true]); // the writer thinks by default, so its reasoning can be read
    const files = fs.readdirSync(path.join(dir, "trace")).sort();
    assert.deepEqual(files, ["01-outline-try1.json", "02-outline-try2.json"]);
    const t2 = JSON.parse(
      fs.readFileSync(path.join(dir, "trace", files[1]), "utf8"),
    );
    assert.equal(t2.retryBecause, "hook missing");
    assert.equal(t2.given.prompt, "brief: yawns");
    assert.equal(t2.thinking, "thought 2");
    assert.equal(t2.answer, '{"try":2}');
    const report = fs.readFileSync(path.join(dir, "REPORT.md"), "utf8");
    for (const s of [
      "why do we yawn?",
      "outline",
      "thought 1",
      "hook missing",
      '{"try":2}',
      "shot 3: too short",
    ])
      assert.ok(report.includes(s), `report lacks ${s}`);
    assert.match(report, /try 1[^\n]*rejected/);
  } finally {
    fs.rmSync(projectDir(slug), { recursive: true, force: true });
  }
});

test("generate sends think and a larger token budget, and records the streamed thinking", async () => {
  let body;
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      body = JSON.parse(raw);
      res.write(JSON.stringify({ thinking: "First, " }) + "\n");
      res.write(JSON.stringify({ thinking: "the hook." }) + "\n");
      res.write(JSON.stringify({ response: '{"ok":1}' }) + "\n");
      res.end(
        JSON.stringify({ done: true, prompt_eval_count: 5, eval_count: 9 }) +
          "\n",
      );
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const before = { ...process.env };
  process.env.OLLAMA_HOST = `127.0.0.1:${server.address().port}`;
  process.env.STUDIO_GPU_MAX_C = "999";
  delete process.env.STUDIO_TRACE;
  try {
    const { generate } = await import("./ollama.mjs?think-server");
    const record = {};
    assert.equal(
      await generate("m", "s", "p", { think: true, record }),
      '{"ok":1}',
    );
    assert.equal(body.think, true);
    assert.ok(body.options.num_predict > 6000); // thinking counts against num_predict
    assert.equal(record.thinking, "First, the hook.");
    assert.equal(record.tokensOut, 9);
    await generate("m", "s", "p", {});
    assert.equal(body.think, false);
    assert.equal(body.options.num_predict, 6000);
  } finally {
    for (const k of Object.keys(process.env))
      if (!(k in before)) delete process.env[k];
    Object.assign(process.env, before);
    server.close();
  }
});

test("a model without thinking: write turns thinking off once and says so", async () => {
  const slug = `test-write-nothink-${process.pid}`;
  const steps = [
    {
      step: "outline",
      file: "outline.json",
      attempt: 1,
      system: "s",
      prompt: "p",
      schema: {},
    },
    { done: true, plan: "plan.json", problems: [] },
  ];
  const thinks = [];
  const logs = [];
  try {
    await write(slug, {
      brief: "b",
      model: "llama3.2",
      next: () => steps.shift(),
      ask: async (m, sys, p, opts) => {
        thinks.push(opts.think);
        if (opts.think)
          throw new Error(
            'Ollama HTTP 400: {"error":"llama3.2 does not support thinking"}',
          );
        return "{}";
      },
      log: (m) => logs.push(m),
      gpu: GPU,
    });
    assert.deepEqual(thinks, [true, false]);
    assert.ok(logs.some((l) => /thinking off/.test(l)));
  } finally {
    fs.rmSync(projectDir(slug), { recursive: true, force: true });
  }
});

test("the report fences text that itself holds ``` with a longer fence", () => {
  const md = writerReport(
    { brief: "b" },
    [
      {
        n: 1,
        step: "s",
        attempt: 1,
        given: { system: "", prompt: "" },
        thinking: "a ```js x``` b",
        answer: "```json\n{}\n```",
      },
    ],
    { plan: "p", problems: [] },
  );
  assert.ok(md.includes("````\na ```js x``` b\n````"));
});

test("a run that stops still writes REPORT.md, saying why", async () => {
  const slug = `test-write-stop-${process.pid}`;
  const dir = path.join(projectDir(slug), "write");
  const steps = [
    {
      step: "outline",
      file: "outline.json",
      attempt: 1,
      system: "s",
      prompt: "p",
      schema: {},
    },
    { error: "outline: 3 answers failed their checks" },
  ];
  try {
    await assert.rejects(
      write(slug, {
        brief: "b",
        model: "m",
        next: () => steps.shift(),
        ask: async () => "{}",
        log: () => {},
      }),
      /3 answers failed/,
    );
    const report = fs.readFileSync(path.join(dir, "REPORT.md"), "utf8");
    assert.match(report, /Stopped: outline: 3 answers failed/);
    assert.match(report, /outline, try 1: rejected/); // the stopped run's last answer was not kept
  } finally {
    fs.rmSync(projectDir(slug), { recursive: true, force: true });
  }
});

test("--no-* flags take no value: `status --no-think <slug>` still reads the slug", async () => {
  const { spawnSync } = await import("node:child_process");
  const r = spawnSync(
    process.execPath,
    ["scripts/studio.mjs", "status", "--no-think", "zz-no-such-project"],
    { cwd: path.resolve(import.meta.dirname, "../.."), encoding: "utf8" },
  );
  assert.match(r.stdout + r.stderr, /No project "zz-no-such-project"/);
});

test("a run stopped by a failed model call keeps the last good answer as kept and traces the failure", async () => {
  const slug = `test-write-down-${process.pid}`;
  const dir = path.join(projectDir(slug), "write");
  const steps = [
    {
      step: "outline",
      file: "outline.json",
      attempt: 1,
      system: "s",
      prompt: "p",
      schema: {},
    },
    {
      step: "script",
      file: "script.json",
      attempt: 1,
      system: "s",
      prompt: "p",
      schema: {},
    },
  ];
  let n = 0;
  try {
    await assert.rejects(
      write(slug, {
        brief: "b",
        model: "m",
        next: () => steps.shift(),
        ask: async () => {
          if (n++ > 0) throw new Error("Ollama HTTP 404: model not found");
          return "{}";
        },
        log: () => {},
        gpu: GPU,
      }),
      /404/,
    );
    const report = fs.readFileSync(path.join(dir, "REPORT.md"), "utf8");
    assert.match(report, /outline, try 1: kept/);
    assert.match(report, /The model call failed: Ollama HTTP 404/);
    assert.match(report, /script, try 1: failed/);
  } finally {
    fs.rmSync(projectDir(slug), { recursive: true, force: true });
  }
});

test("when the retry without thinking fails too, that failed call is in the report", async () => {
  const slug = `test-write-nothink-down-${process.pid}`;
  const dir = path.join(projectDir(slug), "write");
  const steps = [
    {
      step: "outline",
      file: "outline.json",
      attempt: 1,
      system: "s",
      prompt: "p",
      schema: {},
    },
  ];
  try {
    await assert.rejects(
      write(slug, {
        brief: "b",
        model: "m",
        next: () => steps.shift(),
        ask: async (m, sys, p, opts) => {
          if (opts.think)
            throw new Error("Ollama HTTP 400: m does not support thinking");
          throw new Error("Ollama HTTP 404: model not found");
        },
        log: () => {},
        gpu: GPU,
      }),
      /404/,
    );
    const report = fs.readFileSync(path.join(dir, "REPORT.md"), "utf8");
    assert.match(report, /outline, try 1: failed/);
    assert.match(report, /The model call failed: Ollama HTTP 404/);
  } finally {
    fs.rmSync(projectDir(slug), { recursive: true, force: true });
  }
});

test("brief v2 flags: choices checked, lists split on |, the format guessed when not given", () => {
  const got = briefArgs({
    format: "Explainer",
    "must-say": "contagious | yawn",
    sources: "a.txt",
    beats: "a yawn | a friend yawns | why",
  });
  assert.deepEqual(
    [got.format, got.language, got.must_say, got.sources, got.beats],
    [
      "explainer",
      "en",
      ["contagious", "yawn"],
      ["a.txt"],
      ["a yawn", "a friend yawns", "why"],
    ],
  );
  assert.equal(briefArgs({}).format, "");
  for (const beats of [
    "start|end",
    "a|b|c|d|e|f|g|h|i",
    `a|b|${"x".repeat(201)}`,
  ]) {
    assert.throws(() => briefArgs({ beats }), /--beats takes 3 to 8 beats/);
  }
  assert.throws(
    () => checkBeats(["a", "b"], "## Story beats"),
    /## Story beats takes 3 to 8 beats/,
  ); // the brief file's beats too, before brief.json is written
  assert.deepEqual(checkBeats([], "x"), []);
  assert.throws(() => briefArgs({ format: "vlog" }), /--format must be one of/);
  assert.throws(
    () => briefArgs({ language: "fr" }),
    /--language must be one of/,
  );
});
