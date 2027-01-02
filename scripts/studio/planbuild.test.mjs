import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  isPlanProject,
  planQaSteps,
  wantsArt,
  planRender,
  timedPlanPath,
} from "./planbuild.mjs";
import { ROOT } from "./project.mjs";

test("a folder with plan.json and no storyboard.json is a plan project", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plan-"));
  assert.equal(isPlanProject(dir), false);
  fs.writeFileSync(path.join(dir, "plan.json"), "{}");
  assert.equal(isPlanProject(dir), true);
  fs.writeFileSync(path.join(dir, "storyboard.json"), "{}");
  assert.equal(isPlanProject(dir), false);
});

test("the timed plan's path is read from plan_timing's last line", () => {
  const out = "note: long\nD:\\p q\\plan.timed.json (7.40 s in durSec shots)\n";
  assert.equal(timedPlanPath(out), "D:\\p q\\plan.timed.json");
  assert.equal(timedPlanPath("cannot time x\n"), null);
});

/** Stands in for uv: plan_timing says a line, then ends well only once the test has seen that line. As Python does, it
 * keeps its lines back until it ends, unless it is told not to. */
const UV = `#!/usr/bin/env node
const fs = require("node:fs");
if (!process.argv.includes("studio_api.plan_timing")) process.exit(0);
const { SEEN, TIMED, PYTHONUNBUFFERED } = process.env;
if (PYTHONUNBUFFERED) console.log("voice: line 1");
const end = Date.now() + 5000;
const wait = setInterval(() => {
  if (!fs.existsSync(SEEN) && Date.now() < end) return;
  clearInterval(wait);
  if (!PYTHONUNBUFFERED) console.log("voice: line 1");
  if (!fs.existsSync(SEEN)) process.exit(3);
  console.log(TIMED + " (1.00 s in durSec shots)");
}, 20);
`;

test(
  "a plan build shows the voice step's output while it runs, and still finds the timed plan",
  { skip: process.platform === "win32" && "the stand-in for uv is a script" },
  async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "plan-"));
    const at = (name) => path.join(root, name);
    fs.mkdirSync(at("demo"));
    fs.writeFileSync(
      at("demo/plan.json"),
      JSON.stringify({ shots: [{ id: "1", say: "Hello." }] }),
    );
    fs.writeFileSync(at("uv"), UV, { mode: 0o755 });
    fs.writeFileSync(at("timed.json"), "no plan"); // ends the build where it would render
    const { PYTHONUNBUFFERED: _, ...env } = process.env;
    const build = spawn(
      process.execPath,
      [path.join(ROOT, "scripts", "studio.mjs"), "build", "demo", "--no-qa"],
      {
        env: {
          ...env,
          PATH: `${root}${path.delimiter}${env.PATH}`,
          STUDIO_PROJECTS_DIR: root,
          REEL_BUILD_LOCK: "1",
          OLLAMA_HOST: "127.0.0.1:9",
          SEEN: at("seen"),
          TIMED: at("timed.json"),
        },
      },
    );
    let out = "";
    let err = "";
    build.stderr.on("data", (d) => (err += d));
    build.stdout.on("data", (d) => {
      out += d;
      if (out.includes("voice: line 1")) fs.writeFileSync(at("seen"), "");
    });
    const [code] = await once(build, "close");
    assert.equal(code, 1, `3: the line came only at the end\n${out}${err}`);
    assert.match(err, /"no plan" is not valid JSON/); // it read the file named in the last line
    assert.equal(out.split("voice: line 1").length, 2, "shown once");
  },
);

