# wasm-delivery

[English](README.md) · Rust 构建工具和可选的浏览器加载器。每次处理一个 WASM 模块，保留原文件，输出到已有父目录下的新目录。

```sh
cargo build --locked --release
export PATH="$PWD/target/release:$PATH"
wasm-delivery audit https://alitrack.github.io/stocks-chdb-demo/vendor/st/chdb.wasm
wasm-delivery pack engine.wasm release-v1
wasm-delivery verify engine.wasm release-v1
```

`audit` 调用 curl 比较两次 HEAD 响应。请用最终资源地址，实际下载量和首查耗时仍需浏览器验证。

| 场景 | 选项 | 上线条件 |
|---|---|---|
| 可配置内容协商 | 默认 | 按客户端支持程度返回原件、Gzip 或 Brotli，保持 `application/wasm` 并设置匹配的编码和 `Vary: Accept-Encoding` |
| 仅上传 Brotli 和清单 | `--br-only` | 站点能设置 `Content-Encoding: br`，另行处理不支持的客户端 |
| 文件大小受限且无法设置响应头 | `--static` | 通过 HTTPS 或 localhost 提供 `.part` 和生成的 `loader.mjs`，允许访问 Blob URL |

给 `pack` 和 `verify` 添加相同的 `--max-bytes 26214400` 可限制每个输出文件不超过 25 MiB。校验使用可信原件和相同版本的程序重新生成预期字节，拒绝多余、缺失、改动的文件。构建和分片加载都需容纳完整模块。不要对 `.part` 内层压缩再设置 HTTP gzip 编码。

浏览器示例、缓存行为和可复跑的双引擎测试见[英文说明](README.md)。CLI 构建和使用无需 Node，浏览器测试使用 Playwright。

## 实测案例

[股票查询本地回放](examples/stocks-pilot.md)使用 158 MB 的 chDB 模块，Gzip 压缩后为 28.77 MB，Brotli 为 19.83 MB。仅对 WASM 限速 10 MB/s，四组冷启动从点击到表格出现的中位数由 4.07 秒降至 3.16 秒。刷新时两种方案的 WASM 下载量均为零。[原始记录](examples/stocks-pages.jsonl)

## 版本记录

- 0.1.0 提供 audit、pack、verify 和可选静态加载器。

## 许可

[MIT](LICENSE)。引擎和数据集另行提供。
