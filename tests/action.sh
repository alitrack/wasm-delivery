#!/usr/bin/env bash
set -euo pipefail
export GITHUB_ACTION_PATH=$PWD WD_SOURCE_BUILD=true
export RUNNER_TEMP=${1:?pass a fresh directory}
cd "$RUNNER_TEMP"
mkdir -p scenarios
cd scenarios
export GITHUB_OUTPUT="$PWD/outputs"
export WD_INPUT='module with spaces.wasm' WD_OUTPUT='output dir' WD_COMMAND=pack WD_MODE=http WD_MAX='' WD_SHA='' WD_URL='' WD_REQUIRE_BR=false WD_BROWSER_ONLY=false
printf '\000asm\001\000\000\000' > "$WD_INPUT"
invoke() { bash "$GITHUB_ACTION_PATH/scripts/action.sh"; }
reject() { if invoke; then echo 'Expected rejection'; exit 1; fi; }
invoke
grep -Fx 'sha256=93a44bbb96c751218e4c00d479e4c14358122a389acca16205b1e4d0dc5f9476' "$GITHUB_OUTPUT"
test -s "$WD_OUTPUT/$WD_INPUT.br"
WD_COMMAND=verify invoke
printf 'bad' > "$WD_OUTPUT/$WD_INPUT.gz"
before=$(wc -l < "$GITHUB_OUTPUT")
WD_COMMAND=verify reject
test "$before" -eq "$(wc -l < "$GITHUB_OUTPUT")"
WD_MODE=static WD_OUTPUT=chunks WD_MAX=4096 invoke
test -s chunks/loader.mjs
WD_MODE=br-only WD_OUTPUT=single invoke
test -s "single/$WD_INPUT.br"
test ! -e "single/$WD_INPUT"
WD_OUTPUT=limit WD_MAX=1 reject
WD_MODE='http; touch injected' reject
test ! -e injected
WD_COMMAND=doctor WD_INPUT= WD_OUTPUT= WD_URL=https://example.invalid reject
WD_COMMAND=doctor WD_INPUT= WD_OUTPUT= WD_REQUIRE_BR=yes WD_SHA=93a44bbb96c751218e4c00d479e4c14358122a389acca16205b1e4d0dc5f9476 WD_URL=https://example.invalid reject
WD_COMMAND=unknown reject