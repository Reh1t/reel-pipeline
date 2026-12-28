import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { projectDir, writeJSON } from "./project.mjs";
import { styleArg, styleHasSequences, withRetries, write } from "./write.mjs";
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

test("each step gets its kind's model and context; --model overrides every step", () => {
  assert.deepEqual(stepModel("choose"), {
    kind: "classify",
    ...WRITER_MODELS.kinds.classify,
  });
  assert.equal(stepModel("a-new-step").kind, "write"); // unlisted steps write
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
