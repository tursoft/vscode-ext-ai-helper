#!/usr/bin/env bash
set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$SCRIPT_DIR/.."

echo "================================"
echo " Claude Monitor - Build and Run"
echo "================================"

cd "$ROOT"

# Check Node.js
if ! command -v node &> /dev/null; then
  echo "ERROR: Node.js not found. Install from https://nodejs.org"
  exit 1
fi

# Install dependencies
echo ""
echo "[1/3] Installing dependencies..."
npm install

# Build
echo ""
echo "[2/3] Building extension..."
npm run build

# Launch VS Code with extension
echo ""
echo "[3/3] Launching VS Code with extension..."
code --extensionDevelopmentPath="$ROOT"

echo ""
echo "Done! VS Code should open with Claude Monitor loaded."
echo "Run 'Claude Monitor: Open Dashboard' from the Command Palette (Ctrl+Shift+P)."
