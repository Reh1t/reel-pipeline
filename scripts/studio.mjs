#!/usr/bin/env node
/**
 * studio — make a launch video, research and story first, visuals only after approval.
 *
 *   node scripts/studio.mjs doctor                            is this machine ready? (checks every local tool, says how to fix)
 *   node scripts/studio.mjs make     "<prompt>" [--style doodle] [--aspect 9:16] [--seconds N] [--slug s] [--think]
 *                                    (= write + a person approves on the page + build: one command, prompt to mp4)
 *   node scripts/studio.mjs start    --product <url> [--info "…"] [--idea "…"] [--reference <social url | file>] [--name slug]
 *                                    (= new + research + draft + review)
 *   node scripts/studio.mjs new      --product <url> [--info] [--idea] [--reference] [--name]
 *   node scripts/studio.mjs research <slug> [--pages 4] [--no-reference]
 *   node scripts/studio.mjs brand    <slug> [--logo f] [--colors "#a,#b"] [--font F] [--images …]   the product's logo,
 *                                    colours and fonts -> public/brands/<key>/ (start runs it once; check review.png)
 *   node scripts/studio.mjs draft    <slug> [--model qwen3.5:9b] [--revise] [--catalog-only] [--no-compose]   (catalog-only: no "new" scenes)
 *   node scripts/studio.mjs preview  <slug> [--scene N]   one still per scene (no voice, no AI images), shown on the review page
 *   node scripts/studio.mjs review   <slug>                   edit / request changes / approve in the browser (studio API)
 *   node scripts/studio.mjs status   <slug>
 *   node scripts/studio.mjs compose  <slug> [--scene N] [--all] [--model]
 *                                    make the on-screen content of each scene (done by draft; use after edits)
 *   node scripts/studio.mjs script   <slug> [--check] [--plan]  approved storyboard → video.json (no model: voice
 *                                    lines and on-screen content copied as approved); --check re-checks a hand-edited
 *                                    video.json; --plan builds from plan.json (its storyboard must be the approved one)
 *   node scripts/studio.mjs build    <slug> [--no-qa]         refuses unless the current storyboard is approved; then runs QA
 *                                    (a plan project: voice + PlanFilm render into renders/<slug>-<time>.mp4, no QA yet)
 *   node scripts/studio.mjs qa       <slug>                   stems + measurements + pass/warn/fail checks of the built video
 *
 * Everything runs locally: the installed Chrome/Edge for research, yt-dlp + ffmpeg + faster-whisper
 * for the reference video, Ollama for the writer. Projects live in out/projects/<slug>/ (not in git).
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import fs from "node:fs";
import { brandNameOf, composeScreens } from "./studio/compose.mjs";
import { draft } from "./studio/draft.mjs";
import { briefArgs, checkBeats, styleArg, write } from "./studio/write.mjs";
import { make, makeSlug, makeStyle } from "./studio/make.mjs";
import { briefFileArgs, joinBrief } from "./studio/brieffile.mjs";
import { doctor } from "./studio/doctor.mjs";
import { renderPreviews } from "./studio/preview.mjs";
import {
  createProject,
  loadFootage,
  loadProject,
  projectDir,
  readJSON,
  research,
  ROOT,
  slugify,
  status,
  writeJSON,
} from "./studio/project.mjs";
import { openReview } from "./studio/review.mjs";
import { MODEL } from "./studio/config.mjs";
import { unloadModels } from "./studio/ollama.mjs";
import { makeVideoScript } from "./studio/videoscript.mjs";
import { storyboardHash } from "./studio/storyboard.mjs";
import { loadFormat, STORYBOARD_ASPECTS } from "./studio/formats.mjs";
import { acquire } from "./studio/buildlock.mjs";
import {
  isPlanProject,
  planQaSteps,
  planRender,
  wantsArt,
  timePlan,
} from "./studio/planbuild.mjs";
import { builtCopy, SHARED_RESOLVED, staleBuild } from "./studio/builtcopy.mjs";

const USAGE = `studio: make a launch video locally. Story first, visuals only after you approve.

  node scripts/studio.mjs doctor                         is this machine ready?
  node scripts/studio.mjs make "<prompt>" [--style doodle|stickman|silhouette] [--aspect 9:16|16:9|1:1]
                               [--seconds N] [--slug s] [--think] [--format story|explainer|…]
                               [--brief-file my-brief.md]   a detailed brief (docs/templates/brief-2d.md) instead of a prompt
                                                         a 2D video in one command: writes the plan, opens the
                                                         approve page, waits for you, then builds the mp4
  node scripts/studio.mjs start --product <url> [--info "facts"] [--brand Name] [--idea "..."]
                                [--reference <video file | url>] [--name slug] [--look metaphor] [--story-format launch|moment|tutorial|…] (formats/README.md) [--voice kokoro|chatterbox]
                                                         research + storyboard + stills + review page; opens it,
                                                         waits for your Approve, then builds  [--no-build] stop at review
                                [--quick]   build a fast 270p check render (<slug>-270p.mp4); add --seconds 8 for a short one
                                [--footage list.json] [--stores google-play,app-store]   (mobile apps: real footage + store badges)
                                [--aspect 9:16|16:9] [--seconds N]   the video's format and length (narration within 60-115 % of N)
                                [--drafts 1-5]   write several storyboards, keep the one with the fewest problems
                                [--footage-volume 0..1]   play the footage's own sound (games), ducked under the voice
  node scripts/studio.mjs footage  <slug> <list.json> [--stores …]   attach the product's own recordings/screenshots
                                   a list from a recording: .venv/Scripts/python.exe scripts/evidence/moments.py <video> --session NAME --out list.json
  node scripts/studio.mjs avoid    <slug> "phrase" …     phrases the product must never say (checked in voice + on-screen text)
  node scripts/studio.mjs pronounce <slug> "Word=Loo mick" …  how the voice says names it gets wrong ("Word=/phonemes/" for Kokoro)
  node scripts/studio.mjs review   <slug>                edit / approve in the browser (http://127.0.0.1:4318/review/<slug>/)
  node scripts/studio.mjs status   <slug>                where the project is
  node scripts/studio.mjs brand    <slug> [--logo file] [--colors "#accent,#ink"] [--font Name] [--images …] [--full-color]
                                                         the product's logo, colours, fonts (check review.png)
  node scripts/studio.mjs draft    <slug> [--revise]     (re)write the storyboard with the local model
  node scripts/studio.mjs compose  <slug> [--scene N]    (re)make on-screen content
  node scripts/studio.mjs preview  <slug> [--scene N]    (re)render the stills
  node scripts/studio.mjs write    <slug> --brief "..." [--aspect] [--seconds N] [--seed s] [--model m] [--style doodle|silhouette|stickman|flat] [--no-think]   (write/REPORT.md: each step's input, thinking, answer)
        [--format explainer|story|launch|app-promo|reminder|how-made|how-to|build-chain|twist] [--language en|ur|ar] [--audience "..."]
        [--must-say "a|b"] [--must-not-say "a|b"] [--cta "..."] [--sources "url|file|..."] [--beats "start|middle|end"] [--brief-file brief.md]
                                                         brief -> plan.json in small local-model steps (resumes)
  node scripts/studio.mjs script   <slug>                approved storyboard -> video.json
  node scripts/studio.mjs build    <slug> [--no-qa] [--quick]   voice, images, music, render, QA
                                   (a plan project: voice + PlanFilm render into renders/, no QA yet)
  node scripts/studio.mjs qa       <slug>                re-run the QA report

Projects live in out/projects/<slug>/. Details: README.md.`;

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) {
      out._.push(a);
      continue;
    }
    const next = argv[i + 1];
    // --no-* flags and --think never take a value: `--no-think yawn` keeps "yawn" as the slug
    if (
      next === undefined ||
      next.startsWith("--") ||
      a.startsWith("--no-") ||
      a === "--think"
    )
      out[a.slice(2)] = true;
    else {
      out[a.slice(2)] = next;
      i++;
    }
  }
  return out;
}

const cliArgs = parseArgs(process.argv.slice(2));
let args = cliArgs;
let fromFile = { flags: {}, lists: {}, title: "" };

/** --brief-file: a filled docs/templates/brief-2d.md as flags; a flag typed on the command line wins. */
function loadBriefFile() {
  const file = cliArgs["brief-file"];
  if (file === undefined) return;
  if (file === true)
    throw new Error("--brief-file needs a path: --brief-file my-brief.md");
  let text;
  try {
    text = fs.readFileSync(path.resolve(file), "utf8");
  } catch (err) {
    throw new Error(
      `--brief-file: cannot read ${file} (${err.code || err.message})`,
    );
  }
  fromFile = briefFileArgs(text);
  if (fromFile.unknown.length)
    console.warn(
      `--brief-file: these sections or Style lines are not in docs/templates/brief-2d.md and were left out: ${fromFile.unknown.join(", ")}`,
    );
  args = { ...fromFile.flags, ...cliArgs };
}

