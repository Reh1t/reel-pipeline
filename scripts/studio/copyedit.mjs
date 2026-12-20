/**
 * Copy-edit pass: an agency editor's tightening of the voice lines, gated by deterministic checks.
 *
 * The writer (a small local model) finds the story but over-writes: long lines, filler, raw numbers,
 * the same fact twice. This pass sends only the voice lines to an editor prompt with budgets from
 * the reference (copy.mjs) and keeps the edit only if the numbers improve:
 *   - checkStoryboard errors and coreProblems are not worse,
 *   - the copy lint and the budget gap are not worse, and at least one is better,
 *   - no number appears that the research doesn't contain.
 * Scene ids, types, roles, "shows", sources and screens never change: the editor returns lines by
 * id and only `say` is replaced. The model call is injected (`llm`), so the gate is unit-tested.
 */
import { cleanText } from "./compose.mjs";
import { extractJson } from "./json.mjs";
import {
  budgetGap,
  copyBudget,
  copyLint,
  narrationSec,
  words,
} from "./copy.mjs";
import {
  checkStoryboard,
  coreProblems,
  findNumbers,
  numberSourced,
} from "./storyboard.mjs";
import { styleBrief } from "./style.mjs";

const FACT_CHARS = 2000;

export const EDITOR_SYSTEM = `You are a senior launch-video copy editor. You tighten the VOICE LINES of a storyboard that a junior writer drafted. You never change the story, the scenes or what is on screen.

Rules:
1. One idea per line. Short spoken sentences; fragments are fine ("Zero bytes on disk.").
2. Concrete nouns and the product's own numbers, in human units the ear can take: "48.6 gigabytes", not "48,601,234,688 bytes"; "498 thousand files", not "498,213 files". Write units as words for the voice.
3. Cut filler: simply, seamlessly, powerful, revolutionary, effortless, robust, "that allows you to", "say goodbye to", "whether you're". Say the concrete thing instead.
4. Each fact once. Never repeat a fact or a phrase from another scene (the closer may repeat the core promise).
5. Hook (the first scene): at most 6 words. The pain, as a question or a fragment.
6. Closer (the last scene): the core promise in at most 10 words, then the call to action.
7. Every fact must come from FACTS. Never add a number, customer, feature or claim that is not there. Keep the numbers that are there; only make them readable.
8. Each line must still match what its scene SHOWS, and keep its ROLE: core scenes say and show the core promise.
9. Spell awkward tokens for the voice: "Space F S", "S Q L", "dot P S one".
10. Hit the BUDGET: about the target words per line, never more than the maximum, and about the target total.

Example (a fictional product, for the style only; never reuse its words):
  BEFORE hook: "Are you tired of constantly running out of storage space on your laptop every single day?"
  AFTER hook: "Out of space. Again?"
  BEFORE: "With Acme, you can seamlessly back up 12,884,901,888 bytes of photos, which allows you to never lose a memory."
  AFTER: "12.9 gigabytes of photos. Never lost."
  BEFORE closer: "So if you want a smarter, more powerful way to keep your files safe, try Acme today and see the difference."
  AFTER closer: "Acme. Every file, safe everywhere. Try Acme free."

Output JSON only: {"scenes": [{"id": 1, "say": "..."}]}, one entry per scene, same ids, same order.`;

/** Budgets for this storyboard: the reference's style brief, the story's target length and its story format. */
export function budgetFor(sb, ref, format = null) {
  return copyBudget(
    styleBrief(ref),
    Number(sb?.story?.targetSec) || ref?.duration_sec || 0,
    {
      scenes: (sb?.scenes || []).length,
      cta: sb?.story?.cta,
      format,
    },
  );
}

/** Spoken numbers the research doesn't contain (as written or as a human-unit rounding). */
export function unsourcedNumbers(sb, sources = {}) {
  if (!Object.keys(sources).length) return [];
  const research = Object.values(sources)
    .join("\n")
    .toLowerCase()
    .replace(/,/g, "");
  const said = (sb?.scenes || []).flatMap((s) => findNumbers(s.say));
  return [
    ...new Set(
      said.filter((n) => !numberSourced(n, research)).map((n) => n.digits),
    ),
  ];
}

