#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
echo "==> ZeroGravity macOS Apple Silicon Setup"
echo "    Workspace root: $ROOT_DIR"

# 1. Homebrew packages
if ! command -v brew >/dev/null 2>&1; then
  echo "Error: Homebrew is required. Install from https://brew.sh"
  exit 1
fi

echo "==> Installing Homebrew dependencies (ollama, ripgrep)..."
brew install ollama ripgrep || true

# 2. Start Ollama service if not running
if ! pgrep -x "ollama" >/dev/null 2>&1; then
  echo "==> Starting Ollama background service..."
  brew services start ollama || (ollama serve >/tmp/zerogravity-ollama.log 2>&1 &)
  sleep 2
fi

# 3. Pull 16 GB RAM-optimized abliterated models
echo "==> Pulling primary coding & reasoning models (~9.0 GB Q4_K_M)..."
ollama pull huihui_ai/qwen2.5-coder-abliterate:14b
ollama pull huihui_ai/deepseek-r1-abliterated:14b || true

echo "==> Pulling visual verification model (~6.8 GB Q4_K_M)..."
ollama pull huihui_ai/qwen2.5-vl-abliterated:7b

# 4. Python Backend venv + Playwright Chromium
echo "==> Setting up Python backend virtual environment..."
PYTHON_BIN="$(command -v python3.13 || command -v python3.11 || command -v python3)"
cd "$ROOT_DIR/backend"
"$PYTHON_BIN" -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt

echo "==> Installing Playwright Chromium..."
playwright install chromium

# 5. Frontend dependencies
echo "==> Installing Tauri/React frontend dependencies..."
cd "$ROOT_DIR/frontend"
npm install

# 6. Default config (~/.zerogravity/config.yaml)
CONFIG_DIR="$HOME/.zerogravity"
CONFIG_FILE="$CONFIG_DIR/config.yaml"
mkdir -p "$CONFIG_DIR"
if [ ! -f "$CONFIG_FILE" ]; then
  cp "$ROOT_DIR/config.default.yaml" "$CONFIG_FILE"
  echo "==> Created default config at $CONFIG_FILE"
else
  echo "==> Existing config preserved at $CONFIG_FILE"
fi

echo ""
echo "==> ZeroGravity setup complete!"
echo "    1. Start backend:  cd backend && source .venv/bin/activate && uvicorn app.main:app --host 127.0.0.1 --port 8765"
echo "    2. Start desktop:  cd frontend && npm run tauri dev"
