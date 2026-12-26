/**
 * Step 3 — draft the storyboard (findings + story + scenes) with the local LLM (Ollama).
 *
 * The writer only uses facts from the research sources and cites them; every scene states what is
 * on screen and why that proves the voice line; scenes the template can't show are marked "new"
 * (gaps). The draft is checked (storyboard.mjs) and sent back once to fix errors, then a copy
 * editor tightens the voice lines to the reference's budgets (copyedit.mjs; kept only if the checks
 * improve). The user's change requests (feedback.json) are applied when revising.
 */
import { embed, generate } from "./ollama.mjs";
import path from "node:path";
import {
  brandFallbackHint,
  brandKit,
  brandNameOf,
  composeScreens,
  screenKey,
} from "./compose.mjs";
import { EMBED_MODEL, MODEL } from "./config.mjs";
import { extractJson } from "./json.mjs";
import { copyEditPass } from "./copyedit.mjs";
import { formatText, styleBrief, styleText } from "./style.mjs";
import { projectFormat } from "./formats.mjs";
import {
  buildSkeleton,
  mergeFill,
  missingPeaks,
  skeletonText,
  slotProblems,
} from "./skeleton.mjs";
import {
  applyFormat,
  avoidProblems,
  CATALOG,
  checkStoryboard,
  coreProblems,
  footageFitProblems,
  footageProblems,
  formatProblems,
  numbersAsDigits,
  sessionProblems,
  shapeProblems,
  skeleton,
  pruneStoryboard,
} from "./storyboard.mjs";
import {
  loadFootage,
  toEvidence,
  loadProject,
  loadReference,
  loadSources,
  projectDir,
  readJSON,
  writeJSON,
} from "./project.mjs";

const SOURCE_CHARS = 2600;

async function ollama(
  model,
  system,
  prompt,
  { numPredict = 6000, temperature = 0.4 } = {},
) {
  return generate(model, system, prompt, {
    numPredict,
    temperature,
    numCtx: 24576,
  });
}

const SYSTEM = `You plan short product launch videos. You write a STORYBOARD as JSON, not a script for a template.

Rules:
1. Facts: use ONLY facts in the SOURCES. Every feature and proof point cites source ids (e.g. ["P1","P3"]). Never invent numbers, customers or features.
2. Proof: for every scene, "shows" describes exactly what the viewer sees, and "proves" says why that makes the voice line ("say") believable. A visual that only decorates proves nothing.
3. Scenes: set "scene" to a CATALOG id only if that scene can show the proof shot as described in the catalog. If no catalog scene can, set "scene": "new", "fit": "new" and describe the missing scene in "newSceneNeed". Use "fit": "adapt" when a catalog scene needs real changes. Decorative scenes (dot-orbit, interactive-grid) only for a rhythm beat, never to carry a feature.
4. Coverage: the scenes together must show every key feature, not just one.
5. Style: follow the USER IDEA, and follow the STYLE BRIEF numbers exactly (number of scenes, length, words per scene, hook length and kind, light/dark rhythm). The brief describes another video's style only: never reuse its words, product or claims. Product facts win over the idea if they conflict; put conflicts in "openQuestions".
6. Voice lines: plain spoken English, 8-24 words per scene, spell out awkward tokens (e.g. "Space F S", "S Q L").
7. Core promise: before writing scenes, find the ONE thing that makes this product different. It is usually the homepage headline, the line under it, and the demo the page spends the most space on. Write it in "story.corePromise" in plain words a non-expert understands. The video is ABOUT it: the hook sets up the pain it removes; the next 2-4 scenes (at least 40% of the narration) say it and SHOW it with the product's own numbers and examples; other features come after as short support, one scene each, tied back to it; the closer repeats it. Mark each scene's "role": "hook", "core", "support" or "cta". After watching, a viewer must be able to say the core promise in one sentence.
8. Output JSON only, with exactly these keys:
{
  "findings": {"oneLiner": "", "audience": "", "problem": "", "tone": "",
    "features": [{"name": "", "detail": "", "proofShot": "", "sources": ["P1"]}],
    "proofPoints": [{"claim": "", "sources": ["P1"]}]},
  "story": {"corePromise": "", "message": "", "hook": "", "arc": ["", ""], "cta": "", "format": "16:9", "targetSec": 40, "styleNotes": ""},
  "scenes": [{"id": 1, "role": "hook|core|support|cta", "say": "", "shows": "", "proves": "", "scene": "", "fit": "template|adapt|new", "newSceneNeed": "", "footage": ""}],
  "openQuestions": [""]
}`;

