#!/usr/bin/env bash
set -euo pipefail
vendor=${1:?pass the DuckDB/chDB vendor directory}
out=${2:?pass a fresh empty test directory}
cli=target/release/wasm-delivery
cargo build --locked --release
for relative in duckdb-eh.wasm st/chdb.wasm; do
  name=${relative##*/}
  for mode in http static; do
    flags=()
    if [[ $mode == static ]]; then flags=(--static --max-bytes 26214400); fi
    "$cli" pack "$vendor/$relative" "$out/$name-$mode" "${flags[@]}" > "$out/$name-$mode.json"
    "$cli" verify "$vendor/$relative" "$out/$name-$mode" "${flags[@]}"
  done
done
"$cli" pack "$vendor/st/chdb.wasm" "$out/br" --br-only --max-bytes 26214400
cmp "$out/br/chdb.wasm.br" "$out/chdb.wasm-http/chdb.wasm.br"
node tests/browser.mjs "$vendor" "$out"
