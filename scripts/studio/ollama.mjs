/**
 * The one way the studio talks to the local writer (Ollama on 127.0.0.1:11434).
 *
 * Streams the answer: Node's fetch gives up when response headers take more than 5 minutes, and a
 * non-streamed generation on a busy or small GPU can take longer than that before the first byte.
 * Streaming sends headers at once and keeps the connection alive token by token.
 * Each call adds a span (model, tokens in/out, ms) to the build's trace when $STUDIO_TRACE is set.
 * Each call first waits while the GPU is at or above $STUDIO_GPU_MAX_C (default 88 °C) until it is at 75 °C.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { extractJson } from "./json.mjs";
import { llmErrorCode, llmSpan, span } from "./trace.mjs";

export const OLLAMA = process.env.OLLAMA_HOST
  ? `http://${process.env.OLLAMA_HOST.replace(/^https?:\/\//, "")}`
  : "http://127.0.0.1:11434";

/** Ask Ollama to drop one model from memory now (keep_alive 0). Best effort: quiet when Ollama is down. */
export async function unloadModel(name) {
  try {
    await fetch(`${OLLAMA}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: name, keep_alive: 0 }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    // nothing loaded, nothing to free
  }
}

/**
 * Unload every model Ollama holds, so the voice, ComfyUI and Remotion get the whole GPU (Ollama keeps a model
 * loaded for 5 minutes after its last call). Best effort: an Ollama that isn't running has nothing loaded.
 */
export async function unloadModels() {
  try {
    const ps = await fetch(`${OLLAMA}/api/ps`, {
      signal: AbortSignal.timeout(3000),
    });
    const { models = [] } = await ps.json();
    for (const { name } of models) await unloadModel(name);
    return models.map((m) => m.name);
  } catch {
    return [];
  }
}

/** One number per NVIDIA GPU for an nvidia-smi query field, or null with no NVIDIA GPU or no nvidia-smi. */
export async function gpuQuery(field, cmd = "nvidia-smi") {
  try {
    const { stdout } = await promisify(execFile)(
      cmd,
      [`--query-gpu=${field}`, "--format=csv,noheader,nounits"],
      { timeout: 10_000, windowsHide: true },
    );
    const values = stdout.split(/\s+/).filter(Boolean).map(Number);
    return values.length && values.every(Number.isFinite) ? values : null;
  } catch {
    return null;
  }
}

/** The hottest NVIDIA GPU in °C, or null. */
export async function gpuTemp(cmd = "nvidia-smi") {
  const temps = await gpuQuery("temperature.gpu", cmd);
  return temps && Math.max(...temps);
}

/** Free memory in GB on the emptiest NVIDIA GPU, or null. */
export async function freeVramGB(cmd = "nvidia-smi") {
  const mib = await gpuQuery("memory.free", cmd);
  return mib && (Math.max(...mib) * 1.048576) / 1000; // GB, as Ollama gives model sizes
}

/** A long draft held the GPU at 91-95 °C and the laptop powered off: let it cool between calls. */
export async function waitForCoolGpu({
  readTemp = gpuTemp,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  log = (m) => console.error(m),
  maxC = Number(process.env.STUDIO_GPU_MAX_C) || 88,
  coolC = 75,
} = {}) {
  let t = await readTemp();
  if (t == null || t < maxC) return;
  log(
    `GPU at ${t} °C (limit ${maxC} °C): waiting for it to cool to ${coolC} °C`,
  );
  while (t != null && t > coolC) {
    await sleep(15_000);
    t = await readTemp();
  }
}

/** One embedding vector per text, from a local embedding model. */
export async function embed(model, texts) {
  await waitForCoolGpu();
  const res = await fetch(`${OLLAMA}/api/embed`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, input: texts }),
  });
  if (!res.ok) throw new Error(`embed ${model}: HTTP ${res.status}`);
  return (await res.json()).embeddings;
}

const THINK_BUDGET = 6000; // tokens of reasoning allowed on top of the answer's budget

export async function generate(model, system, prompt, options = {}) {
  await waitForCoolGpu();
  const t0 = Date.now();
  const final = {}; // Ollama's last chunk: token counts and durations
  try {
    const out = await stream(model, system, prompt, options, final);
    let code = null;
    if (options.json !== false) {
      try {
        extractJson(out); // the same reading the callers use, so fenced JSON counts as JSON
      } catch {
        code = "LLM_INVALID_JSON"; // the trace records it; the caller decides what to do
      }
    }
    span(llmSpan(model, final, Date.now() - t0, code));
    if (options.record)
      // the caller keeps what the model thought and what the call cost (the writer's trace)
      Object.assign(options.record, {
        thinking: final.thinking || "",
        tokensIn: final.prompt_eval_count || 0,
        tokensOut: final.eval_count || 0,
        ms: Date.now() - t0,
      });
    return out;
  } catch (err) {
    span(
      llmSpan(model, final, Date.now() - t0, llmErrorCode(err.cause ?? err)),
    );
    throw err;
  }
}

async function stream(
  model,
  system,
  prompt,
  {
    temperature = 0.4,
    numPredict = 6000,
    numCtx = 24576,
    json = true,
    timeoutMin = 30,
    think = false, // true: the model reasons first; its thinking comes back in final.thinking
  },
  final,
) {
  let res;
  try {
    res = await fetch(`${OLLAMA}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        system,
        prompt,
        stream: true,
        think,
        // json: true for any JSON, or a JSON schema object the answer must fit (Ollama's structured output)
        ...(json ? { format: json === true ? "json" : json } : {}),
        // thinking tokens count against num_predict: give them their own budget so the answer isn't cut off
        options: {
          temperature,
          num_predict: think ? numPredict + THINK_BUDGET : numPredict,
          num_ctx: numCtx,
        },
      }),
      signal: AbortSignal.timeout(timeoutMin * 60_000),
    });
  } catch (err) {
    if (err.name === "TimeoutError") throw err;
    throw new Error(
      `can't reach Ollama at ${OLLAMA} (${err.cause?.code || err.message}). Start it with: ollama serve`,
    );
  }
  if (!res.ok)
    throw new Error(`Ollama HTTP ${res.status}: ${await res.text()}`);
  const decoder = new TextDecoder();
  let buf = "";
  let out = "";
  let thinking = "";
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.error) throw new Error(`Ollama: ${msg.error}`);
      if (msg.done) Object.assign(final, msg);
      out += msg.response || "";
      thinking += msg.thinking || "";
    }
  }
  if (buf.trim()) {
    const msg = JSON.parse(buf);
    if (msg.done) Object.assign(final, msg);
    out += msg.response || "";
    thinking += msg.thinking || "";
  }
  final.thinking = thinking;
  return out.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}
