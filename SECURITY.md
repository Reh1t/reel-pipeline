# Security policy

## Reporting a vulnerability

Please **don't open a public issue** for security problems. Report them privately through GitHub:
**Security → Advisories → [Report a vulnerability](https://github.com/Reh1t/reel-pipeline/security/advisories/new)**.

Include the affected file(s), steps or a proof of concept, and the impact you expect. This is a
volunteer-run project, so there's no fixed response time, but reports are taken seriously.

## What's in scope

`reel-pipeline` runs entirely on your machine, but it does handle untrusted input:

- **Product web pages** loaded by a headless Chrome/Edge during research, and their text passed to the
  local LLM.
- **Reference videos and links** downloaded with yt-dlp and processed with ffmpeg.
- **LLM output** (storyboards, on-screen text) that becomes `video.json` and file names.
- **The studio API** (`studio_api/`), an HTTP server bound to `127.0.0.1:4318` whose review and approve
  pages edit and approve a storyboard, and an MCP server for agents. `out/projects/delegation.json` (written
  by `python -m studio_api.delegation grant`) lets agents approve until it expires; report any way to approve
  without a person's click or a live grant.
- **Build scripts** (`scripts/make.mjs`, Python helpers) that spawn ffmpeg, ComfyUI and Remotion.

Examples of what to report: command or path injection through any of the above, the studio API
reachable from another machine, or a storyboard that can write outside `out/` or `public/`.

## Keeping your own data private

- Never commit voice samples (`my_voice.*`, `voices/`), generated audio or video (`public/audio/`,
  `public/generated/`, `out/`), reference videos or their frames. `.gitignore` covers these.
- Only clone voices you own or have explicit consent to use.
- Treat `video.json` files and storyboards from strangers like code: read them before you build them.
