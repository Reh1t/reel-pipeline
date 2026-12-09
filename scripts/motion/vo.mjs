#!/usr/bin/env node
/**
 * Voice a film's lines locally and get word timings, so motion can land on the words.
 *
 *   node scripts/motion/vo.mjs <slug> <lines.json> [--force]
 *
 * With "voice": { "tts": "chatterbox", "ref": "<reference.wav>", ... } it runs scripts/motion/vo_takes.py
 * instead (scored takes in a cloned voice; see that file for the lines.json fields).
 *
 * lines.json:
 *   { "voice": { "tts": "kokoro", "speaker": "af_heart" },
 *     "lines": [ { "id": "hook", "say": "Your notes app is lying to you.", "emotion": "neutral" }, … ] }
 *
 * Writes (git-ignored, product content):
 *   public/motion/<slug>/vo/<id>.wav
 *   public/motion/<slug>/vo.json   { lines: [ { id, say, src, durationSec, words: [{word,start,end}] } ] }
 *
 * Uses pipeline/voice.py (Kokoro / Qwen3 / Chatterbox, all local). Note: voice.py works in
 * public/build/voice/, so it replaces the voice lines of whatever video was built last (a cache; it
 * is rebuilt on the next `npm run make`).
 */
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const [slug, linesPath, ...rest] = process.argv.slice(2);
if (!slug || !linesPath || !/^[a-z0-9-]+$/.test(slug)) {
  console.error(
    "usage: node scripts/motion/vo.mjs <slug a-z0-9-> <lines.json> [--force]",
  );
  process.exit(2);
}
const spec = JSON.parse(readFileSync(resolve(linesPath), "utf8"));
const lines = spec.lines ?? [];
if (!lines.length || lines.some((l) => !l.id || !String(l.say ?? "").trim())) {
  console.error("lines.json needs lines: [{ id, say }] with non-empty say");
  process.exit(2);
}
const ids = new Set();
for (const l of lines) {
  if (!/^[a-z0-9-]+$/.test(l.id) || ids.has(l.id)) {
    console.error(`bad or duplicate line id: ${l.id}`);
    process.exit(2);
  }
  ids.add(l.id);
}

const py = join(
  ROOT,
  process.platform === "win32"
    ? ".venv/Scripts/python.exe"
    : ".venv/bin/python",
);

// A reference voice ("ref") means Chatterbox cloning it, with scored takes: scripts/motion/vo_takes.py.
if (spec.voice?.ref) {
  const run = spawnSync(
    py,
    [join(ROOT, "scripts/motion/vo_takes.py"), slug, resolve(linesPath)],
    { cwd: ROOT, stdio: "inherit" },
  );
  process.exit(run.status ?? 1);
}

const build = join(ROOT, "public/build");
mkdirSync(build, { recursive: true });
const tmpScript = join(build, `motion-${slug}.script.json`);
const resolvedOut = join(build, `motion-${slug}.resolved.json`);
const voice = spec.voice ?? {};
writeFileSync(
  tmpScript,
  JSON.stringify(
    {
      tts: voice.tts ?? "kokoro",
      voiceSpeaker: voice.speaker ?? "af_heart",
      ...(voice.takes ? { voiceTakes: voice.takes } : {}),
      scenes: lines.map((l) => ({
        type: "hook",
        say: l.say,
        text: l.say,
        ...(l.emotion ? { emotion: l.emotion } : {}),
        ...(l.stress ? { stress: l.stress } : {}),
        ...(l.instruct ? { instruct: l.instruct } : {}),
      })),
    },
    null,
    2,
  ),
);

const args = [
  join(ROOT, "pipeline/voice.py"),
  "--script",
  tmpScript,
  "--resolved-out",
  resolvedOut,
];
if (rest.includes("--force")) args.push("--force");
const run = spawnSync(py, args, { cwd: ROOT, stdio: "inherit" });
if (run.status !== 0) {
  console.error(`voice.py failed (exit ${run.status})`);
  process.exit(run.status ?? 1);
}

const resolved = JSON.parse(readFileSync(resolvedOut, "utf8"));
const outDir = join(ROOT, "public/motion", slug, "vo");
mkdirSync(outDir, { recursive: true });
const out = lines.map((l, i) => {
  const sc = resolved.scenes[i];
  const from = join(ROOT, "public", sc.audio);
  if (!existsSync(from))
    throw new Error(`missing voice file for ${l.id}: ${from}`);
  copyFileSync(from, join(outDir, `${l.id}.wav`));
  return {
    id: l.id,
    say: l.say,
    src: `motion/${slug}/vo/${l.id}.wav`,
    durationSec: sc.audioDuration,
    words: sc.wordTimings ?? [],
  };
});
writeFileSync(
  join(ROOT, "public/motion", slug, "vo.json"),
  JSON.stringify({ lines: out }, null, 2),
);
const total = out.reduce((a, l) => a + l.durationSec, 0);
for (const l of out)
  console.log(
    `${l.id.padEnd(16)} ${l.durationSec.toFixed(2)}s  ${l.words.length} words  "${l.say}"`,
  );
console.log(
  `→ public/motion/${slug}/vo.json  (${out.length} lines, ${total.toFixed(1)}s of voice)`,
);
