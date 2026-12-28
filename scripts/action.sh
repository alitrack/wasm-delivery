#!/usr/bin/env bash
set -euo pipefail
fail() { printf 'wasm-delivery: %s\n' "$1" >&2; exit 2; }
set --
if [[ -n $WD_MAX ]]; then
  [[ $WD_MAX =~ ^[1-9][0-9]*$ ]] || fail 'max-bytes must be a positive integer'
  set -- "$@" --max-bytes "$WD_MAX"
fi
case "$WD_COMMAND" in
  pack|verify)
    [[ -n $WD_INPUT && -n $WD_OUTPUT ]] || fail 'input and output are required'
    [[ -z $WD_URL && -z $WD_SHA && $WD_REQUIRE_BR == false && $WD_BROWSER_ONLY == false ]] || fail 'doctor options require command: doctor'
    case "$WD_MODE" in
      http) ;;
      br-only|static) set -- "$@" "--$WD_MODE" ;;
      *) fail 'unknown mode' ;;
    esac
    ;;
  doctor)
    [[ $WD_MODE == http && -z $WD_INPUT && -z $WD_OUTPUT ]] || fail 'omit input, output and mode for doctor'
    [[ $WD_URL == https://* || $WD_URL == http://* ]] || fail 'expected HTTP(S) url'
    [[ $WD_SHA =~ ^[a-fA-F0-9]{64}$ ]] || fail 'expected sha256 of original module'
    case "$WD_REQUIRE_BR" in true) set -- "$@" --require-br ;; false) ;; *) fail 'invalid require-br' ;; esac
    case "$WD_BROWSER_ONLY" in true) set -- "$@" --browser-only ;; false) ;; *) fail 'invalid browser-only' ;; esac
    ;;
  *) fail 'command must be pack, verify or doctor' ;;
esac
# Resolve the action checkout independently of the caller's working tree.
action_dir=$(cd "$GITHUB_ACTION_PATH" && pwd)
case "${WD_SOURCE_BUILD:-false}" in
  false) cli=$(bash "$action_dir/scripts/download.sh" "$action_dir/release/SHA256SUMS") ;;
  true)
    base=$(cd "$RUNNER_TEMP" && pwd)
    target="$base/wasm-delivery-build"
    (cd "$action_dir" && cargo build --quiet --release --locked --target-dir "$target")
    cli="$target/release/wasm-delivery"
    ;;
  *) fail 'invalid source-build' ;;
esac
if [[ $WD_COMMAND == doctor ]]; then
  "$cli" doctor "$@" --sha256 "$WD_SHA" -- "$WD_URL"
  digest=$WD_SHA
else
  if [[ $WD_COMMAND == pack ]]; then
    "$cli" pack "$@" -- "$WD_INPUT" "$WD_OUTPUT"
  fi
  "$cli" verify "$@" -- "$WD_INPUT" "$WD_OUTPUT"
  if command -v sha256sum >/dev/null; then
    digest=$(sha256sum < "$WD_INPUT")
  else
    digest=$(shasum -a 256 < "$WD_INPUT")
  fi
  digest=${digest%% *}
fi
[[ $digest =~ ^[a-fA-F0-9]{64}$ ]] || fail 'invalid output digest'
printf 'sha256=%s\n' "$digest" >> "$GITHUB_OUTPUT"
