/**
 * studio make: one command from a prompt to an mp4. The same steps as `write`, the approve page and `build`,
 * in a row: the writer makes plan.json, a person approves it in the browser (this only waits), then it builds.
 */
import fs from "node:fs";
import { API_PORT, approveUrl } from "./config.mjs";
import { projectDir, readJSON, slugify } from "./project.mjs";
import { openBrowser, startApi, stopApi } from "./review.mjs";
import { write } from "./write.mjs";

const CLI = "node scripts/studio.mjs";

/** "How a mountain house uses…" -> how-a-mountain-house-uses-solar-20261228-1530; never an existing project. */
export function makeSlug(
  prompt,
  { now = new Date(), exists = (s) => fs.existsSync(projectDir(s)) } = {},
) {
  const base = slugify(String(prompt).split(/\s+/).slice(0, 6).join(" "));
  const stamp = now
    .toISOString()
    .slice(0, 16)
    .replace(/-|:/g, "")
    .replace("T", "-");
  let slug = `${base}-${stamp}`;
  for (let i = 2; exists(slug); i++) slug = `${base}-${stamp}-${i}`;
  return slug;
}

const HIDDEN = /^(bg|caption)\./; // the backdrop and the captions are on every shot
// the params that carry what the viewer reads or sees (block props in src/plan): not sizes, colours or layout
const WORDS = [
  "text",
  "title",
  "label",
  "name",
  "pose",
  "expression",
  "source",
  "value",
];
const LISTS = ["steps", "labels", "values", "leftItems", "rightItems"];

/** What a layer shows: its block, then its words and listed items (a diagram's steps, a chart's labels). */
const describe = (layer) => {
  const p = layer.params || {};
  const words = [
    ...WORDS.map((k) => p[k]),
    ...LISTS.flatMap((k) => (Array.isArray(p[k]) ? p[k] : [])),
  ].filter((v) => typeof v === "string" || typeof v === "number");
  return words.length ? `${layer.block} (${words.join(", ")})` : layer.block;
};

/** plan.json as the person reads it in the terminal: each shot's spoken line, what is on screen, its length. */
export function planSummary(plan) {
  const bpm = plan.music?.bpm;
  const sec = (s) =>
    s.durSec ?? (s.durBeats && bpm ? (s.durBeats * 60) / bpm : 0);
  const total = plan.shots.reduce((t, s) => t + sec(s), 0);
  const target = plan.story?.targetSec
    ? ` (target ${plan.story.targetSec} s)`
    : "";
  const lines = [
    `Plan: ${plan.shots.length} shots, about ${Math.round(total)} s${target}; the voice sets the final length.`,
  ];
  plan.shots.forEach((s, i) => {
    const say = s.say?.trim() ? `"${s.say.trim()}"` : "(no voice)";
    const shown = (s.layers || []).filter((l) => !HIDDEN.test(l.block));
    lines.push(
      `  ${i + 1}. ${say} (${sec(s).toFixed(1)} s)`,
      `     on screen: ${shown.map(describe).join(" · ") || "(backdrop only)"}`,
    );
  });
  return lines.join("\n");
}

/** Poll the project's state until the person approves ("approved") or asks for changes (back to "drafting"). */
export async function waitForDecision(
  status,
  { pollMs = 2000, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {},
) {
  for (;;) {
    const state = await status();
    if (state === "approved") return "approved";
    if (state === "drafting") return "changes";
    await sleep(pollMs);
  }
}

/** Request approval of the plan through the studio API (started if needed), open the approve page, wait. */
export async function askApproval(slug, { log = console.log } = {}) {
  const { api, exited } = await startApi({ log, quiet: true });
  exited?.catch(() => {}); // a failure before the race below must not become an unhandled rejection
  const base = `http://127.0.0.1:${API_PORT}/api/projects/${encodeURIComponent(slug)}`;
  const call = async (url, init) => {
    const r = await fetch(url, init);
    const j = await r.json().catch(() => ({}));
    if (r.ok) return j;
    const why = [j.message || `HTTP ${r.status}`, ...(j.detail || [])].join(
      "\n  - ",
    );
    const other =
      r.status === 404
        ? ` (is the studio API on port ${API_PORT} running from another folder? Stop it and run again)`
        : "";
    throw new Error(`the studio API refused: ${why}${other}`);
  };
  try {
    await call(`${base}/request-approval`, { method: "POST" });
    log(`[make] Read and approve the plan at ${approveUrl(slug)}`);
    openBrowser(approveUrl(slug));
    log(
      "[make] Waiting for a person to approve…  Not right? Press Ctrl+C: the project is kept, nothing is built.",
    );
    const decided = waitForDecision(
      async () => (await call(`${base}/plan`)).state,
    );
    const stopped = exited?.then(() => {
      throw new Error("the studio API stopped before the plan was approved");
    });
    return await Promise.race(stopped ? [decided, stopped] : [decided]);
  } finally {
    if (api) stopApi(api);
  }
}

/** prompt -> plan.json -> a person's approval -> the build. `at(step, resume)` names the step running now and the
 * command that resumes it, so a failure or Ctrl-C can say both. */
export async function make(
  prompt,
  { slug, writeOpts = {}, log = console.log, at = () => {}, steps = {} } = {},
) {
  const {
    write: writePlan = write,
    readPlan = (done) => readJSON(done.plan),
    approval = askApproval,
    build,
  } = steps;
  slug ||= makeSlug(prompt);
  log(`[make] project ${slug} (${projectDir(slug)})`);
  at("write", `${CLI} write ${slug}${writeOpts.think ? "" : " --no-think"}`);
  const done = await writePlan(slug, { ...writeOpts, brief: prompt });
  log(planSummary(readPlan(done)));
  at("approval", `${CLI} review ${slug}   then: ${CLI} build ${slug}`);
  if ((await approval(slug, { log })) !== "approved") {
    log(`[make] Changes were requested, so nothing was built.`);
    return { slug, built: false };
  }
  at("build", `${CLI} build ${slug}`);
  await build(slug);
  return { slug, built: true };
}
