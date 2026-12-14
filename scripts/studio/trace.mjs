/**
 * Step timings for a build's trace: one JSON line per step, appended to $STUDIO_TRACE (set by the studio API
 * for each build run; studio_api/trace.py reads it). Without $STUDIO_TRACE nothing is written.
 * Error codes come from ErrorCode in studio_api/models.py.
 */
import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export function span(fields, env = process.env) {
  if (!env.STUDIO_TRACE) return;
  const row = {
    stage: fields.stage,
    model: null,
    tokens_in: 0,
    tokens_out: 0,
    ms: 0,
    ok: true,
    error_code: null,
    ...fields,
  };
  mkdirSync(dirname(env.STUDIO_TRACE), { recursive: true });
  appendFileSync(env.STUDIO_TRACE, JSON.stringify(row) + "\n");
}

/** A span for one build stage (a child process) from its exit status. */
export function stageSpan(stage, ms, status) {
  const ok = status === 0;
  return { stage, ms, ok, error_code: ok ? null : "STAGE_FAILED" };
}

/** A span for one Ollama call from its final stream chunk (durations are in nanoseconds). */
export function llmSpan(model, done, wallMs, errorCode) {
  return {
    stage: "llm",
    model,
    tokens_in: done?.prompt_eval_count ?? 0,
    tokens_out: done?.eval_count ?? 0,
    ms: done?.total_duration ? Math.round(done.total_duration / 1e6) : wallMs,
    load_ms: done?.load_duration ? Math.round(done.load_duration / 1e6) : 0,
    ok: !errorCode,
    error_code: errorCode,
  };
}

export function llmErrorCode(err) {
  if (err.name === "TimeoutError" || err.name === "AbortError")
    return "LLM_TIMEOUT";
  if (err instanceof SyntaxError) return "LLM_INVALID_JSON";
  if (/can't reach Ollama/.test(err.message)) return "LLM_UNREACHABLE";
  return "LLM_ERROR";
}