/** Brief v2 from the flags, with the brief file's lists where no flag was typed (kept whole, "|" and all). */
function v2Args() {
  const v2 = briefArgs(args);
  for (const [key, flag] of [
    ["must_say", "must-say"],
    ["must_not_say", "must-not-say"],
    ["sources", "sources"],
    ["beats", "beats"],
  ])
    if (cliArgs[flag] === undefined && fromFile.lists[key]?.length)
      v2[key] = fromFile.lists[key];
  checkBeats(
    v2.beats,
    cliArgs.beats === undefined ? "## Story beats" : "--beats",
  );
  return v2;
}
const [cmd, slugArg] = args._;
const need = (v, what) => {
  if (!v) {
    console.error(`Missing ${what}. Run node scripts/studio.mjs for usage.`);
    process.exit(2);
  }
  return v;
};

function printStatus(slug) {
  const s = status(slug);
  const mark = (b) => (b ? "✓" : "·");
  console.log(`${slug}
  ${mark(s.intake)} 1 intake          ${mark(s.research)} 2 research
  ${mark(s.storyboard)} 3 storyboard      ${mark(s.screens)} 3b on-screen text   ${mark(s.previews)} 3c preview stills
  ${s.approved ? "✓" : s.approvalStale ? "!" : "·"} 4 approved${s.approvalStale ? " (storyboard changed since; approve again)" : ""}
  ${mark(s.videoScript)} 5 video script    (then: build)
  folder: ${projectDir(slug)}`);
}

