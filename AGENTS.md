# Build & Test

Run `cargo fmt --check`, `cargo clippy --locked --all-targets -- -D warnings` and `cargo test --locked`. See README.md for the optional browser suite.

## Architecture

`src/main.rs` builds and verifies packages. It embeds `src/loader.mjs` at compile time. Rebuild after changing either file.

## Key Patterns

`verify` regenerates bytes from a trusted original. Test all output modes when changing compression or metadata. Keep each module in a fresh directory.

## Risk Gates

Keep third-party engines and datasets out of Git. Check error handling for stale files and malformed inputs. See [status](.agents/status.md) before changing the preview.

## Conventions

Use main. Update README.md and README_cn.md together. Record test conditions in [findings](docs/findings-log.md).
