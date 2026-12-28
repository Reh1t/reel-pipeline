import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import test from "node:test";
import { projectDir, writeJSON } from "./project.mjs";
import {
  styleArg,
  styleHasSequences,
  withRetries,
  write,
  writerReport,
} from "./write.mjs";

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