async function build(slug) {
  const dir = projectDir(slug);
  if (isPlanProject(dir)) return await buildPlan(slug, dir);
  loadProject(slug);
  const sb = readJSON(path.join(dir, "storyboard.json"));
  const approval = readJSON(path.join(dir, "approval.json"));
  if (!sb || !approval) {
    console.error(
      `Not approved. Review and approve the storyboard first:\n  node scripts/studio.mjs review ${slug}`,
    );
    process.exit(3);
  }
  const hash = storyboardHash(sb);
  if (approval.hash !== hash) {
    console.error(
      `The storyboard changed after it was approved (${approval.hash} → ${hash}). Approve it again:\n  node scripts/studio.mjs review ${slug}`,
    );
    process.exit(3);
  }
  // The log's check first, every time (STUDIO_BUILD_RUN only skips the begin/end events the API logs itself),
  // so a forged approval.json builds nothing; then the lock, before any file changes.
  auditLog(["check", slug]);
  lockOrExit(); // held through make and QA: both read public/build/, which the next build overwrites
  await unloadModels(); // the writer's GPU memory goes to the voice and ComfyUI
  let meta = readJSON(path.join(dir, "video.meta.json"));
  if (
    !readJSON(path.join(dir, "video.json")) ||
    meta?.storyboardHash !== hash
  ) {
    // No video.json yet, or one from an older storyboard: make it from the approved one. No model runs, so an
    // API or MCP build needs no shell step between approve and build. A hand-edited video.json of this
    // storyboard is kept; an older one is kept too, under a timestamped name (never delete user outputs).
    const old = path.join(dir, "video.json");
    if (fs.existsSync(old)) {
      const kept = path.join(
        dir,
        `video.${new Date().toISOString().replace(/[:.]/g, "-")}.json`,
      );
      fs.copyFileSync(old, kept);
      console.log(
        `Older video.json kept as ${path.basename(kept)}; making a new one from the approved storyboard.`,
      );
    }
    try {
      await makeVideoScript(slug);
    } catch (err) {
      console.error(err.message);
      process.exit(err.code || 4);
    }
    meta = readJSON(path.join(dir, "video.meta.json"));
  }
  const video = readJSON(path.join(dir, "video.json"));
  const changed = sb.scenes.filter((s, i) => video.scenes?.[i]?.say !== s.say);
  if (video.scenes?.length !== sb.scenes.length || changed.length) {
    console.error(
      `video.json's voice lines differ from the approved storyboard (scenes ${changed.map((s) => s.id).join(", ") || "count"}). Run: node scripts/studio.mjs script ${slug}`,
    );
    process.exit(3);
  }
  if (meta.valid === false) {
    const list = meta.problems.map((p) => `  - ${p}`).join("\n");
    console.error(
      `video.json still has problems:\n${list}\nFix them in video.json or run: node scripts/studio.mjs script ${slug}`,
    );
    process.exit(4);
  }
  const out = videoPath(dir, slug, Boolean(args.quick));
  const script = path.relative(ROOT, path.join(dir, "video.json"));
  const runId = process.env.STUDIO_BUILD_RUN || auditLog(["begin", slug]);
  const finish = (code) => {
    if (!process.env.STUDIO_BUILD_RUN)
      auditLog(["end", slug, runId, String(code)], { bestEffort: true });
    process.exit(code);
  };
  const make = [
    "scripts/make.mjs",
    script,
    out,
    ...(args.quick ? ["--quick"] : []),
  ];
  // A build killed before finish (Ctrl-C, a closed terminal) leaves BUILDING; the next begin ends that run.
  try {
    const r = spawnSync(process.execPath, make, {
      cwd: ROOT,
      stdio: "inherit",
    });
    if (r.status !== 0) finish(r.status ?? 1);
    fs.mkdirSync(path.join(dir, "qa"), { recursive: true });
    fs.copyFileSync(SHARED_RESOLVED, builtCopy(dir));
    finish(args["no-qa"] ? 0 : qa(slug, out));
  } catch (err) {
    console.error(`build: ${err.message}`);
    finish(1);
  }
}

