/**
 * Step 4 — the review page: what we found, the story, the storyboard, and the checks.
 * Rendered here, served by the studio API (/review/<slug>/), which runs every save and stage the page asks for
 * and logs it. "Approve" opens the API's approve page; only a person approves there.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import { API_PORT, approveUrl, reviewUrl } from "./config.mjs";
import path from "node:path";
import { checkRenderable, screenLeaves } from "./compose.mjs";
import { freshPreviews, previewKey } from "./preview.mjs";
import { isPlanProject } from "./planbuild.mjs";
import { compareToBrief, styleBrief } from "./style.mjs";
import { STORYBOARD_ASPECTS } from "./formats.mjs";
import {
  CATALOG,
  avoidHits,
  checkStoryboard,
  storyboardHash,
} from "./storyboard.mjs";
import { BRAND_HINT, brandRequest } from "./draft.mjs";
import { projectFormat } from "./formats.mjs";
import {
  loadProject,
  loadReference,
  loadSources,
  projectDir,
  ROOT,
  readJSON,
  status,
} from "./project.mjs";

/** Where a quiet studio API (started by make) writes its output. */
const API_LOG = path.join(ROOT, "out", "studio-api.log");

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const ed = (p, v, cls = "") =>
  `<div class="ed ${cls}" contenteditable="true" data-path="${p}">${esc(v)}</div>`;
const edList = (p, arr) =>
  `<span class="ed chips" contenteditable="true" data-path="${p}" data-type="list">${esc((arr || []).join(", "))}</span>`;

function sel(p, value, options, { refused = false } = {}) {
  // a value saved before it was refused (an old 1:1 storyboard) shows as itself, so picking a real one saves
  const old =
    refused && value && !options.includes(value)
      ? `<option selected disabled>${esc(value)} (not allowed)</option>`
      : "";
  return `<select data-path="${p}">${old}${options
    .map(
      (o) =>
        `<option value="${esc(o)}"${o === value ? " selected" : ""}>${esc(o)}</option>`,
    )
    .join("")}</select>`;
}

const plain = (t) =>
  t
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Is this problem (a line from checkRenderable) about this on-screen text? Path as in screenLeaves. */
export function problemIsAbout(problem, leafPath, text) {
  const key = leafPath
    .split(".")
    .filter((x) => !/^\d+$/.test(x))
    .pop();
  if (problem.includes(`"${text.trim()}" (${key})`)) return true;
  const says = /^'(\w+)' says (".*"), which this/.exec(problem);
  if (says)
    return (
      says[1] === key && avoidHits(text, JSON.parse(`[${says[2]}]`)).length > 0
    );
  const said =
    /^'(\w+)' (?:repeats|is the example's text \()\s*("(?:[^"\\]|\\.)*")/.exec(
      problem,
    );
  if (said) {
    const needle = plain(JSON.parse(said[2]));
    return (
      said[1] === key &&
      needle !== "" &&
      ` ${plain(text)} `.includes(` ${needle} `)
    );
  }
  // A rule about one slot ("requires 'line'"). In a list it can't tell which item is wrong: the row is marked.
  return !/\d/.test(leafPath) && problem.includes(`'${key}'`);
}

