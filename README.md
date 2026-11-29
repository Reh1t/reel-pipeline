# reel-pipeline

A \$0, 100% local pipeline that converts a `video.json` script into a vertical **1080x1920 @ 30fps** MP4 (`out/video.mp4`) with local GPU voice cloning (**Chatterbox TTS**), code-generated visuals (**Remotion**), and safe-zone captions.

---

## Make a New Video (3 Steps)

1. **Write `video.json` (and customize `branding.json` / `my_voice.wav`):**
   - Author your script in `video.json` using the scene types below.
   - Update `branding.json` (`name`, `title`, `handle`) with your creator identity.
   - Optional: place a clean ~5–15s reference clip at `my_voice.wav` in the project root for voice cloning (if missing, `voice.py` falls back to Chatterbox's default voice with a warning).
2. **Run the one-command build:**
   ```powershell
   .\make.ps1
   ```
   This runs `.venv\Scripts\python.exe voice.py` (synthesizing `public/audio/scene-NN.wav` and writing `public/video.resolved.json` with `seconds = audioDuration + 0.3`) and then runs `npx remotion render Reel out/video.mp4`.
3. **Verify the output:**
   - Play `out/video.mp4`, or open Remotion Studio with `npm run dev` to preview interactively.
   - Render individual check frames with `npx remotion render Reel out/stills --frames=60,180 --image-format=png` (or `npx remotion still Reel out/still.png --frame=60`).

---

## Stack & Prerequisites

- **OS / GPU tested:** Windows 11, NVIDIA GeForce RTX 3070 Ti Laptop GPU (8 GB VRAM)
- **Tools:** Node.js 20+ (verified on `v25.9.0`), Python 3.11 (`3.11.9` in `.venv`), FFmpeg (`8.0`), Git (`2.56.1`)
- **Python packages (`.venv`):** CUDA-enabled `torch==2.6.0+cu124`, `torchaudio==2.6.0+cu124`, `chatterbox-tts==0.1.7`, `soundfile`
- **Remotion packages:** `remotion`, `@remotion/cli`, `@remotion/media`, `@remotion/google-fonts` (`Inter`, `JetBrainsMono`), `@remotion/layout-utils`

### Rebuilding `.venv` from scratch (if needed)

```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install torch==2.6.0+cu124 torchaudio==2.6.0+cu124 --index-url https://download.pytorch.org/whl/cu124
.\.venv\Scripts\python.exe -m pip install chatterbox-tts
```

---

## Project Layout

```text
reel-pipeline/
├── branding.json               # Creator name, title, handle shown in header & CTA
├── video.json                  # Input script authored by you or an agent
├── my_voice.wav                # Optional reference audio for Chatterbox voice cloning
├── voice.py                    # Loads ChatterboxTTS once on CUDA, generates WAVs + video.resolved.json
├── make.ps1                    # Runs voice.py then npx remotion render Reel out/video.mp4
├── remotion.config.ts          # Remotion CLI / Rspack configuration
├── public/
│   ├── audio/scene-NN.wav      # Auto-generated per-scene speech files
│   └── video.resolved.json     # Auto-generated script with resolved audio paths & durations
├── out/
│   └── video.mp4               # Rendered 1080x1920 @ 30fps MP4
└── src/
    ├── Root.tsx                # Registers Composition "Reel" (1080x1920, 30fps)
    ├── Composition.tsx         # calculateMetadata + Sequence per scene + Audio + Captions
    ├── theme.ts                # Safe-zone bounds, colors, typography constants
    ├── types.ts                # TypeScript definitions for all 7 scene types
    ├── fonts.ts                # Inter + JetBrains Mono via @remotion/google-fonts
    ├── utils/fitTextBlock.ts   # Text measurement & auto-shrink/wrap helpers
    ├── components/             # ReelBackdrop, BrandingHeader, Captions
    └── scenes/                 # HookScene, TerminalScene, StatScene, DiffScene, RepoScene, FlowScene, CtaScene
```

---

## Layout & Social Safe Zones (`1080x1920`, `30fps`)

All scenes render against a dark background (`#080A0F`) with one configurable accent color (`#38BDF8` by default) and strictly respect mobile social UI overlays:

- **Top 12% (`0–230px`):** Empty safe margin
- **Branding header (`240–322px`):** Creator pill + handle badge + scene progress bar
- **Visual stage (`342–1172px`):** Code-generated scene visual (`920px` wide with `80px` side margins); text auto-wraps and shrinks via `@remotion/layout-utils` so nothing overflows
- **Captions (`1196–1492px`):** Centered at **70% height (`1344px`)**, word-by-word highlight synced proportionally across `audioDuration`
- **Bottom 15% (`1632–1920px`):** Empty safe margin

---

## `video.json` Schema

Top-level object:

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `title` | `string` | No | Optional project title metadata |
| `accent` | `string` | No | Single hex accent color (e.g. `"#38BDF8"`, `"#22C55E"`). Defaults to `"#38BDF8"` |
| `scenes` | `Scene[]` | **Yes** | Ordered list of scenes rendered sequentially |

Every scene requires:
- `type`: one of `"hook"`, `"terminal"`, `"stat"`, `"diff"`, `"repo"`, `"flow"`, `"cta"`
- `say`: non-empty narration string (synthesized to speech by `voice.py` and rendered in captions)

Do **not** set `seconds` or `audio` manually in `video.json`; `voice.py` writes `audio`, `audioDuration`, and `seconds = audioDuration + 0.3` into `public/video.resolved.json`.

### 1. `hook` — Big centered headline with spring-in

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `type` | `"hook"` | **Yes** | Scene discriminator |
| `say` | `string` | **Yes** | Narration & caption text |
| `text` | `string` | Recommended | Main headline (`headline` and `title` are accepted aliases; falls back to `say`) |
| `subtext` | `string` | No | Supporting subtitle below accent bar |
| `badge` | `string` | No | Uppercase pill label above the headline |

### 2. `terminal` — Animated command typing with cursor, then output

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `type` | `"terminal"` | **Yes** | Scene discriminator |
| `say` | `string` | **Yes** | Narration & caption text |
| `title` | `string` | No | Window title bar label (default `"terminal"`) |
| `commands` | `string[]` | Recommended | Command lines typed character-by-character with `$ ` prompt (`lines` and `command` string are accepted aliases) |
| `output` | `string[] \| string` | No | Output lines printed sequentially after typing completes |

### 3. `stat` — Animated numeric counter with unit and label

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `type` | `"stat"` | **Yes** | Scene discriminator |
| `say` | `string` | **Yes** | Narration & caption text |
| `value` | `number \| string` | **Yes** | Target numeric value (e.g. `100`, `4.2`, `"99.9%"`) |
| `label` | `string` | **Yes** | Primary metric explanation |
| `prefix` | `string` | No | Text rendered before the number (e.g. `"$"`, `"~"`) |
| `unit` | `string` | No | Unit rendered beside the number in accent color (e.g. `"ms"`, `"% local"`, `"x faster"`) |
| `sublabel` | `string` | No | Secondary detail below the label |
| `decimals` | `number` | No | Decimal places during count-up (inferred automatically from `value` if omitted) |

### 4. `diff` — Code card with added/removed line highlighting

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `type` | `"diff"` | **Yes** | Scene discriminator |
| `say` | `string` | **Yes** | Narration & caption text |
| `filename` | `string` | No | Header filename (default `"patch.diff"`) |
| `lines` | `Array<string \| DiffLineObject>` | **Yes** | Strings starting with `+`, `-`, or space are auto-styled; or pass `{ type?: "add" \| "remove" \| "context", code: string, lineNumber?: number }` |

### 5. `repo` — File-tree card

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `type` | `"repo"` | **Yes** | Scene discriminator |
| `say` | `string` | **Yes** | Narration & caption text |
| `repo` | `string` | No | Repository header name (`name` and `title` are accepted aliases; default `"repository"`) |
| `branch` | `string` | No | Branch pill label (default `"main"`) |
| `items` | `Array<string \| RepoItemObject>` | **Yes** | Paths like `"src/scenes/"` (trailing `/` renders folder icon) or objects `{ path: string, kind?: "dir" \| "file", note?: string, highlight?: boolean }` (`files` and `tree` are accepted aliases) |

### 6. `flow` — Animated boxes connected with arrows

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `type` | `"flow"` | **Yes** | Scene discriminator |
| `say` | `string` | **Yes** | Narration & caption text |
| `title` | `string` | No | Optional heading above the flow diagram |
| `steps` | `Array<string \| FlowStepObject>` | **Yes** | Strings or `{ label: string, detail?: string, accent?: boolean }` (`nodes` and `boxes` are accepted aliases) |

### 7. `cta` — Call to action with creator handle and tagline

| Field | Type | Required | Description |
| --- | --- | --- | --- |
| `type` | `"cta"` | **Yes** | Scene discriminator |
| `say` | `string` | **Yes** | Narration & caption text |
| `handle` | `string` | No | Overrides `branding.json` `handle` if provided |
| `line` | `string` | Recommended | Main one-line call to action (`text` and `tagline` are accepted aliases; falls back to `say`) |
| `badge` | `string` | No | Optional uppercase badge above the handle pill |

---

## Worked Example (`video.json` Using All 7 Scene Types)

```json
{
  "title": "Caching Fix in 20 Seconds",
  "accent": "#38BDF8",
  "scenes": [
    {
      "type": "hook",
      "badge": "PERFORMANCE TIP",
      "text": "One missing line doubled our API latency",
      "subtext": "And a two-line diff cut p95 response time in half",
      "say": "One missing cache header was doubling our API latency until a two-line fix cut it in half."
    },
    {
      "type": "repo",
      "repo": "acme/api-gateway",
      "branch": "fix/cache-key",
      "items": [
        { "path": "src/", "kind": "dir" },
        { "path": "src/middleware/", "kind": "dir" },
        { "path": "src/middleware/cache.ts", "note": "missing Vary header", "highlight": true },
        { "path": "src/routes/feed.ts", "note": "calls cache middleware" },
        { "path": "tests/cache.test.ts", "note": "regression spec" }
      ],
      "say": "In our gateway repo, the feed cache middleware wasn't keying responses by authorization header."
    },
    {
      "type": "diff",
      "filename": "src/middleware/cache.ts",
      "lines": [
        "export function getCacheKey(req: Request) {",
        "-  return `${req.method}:${req.path}`;",
        "+  const tenant = req.headers.get(\"x-tenant-id\") ?? \"public\";",
        "+  return `${req.method}:${req.path}:${tenant}`;",
        "}"
      ],
      "say": "Adding the tenant header directly to the cache key stopped cross-tenant misses immediately."
    },
    {
      "type": "flow",
      "title": "Request Path After Fix",
      "steps": [
        { "label": "Incoming Request", "detail": "Includes x-tenant-id header" },
        { "label": "Edge Cache Lookup", "detail": "Keyed by path + tenant", "accent": true },
        { "label": "Sub-10ms Response", "detail": "Zero origin database hit" }
      ],
      "say": "Now every tenant hits its own edge cache entry before ever touching the database."
    },
    {
      "type": "terminal",
      "title": "benchmark",
      "commands": [
        "npx autocannon -d 10 http://localhost:3000/feed"
      ],
      "output": [
        "p95 latency: 148ms -> 62ms",
        "cache hit rate: 41% -> 96%"
      ],
      "say": "Running a quick load test confirmed our hit rate jumped from forty-one to ninety-six percent."
    },
    {
      "type": "stat",
      "value": 58,
      "unit": "% faster",
      "label": "Reduction in p95 API latency",
      "sublabel": "148ms down to 62ms with zero extra hardware",
      "say": "That's a fifty-eight percent drop in p95 latency with zero new infrastructure."
    },
    {
      "type": "cta",
      "badge": "FOLLOW FOR MORE",
      "line": "Full benchmark repo linked in bio",
      "say": "Follow for more practical backend breakdowns, and grab the benchmark repo in my bio."
    }
  ]
}
```

---

## Useful Commands

- **Build full MP4:** `.\make.ps1`
- **Voice step only:** `.\.venv\Scripts\python.exe voice.py`
- **Lint & TypeScript check:** `npm run lint`
- **Interactive preview:** `npm run dev`
- **Faster draft render (0.67x scale):** `npx remotion render Reel out/draft.mp4 --scale=0.67`
- **Render still frames for QA:** `npx remotion render Reel out/stills --frames=65,248,353 --image-format=png`