test(
  "a failed voice step keeps its error and explains missing voice packages in this checkout",
  { skip: process.platform === "win32" && "the stand-in for uv is a script" },
  (t) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "plan-"));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    fs.writeFileSync(
      path.join(root, "uv"),
      `#!/usr/bin/env node
process.stderr.write("ModuleNotFoundError: No module ");
setTimeout(() => {
  console.error("named '" + process.env.MISSING + "'");
  process.exitCode = 2;
}, 10);
`,
      { mode: 0o755 },
    );
    for (const name of ["soundfile", "torch", "studio_api"]) {
      const run = spawnSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          'import { timePlan } from "./scripts/studio/planbuild.mjs"; process.exitCode = (await timePlan("plan.json")).status;',
        ],
        {
          cwd: ROOT,
          encoding: "utf8",
          env: {
            ...process.env,
            PATH: `${root}${path.delimiter}${process.env.PATH}`,
            MISSING: name,
          },
        },
      );
      assert.equal(run.status, 2, run.stderr);
      assert.ok(
        run.stderr.includes(`ModuleNotFoundError: No module named '${name}'`),
      );
      if (name === "studio_api")
        assert.doesNotMatch(run.stderr, /npm run setup/);
      else assert.match(run.stderr, /\.venv.*npm run setup.*voice packages/);
    }
  },
);

test("each render gets its own timestamped file and PlanFilm props", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plan-"));
  const at = new Date("2026-12-28T01:02:03.456Z");
  const r = planRender(dir, "demo", { shots: [] }, at);
  assert.equal(
    r.out,
    path.join(dir, "renders", "demo-2026-12-28T01-02-03-456Z.mp4"),
  );
  assert.deepEqual(JSON.parse(fs.readFileSync(r.props, "utf8")), {
    plan: { shots: [] },
  });
  assert.deepEqual(r.args.slice(-3), ["PlanFilm", r.out, `--props=${r.props}`]); // no --scale
  assert.notEqual(planRender(dir, "demo", {}, new Date(+at + 1)).out, r.out);
});

test("a --quick plan render is quarter size and named -270p", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plan-"));
  const r = planRender(dir, "demo", {}, new Date(0), { quick: true });
  assert.match(r.out, /demo-1970-01-01T00-00-00-000Z-270p\.mp4$/);
  assert.equal(r.args.at(-1), "--scale=0.25");
});

test("a plan build measures its video and checks the numbers, as a storyboard build does", () => {
  const [measure, check] = planQaSteps("renders/v.mp4", "qa");
  assert.deepEqual(measure, [
    path.join("scripts", "qa", "measure.py"),
    "renders/v.mp4",
    "qa",
  ]);
  assert.deepEqual(check, [
    path.join("scripts", "qa", "check.py"),
    path.join("qa", "metrics.json"),
    "--json",
    path.join("qa", "checks.json"),
    "--report",
    path.join("qa", "report.md"),
  ]);
});

test("a plan asks for art when a world layer has a backdrop or image prompt", () => {
  const world = (params) => ({
    shots: [{ layers: [{ block: "world.cutaway", params }] }],
  });
  assert.equal(wantsArt(world({ backdropPrompt: "a backyard" })), true);
  assert.equal(
    wantsArt(world({ add: [{ kind: "image", prompt: "an arch" }] })),
    true,
  );
  assert.equal(
    wantsArt(
      world({ backdrop: "build/art/x.png", backdropPrompt: "a backyard" }),
    ),
    false,
  );
  assert.equal(wantsArt(world({ add: [{ kind: "person" }] })), false);
});

test("the art step's plan is the path plan_art prints last, not an assumed name", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "art-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const stub = path.join(root, "art.mjs");
  fs.writeFileSync(
    stub,
    `import fs from "node:fs";
const out = process.argv[2].replace("plan.json", "custom.art.json");
fs.writeFileSync(out, "{}");
console.log("[art] 1/1 prop: a pump");
console.log(out);
`,
  );
  const plan = path.join(root, "plan.json");
  const run = spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      `import { drawArt } from "./scripts/studio/planbuild.mjs"; console.log("GOT " + (await drawArt(process.execPath, ${JSON.stringify(plan)}, ${JSON.stringify(stub)})));`,
    ],
    { cwd: ROOT, encoding: "utf8" },
  );
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /\[art\] 1\/1 prop/); // progress is shown
  assert.equal(
    run.stdout.trim().split("\n").pop(),
    `GOT ${path.join(root, "custom.art.json")}`,
  );
});
