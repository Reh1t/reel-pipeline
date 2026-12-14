/** Studio defaults that more than one command reads. Change them here, nowhere else. */

/** Local Ollama model that writes storyboards and copy. Override per machine with STUDIO_MODEL. */
export const MODEL = process.env.STUDIO_MODEL || "qwen3.5:9b";

/** Port of the studio API (python -m studio_api.app); keep equal to PORT in studio_api/app.py. */
export const API_PORT = 4318;

/** Where a person approves a storyboard. Only the studio API writes approval.json. */
export const reviewUrl = (slug) =>
  `http://127.0.0.1:${API_PORT}/review/${encodeURIComponent(slug)}/`;
export const approveUrl = (slug) =>
  `http://127.0.0.1:${API_PORT}/approve/${encodeURIComponent(slug)}`;