/** A plan project: the approved plan.json, voiced and timed (studio_api.plan_timing), rendered by PlanFilm. */
async function buildPlan(slug, dir) {
  auditLog(["check", slug]); // the log's last approve must name this plan.json, as for a storyboard
  lockOrExit(); // plan_timing writes public/build/; it sees REEL_BUILD_LOCK and does not lock again
  await unloadModels(); // the writer's GPU memory goes to the voice
  const runId = process.env.STUDIO_BUILD_RUN || auditLog(["begin", slug]);
  const finish = (code) => {
    if (!process.env.STUDIO_BUILD_RUN)
      auditLog(["end", slug, runId, String(code)], { bestEffort: true });
    process.exit(code);
  };
  try {
    let planFile = path.join(dir, "plan.json");
    let plan = readJSON(planFile);
    if (wantsArt(plan)) {
      planFile = drawArt(planFile); // local FLUX draws the world's backdrop and cut-outs first
      if (!planFile) finish(1);
      plan = readJSON(planFile);
    }
    if (plan.shots.some((s) => s.say?.trim())) {
      const { status, timed } = await timePlan(planFile);
      if (!timed) finish(status || 1);
      plan = readJSON(timed);
    }
    if (!mediaPython()) finish(1); // mastering and QA need it: say so before the long render
    const { out, args: render } = planRender(dir, slug, plan, new Date(), {
      quick: Boolean(args.quick),
    });
    const r = spawnSync(process.execPath, render, {
      cwd: ROOT,
      stdio: "inherit",
    });
    if (r.status !== 0) finish(r.status ?? 1);
    const mastered = masterPlan(out);
    if (mastered !== 0) finish(mastered);
    console.log(`Built ${out}`);
    finish(args["no-qa"] ? 0 : planQa(dir, out));
  } catch (err) {
    console.error(`build: ${err.message}`);
    finish(1);
  }
}

/** The media .venv's Python, or null (with the fix printed) when the .venv is missing. */
function mediaPython() {
  const py = path.join(
    ROOT,
    ".venv",
    process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
  );
  if (fs.existsSync(py)) return py;
  console.error(
    `No media Python at ${py}: run npm run setup in this checkout.`,
  );
  return null;
}

/** Runs a .venv Python script from the repo root: its exit code, 1 if the .venv is missing. */
function runMedia(argv) {
  const py = mediaPython();
  if (!py) return 1;
  return (
    spawnSync(py, argv, { cwd: ROOT, stdio: ["ignore", "inherit", "inherit"] })
      .status ?? 1
  );
}

/** pipeline/plan_art.py on the plan: the plan with its art filled in (its last output line), or null. */
function drawArt(planFile) {
  const py = mediaPython();
  if (!py) return null;
  // its progress streams while it draws (minutes a picture); it writes plan.art.json beside the plan
  const r = spawnSync(py, [path.join("pipeline", "plan_art.py"), planFile], {
    cwd: ROOT,
    stdio: "inherit",
  });
  const out = path.join(path.dirname(planFile), "plan.art.json");
  return r.status === 0 && fs.existsSync(out) ? out : null;
}

