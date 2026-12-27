#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OS="$(uname -s)"
echo "==> ZeroGravity Setup ($OS)"
echo "    Workspace root: $ROOT_DIR"

if [ "$OS" = "Darwin" ]; then
  if ! command -v brew >/dev/null 2>&1; then
    echo "Error: Homebrew is required on macOS. Install from https://brew.sh"
    exit 1
  fi
  echo "==> Installing macOS dependencies (ollama, ripgrep)..."
  brew install ollama ripgrep || true
  if ! pgrep -x "ollama" >/dev/null 2>&1; then
    brew services start ollama || (ollama serve >/tmp/zerogravity-ollama.log 2>&1 &)
    sleep 2
  fi
elif [ "$OS" = "Linux" ]; then
  echo "==> Installing Linux dependencies (ripgrep, zenity, ollama)..."
  if command -v apt-get >/dev/null 2>&1; then
    sudo apt-get update && sudo apt-get install -y ripgrep zenity libwebkit2gtk-4.1-dev librsvg2-dev libssl-dev || true
  elif command -v dnf >/dev/null 2>&1; then
    sudo dnf install -y ripgrep zenity webkit2gtk4.1-devel librsvg2-devel openssl-devel || true
  elif command -v pacman >/dev/null 2>&1; then
    sudo pacman -S --noconfirm ripgrep zenity webkit2gtk-4.1 librsvg openssl || true
  fi
  if ! command -v ollama >/dev/null 2>&1; then
    curl -fsSL https://ollama.com/install.sh | sh
  fi
  pgrep -x "ollama" >/dev/null 2>&1 || (ollama serve >/tmp/zerogravity-ollama.log 2>&1 &)
  sleep 2
fi

echo "==> Pulling default local coding model..."
ollama pull qwen2.5-coder:7b || true

echo "==> Setting up Python backend virtual environment..."
PYTHON_BIN="$(command -v python3.13 || command -v python3.12 || command -v python3.11 || command -v python3)"
cd "$ROOT_DIR/backend"
"$PYTHON_BIN" -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r requirements.txt

echo "==> Installing Playwright Chromium..."
playwright install chromium

echo "==> Installing Tauri/React frontend dependencies..."
cd "$ROOT_DIR/frontend"
npm install

CONFIG_DIR="$HOME/.zerogravity"
CONFIG_FILE="$CONFIG_DIR/config.yaml"
mkdir -p "$CONFIG_DIR"
if [ ! -f "$CONFIG_FILE" ]; then
  cp "$ROOT_DIR/config.default.yaml" "$CONFIG_FILE"
  echo "==> Created default config at $CONFIG_FILE"
fi

echo ""
echo "==> ZeroGravity setup complete!"
echo "    1. Backend:  cd backend && source .venv/bin/activate && uvicorn app.main:app --host 127.0.0.1 --port 8766"
echo "    2. Desktop:  cd frontend && npm run tauri dev"
