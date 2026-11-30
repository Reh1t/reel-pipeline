#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"

PYTHON_BIN="${PROJECT_DIR}/.venv/bin/python"
if [[ ! -x "$PYTHON_BIN" ]]; then
  PYTHON_BIN="python3"
fi

if [[ ! -f "${PROJECT_DIR}/video.json" ]]; then
  echo "ERROR: video.json not found in ${PROJECT_DIR}. Copy one from examples/ first." >&2
  exit 1
fi

echo "==> [1/2] Generating voiceover and resolving scene timings..."
"$PYTHON_BIN" "${PROJECT_DIR}/voice.py"

mkdir -p "${PROJECT_DIR}/out"
echo "==> [2/2] Rendering Reel to out/video.mp4..."
npx remotion render Reel out/video.mp4

echo "Done -> ${PROJECT_DIR}/out/video.mp4"