/** The writer's rules; a format with beats decides what each scene says, so it drops rule 7's share (as coreProblems does). */
export const systemPrompt = (fmt) =>
  fmt?.beats?.length
    ? SYSTEM.replace(" (at least 40% of the narration)", "")
    : SYSTEM;

/** Looks built from a fixed set of scenes instead of one catalog family. */
const LOOK_SCENES = { game: ["phone-screen", "end-card", "object-3d"] };
export const lookScenes = (look) => LOOK_SCENES[look] || null;

const inLook = (look) => (s) =>
  !look ||
  (lookScenes(look) ? lookScenes(look).includes(s.id) : s.family === look);

function catalogText(look) {
  return CATALOG.scenes
    .filter(inLook(look))
    .map(
      (s) =>
        `- ${s.id} (${s.family}): SHOWS ${s.shows} PROVES ${s.proves} CANNOT ${s.cannotShow}`,
    )
    .join("\n");
}

/** The LOOK line of the writer prompt. The type-sky/end-card opener and object-line rhythm exist only in the metaphor family. */
export function lookRule(look) {
  if (look === "game") {
    return `LOOK: "game" (a gameplay reel). Scene 1 is phone-screen on the most dramatic FOOTAGE item: its headline states the stakes exactly as that item describes them (score, balls left, what is needed), and its voice line is a dare or a question in at most 8 words. Every middle scene is phone-screen on a different FOOTAGE item, its headline at most 5 words about that moment (a result in one word is best). The last scene is end-card: the product name and one short call to action. No scene explains features in general; each one shows one moment of play. When FOOTAGE items have sessions, every phone-screen scene uses the opener's session, in the order the moments happened (stakes, then the shot, then the result): one match, one story. Every number you say or show (runs, balls, score) is one that item's description gives.`;
  }
  if (look === "metaphor") {
    return `LOOK: "${look}". Use only the catalog scenes above. Scene 1 is a type-sky hook question that names the product as {chip} (or an end-card title with name and tagline). Never use the same scene id more than twice (object-line up to four times, each with a different object and layout). Alternate object-line, tile-line and end-card with the other scenes so no two neighbours look alike.`;
  }
  return `LOOK: "${look}". Use only the catalog scenes above. Name the product on screen in the first scene. Never use the same scene id more than twice, and vary neighbouring scenes so no two look alike.`;
}

/** The FOOTAGE block of the writer prompt: the only real shots of the product, by id. */
export function footageText(footage) {
  if (!footage.length) return "";
  return [
    "FOOTAGE (real screen recordings and screenshots of the product's app; the ONLY product shots that exist):",
    ...footage.map(
      (f) =>
        `- ${f.id}${f.session ? ` (session ${f.session})` : ""}: ${f.shows}`,
    ),
    footage.some((f) => f.session)
      ? "Items with the same session are one continuous recording (one match, one run): tell the story inside one session, and never resolve one session's stakes with a result from another."
      : "",
    'Every scene that shows the app is scene "phone-screen" with "footage" set to the ONE id above that shows what the scene needs; write "shows" from that item\'s description. Never describe an app screen, a person, a place or an action that no FOOTAGE item shows: a beat with no footage (a question, a feeling, the closer) uses a light text scene from the catalog instead (word-swap, checklist, end-card; no AI images, no sky scenes, no made-up phone screens). Each FOOTAGE item at most once. Leave "footage" empty on other scenes.',
  ]
    .filter(Boolean)
    .join("\n");
}