/** Masters a plan render to the delivery loudness in place, as make.mjs does; a silent render is left as it is. */
function masterPlan(video) {
  if (!mediaPython()) return 1;
  const probe = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-select_streams",
      "a",
      "-show_entries",
      "stream=index",
      "-of",
      "csv=p=0",
      video,
    ],
    { encoding: "utf8" },
  );
  if (probe.status === 0 && !probe.stdout.trim()) {
    console.log(
      "Mastering: the render has no audio, so there is nothing to master.",
    );
    return 0;
  }
  const status = runMedia([path.join("scripts", "master_audio.py"), video]);
  if (status !== 0)
    console.error(
      "Mastering failed (see the lines above); the file was not accepted.",
    );
  return status;
}

/** measure.py and check.py on a plan build's video, into <project>/qa: check.py's exit code (0 when it passes). */
function planQa(dir, video) {
  console.log("==> QA: measurements, checks");
  const [measure, check] = planQaSteps(video, path.join(dir, "qa"));
  const measured = runMedia(measure);
  if (measured !== 0) {
    console.error("QA: measuring failed; no checks were run"); // check.py would judge an old metrics.json
    return measured;
  }
  const status = runMedia(check);
  console.log(`QA report: ${path.join(dir, "qa", "report.md")}`);
  return status;
}

/** <slug>.mp4, or <slug>-270p.mp4 for a --quick check, so a quick render never replaces a full one. */
const videoPath = (dir, slug, quick) =>
  path.join(dir, `${slug}${quick ? "-270p" : ""}.mp4`);

/** The video QA measures when none is named: the newest of the full and quick renders. */
function latestVideo(dir, slug) {
  const found = [false, true]
    .map((q) => videoPath(dir, slug, q))
    .filter((f) => fs.existsSync(f));
  found.sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);
  return found[0] || videoPath(dir, slug, false);
}

