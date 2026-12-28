## wasm-delivery v0.2.0

- Use `alitrack/wasm-delivery@v0.2.0` to pack and verify WebAssembly modules or check a deployed URL with `doctor`.
- The action verifies the prebuilt CLI against the SHA-256 pinned in its checkout. Set `source-build: 'true'` to compile with stable Rust instead.
- Download the standalone executable for Linux x64 (GNU, Ubuntu 22.04 build), Windows x64, macOS x64 or macOS ARM64. The ARM64 binary was cross-compiled on Intel macOS. Unsigned macOS builds may require local approval.
- Verify the selected asset against `SHA256SUMS` before running it. On Unix, set the executable bit. `audit` and `doctor` also require curl (7.83+ for `doctor`).

[Build run](https://github.com/alitrack/wasm-delivery/actions/runs/52247679646) · [Usage](https://github.com/alitrack/wasm-delivery/tree/v0.2.0#readme)

The CycloneDX inventory covers the full Cargo resolution, including platform-specific dependencies. The release attestation covers the checked distribution files.
