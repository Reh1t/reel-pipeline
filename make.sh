#!/usr/bin/env bash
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

while [[ $# -gt 0 ]]; do
  case "$1" in
    --script) SCRIPT="$2"; shift 2 ;;
    --out) OUT="$2"; shift 2 ;;
    --scene) SCENE="$2"; shift 2 ;;
    --force) FORCE=1; shift ;;
    --draft) DRAFT=1; shift ;;
    --no-align) NO_ALIGN=1; shift ;;
    --no-voice) NO_VOICE=1; shift ;;
    *) echo "Unknown flag: $1" >&2; exit 1 ;;
  esac
done

PYTHON_BIN="${PROJECT_DIR}/.venv/bin/python"
if [[ ! -x "$PYTHON_BIN" ]]; then
  PYTHON_BIN="python3"
fi

if [[ ! -f "$SCRIPT" ]]; then
  echo "ERROR: script not found at $SCRIPT" >&2
  exit 1
fi

if [[ "$NO_VOICE" -eq 0 ]]; then
  echo "==> [1/2] Generating voiceover, captions & SFX for $SCRIPT..."
  VOICE_ARGS=( "${PROJECT_DIR}/voice.py" "--script" "$SCRIPT" )
  [[ -n "$SCENE" ]] && VOICE_ARGS+=( "--scene" "$SCENE" )
  [[ "$FORCE" -eq 1 ]] && VOICE_ARGS+=( "--force" )
  [[ "$NO_ALIGN" -eq 1 ]] && VOICE_ARGS+=( "--no-align" )
  "$PYTHON_BIN" "${VOICE_ARGS[@]}"
else
  echo "==> [1/2] Skipping voice synthesis (--no-voice), checking local clips..."
  "$PYTHON_BIN" "${PROJECT_DIR}/clips.py" "--script" "$SCRIPT"
fi

mkdir -p "$(dirname "$OUT")"
echo "==> [2/2] Rendering Reel to $OUT..."
RENDER_ARGS=( "remotion" "render" "Reel" "$OUT" )
[[ "$DRAFT" -eq 1 ]] && RENDER_ARGS+=( "--scale=0.67" )
npx "${RENDER_ARGS[@]}"

echo "==> Mastering audio (-14 LUFS, true peak <= -1.5 dBTP)..."
"$PYTHON_BIN" "${PROJECT_DIR}/scripts/master_audio.py" "$OUT"

echo "Done -> $OUT"
