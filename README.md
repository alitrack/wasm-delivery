# wasm-delivery

Prepare a browser WebAssembly module for HTTP negotiation or a size-limited static host. The Rust CLI works without Node. The optional browser loader has no runtime dependencies. [Chinese version](README_cn.md)

## Build and run

```sh
cargo build --locked --release
export PATH="$PWD/target/release:$PATH"
wasm-delivery audit https://alitrack.github.io/stocks-chdb-demo/vendor/st/chdb.wasm
wasm-delivery pack engine.wasm release-v1
wasm-delivery verify engine.wasm release-v1
```

Use a fresh output directory under an existing parent. One module per invocation. `audit` needs curl with `--retry-all-errors` support and the final HTTP(S) resource URL. It compares two HEAD responses. A missing length is reported as null. Check the actual GET, browser support and first useful operation separately.

`pack` validates the core module, including legacy Emscripten exception handling, and stages a release next to its destination. Default output includes the original, gzip level 6, Brotli quality 9 and a SHA-256 manifest. Configure the server to select a representation using Accept-Encoding, serve `application/wasm` with matching Content-Encoding and `Vary: Accept-Encoding`. Use immutable caching only with versioned URLs. Uploading sidecar files alone does not enable negotiation.

```sh
wasm-delivery pack chdb.wasm edge-v1 --br-only --max-bytes 26214400
wasm-delivery verify chdb.wasm edge-v1 --br-only --max-bytes 26214400
wasm-delivery pack chdb.wasm static-v1 --static --max-bytes 26214400
wasm-delivery verify chdb.wasm static-v1 --static --max-bytes 26214400
```

`--br-only` requires a host that can set `Content-Encoding: br` and clients that accept it. Serve a separate fallback for other clients. `--max-bytes` checks every output including metadata. `verify` compares every file with a fresh in-memory build from the trusted original and rejects extras. Use the same flags and binary. Memory consumption scales with the module size.

## Static sites

Serve `.part` files as binary without applying the inner gzip as HTTP Content-Encoding. Serve loader.mjs as JavaScript. Use HTTPS or localhost and allow blob fetches. Trust the generated loader as executable code. It verifies each part before decompression and retries damaged cache entries from the network. If Cache Storage is unavailable it continues without persistence. Keep a versioned folder per module. Old cache entries are subject to eviction and require site-specific cleanup.

```js
import {withWasm} from './static-v1/loader.mjs'
const ch = await withWasm(wasmUrl => AsyncChdb.create({moduleUrl, wasmUrl}))
// For a separate DuckDB package, use its own loader with this callback
// await withWasm(url => db.instantiate(url), console.log)
```

The callback must finish reading the module before resolving. The loader revokes the URL afterwards. It buffers the module, so prefer native delivery when available. No engine patches or signature changes are required.

## Tests

`cargo test --locked` exercises CLI behavior. `cargo run --release --example quality -- engine.wasm` compares encoder settings. The optional browser test needs Node, Playwright, Chromium and the assembled vendor directory from duckdb-chdb-lab. Use an empty writable output directory. Set `NODE_PATH` to the directory containing Playwright and `CHROME` to the browser executable when needed.

```sh
bash tests/replay.sh /path/to/web/vendor /path/to/empty-output
```

This checks independent decompression, both SQL engines, cold and warm loads, and repair of a damaged part. It is a local functional test. It does not measure production latency.

## Measured example

In a [local stock query replay](examples/stocks-pilot.md), a 158 MB chDB module took 28.77 MB with gzip and 19.83 MB with Brotli. At 10 MB/s for WASM, the median click-to-table time fell from 4.07 s to 3.16 s across four cold pairs. Reloads downloaded zero WASM bytes in both cases. [Raw measurements](examples/stocks-pages.jsonl)

## Changelog

- 0.1.0 adds audit, pack, verify and the optional static loader.

## License

[MIT](LICENSE). Engines and datasets are supplied separately.
