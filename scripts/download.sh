#!/usr/bin/env bash
set -euo pipefail
case "$RUNNER_OS/$RUNNER_ARCH" in
  Linux/X64) asset=wasm-delivery-linux-x64 ;;
  Windows/X64) asset=wasm-delivery-windows-x64.exe ;;
  macOS/X64) asset=wasm-delivery-macos-x64 ;;
  macOS/ARM64) asset=wasm-delivery-macos-arm64 ;;
  *) echo 'Unsupported runner. Set source-build to true and install Rust.' >&2; exit 1 ;;
esac
expected=$(awk -v name="$asset" '$2==name {print $1}' "$1")
[[ $expected =~ ^[0-9a-f]{64}$ ]] || { echo 'Missing or ambiguous checksum' >&2; exit 1; }
base=$(cd "$RUNNER_TEMP" && pwd)
path=$(mktemp -d "$base/wasm-delivery.XXXXXXXX")/$asset
curl -q --proto '=https' --proto-redir '=https' -fsSL --retry 3 --max-time 120 -o "$path" \
  "https://github.com/alitrack/wasm-delivery/releases/download/v0.2.0/$asset"
if command -v sha256sum >/dev/null; then
  actual=$(sha256sum < "$path")
else
  actual=$(shasum -a 256 < "$path")
fi
[[ ${actual%% *} == "$expected" ]] || { echo 'Release checksum mismatch' >&2; exit 1; }
chmod +x "$path"
echo "Verified $asset SHA-256 $expected" >&2
printf '%s\n' "$path"
