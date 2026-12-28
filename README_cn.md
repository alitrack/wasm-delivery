# wasm-delivery

[English](README.md) · Rust 构建工具和可选的浏览器加载器。每次处理一个 WASM 模块，保留原文件，输出到已有父目录下的新目录。

可在[发布页](https://github.com/alitrack/wasm-delivery/releases/tag/v0.2.0)下载 Linux x64（GNU）、Windows x64 和 macOS（Intel、Apple Silicon）独立程序。请核对 `SHA256SUMS`，Unix 系统需添加执行权限。Action 默认使用预编译程序。其他平台或测试本地 CLI 修改时，安装稳定版 Rust 并设置 `source-build: 'true'`。需要锁定版本时可改用完整提交 SHA。

## 在 GitHub Actions 中使用

将下面的步骤放入有 `contents: read` 权限的任务。把 `input` 改为项目中的 WASM 路径，`output` 指向尚未创建的目录。Action 将预编译的 CLI 下载到运行器临时目录，核对固定的 SHA-256，打包后自动校验，并输出原文件的 `sha256`。

```yaml
- uses: actions/checkout@v6
- id: wasm
  uses: alitrack/wasm-delivery@v0.2.0
  with:
    input: web/engine.wasm
    output: wasm-release
    mode: http
```

静态分片用 `mode: static`，只生成 Brotli 文件和清单用 `mode: br-only`。`max-bytes` 限制每个产物的大小。要单独校验已有目录，设置 `command: verify` 并沿用原路径、模式和上限。Action 不上传文件，也不修改站点。

在同一任务里保留自己的部署步骤，然后加入以下验收步骤。将仓库变量 `WASM_URL` 设为最终模块地址，按项目调整示例中的 30 MB 上限。强制使用 Brotli 时加 `require-br: 'true'`。省略 `browser-only` 会比较两次 GET。静态分片要用浏览器加载器验收。

```yaml
- uses: alitrack/wasm-delivery@v0.2.0
  with:
    command: doctor
    url: ${{ vars.WASM_URL }}
    sha256: ${{ steps.wasm.outputs.sha256 }}
    max-bytes: '30000000'
    browser-only: 'true'
```

使用可信输入，运行器需具备 Bash 和 curl，doctor 要求 curl 7.83 或更高版本。可参考[股票站实测流程](.github/workflows/check-origin.yml)。

## 本地构建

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

## 线上回归检查

[五站检查](.github/workflows/check-sites.yml)在本仓库每周二北京时间 09:23 计划运行，也可手动触发。每个任务按浏览器常用的编码请求头完整下载一个资源，核对解码后的 SHA-256 和本地可信文件。五个 Pages 站点共 12 个固定地址，传输上限取已记录的 Gzip 响应体字节数上浮 2% 后向上取整，最高 30,000,000 字节。更新前请参阅[基线说明](docs/findings-log.md#live-sites)。检查只有读取权限，不会部署站点。

## 实测案例

[股票查询本地回放](examples/stocks-pilot.md)使用 158 MB 的 chDB 模块，Gzip 压缩后为 28.77 MB，Brotli 为 19.83 MB。仅对 WASM 限速 10 MB/s，四组冷启动从点击到表格出现的中位数由 4.07 秒降至 3.16 秒。刷新时两种方案的 WASM 下载量均为零。[原始记录](examples/stocks-pages.jsonl)

## 版本记录

- 0.2.0 增加 `doctor` 部署验收和组合式 GitHub Action。
- 0.1.0 提供 audit、pack、verify 和可选静态加载器。

## 许可

[MIT](LICENSE)。引擎和数据集另行提供。

## 同源缓存复用实验

[共享目录](examples/shared.mjs) · [Chrome 回放](.github/workflows/shared.yml) · [范围与回退](docs/findings-log.md#shared-pages)

手动回放使用独立浏览器配置，对比各项目原地址与按摘要共用的地址。测试保留现有站点配置。
