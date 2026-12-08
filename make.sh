#!/usr/bin/env bash
# Build a video from a video.json script (Linux/macOS twin of make.ps1):
#   voice -> AI assets -> arranged music -> preflight -> render -> master.
#
#   ./make.sh my.json out/my.mp4
#   ./make.sh --script my.json --out out/my.mp4 [--scene N] [--force] [--draft] [--no-align] [--no-voice]
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"

SCRIPT="video.json"
OUT="out/video.mp4"
SCENE=""
FORCE=0
DRAFT=0
NO_ALIGN=0
NO_VOICE=0
POSITIONAL=()

while [[ $# -gt 0 ]]; do
  case "$1" in
    --script) SCRIPT="$2"; shift 2 ;;
    --out) OUT="$2"; shift 2 ;;
    --scene) SCENE="$2"; shift 2 ;;
    --force) FORCE=1; shift ;;
    --draft) DRAFT=1; shift ;;
    --no-align) NO_ALIGN=1; shift ;;
    --no-voice) NO_VOICE=1; shift ;;
    -*) echo "Unknown flag: $1" >&2; exit 1 ;;
    *) POSITIONAL+=("$1"); shift ;;
  esac
done
[[ ${#POSITIONAL[@]} -ge 1 ]] && SCRIPT="${POSITIONAL[0]}"
[[ ${#POSITIONAL[@]} -ge 2 ]] && OUT="${POSITIONAL[1]}"

PYTHON_BIN="${PROJECT_DIR}/.venv/bin/python"
if [[ ! -x "$PYTHON_BIN" ]]; then
  PYTHON_BIN="python3"
fi

if [[ ! -f "$SCRIPT" ]]; then
  echo "ERROR: script not found at $SCRIPT" >&2
  exit 1
fi

RESOLVED="${PROJECT_DIR}/public/build/video.resolved.json"
START=$(date +%s)

if [[ "$NO_VOICE" -eq 0 ]]; then
  echo "==> [1/4] Generating voiceover, captions & SFX for $SCRIPT..."
  VOICE_ARGS=( "${PROJECT_DIR}/pipeline/voice.py" "--script" "$SCRIPT" )
  [[ -n "$SCENE" ]] && VOICE_ARGS+=( "--scene" "$SCENE" )
  [[ "$FORCE" -eq 1 ]] && VOICE_ARGS+=( "--force" )
  [[ "$NO_ALIGN" -eq 1 ]] && VOICE_ARGS+=( "--no-align" )
  "$PYTHON_BIN" "${VOICE_ARGS[@]}"
else
  echo "==> [1/4] Skipping voice synthesis (--no-voice), checking local clips..."
  [[ -f "$RESOLVED" ]] || cp "$SCRIPT" "$RESOLVED"
  "$PYTHON_BIN" "${PROJECT_DIR}/pipeline/clips.py" "--script" "$SCRIPT" "--resolved-out" "$RESOLVED"
fi

# Always resolve assets: a cache lookup when nothing changed; skipping it leaves CSS placeholders.
echo "==> [2/4] Generating & caching local AI visual assets (FLUX.2 / LTX-Video)..."
ASSET_ARGS=( "${PROJECT_DIR}/pipeline/assets.py" "--script" "$SCRIPT" "--resolved-out" "$RESOLVED" )
[[ "$FORCE" -eq 1 ]] && ASSET_ARGS+=( "--force" )
"$PYTHON_BIN" "${ASSET_ARGS[@]}"

"$PYTHON_BIN" "${PROJECT_DIR}/scripts/audio/score.py" "$RESOLVED"
"$PYTHON_BIN" "${PROJECT_DIR}/scripts/qa/preflight.py" "$RESOLVED" || {
  echo "Preflight failed: AI assets are unresolved, so the render would use CSS placeholders." >&2
  exit 1
}

mkdir -p "$(dirname "$OUT")"
echo "==> [3/4] Rendering Reel to $OUT..."
RENDER_ARGS=( "remotion" "render" "Reel" "$OUT" )
[[ "$DRAFT" -eq 1 ]] && RENDER_ARGS+=( "--scale=0.67" )
npx "${RENDER_ARGS[@]}"

echo "==> [4/4] Mastering audio (-14 LUFS, true peak <= -1.5 dBTP)..."
"$PYTHON_BIN" "${PROJECT_DIR}/scripts/master_audio.py" "$OUT"

echo "Done in $(( $(date +%s) - START ))s -> $OUT"
