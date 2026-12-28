# wasm-delivery

Prepare a browser WebAssembly module for HTTP negotiation or a size-limited static host. The Rust CLI works without Node. The optional browser loader has no runtime dependencies. [Chinese version](README_cn.md)

Download the [standalone CLI](https://github.com/alitrack/wasm-delivery/releases/tag/v0.2.0) for Linux x64 (GNU), Windows x64 or macOS (Intel and Apple Silicon). Check `SHA256SUMS` and make the file executable on Unix. The Action uses these binaries by default. For other targets or local CLI changes, install stable Rust and set `source-build: 'true'`. Pin the Action to a full commit SHA for immutable workflows.

## Use in GitHub Actions

Add these steps to a job with `contents: read` and set `input` to your module. Use a fresh output directory. The action downloads the CLI and verifies its pinned SHA-256, packs the module, verifies the release and returns `sha256` for the original file.

```yaml
- uses: actions/checkout@v6
- id: wasm
  uses: alitrack/wasm-delivery@v0.2.0
  with:
    input: web/engine.wasm
    output: wasm-release
    mode: http
```

Use `mode: static` for parts or `mode: br-only` for a Brotli sidecar. Set `max-bytes` to limit each emitted file. To check an existing directory, use `command: verify` with the same paths, mode and limit. The action does not upload or deploy files.

After your own deployment step in the same job, set the repository variable `WASM_URL` to the final module URL. Adjust this example's 30 MB transfer budget. Use `require-br: 'true'` for a Brotli-only policy. Omit `browser-only` to compare two GETs. Static parts need the browser loader test instead of a single module URL.

```yaml
- uses: alitrack/wasm-delivery@v0.2.0
  with:
    command: doctor
    url: ${{ vars.WASM_URL }}
    sha256: ${{ steps.wasm.outputs.sha256 }}
    max-bytes: '30000000'
    browser-only: 'true'
```

Use trusted inputs and runners with Bash and curl (7.83+ for doctor). See the [live stock check](.github/workflows/check-origin.yml).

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

## Check a deployed module

Use the trusted `source_sha256` from your build manifest. This example checks the stock demo against a 30 MB encoded body budget.

```sh
wasm-delivery doctor https://alitrack.github.io/stocks-chdb-demo/vendor/st/chdb.wasm \
  --sha256 fd083009c21cf350490e41d7d4d7a602fc7331048407a440f4ffbce5ccec0f23 \
  --browser-only --max-bytes 30000000
```

`doctor` uses curl 7.83+ for full GETs. By default it sends `gzip, deflate, br, zstd` and then `br`. `--browser-only` skips the second transfer. This models an Accept-Encoding header only. For browser timing, use the replay below.

The JSON `wire_bytes` counts the encoded body without headers or chunk framing. The CLI checks HTTP 200, the WASM MIME type and the decoded digest. It fails if the first representation is larger than an available Brotli representation of identical content. This is a size policy. It cannot determine which proxy changed a response. Identity is allowed unless `--require-br` is set. The size budget applies to each body after download. Each probe has a 120 s timeout and a 1 GiB encoded and decoded limit. Use curl 8.4+ for an in-transfer limit on unknown lengths. Only identity, gzip and Brotli can be decoded. Unsupported encodings, redirects and failed checks return a nonzero exit code.

## Live regression checks

[Check live WASM delivery](.github/workflows/check-sites.yml) runs on Tuesdays at 01:23 UTC and on manual dispatch in this repository. It checks 12 fixed URLs across five Pages sites using the browser-style offer. Each job checks the complete response and compares the decoded SHA-256 with a trusted local asset. The budget allows 2% above the recorded gzip body size, rounded up to bytes, with a 30,000,000-byte ceiling. See [the baseline policy](docs/findings-log.md#live-sites) before changing a pin. These checks have read-only access and never deploy.

## Measured example

In a [local stock query replay](examples/stocks-pilot.md), a 158 MB chDB module took 28.77 MB with gzip and 19.83 MB with Brotli. At 10 MB/s for WASM, the median click-to-table time fell from 4.07 s to 3.16 s across four cold pairs. Reloads downloaded zero WASM bytes in both cases. [Raw measurements](examples/stocks-pages.jsonl)

## Changelog

- 0.2.0 adds the `doctor` deployment check and the composite GitHub Action.
- 0.1.0 adds audit, pack, verify and the optional static loader.

## License

[MIT](LICENSE). Engines and datasets are supplied separately.

## Same-origin reuse experiment

[Shared catalog](examples/shared.mjs) · [Chrome replay](.github/workflows/shared.yml) · [Scope and recovery](docs/findings-log.md#shared-pages)

The manual replay compares separate Pages URLs with one integrity-pinned URL per repeated binary. It uses isolated profiles and leaves production pages unchanged.