/** Run studio_api.cli_build (the same approval check and build events as an API build). `bestEffort` (the end event): warn on refusal and keep the build's own exit code. */
function auditLog(argv, { bestEffort = false } = {}) {
  const r = spawnSync(
    "uv",
    ["run", "python", "-m", "studio_api.cli_build", ...argv],
    { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
  );
  if (r.status !== 0) {
    if (bestEffort) {
      console.warn(
        "Warning: the audit log refused the build's end event (was the run cancelled?).",
      );
      return "";
    }
    if (r.error)
      console.error(
        `The build is logged by the studio API, which needs uv (${r.error.code}). Run: node scripts/studio.mjs doctor`,
      );
    process.exit(r.status || 3);
  }
  return r.stdout.trim().split("\n").pop();
}

function lockOrExit() {
  try {
    acquire();
  } catch (err) {
    console.error(err.message);
    process.exit(5);
  }
}

/** Full QA of the built video: voice/SFX/music stems, then measure + the pass/warn/fail checks (qa/targets.json). */
function qa(slug, video = latestVideo(projectDir(slug), slug)) {
  const dir = projectDir(slug);
  const py =
    process.platform === "win32"
      ? path.join(ROOT, ".venv", "Scripts", "python.exe")
      : path.join(ROOT, ".venv", "bin", "python");
  const qaDir = path.join(dir, "qa");
  lockOrExit();
  const stale = staleBuild(dir);
  if (stale) {
    console.error(
      `QA: ${stale}. Rebuild it: node scripts/studio.mjs build ${slug}`,
    );
    return 3;
  }
  const resolved = builtCopy(dir);
  const run = (argv) =>
    spawnSync(py, argv, { cwd: ROOT, stdio: ["ignore", "inherit", "inherit"] })
      .status;
  console.log("==> QA: stems, measurements, checks");
  if (
    run([
      path.join("scripts", "qa", "stems.py"),
      path.join(qaDir, "stems"),
      "--resolved",
      resolved,
    ]) !== 0
  )
    console.warn("QA: stems failed; SFX checks will be skipped");
  const measured = run([
    path.join("scripts", "qa", "measure.py"),
    video,
    qaDir,
    "--script",
    path.join(dir, "video.json"),
    "--stems",
    path.join(qaDir, "stems"),
    "--resolved",
    resolved,
  ]);
  if (measured !== 0) {
    // check.py would judge the previous build's metrics.json: no verdict is better than a wrong one
    console.error("QA: measuring failed; no checks were run");
    return measured ?? 1;
  }
  const status = run([
    path.join("scripts", "qa", "check.py"),
    path.join(qaDir, "metrics.json"),
    "--json",
    path.join(qaDir, "checks.json"),
    "--report",
    path.join(qaDir, "report.md"),
  ]);
  console.log(`QA report: ${path.join(qaDir, "report.md")}`);
  return status ?? 1;
}

/** scripts/brand/brand-kit.mjs for this project; extra arguments (--logo, --colors…) pass through. */
function runBrandKit(slug, extra = []) {
  const r = spawnSync(
    process.execPath,
    [
      path.join(ROOT, "scripts", "brand", "brand-kit.mjs"),
      "--project",
      slug,
      ...extra,
    ],
    { cwd: ROOT, stdio: "inherit" },
  );
  return r.status ?? 1;
}

/** First run only: a kit the user already checked or edited is never overwritten. */
function brandKitOnce(slug) {
  const name = brandNameOf(slug, projectDir(slug));
  const key = String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  if (fs.existsSync(path.join(ROOT, "public", "brands", key, "brand.json")))
    return;
  if (runBrandKit(slug) !== 0)
    console.error(
      "[brand] kit skipped; run: node scripts/studio.mjs brand " + slug,
    );
}

/** "--stores google-play,app-store" -> the known badge ids, in that order. */
function storesArg(v) {
  return typeof v === "string"
    ? v
        .split(",")
        .map((s) => s.trim())
        .filter((s) => ["google-play", "app-store"].includes(s))
    : [];
}

/** "--aspect 9:16" -> a format the renderer knows, else "" (the writer or reference decides). Plan videos may be square. */
function aspectArg(v, { storyboard = false } = {}) {
  if (v === undefined) return "";
  const ok = storyboard ? STORYBOARD_ASPECTS : [...STORYBOARD_ASPECTS, "1:1"];
  if (ok.includes(v)) return v;
  if (v === "1:1")
    throw new Error(
      `square (1:1) is only for plan videos (make, write); storyboard videos are ${STORYBOARD_ASPECTS.join(" or ")}`,
    );
  throw new Error(`--aspect must be ${ok.join(", ")} (got ${v})`);
}

/** "--seconds 20" -> a length between 6 and 180 s, else 0 (no limit). */
function secondsArg(v) {
  if (v === undefined) return 0;
  const n = Number(v);
  if (Number.isInteger(n) && n >= 6 && n <= 180) return n;
  throw new Error(`--seconds must be a whole number from 6 to 180 (got ${v})`);
}

/** "--footage-volume 0.6" -> the footage's own sound level 0..1, else 0 (muted). */
function volumeArg(v) {
  if (v === undefined) return 0;
  const n = Number(v);
  if (n >= 0 && n <= 1) return n;
  throw new Error(`--footage-volume must be a number from 0 to 1 (got ${v})`);
}

/** "--drafts 3" -> write 1-5 storyboards and keep the one with the fewest problems. */
function draftsArg(v) {
  if (v === undefined) return 1;
  const n = Number(v);
  if (Number.isInteger(n) && n >= 1 && n <= 5) return n;
  throw new Error(`--drafts must be a whole number from 1 to 5 (got ${v})`);
}

/** --story-format <id>: a file in formats/ (checked now, so a typo fails before research). */
function storyFormatArg(v) {
  if (!v || v === true) return "";
  loadFormat(v);
  return v;
}

async function main() {
  loadBriefFile();
  switch (cmd) {
    case "new":
    case "start": {
      const p = createProject({
        product: args.product === true ? "" : args.product,
        info: args.info === true ? "" : args.info || "",
        idea: args.idea === true ? "" : args.idea || "",
        reference: args.reference === true ? "" : args.reference || "",
        name: args.name === true ? "" : args.name || "",
        brand: args.brand === true ? "" : args.brand || "",
        voice: ["kokoro", "chatterbox"].includes(args.voice) ? args.voice : "",
        footage: args.footage === true ? "" : args.footage || "",
        stores: storesArg(args.stores),
        format: aspectArg(args.aspect, { storyboard: true }),
        seconds: secondsArg(args.seconds),
        footageVolume: volumeArg(args["footage-volume"]),
        storyFormat: storyFormatArg(args["story-format"]),
      });
      console.log(`Created project "${p.slug}" in ${projectDir(p.slug)}`);
      if (cmd === "new") return;
      await research(p.slug, { maxPages: Number(args.pages) || 4 });
      brandKitOnce(p.slug);
      await draft(p.slug, {
        model: args.model || MODEL,
        catalogOnly: Boolean(args["catalog-only"]),
        look: args.look || "",
        drafts: draftsArg(args.drafts),
      });
      try {
        await renderPreviews(p.slug, {});
      } catch (err) {
        console.error(
          `[preview] skipped: ${err.message} (press "Render preview stills" on the review page)`,
        );
      }
      printStatus(p.slug);
      if (args["no-build"]) return await openReview(p.slug);
      // One command: the review page opens, and the build starts as soon as you press Approve there.
      await openReview(p.slug, { untilApproved: true });
      await build(p.slug);
      return;
    }
    case "footage": {
      // Attach (or replace) the project's footage list and store badges: node scripts/studio.mjs footage <slug> <list.json> [--stores google-play,app-store]
      const slug = need(slugArg, "<slug>");
      const file = need(args._[2], "<footage list .json>");
      const p = loadProject(slug);
      const next = {
        ...p,
        footage: path
          .relative(ROOT, path.resolve(file))
          .split(path.sep)
          .join("/"),
      };
      if (args.stores) next.stores = storesArg(args.stores);
      writeJSON(path.join(projectDir(slug), "project.json"), next);
      console.log(
        `Footage for ${slug}: ${loadFootage(slug).length} item(s) from ${next.footage}${next.stores?.length ? ` · store badges: ${next.stores.join(", ")}` : ""}`,
      );
      return;
    }
    case "avoid": {
      // Phrases the product must never say (claims, ad-policy words): node scripts/studio.mjs avoid <slug> "never leaves" "accurate" …
      // Checked in every voice line and on-screen text; with no phrases it prints the current list.
      const slug = need(slugArg, "<slug>");
      const p = loadProject(slug);
      const phrases = args._.slice(2)
        .map(String)
        .map((s) => s.trim())
        .filter(Boolean);
      if (phrases.length)
        writeJSON(path.join(projectDir(slug), "project.json"), {
          ...p,
          avoid: phrases,
        });
      console.log(
        `Never say (${slug}): ${(phrases.length ? phrases : p.avoid || []).map((x) => JSON.stringify(x)).join(", ") || "(none)"}`,
      );
      return;
    }
    case "pronounce": {
      // How the voice says names it gets wrong: node scripts/studio.mjs pronounce <slug> "Lumic=Loo mick" ["Word=/kokoro phonemes/"]
      const slug = need(slugArg, "<slug>");
      const p = loadProject(slug);
      const pairs = args._.slice(2).map(String);
      const pronounce = { ...(p.pronounce || {}) };
      for (const pair of pairs) {
        const [word, how] = pair.split("=").map((s) => s.trim());
        if (!word || !how)
          throw new Error(`Write each as Word=how it sounds (got ${pair})`);
        pronounce[word] = how;
      }
      if (pairs.length)
        writeJSON(path.join(projectDir(slug), "project.json"), {
          ...p,
          pronounce,
        });
      console.log(
        `Pronounce (${slug}): ${
          Object.entries(pronounce)
            .map(([w, h]) => `${w} = ${h}`)
            .join(", ") || "(none)"
        }`,
      );
      return;
    }
    case "research": {
      const slug = need(slugArg, "<slug>");
      const idx = await research(slug, {
        maxPages: Number(args.pages) || 4,
        skipReference: Boolean(args["no-reference"]),
      });
      console.log(
        `Sources: ${idx.sources.map((s) => `${s.id} ${s.url || s.title}`).join(" · ")}${idx.reference ? " · reference analyzed" : ""}`,
      );
      return;
    }
    case "brand": {
      const slug = need(slugArg, "<slug>");
      loadProject(slug);
      if (args.once) return brandKitOnce(slug); // keep a kit that exists (a person may have fixed it)
      return process.exit(runBrandKit(slug, process.argv.slice(4)));
    }
    case "draft": {
      const slug = need(slugArg, "<slug>");
      await draft(slug, {
        model: args.model || MODEL,
        compose: !args["no-compose"], // --no-compose: storyboard only (evals judge the writing)
        revise: Boolean(args.revise),
        catalogOnly: Boolean(args["catalog-only"]),
        look: args.look || "",
        drafts: draftsArg(args.drafts),
      });
      return;
    }
    case "compose": {
      const slug = need(slugArg, "<slug>");
      const only =
        args.scene && args.scene !== true ? [Number(args.scene) - 1] : null;
      const r = await composeScreens(slug, {
        model: args.model || MODEL,
        only,
        all: Boolean(args.all),
      });
      if (r.left.length)
        console.error(
          [
            "Still to fix on the review page:",
            ...r.left.map((p) => `  - ${p}`),
          ].join("\n"),
        );
      return;
    }
    case "preview": {
      const slug = need(slugArg, "<slug>");
      await unloadModels();
      await renderPreviews(slug, {
        only:
          args.scene && args.scene !== true ? [Number(args.scene) - 1] : null,
      });
      return;
    }
    case "review":
      await openReview(need(slugArg, "<slug>"));
      return;
    case "status":
      loadProject(need(slugArg, "<slug>")); // says so when the project doesn't exist
      printStatus(slugArg);
      return;
    case "write": {
      const slug = need(slugArg, "<slug>");
      await write(slug, {
        // a typed --brief first, then the brief file's text (as make does)
        brief: joinBrief(
          cliArgs.brief === true ? "" : cliArgs.brief,
          fromFile.flags.brief,
        ),
        aspect: aspectArg(args.aspect), // "" when not given: the project's format
        seconds: secondsArg(args.seconds) || null,
        seed: args.seed === true ? "" : String(args.seed || ""),
        style: styleArg(args.style),
        v2: v2Args(),
        model: args.model || process.env.STUDIO_MODEL || "", // "": writer.models.json per step
        think: !args["no-think"], // --no-think: faster, but write/REPORT.md has no reasoning to review
      });
      return;
    }
    case "make": {
      // all the words after make: an unquoted prompt is still the whole prompt
      const typed = args._.slice(1).join(" ").trim();
      if (!typed && cliArgs["brief-file"] && !fromFile.title)
        throw new Error(
          "the brief file has no Idea: fill in at least that section",
        );
      const prompt = need(
        joinBrief(typed, fromFile.flags.brief), // the typed prompt first, then the file's text
        '"<prompt>" or --brief-file',
      );
      let slug = "";
      if (args.slug && args.slug !== true) {
        slug = slugify(args.slug);
        if (fs.existsSync(projectDir(slug)))
          throw new Error(
            `project "${slug}" already exists: pick another --slug, or continue it with write / review / build ${slug}`,
          );
      } else if (!typed && fromFile.title) slug = makeSlug(fromFile.title); // named after the Idea line
      const think = Boolean(args.think); // off by default: thinking takes minutes a step on an 8 GB GPU
      const writeOpts = {
        aspect: aspectArg(args.aspect) || "9:16",
        seconds: secondsArg(args.seconds) || null,
        style: makeStyle(args.style),
        v2: v2Args(),
        model: args.model || process.env.STUDIO_MODEL || "",
        think,
      };
      let step = null;
      // build() and failures end with process.exit: say which step stopped and how to go on from there
      process.on("exit", (code) => {
        if (code && step)
          console.error(
            `\n[make] Stopped at the ${step.name} step. The project is kept. Resume with:\n  ${step.resume}`,
          );
      });
      process.on("SIGINT", () => process.exit(130));
      const r = await make(prompt, {
        slug,
        writeOpts,
        at: (name, resume) => (step = { name, resume }),
        steps: { build },
      });
      step = null; // a finished make (changes requested) needs no resume hint
      if (!r.built) process.exit(3);
      return;
    }
    case "script": {
      const slug = need(slugArg, "<slug>");
      try {
        await makeVideoScript(slug, {
          checkOnly: Boolean(args.check),
          fromPlan: Boolean(args.plan),
        });
      } catch (err) {
        console.error(err.message);
        process.exit(err.code || 1);
      }
      return;
    }
    case "build":
      await build(need(slugArg, "<slug>"));
      return;
    case "doctor": {
      const { ready } = await doctor({ model: args.model || MODEL });
      return process.exit(ready ? 0 : 1);
    }
    case "qa":
      return process.exit(qa(need(slugArg, "<slug>")));
    default:
      if (cmd)
        console.error(`Unknown command "${cmd}".
`);
      console.log(USAGE);
      process.exit(cmd ? 2 : 0);
  }
}

main().catch((err) => {
  console.error(`studio: ${err.message}`);
  process.exit(1);
});