/** What the gate measures. */
export function copyMetrics(
  sb,
  { sources = {}, ref = null, format = null } = {},
) {
  const budget = budgetFor(sb, ref, format);
  const lint = copyLint(sb, budget);
  const errorList = checkStoryboard(sb, sources, ref, format).errors;
  const coreList = coreProblems(sb, format);
  return {
    errors: errorList.length,
    core: coreList.length,
    errorList,
    coreList,
    lint: lint.length,
    gap: budgetGap(sb, budget),
    side: narrationSec(sb) < budget.minSec ? "under" : "over",
    unsourced: unsourcedNumbers(sb, sources),
    words: (sb?.scenes || []).reduce((n, s) => n + words(s.say), 0),
    estSec: narrationSec(sb),
    problems: lint.map((p) => p.message),
  };
}

/**
 * Keep the edit only if it is measurably better and nothing got worse.
 * @returns {{accept: boolean, reasons: string[], before: object, after: object}}
 */
export function judgeCopyEdit(original, edited, ctx = {}) {
  const before = copyMetrics(original, ctx);
  const after = copyMetrics(edited, ctx);
  const reasons = [];
  if (after.errors > before.errors)
    reasons.push(
      `storyboard errors went up (${before.errors} → ${after.errors})`,
    );
  if (after.core > before.core)
    reasons.push(
      `core-promise problems went up (${before.core} → ${after.core})`,
    );
  if (after.gap > before.gap)
    reasons.push(
      `further from the budget (${before.gap} → ${after.gap} words ${after.side})`,
    );
  if (after.lint > before.lint)
    reasons.push(`more copy problems (${before.lint} → ${after.lint})`);
  const added = after.unsourced.filter((n) => !before.unsourced.includes(n));
  if (added.length)
    reasons.push(`new numbers not in the research: ${added.join(", ")}`);
  if (!reasons.length && after.gap === before.gap && after.lint === before.lint)
    reasons.push("no measurable improvement");
  return { accept: reasons.length === 0, reasons, before, after };
}

/** The storyboard with the editor's lines applied by scene id. Everything else is untouched. */
export function applyCopy(sb, edit) {
  const out = structuredClone(sb);
  const lines = Array.isArray(edit) ? edit : edit?.scenes;
  if (!Array.isArray(lines)) throw new Error("the editor returned no scenes");
  const byId = new Map(
    lines
      .filter((l) => l && typeof l.say === "string" && l.say.trim())
      .map((l) => [Number(l.id), cleanText(l.say.trim())]),
  );
  for (const s of out.scenes)
    if (byId.has(Number(s.id))) s.say = byId.get(Number(s.id));
  return out;
}

function factsFor(sb, sources) {
  const f = sb.findings || {};
  const lines = [
    `Product: ${f.oneLiner || ""}`,
    ...(f.features || []).map((x) => `Feature: ${x.name}: ${x.detail}`),
    ...(f.proofPoints || []).map((x) => `Proof: ${x.claim}`),
  ];
  const pages = Object.entries(sources).map(
    ([id, text]) => `[${id}]\n${String(text).slice(0, FACT_CHARS)}`,
  );
  return `${lines.join("\n")}\n\n${pages.join("\n\n")}`;
}

/** What the editor is told when its last edit failed the gate: why, its rejected lines, and what was wrong in them. */
export function rejectionText(failure) {
  if (!failure) return "";
  const lines = failure.lines
    ? `\nYour rejected lines (keep what was good, fix what is listed):\n${JSON.stringify(failure.lines, null, 1)}`
    : "";
  const found = failure.found?.length
    ? `\nProblems found in your rejected lines:\n- ${failure.found.join("\n- ")}`
    : "";
  return `YOUR LAST EDIT WAS REJECTED because:\n- ${failure.reasons.join("\n- ")}${lines}${found}\nEvery number must be one the FACTS contain (only its units may change). Keep the core scenes carrying the core promise, and the closer repeating it.`;
}

