#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
work=$(mktemp -d "$RUNNER_TEMP/test-release.XXXXXXXX")
cd "$work"
mkdir -p bin
export PATH="$work/bin:$PATH"
# Make the downloader copy the locally built candidate into its output file.
cat > bin/curl <<'CURL'
#!/usr/bin/env bash
set -eu
while [[ $# -gt 0 ]]; do
  if [[ $1 == -o ]]; then cp "$FIXTURE" "$2"; exit; fi
  shift
done
exit 2
CURL
chmod +x bin/curl
export FIXTURE="$work/payload"
cp "$1" "$FIXTURE"
sha256sum payload | awk '{print $1 "  wasm-delivery-linux-x64"}' > SHA256SUMS
export RUNNER_OS=Linux RUNNER_ARCH=X64
cli=$(bash "$root/scripts/download.sh" "$work/SHA256SUMS")
[[ $("$cli" --version) == 'wasm-delivery 0.2.0' ]]
printf x >> payload
if bash "$root/scripts/download.sh" "$work/SHA256SUMS"; then exit 1; fi
if RUNNER_ARCH=ARM64 bash "$root/scripts/download.sh" "$work/SHA256SUMS"; then exit 1; fi
if bash "$root/scripts/download.sh" "$work/missing"; then exit 1; fi
