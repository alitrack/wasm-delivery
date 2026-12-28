# stocks-chdb-demo pilot

The local replay uses stocks-chdb-demo d6ece78 with its vendor and dataset assets and wasm-delivery 2fb406f. Use Playwright, Chromium, Node and Python 3 for the original CSV checker. Set NODE_PATH and CHROME as in the README. From the CLI repository run

```sh
target/release/wasm-delivery pack "$STOCKS/web/vendor/st/chdb.wasm" "$OUT/http"
node tests/stocks.mjs "$STOCKS" "$OUT/http/chdb.wasm.gz" "$OUT/http/chdb.wasm.br" "$OUT/new.jsonl"
mkdir "$OUT/preview"
cp examples/stocks-pages/_worker.js "$OUT/preview/"
cp "$OUT/http/chdb.wasm.br" "$OUT/preview/chdb.bin"
node tests/stocks-worker.mjs "$OUT/preview/chdb.bin"
```

The 16 local observations in stocks-pages.jsonl measure Q01 IBM click to DOM table insertion. Only WASM is paced at 10 MB/s. Other assets are local. Four alternating pairs, each with a fresh persistent profile and one reload, produced cold medians of 4068 ms gzip and 3158 ms br. Warm medians were 1594 and 1617 ms. Each export matched the established normalized digest and all raw CSVs matched. Both compressed bodies came from the CLI. No production timing is implied.

The optional Cloudflare Pages advanced-mode example needs a new isolated Dashboard preview. Use only the two files in preview. Confirm the browser receives br, application/wasm and the correct decoded hash before drawing any performance conclusion. Check fallback with identity and gzip clients too. The routing tests use local bindings and do not exercise Cloudflare. The example proxies the live original site and pins one WASM build. Recheck the live module against the pinned hash before deployment and after any upstream change. Do not use as a permanent mirror. Missing or wrong-sized assets fall back, same-size corruptions require preflight verification. Retire the preview to undo the experiment.