export function editorMessage(
  sb,
  { sources = {}, budget, problems = [], feedback = "", rejected = null },
) {
  const st = sb.story || {};
  const scenes = (sb.scenes || []).map((s) => ({
    id: s.id,
    role: s.role || "",
    shows: s.shows || "",
    say: s.say,
    words: words(s.say),
  }));
  return [
    `CORE PROMISE: ${st.corePromise || st.message || ""}`,
    `CALL TO ACTION: ${st.cta || ""}`,
    `BUDGET: ${scenes.length} lines; about ${budget.wordsPerScene} words per line, never more than ${budget.maxWords}; hook at most ${budget.hookMaxWords} words; closer at most ${budget.closerMaxWords} words including the call to action; about ${budget.totalWords} words in total (${Math.round(budget.minSec)}–${Math.round(budget.maxSec)} s of narration). Now: ${scenes.reduce((n, s) => n + s.words, 0)} words, about ${narrationSec(sb)} s.`,
    feedback
      ? `THE USER'S CHANGE REQUESTS (already applied; keep them applied):\n${feedback}`
      : "",
    `FACTS:\n${factsFor(sb, sources)}`,
    `CURRENT LINES:\n${JSON.stringify(scenes, null, 1)}`,
    problems.length ? `PROBLEMS TO FIX:\n- ${problems.join("\n- ")}` : "",
    rejectionText(rejected),
    'Return {"scenes": [{"id": 1, "say": "..."}]} now.',
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * Run the copy edit (up to `rounds` kept edits while problems remain). An edit that fails the gate
 * (or can't be read) is retried with the specific failures, up to `retries` times in all.
 * Returns the storyboard to keep (the original when no edit passed) and every attempt's verdict.
 * @param llm async (system, prompt) => model text (or parsed object)
 */
export async function copyEditPass(
  sb,
  {
    sources = {},
    ref = null,
    format = null,
    llm,
    log = () => {},
    rounds = 2,
    retries = 1,
    feedback = "",
  } = {},
) {
  let best = sb;
  let retriesLeft = retries;
  let rejected = null;
  const history = [];
  for (let r = 1; r <= rounds;) {
    const budget = budgetFor(best, ref, format);
    const lint = copyLint(best, budget);
    if (!lint.length) {
      if (r === 1 && !history.length)
        log("[copy] the lines are within budget; no copy edit needed");
      break;
    }
    const problems = [
      ...lint.map((p) => p.message),
      ...coreProblems(best, format),
    ];
    log(
      `[copy] ${rejected ? "retry" : `round ${r}`}: ${lint.length} copy problem(s), ${narrationSec(best)} s for a ${budget.targetSec} s target; asking the editor…`,
    );
    let edited;
    try {
      edited = applyCopy(
        best,
        extractJson(
          await llm(
            EDITOR_SYSTEM,
            editorMessage(best, {
              sources,
              budget,
              problems,
              feedback,
              rejected,
            }),
          ),
        ),
      );
    } catch (err) {
      history.push({ accept: false, reasons: [`edit failed: ${err.message}`] });
      if (retriesLeft-- > 0) {
        log(`[copy] the edit failed (${err.message}); retrying once`);
        rejected = {
          reasons: [
            `your answer could not be used (${err.message}); return JSON {"scenes": [{"id": 1, "say": "..."}]}`,
          ],
        };
        continue;
      }
      log(
        `[copy] WARN: the copy edit failed (${err.message}); keeping the lines as they are`,
      );
      break;
    }
    const verdict = judgeCopyEdit(best, edited, { sources, ref, format });
    history.push(verdict);
    const { before: a, after: b } = verdict;
    if (!verdict.accept) {
      if (retriesLeft-- > 0) {
        log(
          `[copy] edit rejected (${verdict.reasons.join("; ")}); retrying once with the failures`,
        );
        rejected = {
          reasons: verdict.reasons,
          lines: edited.scenes.map((s) => ({ id: s.id, say: s.say })),
          found: [
            ...b.errorList,
            ...b.coreList,
            ...b.problems,
            ...b.unsourced.map((n) => `"${n}" is not in the FACTS`),
          ],
        };
        continue;
      }
      log(`[copy] kept the previous lines: ${verdict.reasons.join("; ")}`);
      break;
    }
    log(
      `[copy] kept the edit: ${a.words} → ${b.words} words, ~${a.estSec} → ~${b.estSec} s, ${a.lint} → ${b.lint} copy problem(s)`,
    );
    best = edited;
    rejected = null;
    r++;
  }
  return {
    storyboard: best,
    original: sb,
    accepted: best !== sb,
    rounds: history,
  };
}