export function renderReview(slug) {
  const dir = projectDir(slug);
  const project = loadProject(slug);
  const index = readJSON(path.join(dir, "research", "index.json"), {
    sources: [],
  });
  const sb = readJSON(path.join(dir, "storyboard.json"));
  const ref = loadReference(slug);
  const sources = loadSources(slug);
  const st = status(slug);
  const check = sb
    ? checkStoryboard(sb, sources, ref, projectFormat(project))
    : null;
  // Can this become a valid video.json? Approve stays locked until it can (no failures after approval).
  const ren = sb ? checkRenderable(slug, sb, { sources }) : null;
  const mustFix = sb ? [...check.errors, ...ren.blockers] : [];
  const firstBad = ren?.perScene.findIndex((list) => list.length);
  const firstFix = ren?.blockers[0] ?? mustFix[0]; // scene problems come first: the button jumps to the scene
  const fresh = sb ? freshPreviews(slug, sb) : {};
  const previewErrors = readJSON(path.join(dir, "previews", "errors.json"), {});
  const approval = readJSON(path.join(dir, "approval.json"));
  const sceneIds = [...CATALOG.scenes.map((s) => s.id), "new"];
  const badge = st.approved
    ? `<span class="pill ok">Approved ${esc(approval.approvedAt.slice(0, 16).replace("T", " "))}</span>`
    : st.approvalStale
      ? `<span class="pill warn">Changed since approval: approve again</span>`
      : `<span class="pill">Draft, waiting for your approval</span>`;

  const sourcesHtml = index.sources
    .map(
      (s) =>
        `<li><b>${s.id}</b> ${s.url ? `<a href="${esc(s.url)}" target="_blank">${esc(s.title || s.url)}</a>` : esc(s.title)}</li>`,
    )
    .join("");
  const hero = fs.existsSync(path.join(dir, "research", "p1", "hero.png"))
    ? `<img class="shot" src="files/research/p1/hero.png" alt="product home page">`
    : "";

  const refHtml = ref
    ? `<section><h2>Reference video: style only</h2>
      <p class="muted">We copy the style, never the footage or music. Source: ${esc(project.reference)}</p>
      <div class="grid4">
        <div><span>Format</span><b>${esc(ref.format)}</b></div>
        <div><span>Length</span><b>${ref.duration_sec}s</b></div>
        <div><span>Pace</span><b>${esc(ref.pacing.label)}</b><small>${ref.pacing.cuts_per_10s} hard cuts / 10 s</small></div>
        <div><span>Narration</span><b>${ref.speech.narrated ? `${ref.speech.wpm} wpm` : "none"}</b><small>${esc(ref.speech.hook_first_3s)}</small></div>
        <div><span>Look</span><b>${esc(ref.look.brightness)}</b><small>${ref.look.top_colors.map((c) => `<i class="sw" style="background:${esc(c)}"></i>`).join("")}</small></div>
        <div><span>Music</span><b>${ref.audio.has_music_or_beat ? `~${ref.audio.tempo_bpm} bpm` : "none"}</b></div>
      </div>
      ${(() => {
        const brief = styleBrief(ref);
        const rows = sb ? compareToBrief(sb, brief, check.estSec) : [];
        const rhythm = brief.rhythm.length
          ? brief.rhythm
              .map(
                (r) =>
                  `<i class="sw" title="${r}" style="background:${r === "light" ? "#f5f5f7" : r === "dark" ? "#14161a" : "#7aa7d9"}"></i>`,
              )
              .join("")
          : "";
        return `<h3>What the video takes from it</h3>
        <p class="muted">The writer is told to follow these numbers; the table shows whether the storyboard does.</p>
        <table><tr><th>Style</th><th>Reference</th><th>This storyboard</th><th></th></tr>${
          rows
            .map(
              (r) =>
                `<tr><td>${esc(r.label)}</td><td>${esc(r.reference)}</td><td>${esc(r.storyboard)}</td><td>${r.ok ? "✓" : "<b style='color:#b45309'>differs</b>"}</td></tr>`,
            )
            .join("") ||
          `<tr><td colspan="4" class="muted">No storyboard yet.</td></tr>`
        }</table>
        <p class="muted">Hook: ${esc(brief.hook.kind)}. Spoken rhythm (words per sentence): ${esc(brief.beats.join(", "))}. Light/dark rhythm: ${rhythm || "n/a"}</p>`;
      })()}
      ${fs.existsSync(path.join(dir, "research", "reference", "contact.jpg")) ? `<details><summary>Show the reference frame by frame</summary><img class="sheet" src="files/research/reference/contact.jpg" alt="reference contact sheet"></details>` : ""}
    </section>`
    : "";

  let body;
  if (!sb) {
    body = `<section><h2>No storyboard yet</h2><p>Run <code>node scripts/studio.mjs draft ${esc(slug)}</code>.</p></section>`;
  } else {
    const f = sb.findings;
    const features = f.features
      .map(
        (
          x,
          i,
        ) => `<tr><td>${ed(`findings.features.${i}.name`, x.name, "b")}</td><td>${ed(`findings.features.${i}.detail`, x.detail)}</td>
        <td>${ed(`findings.features.${i}.proofShot`, x.proofShot)}</td><td>${edList(`findings.features.${i}.sources`, x.sources)}</td></tr>`,
      )
      .join("");
    const proofs = (f.proofPoints || [])
      .map(
        (x, i) =>
          `<tr><td>${ed(`findings.proofPoints.${i}.claim`, x.claim)}</td><td>${edList(`findings.proofPoints.${i}.sources`, x.sources)}</td></tr>`,
      )
      .join("");
    const arc = (sb.story.arc || [])
      .map((a, i) => `<li>${ed(`story.arc.${i}`, a)}</li>`)
      .join("");
    const screenRow = (s, i, problems) => {
      const first = i === firstBad; // the scene the Approve button leads to
      const leaves = s.screen ? screenLeaves(s.screen) : [];
      const fields = leaves
        .map(
          ([p, t]) =>
            `<div class="leaf${problems.some((x) => problemIsAbout(x, p, t)) ? " bad" : ""}${first && problemIsAbout(problems[0], p, t) ? " first" : ""}"><small>${esc(p.split(".").slice(-2).join(" · "))}</small>${ed(`scenes.${i}.screen.${p}`, t)}</div>`,
        )
        .join("");
      const probs = problems.length
        ? `<ul class="err">${problems.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`
        : "";
      const canCompose = !(s.fit === "new" || s.scene === "new");
      const pic = fresh[i]
        ? `<img class="pv" src="files/previews/scene-${i + 1}.png?k=${previewKey(s)}" alt="preview of scene ${i + 1}">`
        : `<div class="pv none">${previewErrors[i + 1] ? `Preview failed: ${esc(previewErrors[i + 1])}` : s.screen && !canComposeOnly(s) ? "No preview yet" : "No preview"}</div>`;
      return `<tr class="screenrow ${problems.length ? "bad" : ""}"><td></td><td colspan="5"><div class="srow"><div class="pvbox">${pic}</div><div class="sbody">
        <div class="screenhead"><b>Text and numbers on screen</b>${
          canCompose
            ? `<button onclick="compose([${i}])">${s.screen ? "Recompose" : "Compose"}</button>`
            : ""
        }${s.screen && !problems.length ? '<span class="okmark">✓ sourced and valid</span>' : ""}</div>
        ${fields ? `<div class="leaves">${fields}</div>` : canCompose ? '<p class="muted">Not made yet.</p>' : '<p class="muted">Needs a scene we do not have yet.</p>'}${probs}</div></div></td></tr>`;
    };
    const canComposeOnly = (s) => s.fit === "new" || s.scene === "new";
    const scenes = sb.scenes
      .map((s, i) => {
        const gap = s.fit === "new" || s.scene === "new" || s.fit === "adapt";
        return `<tr class="${gap ? "gaprow" : ""}"><td class="n">${i + 1}</td>
        <td>${ed(`scenes.${i}.say`, s.say, "say")}</td>
        <td>${ed(`scenes.${i}.shows`, s.shows)}</td>
        <td>${ed(`scenes.${i}.proves`, s.proves)}</td>
        <td>${sel(`scenes.${i}.scene`, s.scene || "new", sceneIds)}<br>${sel(`scenes.${i}.fit`, s.fit || "template", ["template", "adapt", "new"])}<br>${sel(`scenes.${i}.role`, s.role || "", ["", "hook", "core", "support", "cta"])}
          ${gap ? `<div class="need">${ed(`scenes.${i}.newSceneNeed`, s.newSceneNeed || "")}</div>` : ""}</td>
        <td class="acts"><button onclick="addScene(${i})" title="Add a scene below">＋</button><button onclick="removeScene(${i})" title="Remove">✕</button></td></tr>${screenRow(s, i, ren.perScene[i])}`;
      })
      .join("");
    const list = (items, cls) =>
      items.length
        ? `<ul class="${cls}">${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`
        : `<p class="muted">None.</p>`;
    body = `
    <section><h2>1 · What I found</h2>
      <div class="kv"><span>In one line</span>${ed("findings.oneLiner", f.oneLiner, "big")}</div>
      <div class="kv"><span>Who it's for</span>${ed("findings.audience", f.audience)}</div>
      <div class="kv"><span>Problem it solves</span>${ed("findings.problem", f.problem)}</div>
      <div class="kv"><span>Tone</span>${ed("findings.tone", f.tone)}</div>
      <h3>Key features</h3>
      <table><tr><th>Feature</th><th>What it does</th><th>What the viewer should see</th><th>Sources</th></tr>${features}</table>
      <h3>Proof points</h3>
      <table><tr><th>Claim</th><th>Sources</th></tr>${proofs}</table>
      <h3>Sources</h3><ul class="src">${sourcesHtml}</ul>${hero}
    </section>
    ${refHtml}
    <section><h2>2 · The story</h2>
      <div class="kv"><span>Core promise (what the video is about)</span>${ed("story.corePromise", sb.story.corePromise || "", "big")}</div>
      <div class="kv"><span>The one thing to remember</span>${ed("story.message", sb.story.message, "big")}</div>
      <div class="kv"><span>Hook (first 3 seconds)</span>${ed("story.hook", sb.story.hook)}</div>
      <div class="kv"><span>Arc</span><ol>${arc}</ol></div>
      <div class="kv"><span>Ending / call to action</span>${ed("story.cta", sb.story.cta)}</div>
      <div class="kv"><span>Format · length</span><div class="row">${sel(
        "story.format",
        sb.story.format,
        STORYBOARD_ASPECTS,
        {
          refused: true,
        },
      )}
        <span class="ed num" contenteditable="true" data-path="story.targetSec" data-type="number">${esc(sb.story.targetSec)}</span> s target
        · about <b>${check.estSec}s</b> of narration as written</div></div>
      <div class="kv"><span>Style notes</span>${ed("story.styleNotes", sb.story.styleNotes)}</div>
    </section>
    <section><h2>3 · Storyboard</h2>
      <p class="muted">Each visual must prove its line. Rows in blue need a scene we don't have yet (or one we must change).</p>
      <p><button onclick="compose(null)">Compose on-screen content for scenes that need it</button> <button onclick="previews()">Render preview stills</button>
        <span class="muted">Stills use placeholder shapes for AI images (those are generated after you approve) and show no voice or motion.</span></p>
      <table class="sb"><tr><th>#</th><th>Voice says</th><th>On screen</th><th>Why it proves the line</th><th>Scene</th><th></th></tr>${scenes}</table>
    </section>
    <section><h2>Checks</h2>
      <div class="checks">
        <div id="mustfix"><h3 class="err">Must fix (${mustFix.length})</h3>${list(mustFix, "err")}</div>
        <div><h3 class="wrn">Worth a look (${check.warnings.length})</h3>${list(check.warnings, "wrn")}</div>
        <div><h3 class="gap">Scenes to build or change (${check.gaps.length})</h3>${list(
          check.gaps.map((g) => `Scene ${g.scene}: ${g.need}`),
          "gap",
        )}</div>
      </div>
      <h3>Open questions</h3>${list(sb.openQuestions || [], "")}
    </section>`;
  }

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(slug)} · storyboard review</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root{--ink:#14161a;--mut:#6b7280;--line:#e5e7eb;--bg:#f7f7f8;--acc:#2563eb}
*{box-sizing:border-box}body{margin:0;font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:var(--bg)}
header{position:sticky;top:0;z-index:5;background:#fff;border-bottom:1px solid var(--line);padding:14px 32px;display:flex;gap:16px;align-items:center}
header h1{font-size:18px;margin:0}main{max-width:1180px;margin:0 auto;padding:24px 32px 120px}
section{background:#fff;border:1px solid var(--line);border-radius:14px;padding:22px 26px;margin:18px 0}
h2{font-size:19px;margin:0 0 14px}h3{font-size:14px;margin:18px 0 8px;text-transform:uppercase;letter-spacing:.04em;color:var(--mut)}
.muted{color:var(--mut)}.pill{font-size:12px;padding:4px 10px;border-radius:99px;background:#eef2ff;color:#3730a3}.pill.ok{background:#dcfce7;color:#166534}.pill.warn{background:#fef3c7;color:#92400e}
.kv{display:grid;grid-template-columns:210px 1fr;gap:12px;padding:8px 0;border-top:1px solid #f1f1f3}.kv>span{color:var(--mut);font-size:13px;padding-top:4px}
.ed{border-radius:6px;padding:3px 6px;min-height:1.5em;outline:none;border:1px solid transparent}.ed:hover{border-color:var(--line)}.ed:focus{border-color:var(--acc);background:#f8fbff}
.ed.big{font-size:18px;font-weight:600}.ed.b{font-weight:600}.ed.say{font-weight:500}.ed.num{display:inline-block;min-width:40px}
table{width:100%;border-collapse:collapse;font-size:14px}th{text-align:left;font-size:12px;color:var(--mut);font-weight:600;padding:6px;border-bottom:1px solid var(--line)}
td{vertical-align:top;padding:6px;border-bottom:1px solid #f1f1f3}td.n{font-weight:700;color:var(--mut);width:28px}
.sb td:nth-child(2){width:24%}.sb td:nth-child(3){width:27%}.sb td:nth-child(4){width:22%}
tr.gaprow{background:#eff6ff}.need{margin-top:6px;font-size:12px;color:#1e40af}.chips{font-size:12px;color:#1e40af}
select{font:inherit;font-size:13px;padding:2px 4px;margin:2px 0;border:1px solid var(--line);border-radius:6px;background:#fff}
.acts button{border:1px solid var(--line);background:#fff;border-radius:6px;cursor:pointer;margin:1px;width:28px;height:26px}
.grid4{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.grid4>div{border:1px solid var(--line);border-radius:10px;padding:10px}.grid4 span{display:block;font-size:12px;color:var(--mut)}.grid4 small{display:block;color:var(--mut)}
.sw{display:inline-block;width:14px;height:14px;border-radius:3px;margin-right:3px;border:1px solid #0001}
.shot{display:block;width:100%;max-height:420px;object-fit:cover;object-position:top;border:1px solid var(--line);border-radius:10px;margin-top:12px}
.sheet{max-width:100%;border-radius:10px;margin-top:10px}details{margin-top:12px}summary{cursor:pointer;color:var(--acc);font-size:14px}.src{padding-left:18px}
.checks{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}.checks ul{padding-left:18px;font-size:13px}
h3.err{color:#b91c1c}h3.wrn{color:#b45309}h3.gap{color:#1d4ed8}.row{display:flex;gap:8px;align-items:center}
footer{position:fixed;bottom:0;left:0;right:0;background:#fff;border-top:1px solid var(--line);padding:12px 32px;display:flex;gap:12px;align-items:center}
footer textarea{flex:1;min-width:240px;height:44px;font:inherit;padding:8px;border:1px solid var(--line);border-radius:8px;resize:vertical}
footer button{font:inherit;font-weight:600;padding:10px 16px;border-radius:9px;border:1px solid var(--line);background:#fff;cursor:pointer}
footer button.primary{background:#16a34a;color:#fff;border-color:#16a34a}footer button.locked{background:#b91c1c;color:#fff;border-color:#b91c1c}.leaf.bad .ed{outline:2px solid #b91c1c;border-radius:4px}footer button:disabled{opacity:.45;cursor:not-allowed}
#msg{font-size:13px;color:var(--mut)}
tr.screenrow td{background:#fafafb;border-bottom:1px solid var(--line);padding:8px 6px 14px}tr.screenrow.bad td{background:#fef2f2}
.screenhead{display:flex;gap:12px;align-items:center;font-size:12px;color:var(--mut);text-transform:uppercase;letter-spacing:.04em}
.screenhead button{font:inherit;font-size:12px;text-transform:none;border:1px solid var(--line);background:#fff;border-radius:6px;padding:2px 8px;cursor:pointer}.okmark{color:#166534;text-transform:none}
.srow{display:flex;gap:14px;align-items:flex-start}.pvbox{flex:0 0 260px}.sbody{flex:1;min-width:0}
.pv{width:260px;border-radius:8px;border:1px solid var(--line);display:block}.pv.none{height:146px;display:flex;align-items:center;justify-content:center;background:#f1f1f3;color:var(--mut);font-size:12px}
.leaves{display:flex;flex-wrap:wrap;gap:6px 10px;margin-top:6px}.leaf{border:1px solid var(--line);background:#fff;border-radius:8px;padding:2px 6px;max-width:340px}.leaf small{display:block;color:var(--mut);font-size:10px}
ul.err{color:#b91c1c;font-size:13px;padding-left:18px;margin:6px 0 0}
</style></head><body>
<header><h1>${esc(slug)}: storyboard review</h1>${badge}<span class="muted" style="margin-left:auto">${esc(sb?.draftedBy || "")}</span></header>
<main>
<section><h2>Your brief</h2>
  <div class="kv"><span>Product</span><div>${project.product.url ? `<a href="${esc(project.product.url)}" target="_blank">${esc(project.product.url)}</a>` : ""} ${esc(project.product.info)}</div></div>
  <div class="kv"><span>Idea</span><div>${esc(project.idea) || '<span class="muted">none: the writer proposed an angle</span>'}</div></div>
  <div class="kv"><span>Reference video</span><div>${esc(project.reference) || '<span class="muted">none: default style</span>'}</div></div>
</section>
${(() => {
  const fb = readJSON(path.join(dir, "feedback.json"));
  const hint = brandRequest(fb?.notes)
    ? `<p class="muted">${esc(BRAND_HINT)}</p>`
    : "";
  const rows = (list) =>
    list
      .map(
        (c) => `<tr><td>${esc(c.request)}</td><td>${esc(c.change)}</td></tr>`,
      )
      .join("");
  const revision = fb?.changesMade?.length
    ? `<section><h2>Last revision</h2><p class="muted">You asked: ${esc(fb.notes)}</p>
    <table><tr><th>Request</th><th>What the writer says it changed (check it below)</th></tr>
    ${rows(fb.changesMade)}</table></section>`
    : "";
  const composed = fb?.composeChanges?.length
    ? `<section><h2>Last Compose</h2><table><tr><th>Problem</th><th>What Compose changed (check it below)</th></tr>
    ${rows(fb.composeChanges)}</table></section>`
    : "";
  return hint + revision + composed;
})()}
${body}
</main>
<footer>
  <button onclick="save()">Save edits</button>
  <textarea id="notes" placeholder="Request changes: tell the writer what to change, then press Request changes"></textarea>
  <button onclick="requestChanges()">Request changes</button>
  <button onclick="requestChanges(true)" title="Redraft so every scene uses a scene we already have">Redraft with existing scenes only</button>
  ${
    mustFix.length
      ? `<button class="locked" onclick="showProblem()">Fix ${mustFix.length} thing${mustFix.length === 1 ? "" : "s"} to approve</button>`
      : `<button class="primary" onclick="approve()" ${sb ? "" : "disabled"}>Approve storyboard</button>`
  }
  <span id="msg"></span>
</footer>
<script>
const SB = ${JSON.stringify(sb).replace(/</g, "\\u003c")};
const BASE = ${JSON.stringify(`/api/projects/${slug}`)};
let SEEN = ${JSON.stringify(sb ? storyboardHash(sb) : "")}; // the storyboard this page shows
let DIRTY = false; // save only real edits: an untouched draft must never block a stage (e.g. revise fixing it)
document.addEventListener("input", (e) => { if (e.target.closest("[data-path]")) DIRTY = true; });
document.addEventListener("change", (e) => { if (e.target.closest("[data-path]")) DIRTY = true; });
async function saveSB() {
  if (!DIRTY) return;
  SEEN = (await post(BASE + "/storyboard", { storyboard: collect(), hash: SEEN })).hash;
  DIRTY = false;
}
const msg = (t) => (document.getElementById("msg").textContent = t);
function setPath(o, p, v) { const k = p.split("."); let x = o; for (let i = 0; i < k.length - 1; i++) x = x[k[i]]; x[k[k.length - 1]] = v; }
function collect() {
  document.querySelectorAll("[data-path]").forEach((el) => {
    let v = el.tagName === "SELECT" ? el.value : el.innerText.trim();
    if (el.dataset.type === "list") v = v.split(",").map((s) => s.trim()).filter(Boolean);
    if (el.dataset.type === "number") v = Number(v) || 0;
    setPath(SB, el.dataset.path, v);
  });
  SB.scenes.forEach((s, i) => (s.id = i + 1));
  return SB;
}
async function post(url, body) {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "X-Review-Token": "__REVIEW_TOKEN__" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.message || j.error || r.statusText);
  return j;
}
async function save(reload = true) { msg("Saving…"); try { await saveSB(); if (reload) location.reload(); } catch (e) { msg("Not saved: " + e.message); } }
function addScene(i) { DIRTY = true; collect(); SB.scenes.splice(i + 1, 0, { id: 0, say: "", shows: "", proves: "", scene: "new", fit: "new", newSceneNeed: "" }); save(); }
function removeScene(i) { if (!confirm("Remove scene " + (i + 1) + "?")) return; DIRTY = true; collect(); SB.scenes.splice(i, 1); save(); }
async function compose(only) {
  msg("Writing the on-screen content with the local model (a minute or two per scene)…");
  document.querySelectorAll("footer button, button").forEach((b) => (b.disabled = true));
  try { await saveSB(); await post(BASE + "/compose", { scene: only ? only[0] + 1 : null }); location.reload(); }
  catch (e) { msg("Compose failed: " + e.message); document.querySelectorAll("button").forEach((b) => (b.disabled = false)); }
}
async function previews() {
  msg("Rendering one still per scene (local, about 10 seconds each after the first)…");
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try { await saveSB(); await post(BASE + "/previews", {}); location.reload(); }
  catch (e) { msg("Previews failed: " + e.message); document.querySelectorAll("button").forEach((b) => (b.disabled = false)); }
}
// Approve is locked: save what was typed (the page then checks again), or go to the first thing to fix.
async function showProblem() {
  if (DIRTY) return save();
  const el = document.querySelector(".leaf.first .ed") || document.querySelector("tr.screenrow.bad") || document.getElementById("mustfix");
  el.scrollIntoView({ block: "center" });
  if (el.isContentEditable) el.focus({ preventScroll: true });
  msg(${JSON.stringify(mustFix.length ? `First: ${firstFix}. Change it, then press Save edits.` : "").replace(/</g, "\\u003c")});
}
async function approve() {
  try { await saveSB(); window.open(${JSON.stringify(approveUrl(slug))}, "_blank"); msg("Saved. Approve on the page that just opened (the studio API must be running: python -m studio_api.app)."); }
  catch (e) { msg("Not saved: " + e.message); }
}
async function requestChanges(catalogOnly) {
  let notes = document.getElementById("notes").value.trim();
  if (catalogOnly && !notes) notes = "Keep the story and voice lines, but use only scenes from the catalog; no new scenes.";
  if (!notes) { msg("Write what to change first."); return; }
  msg("The writer is revising the storyboard (local model, a few minutes)…");
  document.querySelectorAll("footer button").forEach((b) => (b.disabled = true));
  try { await saveSB(); await post(BASE + "/revise", { notes, catalog_only: catalogOnly === true }); location.reload(); }
  catch (e) { msg("Revision failed: " + e.message); document.querySelectorAll("footer button").forEach((b) => (b.disabled = false)); }
}
</script></body></html>`;
}

/** True when the studio API answers on its port (it serves the review page). */
async function apiUp() {
  try {
    return (
      await fetch(`http://127.0.0.1:${API_PORT}/api/projects`, {
        signal: AbortSignal.timeout(1500),
      })
    ).ok;
  } catch {
    return false;
  }
}

/**
 * The review page lives in the studio API (it checks, saves and logs every edit). Start the API if it isn't
 * running, then say where to open the page.
 */
/** Open `url` in the person's default browser (best effort: the URL is printed too). */
export function openBrowser(url) {
  if (process.env.CI || process.env.STUDIO_NO_BROWSER) return;
  const [cmd, argv] =
    process.platform === "win32"
      ? ["cmd", ["/c", "start", "", url]]
      : process.platform === "darwin"
        ? ["open", [url]]
        : ["xdg-open", [url]];
  spawn(cmd, argv, { stdio: "ignore", detached: true })
    .on("error", () => {})
    .unref();
}

/** Stop the studio API we started, and its Python child (uv doesn't pass a kill on to it on Windows). */
export function stopApi(api) {
  if (api.exitCode !== null) return;
  if (process.platform === "win32")
    spawn("taskkill", ["/PID", String(api.pid), "/T", "/F"], {
      stdio: "ignore",
    });
  else api.kill("SIGINT");
}

/** True once the storyboard as it is now is approved, by a person or an agent under their delegation (the build re-checks the audit log). */
export function approvedNow(dir) {
  const sb = readJSON(path.join(dir, "storyboard.json"));
  const approval = readJSON(path.join(dir, "approval.json"));
  return Boolean(sb && approval && approval.hash === storyboardHash(sb));
}

/** Start the studio API unless it is already up; `exited` settles when the one we started stops (null if not ours). */
export async function startApi({ log = console.log, quiet = false } = {}) {
  let api = null;
  if (!(await apiUp())) {
    log(
      `[review] Starting the studio API (uv run python -m studio_api.app)  (Ctrl+C to stop)`,
    );
    let out = "inherit";
    if (quiet) {
      // its access log would bury what the terminal shows: it goes to a file, named in any error
      fs.mkdirSync(path.dirname(API_LOG), { recursive: true });
      out = fs.openSync(API_LOG, "w"); // this run's output only
      log(`[review] Studio API log: ${API_LOG}`);
    }
    api = spawn("uv", ["run", "python", "-m", "studio_api.app"], {
      cwd: ROOT,
      stdio: ["ignore", out, out],
    });
    if (quiet) fs.closeSync(out); // the child holds its own copy of the file
  }
  const seeLog = quiet && api ? ` (see ${API_LOG})` : "";
  const exited = api
    ? new Promise((resolve, reject) => {
        api.on("error", () =>
          reject(
            new Error(
              "could not start the studio API: install uv (https://docs.astral.sh/uv/), then run: uv run python -m studio_api.app",
            ),
          ),
        );
        // Ctrl+C stops both; any other non-zero exit is a failed start (e.g. port 4318 taken).
        api.on("exit", (code, signal) =>
          code && signal !== "SIGINT"
            ? reject(
                new Error(`the studio API exited with code ${code}${seeLog}`),
              )
            : resolve("exited"),
        );
      })
    : null;
  // a start failure is handled where `exited` is awaited; this only stops Node crashing on it in between
  exited?.catch(() => {});
  // an API that dies at once fails now, with its exit code, not after the whole wait
  for (let i = 0; i < 60 && api?.exitCode == null && !(await apiUp()); i++)
    await new Promise((r) => setTimeout(r, 500));
  if (quiet && api?.exitCode != null) await exited;
  if (quiet && !(await apiUp())) {
    if (api) stopApi(api);
    throw new Error(
      `the studio API did not answer on port ${API_PORT} within 30 s${seeLog}`,
    );
  }
  return { api, exited };
}

/** The page a person reviews a project on: a plan project has no review page, its shots are read and approved
 * on the approve page. */
export const pageFor = (slug, dir) =>
  isPlanProject(dir) ? approveUrl(slug) : reviewUrl(slug);

/**
 * Serve the review page and open it. With `untilApproved`, return once the person approves (polling
 * approval.json, which only the studio API writes), stopping the API if we started it.
 */
export async function openReview(
  slug,
  { log = console.log, untilApproved = false, pollMs = 2000 } = {},
) {
  loadProject(slug); // a missing project fails here, not in the browser
  const dir = projectDir(slug);
  const url = pageFor(slug, dir);
  const { api, exited } = await startApi({ log });
  log(`[review] Open ${url}`);
  openBrowser(url);
  if (!untilApproved) return exited ?? undefined;
  log("[review] Waiting for you to press Approve on that page…");
  const approved = (async () => {
    while (!approvedNow(dir)) await new Promise((r) => setTimeout(r, pollMs));
    return "approved";
  })();
  const how = await Promise.race(exited ? [approved, exited] : [approved]);
  if (how !== "approved")
    throw new Error(
      "the studio API stopped before the storyboard was approved",
    );
  if (api) stopApi(api);
  log("[review] Approved ✓ Building now.");
}
