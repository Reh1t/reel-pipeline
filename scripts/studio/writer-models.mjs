/**
 * Which local model answers each `studio write` step (writer plan P-18, critique 2 C6).
 *
 * writer.models.json maps each step to a kind (classify, extract, write, critic, embed) with its model, fallback
 * and context size; --model or STUDIO_MODEL overrides every step. Before a model's first step a health check
 * loads it with that context (one tiny prompt) and reads tokens/s and how much of it Ollama put on the GPU.
 * Sizing rule: the loaded model takes at most `vramShare` of the VRAM free before it loaded. When it doesn't,
 * the spill is logged (never silent), and with "onTooBig": "fallback" the step's fallback model is used.
 * When the next step needs another model the last one is unloaded first, so the two never share the GPU.
 */
import fs from "node:fs";
import { MODEL } from "./config.mjs";
import { freeVramGB, OLLAMA, unloadModel } from "./ollama.mjs";

export const WRITER_MODELS = JSON.parse(
  fs.readFileSync(new URL("./writer.models.json", import.meta.url), "utf8"),
);

/** { kind, model, fallback, numCtx } for a step; an override model answers every step. */
export function stepModel(step, override = "", config = WRITER_MODELS) {
  const kind =
    config.steps[step] || config.steps[step.split(".")[0]] || "write"; // script.b2 as script
  const { model, fallback, numCtx } = config.kinds[kind];
  return override
    ? { kind, model: override, fallback: "", numCtx }
    : { kind, model, fallback, numCtx };
}

/** Load the model with this context and ask for one word: { tokensPerSec, sizeGB, vramGB } as Ollama reports. */
export async function healthCheck(model, numCtx, get = fetch) {
  const res = await get(`${OLLAMA}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      prompt: "Say OK.",
      stream: false,
      think: false,
      options: { num_ctx: numCtx, num_predict: 8 },
    }),
    signal: AbortSignal.timeout(300_000), // a cold load of a 9B model from disk takes about 20 s
  });
  if (!res.ok)
    throw new Error(`Ollama HTTP ${res.status}: ${await res.text()}`);
  const r = await res.json();
  const { models = [] } = await (await get(`${OLLAMA}/api/ps`)).json();
  const names = [model, `${model}:latest`]; // "gemma2" is listed as gemma2:latest
  const m = models.find((x) => names.includes(x.name)) || {};
  return {
    tokensPerSec: r.eval_duration
      ? r.eval_count / (r.eval_duration / 1e9)
      : null,
    sizeGB: m.size ? m.size / 1e9 : null, // null: not loaded, nothing to size
    vramGB: (m.size_vram || 0) / 1e9,
  };
}

/** step → { model, numCtx }, checking each model once and unloading the last one when the model changes. */
export function modelPicker({
  override = "",
  config = WRITER_MODELS,
  health = healthCheck,
  freeVram = freeVramGB,
  unload = unloadModel,
  log = (m) => console.error(m),
  defaultModel = MODEL, // the one model every step used before this file
} = {}) {
  const chosen = new Map(); // configured model → the model used
  let last = "";
  const pick = async (step) => {
    const s = stepModel(step, override, config);
    if (last && last !== (chosen.get(s.model) ?? s.model)) {
      await unload(last); // keep_alive 0 between models: VRAM for the next one
      last = "";
    }
    if (!chosen.has(s.model)) chosen.set(s.model, await size(s));
    last = chosen.get(s.model);
    return { model: last, numCtx: s.numCtx };
  };
  const size = async ({ model, fallback, numCtx }) => {
    await unload(model); // loaded by an earlier run, it would hide its own size from the free VRAM
    const free = await freeVram();
    let h;
    try {
      h = await health(model, numCtx);
    } catch (err) {
      log(`[write] health check of ${model} failed: ${err.message}`);
      // the step's retries decide; a model the person named stays, so its 404 stops the run
      if (!/HTTP 404/.test(err.message) || override || model === defaultModel)
        return model;
      log(
        `[write] ${model} is not installed (ollama pull ${model}); using ${defaultModel}`,
      );
      return defaultModel;
    }
    if (!h.sizeGB) {
      log(
        `[write] ${model} is not in Ollama's loaded models: its size is unchecked`,
      );
      return model;
    }
    const gb = (n) => n.toFixed(1);
    const speed = h.tokensPerSec
      ? `${h.tokensPerSec.toFixed(0)} tokens/s, `
      : "";
    log(
      `[write] ${model} (context ${numCtx}): ${speed}${gb(h.vramGB)} of ${gb(h.sizeGB)} GB on the GPU`,
    );
    if (free == null || h.sizeGB <= config.vramShare * free) return model;
    const cpu = Math.round(100 * (1 - h.vramGB / h.sizeGB));
    log(
      `[write] ${model} needs ${gb(h.sizeGB)} GB, more than ${config.vramShare * 100}% of the ${gb(free)} GB ` +
        `free; ${cpu}% of it runs on the CPU`,
    );
    if (config.onTooBig !== "fallback" || !fallback || fallback === model)
      return model;
    log(`[write] using ${fallback} instead (onTooBig: fallback)`);
    await unload(model);
    return size({ model: fallback, fallback: "", numCtx }); // sized too: its spill is reported
  };
  pick.done = async () => last && unload(last);
  return pick;
}
