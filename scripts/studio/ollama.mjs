/**
 * The one way the studio talks to the local writer (Ollama on 127.0.0.1:11434).
 *
 * Streams the answer: Node's fetch gives up when response headers take more than 5 minutes, and a
 * non-streamed generation on a busy or small GPU can take longer than that before the first byte.
 * Streaming sends headers at once and keeps the connection alive token by token.
 */
export const OLLAMA = process.env.OLLAMA_HOST
  ? `http://${process.env.OLLAMA_HOST.replace(/^https?:\/\//, "")}`
  : "http://127.0.0.1:11434";

export async function generate(
  model,
  system,
  prompt,
  {
    temperature = 0.4,
    numPredict = 6000,
    numCtx = 24576,
    json = true,
    timeoutMin = 30,
  } = {},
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
        think: false,
        ...(json ? { format: "json" } : {}),
        options: { temperature, num_predict: numPredict, num_ctx: numCtx },
      }),
      signal: AbortSignal.timeout(timeoutMin * 60_000),
    });
  } catch (err) {
    throw new Error(
      `can't reach Ollama at ${OLLAMA} (${err.cause?.code || err.message}). Start it with: ollama serve`,
    );
  }
  if (!res.ok)
    throw new Error(`Ollama HTTP ${res.status}: ${await res.text()}`);
  const decoder = new TextDecoder();
  let buf = "";
  let out = "";
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let nl;
    while ((nl = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (msg.error) throw new Error(`Ollama: ${msg.error}`);
      out += msg.response || "";
    }
  }
  if (buf.trim()) out += JSON.parse(buf).response || "";
  return out.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
}
