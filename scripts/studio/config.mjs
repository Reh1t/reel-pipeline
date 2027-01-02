/** Studio defaults that more than one command reads. Change them here, nowhere else. */

/** Local Ollama model that writes storyboards and copy. Override per machine with STUDIO_MODEL. */
export const MODEL = process.env.STUDIO_MODEL || "qwen3.5:9b";
/** Local embedding model for "does this line fit this clip" (ollama pull nomic-embed-text). */
export const EMBED_MODEL = process.env.STUDIO_EMBED_MODEL || "nomic-embed-text";

/** Port of the studio API (python -m studio_api.app): STUDIO_API_PORT, else 4318 (the same rule as studio_api/service.py). */
export const API_PORT = Number(process.env.STUDIO_API_PORT) || 4318;

/** Where a person approves a storyboard (agents only under their delegation). Only the studio API writes approval.json. */
export const reviewUrl = (slug) =>
  `http://127.0.0.1:${API_PORT}/review/${encodeURIComponent(slug)}/`;
export const approveUrl = (slug) =>
  `http://127.0.0.1:${API_PORT}/approve/${encodeURIComponent(slug)}`;
