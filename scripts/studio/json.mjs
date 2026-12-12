/**
 * The one way to read JSON out of a local model's reply. Models wrap JSON in <think> blocks, ```json fences
 * or a sentence of prose; this finds the JSON in all three and fails loudly with a snippet when there is none.
 */
export function extractJson(raw) {
  if (raw && typeof raw === "object") return raw; // already parsed (Ollama structured output)
  const text = String(raw ?? "")
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1];
  const start = text.search(/[[{]/);
  const end = Math.max(text.lastIndexOf("}"), text.lastIndexOf("]"));
  const candidates = [
    text,
    fenced,
    start >= 0 && end > start ? text.slice(start, end + 1) : null,
  ];
  for (const c of candidates) {
    if (!c) continue;
    try {
      return JSON.parse(c);
    } catch {
      // try the next way of finding it
    }
  }
  throw new Error(
    `The model's reply has no valid JSON: "${text.slice(0, 160)}"`,
  );
}