function userMessage(
  project,
  sources,
  ref,
  feedback,
  previous,
  catalogOnly = false,
  look = "",
  footage = [],
  slots = "",
) {
  const src = Object.entries(sources)
    .map(([id, text]) => `[${id}]\n${text.slice(0, SOURCE_CHARS)}`)
    .join("\n\n");
  return [
    feedback
      ? `YOU ARE REVISING A STORYBOARD. The user's change requests (repeated at the end) come first:\n${feedback}`
      : "",
    `PRODUCT: ${project.product.url || "(no website)"}`,
    `USER IDEA: ${project.idea || "(none: propose the strongest angle from the sources)"}`,
    `STYLE BRIEF (from the user's reference video):\n${styleText(styleBrief(ref))}`,
    formatText({
      ...project,
      format: project.format || (look === "game" ? "9:16" : ""),
    }),
    `CATALOG (existing scenes):\n${catalogText(look)}`,
    `SOURCES:\n${src}`,
    footageText(footage),
    previous
      ? `PREVIOUS STORYBOARD (to revise, not to copy):\n${JSON.stringify(previous)}`
      : "",
    feedback
      ? `THE USER'S CHANGE REQUESTS. These override the previous storyboard. Apply every one; the result must visibly differ wherever a request asks for a change:\n${feedback}\n\nAlso return "changesMade": [{"request": "...", "change": "what you changed, quoting the new text"}], one entry per request.`
      : "",
    look ? lookRule(look) : "",
    catalogOnly
      ? 'CATALOG ONLY: every scene MUST use one catalog id (never "new", never empty). Write each scene\'s "shows" so it is what that catalog scene can really show, and say in "proves" how it backs the voice line.'
      : "",
    slots,
    "Write the storyboard JSON now.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

const cosine = (a, b) => {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / Math.sqrt(na * nb);
};

/** sims[sceneId][footageId] for scenes on footage, from local embeddings; {} when the model is missing. */
export async function footageSims(sb, footage, log, embedFn = embed) {
  const scenes = sb.scenes.filter((s) => s.footage);
  if (!scenes.length || footage.length < 2) return {};
  try {
    const v = await embedFn(EMBED_MODEL, [
      ...scenes.map((s) => `search_query: ${numbersAsDigits(s.say)}`),
      ...footage.map((f) => `search_document: ${numbersAsDigits(f.shows)}`),
    ]);
    return Object.fromEntries(
      scenes.map((s, i) => [
        s.id,
        Object.fromEntries(
          footage.map((f, j) => [f.id, cosine(v[i], v[scenes.length + j])]),
        ),
      ]),
    );
  } catch (err) {
    log(`[draft] line-to-footage check skipped (${err.message})`);
    return {};
  }
}

/** Logos, colours and fonts aren't the writer's job: such requests go to the brand step. */
export const brandRequest = (text) =>
  /\b(logo|icon|colou?rs?|font|brand(ing)?)\b/i.test(String(text || ""));

export const BRAND_HINT =
  'logo, colour and font requests are made with: node scripts/studio.mjs brand <slug> --logo <file> [--colors "#accent,#ink"] [--font Name] [--full-color]';

export function normalize(sb, slug, model, log = () => {}) {
  const base = skeleton({ slug });
  const out = {
    ...base,
    ...sb,
    version: 1,
    project: slug,
    draftedBy: `ollama:${model}`,
  };
  out.findings = { ...base.findings, ...(sb.findings || {}) };
  out.story = { ...base.story, ...(sb.story || {}) };
  out.scenes = (sb.scenes || []).map((s, i) => ({
    ...base.scenes[0],
    ...s,
    id: i + 1,
  }));
  // A phone-screen with footage is the scene as it exists, not a gap to adapt.
  for (const s of out.scenes)
    if (s.scene === "phone-screen" && s.footage && s.fit === "adapt")
      Object.assign(s, { fit: "template", newSceneNeed: "" });
  out.openQuestions = (sb.openQuestions || []).filter(Boolean);
  const { sb: kept, dropped } = pruneStoryboard(out); // only keys the typed API accepts
  if (dropped.length)
    log(
      `[draft] dropped keys a storyboard doesn't have: ${dropped.join(", ")}`,
    );
  return kept;
}

/** A revision keeps the on-screen content of any scene whose type and visual are unchanged: no remaking, no drift. */
function keepScreens(sb, previous) {
  const old = new Map(
    (previous?.scenes || [])
      .filter((s) => s.screen && s.screenKey === screenKey(s))
      .map((s) => [screenKey(s), s.screen]),
  );
  for (const s of sb.scenes) {
    const screen = old.get(screenKey(s));
    if (screen) Object.assign(s, { screen, screenKey: screenKey(s) });
  }
}

/** The draft's closing lines: the counts, then each story problem (!) and each warning (~). */
export function draftSummary({
  slug,
  scenes,
  check,
  left,
  hasKit,
  hasColors,
  peaks = [],
}) {
  const warnings = [
    ...peaks,
    // A warning already listed as a story problem isn't said twice.
    ...check.warnings.filter((w) => !left.some((p) => p.includes(w))),
    ...(hasKit
      ? []
      : [
          `no brand kit: the default look is used; run: node scripts/studio.mjs brand ${slug}`,
        ]),
    ...(hasKit && !hasColors
      ? [
          `brand kit has no colours: the default palette is used; run: node scripts/studio.mjs brand ${slug} --colors "#accent,#ink"`,
        ]
      : []),
  ];
  return [
    `[draft] storyboard.json: ${scenes} scenes, ~${check.estSec}s · ${check.errors.length} errors · ${left.length} story problems · ${warnings.length} warnings · ${check.gaps.length} gaps`,
    ...left.map((p) => `[draft]   ! ${p}`),
    ...warnings.map((w) => `[draft]   ~ ${w}`),
  ];
}

export async function draft(
  slug,
  {
    model = MODEL,
    revise = false,
    compose = true,
    copyEdit = true,
    catalogOnly = false,
    look = "",
    drafts = 1,
    log = (m) => process.stderr.write(`${m}\n`),
  } = {},
) {
  const project = loadProject(slug);
  // The look sticks to the project, so revisions from the review page keep using it.
  if (look && project.look !== look)
    writeJSON(path.join(projectDir(slug), "project.json"), {
      ...project,
      look,
    });
  look = look || project.look || "";
  const story = projectFormat({ ...project, look });
  const sources = loadSources(slug);
  if (Object.keys(sources).length === 0)
    throw new Error(
      "No research yet. Run: node scripts/studio.mjs research " + slug,
    );
  const ref = loadReference(slug);
  const footage = loadFootage(slug);
  // The format's skeleton (empty for free-form formats): code fixes order, clips and end cards.
  const evidence = footage.map(toEvidence);
  const skel = buildSkeleton(story, evidence, project);
  if (skel.missing.length)
    throw new Error(
      `can't build a "${story.id}" story from this footage: ${skel.missing.join("; ")}`,
    );
  const slots = skel.scenes.length ? skeletonText(skel.scenes, evidence) : "";
  const fill = (x) => (skel.scenes.length ? mergeFill(skel.scenes, x) : x);
  const dir = projectDir(slug);
  if (brandNameOf(slug, dir) === slug)
    log(`[draft] WARN: ${brandFallbackHint(slug)}`);
  const feedback = revise
    ? readJSON(path.join(dir, "feedback.json"))?.notes || ""
    : "";
  const previous = revise ? readJSON(path.join(dir, "storyboard.json")) : null;
  if (brandRequest(feedback)) log(`[draft] ${BRAND_HINT}`);

  log(
    `[draft] ${revise ? "Revising" : "Writing"} the storyboard with ${model} (local)…`,
  );
  const raw = extractJson(
    await ollama(
      model,
      systemPrompt(story),
      userMessage(
        project,
        sources,
        ref,
        feedback,
        previous,
        catalogOnly,
        look,
        footage,
        slots,
      ),
    ),
  );
  if (revise) {
    // What the writer says it changed, per request: shown on the review page, not part of the storyboard.
    const fb = readJSON(path.join(dir, "feedback.json"), {});
    writeJSON(path.join(dir, "feedback.json"), {
      ...fb,
      changesMade: raw.changesMade || [],
      revisedAt: new Date().toISOString(),
    });
    for (const c of raw.changesMade || [])
      log(`[draft]   • ${c.request} → ${c.change}`);
  }
  delete raw.changesMade;
  // A gameplay reel is vertical unless the user chose otherwise.
  const fmt = {
    ...project,
    format: project.format || (look === "game" ? "9:16" : ""),
  };
  let sb = applyFormat(fill(normalize(raw, slug, model, log)), fmt);
  keepScreens(sb, previous);
  const known = new Set(CATALOG.scenes.filter(inLook(look)).map((c) => c.id));
  const gapErrors = (x) =>
    catalogOnly || look
      ? x.scenes
          .filter((s) => !known.has(s.scene))
          .map(
            (s) =>
              `scene ${s.id}: pick one catalog scene id; "new" and empty are not allowed in this draft`,
          )
      : [];
  // A new draft must be built around one promise (old storyboards only get warnings).
  const avoid = Array.isArray(project.avoid) ? project.avoid : [];
  const storyErrors = async (x) => [
    ...footageFitProblems(x, footage, await footageSims(x, footage, log)),
    ...coreProblems(x, story).map((p) => `${p} (rule 7)`),
    ...footageProblems(x, footage),
    ...sessionProblems(x, footage, story),
    ...shapeProblems(x, story),
    ...slotProblems(x, story),
    ...avoidProblems(x, avoid),
    ...formatProblems(x, fmt, story),
  ];
  const problemCount = async (x) =>
    checkStoryboard(x, sources, ref, story).errors.length +
    gapErrors(x).length +
    (await storyErrors(x)).length;
  // Best of N: a small model's drafts vary a lot; keep the one the checks like most (new drafts only).
  if (!revise && drafts > 1) {
    const counts = [await problemCount(sb)];
    for (let k = 2; k <= drafts; k++) {
      try {
        const next = applyFormat(
          fill(
            normalize(
              extractJson(
                await ollama(
                  model,
                  systemPrompt(story),
                  userMessage(
                    project,
                    sources,
                    ref,
                    feedback,
                    previous,
                    catalogOnly,
                    look,
                    footage,
                    slots,
                  ),
                ),
              ),
              slug,
              model,
              log,
            ),
          ),
          fmt,
        );
        const n = await problemCount(next);
        counts.push(n);
        if (n < Math.min(...counts.slice(0, -1))) sb = next;
      } catch (err) {
        log(`[draft] draft ${k} failed (${err.message})`);
      }
    }
    log(
      `[draft] ${counts.length} drafts, problems ${counts.join(" / ")}; keeping the one with ${Math.min(...counts)}`,
    );
  }
  let check = checkStoryboard(sb, sources, ref, story);
  const problems = [
    ...check.errors,
    ...gapErrors(sb),
    ...(await storyErrors(sb)),
  ];
  if (problems.length) {
    log(
      `[draft] ${problems.length} problem(s); asking the writer to fix them once…`,
    );
    const fix = `${userMessage(project, sources, ref, feedback, sb, catalogOnly, look, footage, slots)}\n\nFIX THESE PROBLEMS and return the full corrected storyboard JSON:\n- ${problems.join("\n- ")}`;
    try {
      const fixed = applyFormat(
        fill(
          normalize(
            extractJson(await ollama(model, systemPrompt(story), fix)),
            slug,
            model,
            log,
          ),
        ),
        fmt,
      );
      const c2 = checkStoryboard(fixed, sources, ref, story);
      if (
        c2.errors.length +
          gapErrors(fixed).length +
          (await storyErrors(fixed)).length <=
        problems.length
      ) {
        keepScreens(fixed, previous);
        [sb, check] = [fixed, c2];
      }
    } catch (err) {
      log(
        `[draft] WARN: fix pass failed (${err.message}); keeping the first draft`,
      );
    }
  }
  // Copy edit: tighten the voice lines to the reference's budgets; kept only if the checks improve.
  let copy = null;
  if (copyEdit) {
    copy = await copyEditPass(sb, {
      sources,
      ref,
      format: story,
      feedback,
      log,
      llm: (system, prompt) =>
        ollama(model, system, prompt, { numPredict: 3000, temperature: 0.3 }),
    });
    // The editor may not bring back a line the product must never say, or break a footage rule.
    const [after, before] = copy.accepted
      ? [
          (await storyErrors(copy.storyboard)).length,
          (await storyErrors(sb)).length,
        ]
      : [0, 0];
    if (copy.accepted && after > before) {
      log(`[copy] edit dropped: it adds ${after - before} story problem(s)`);
      copy.accepted = false;
    }
    if (copy.accepted) {
      sb = fill(copy.storyboard);
      check = checkStoryboard(sb, sources, ref, story);
    }
  }
  writeJSON(path.join(dir, "storyboard.json"), sb);
  if (compose) {
    // The on-screen content is part of what the user approves, so it is made now, not after approval.
    try {
      await composeScreens(slug, { model, log, fixBroken: revise });
    } catch (err) {
      log(
        `[draft] WARN: could not make the on-screen content yet (${err.message}). Press Compose on the review page.`,
      );
    }
    sb = readJSON(path.join(dir, "storyboard.json"));
  }
  const left = await storyErrors(sb);
  // brandKit gives only {name} when public/brands/ has nothing for this product.
  const kit = brandKit(brandNameOf(slug, projectDir(slug)));
  const hasKit = Object.keys(kit).length > 1;
  // A mono brand has ink but no uiAccent: still its own colours.
  const hasColors = Boolean(kit.uiAccent || kit.ink || kit.paper);
  draftSummary({
    slug,
    scenes: sb.scenes.length,
    check,
    left,
    hasKit,
    hasColors,
    peaks: missingPeaks(sb.scenes, footage, story),
  }).forEach((l) => log(l));
  return { storyboard: sb, check, copy };
}
