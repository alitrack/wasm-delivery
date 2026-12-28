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

## 部署后验收

从可信构建清单读取 `source_sha256`。以下示例对股票站的响应正文设置 30 MB 上限。

```sh
wasm-delivery doctor https://alitrack.github.io/stocks-chdb-demo/vendor/st/chdb.wasm \
  --sha256 fd083009c21cf350490e41d7d4d7a602fc7331048407a440f4ffbce5ccec0f23 \
  --browser-only --max-bytes 30000000
```

`doctor` 使用 curl 7.83+ 发起完整 GET。默认先请求 `gzip, deflate, br, zstd`，再请求 `br`。`--browser-only` 只执行第一项。它模拟浏览器的编码请求头，实际浏览器耗时需另测。

JSON 的 `wire_bytes` 统计编码后的正文，不含响应头和分块标记。工具检查 HTTP 200、WASM 类型和解压后的摘要。若两次内容相同，且第一份比第二份 Brotli 正文大，工具会报错。这个结果只能证明传输量增加，无法定位发生转换的节点。加 `--require-br` 可强制每次都使用 Brotli。`--max-bytes` 在下载后检查每份正文。单次超时 120 秒，编码前后均限制为 1 GiB。未知长度时请用 curl 8.4+ 在下载过程中执行限制。支持 identity、gzip 和 br，其他编码、重定向或校验失败均返回非零退出码。

## 实测案例

[股票查询本地回放](examples/stocks-pilot.md)使用 158 MB 的 chDB 模块，Gzip 压缩后为 28.77 MB，Brotli 为 19.83 MB。仅对 WASM 限速 10 MB/s，四组冷启动从点击到表格出现的中位数由 4.07 秒降至 3.16 秒。刷新时两种方案的 WASM 下载量均为零。[原始记录](examples/stocks-pages.jsonl)

## 版本记录

- 未发布版本增加 `doctor` 部署验收。
- 0.1.0 提供 audit、pack、verify 和可选静态加载器。

## 许可

[MIT](LICENSE)。引擎和数据集另行提供。