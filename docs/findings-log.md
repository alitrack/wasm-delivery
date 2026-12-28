# Delivery findings

The [stock pilot](../examples/stocks-pilot.md) isolates WASM pacing. Both warm paths reused the HTTP cache. A compressed sidecar file requires an origin that sets the correct encoding. Use static mode for sites without control of response headers when file limits demand it.
## Encoding negotiation

With the local [Pages pilot](../examples/stocks-pilot.md) running, the following command should exit 1 when the mixed offer yields 52,788,798 gzip bytes and the br offer yields 19,830,032 bytes. Both decode to 158,095,894 bytes. The observed excess was 32,958,766 bytes. The separate origin workflow uses a 30,000,000-byte budget based on the observed 29,519,607-byte GitHub Pages response.

```sh
target/release/wasm-delivery doctor http://127.0.0.1:18743/vendor/st/chdb.wasm --sha256 fd083009c21cf350490e41d7d4d7a602fc7331048407a440f4ffbce5ccec0f23
```
