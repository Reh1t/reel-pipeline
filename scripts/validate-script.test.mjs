import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const CHECKER = fileURLToPath(new URL("validate-script.mjs", import.meta.url));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "validate-script-"));
const file = path.join(dir, "video.json");
after(() => fs.rmSync(dir, { recursive: true, force: true }));

/** Runs the checker on a script, as `npm run validate -- my.json` does. */
const check = (script) => {
  fs.writeFileSync(
    file,
    typeof script === "string" ? script : JSON.stringify(script),
  );
  const { status, stdout, stderr } = spawnSync(
    process.execPath,
    [CHECKER, file],
    { encoding: "utf8" },
  );
  return { status, stdout, problems: stderr.match(/(?<=^ {2}- ).+$/gm) ?? [] };
};

const hook = { type: "hook", text: "Meet Acme", say: "Meet Acme." };
const stat = { type: "stat", value: 12, label: "files", say: "Twelve files." };
const valid = { theme: "midnight", aspect: "16:9", scenes: [hook, stat] };

test("a valid script passes", () => {
  const { status, stdout, problems } = check(valid);
  assert.deepEqual([status, problems], [0, []]);
  assert.match(stdout, /^PASS .*video\.json$/m);
});

// [what is wrong, the script, the one problem it must report]
for (const [name, script, problem] of [
  [
    "an unknown theme",
    { ...valid, theme: "sunset" },
    "Invalid theme 'sunset'. Expected one of: midnight, editorial, neon, emerald, studio-light",
  ],
  [
    "an unknown pacing",
    { ...valid, pacing: "slow" },
    "Invalid pacing 'slow'. Expected one of: fast, balanced, explainer",
  ],
  [
    "a setting of the wrong kind",
    { ...valid, showCaptions: "yes" },
    "Top-level 'showCaptions' must be a boolean.",
  ],
  [
    "no scenes",
    { ...valid, scenes: [] },
    "'scenes' must be a non-empty array.",
  ],
  [
    "an unknown scene type",
    { ...valid, scenes: [hook, { ...stat, type: "statistic" }] },
    "scenes[1].type 'statistic' is unsupported.",
  ],
  [
    "a scene with no voice line",
    { ...valid, scenes: [{ ...hook, say: " " }, stat] },
    "scenes[0].say must be a non-empty string.",
  ],
  [
    "a scene without the field it needs",
    { ...valid, scenes: [hook, { ...stat, label: undefined }] },
    "scenes[1] (stat) requires non-empty 'label'.",
  ],
  [
    "a stressed word the voice never says",
    { ...valid, scenes: [{ ...hook, stress: ["Acme", "free"] }] },
    "scenes[0].stress word 'free' does not appear in say.",
  ],
  [
    "a recording that is not there",
    {
      ...valid,
      scenes: [{ type: "phone-screen", src: "no-such.mp4", say: "Look." }],
    },
    "scenes[0] (phone-screen) 'src' public/no-such.mp4 does not exist.",
  ],
])
  test(`refuses ${name}`, () => {
    const { status, problems } = check(script);
    assert.deepEqual([status, problems], [1, [problem]]);
  });

test("reports every mistake at once, not only the first", () => {
  const scenes = [
    { ...hook, type: "intro" },
    { ...stat, camera: "spin" },
  ];
  const { problems } = check({ ...valid, theme: "sunset", scenes });
  assert.equal(problems.length, 3, problems.join("\n"));
});

test("refuses a file that is not JSON", () => {
  const { status, problems } = check('{ "scenes": [');
  assert.equal(status, 1);
  assert.match(problems.join("\n"), /^Invalid JSON: /);
});
