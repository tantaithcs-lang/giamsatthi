#!/bin/bash
set -e
cd "$(dirname "$0")"

echo "============================================================"
echo "  DONG GOI UNG DUNG DESKTOP: GIAM SAT THI CU AI (macOS)"
echo "============================================================"
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "[LOI] May tinh chua cai Node.js. Vui long tai Node.js LTS tai: https://nodejs.org"
  exit 1
fi

echo "[1/3] Dang cai dat thu vien (npm install)..."
npm install

echo ""
echo "[2/3] Dang bien dich React va dong goi file .app / .dmg..."
npm run dist:mac

echo ""
echo "[3/3] HOAN TAT! File cai dat (.dmg) va ung dung (.app) nam trong thu muc: release/"
open release
