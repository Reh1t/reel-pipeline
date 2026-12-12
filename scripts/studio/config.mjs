/** Studio defaults that more than one command reads. Change them here, nowhere else. */

/** Local Ollama model that writes storyboards and copy. Override per machine with STUDIO_MODEL. */
export const MODEL = process.env.STUDIO_MODEL || "qwen3.5:9b";

/** Port of the local review page (http://127.0.0.1:4317). */
export const REVIEW_PORT = 4317;
