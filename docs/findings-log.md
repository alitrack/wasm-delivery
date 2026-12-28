# Delivery findings

The [stock pilot](../examples/stocks-pilot.md) isolates WASM pacing. Both warm paths reused the HTTP cache. A compressed sidecar file requires an origin that sets the correct encoding. Use static mode for sites without control of response headers when file limits demand it.
## Encoding negotiation

With the local [Pages pilot](../examples/stocks-pilot.md) running, the following command should exit 1 when the mixed offer yields 52,788,798 gzip bytes and the br offer yields 19,830,032 bytes. Both decode to 158,095,894 bytes. The observed excess was 32,958,766 bytes. The separate origin workflow uses a 30,000,000-byte budget based on the observed 29,519,607-byte GitHub Pages response.

```sh
target/release/wasm-delivery doctor http://127.0.0.1:18743/vendor/st/chdb.wasm --sha256 fd083009c21cf350490e41d7d4d7a602fc7331048407a440f4ffbce5ccec0f23
```

## Live sites

The [site matrix](../.github/workflows/check-sites.yml) records the gzip body lengths observed during the initial Pages audit and SHA-256 values calculated on the local uncompressed assets. Each URL has its own budget even when projects share a module. The ceiling preserves the existing stock origin limit. A run checks status, MIME, decoded bytes by digest and encoded body size via `doctor --browser-only`. It does not time a browser, inventory new URLs or check whether a page still references a specific URL.

On an intentional upgrade, confirm the URL against the deployed app, verify the original module from the trusted build and calculate `sha256sum` on that file. Review the observed `wire_bytes` and encoding in the job log before changing the baseline or budget. Update the matrix, including renamed or removed paths, then run the workflow manually. Do not copy a failing live digest into the matrix without checking the build.
