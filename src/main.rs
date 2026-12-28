mod doctor;
use clap::Parser;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use std::{
    collections::BTreeMap,
    fs,
    io::{Read, Write},
    path::{Path, PathBuf},
};
type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
type Files = BTreeMap<String, Vec<u8>>;
#[derive(Parser)]
#[command(version, about = "Prepare and check browser WASM assets")]
enum Cli {
    /// GET actual representations and check decoded SHA-256 and delivery policy
    Doctor(doctor::Options),
    /// Compare negotiated and identity response headers using curl
    Audit { url: String },
    /// Create a new release directory
    Pack(Options),
    /// Regenerate expected bytes in memory and check a release read-only
    Verify(Options),
}
#[derive(clap::Args)]
struct Options {
    input: PathBuf,
    out: PathBuf,
    /// Emit gzip parts and an ES module for limited static hosts
    #[arg(long = "static")]
    split: bool,
    /// Emit just the Brotli representation and manifest for a configured origin
    #[arg(long, conflicts_with = "split")]
    br_only: bool,
    /// Maximum size in bytes of any emitted file
    #[arg(long)]
    max_bytes: Option<std::num::NonZeroUsize>,
}
fn hash(data: &[u8]) -> String {
    format!("{:x}", Sha256::digest(data))
}
fn gzip(raw: &[u8]) -> Result<Vec<u8>> {
    let mut w = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::new(6));
    w.write_all(raw)?;
    Ok(w.finish()?)
}
fn http(name: &str, raw: Vec<u8>, br_only: bool) -> Result<Files> {
    let mut br = vec![];
    brotli::CompressorReader::new(raw.as_slice(), 65536, 9, 22).read_to_end(&mut br)?;
    if br_only {
        return Ok(BTreeMap::from([(format!("{name}.br"), br)]));
    }
    Ok(BTreeMap::from([
        (format!("{name}.br"), br),
        (format!("{name}.gz"), gzip(&raw)?),
        (name.into(), raw),
    ]))
}
fn chunks(raw: &[u8], limit: usize) -> Result<Files> {
    use base64::{Engine, engine::general_purpose::STANDARD};
    let mut files = Files::new();
    let mut parts = vec![];
    if limit < include_bytes!("loader.mjs").len() {
        return Err("limit below loader size".into());
    }
    let mut offset = 0;
    while offset < raw.len() {
        let mut len = (raw.len() - offset).min(8 * 1024 * 1024).min(limit);
        let data = loop {
            let b = gzip(&raw[offset..offset + len])?;
            if b.len() <= limit {
                break b;
            }
            len /= 2;
            if len == 0 {
                return Err("part exceeds limit".into());
            }
        };
        let file = format!("{}.part", hash(&data));
        parts.push(
            json!({"file":file,"size":data.len(),"digest":STANDARD.encode(Sha256::digest(&data))}),
        );
        files.insert(file, data);
        offset += len;
        if parts.len() > limit / 128 {
            return Err("loader exceeds limit".into());
        }
    }
    files.insert(
        "loader.mjs".into(),
        format!(
            "const parts = {};\n{}",
            serde_json::to_string(&parts)?,
            include_str!("loader.mjs")
        )
        .into_bytes(),
    );
    Ok(files)
}
fn build(o: &Options) -> Result<Files> {
    let input = &o.input;
    let limit = o.max_bytes.map_or(usize::MAX, |n| n.get());
    let name = input
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or("expected UTF-8 filename")?;
    let raw = fs::read(input)?;
    if !name.ends_with(".wasm") || !raw.starts_with(b"\0asm\x01\0\0\0") {
        return Err("expected a core .wasm file".into());
    }
    // Older Emscripten EH builds still use the original try/catch opcodes.
    let features =
        wasmparser::WasmFeatures::default() | wasmparser::WasmFeatures::LEGACY_EXCEPTIONS;
    wasmparser::Validator::new_with_features(features).validate_all(&raw)?;
    let mut meta = json!({"schema":1,"name":name,"source_sha256":hash(&raw),"bytes":raw.len()});
    let mut files = if o.split {
        chunks(&raw, limit)?
    } else {
        http(name, raw, o.br_only)?
    };
    meta["mode"] = json!(if o.split {
        "static"
    } else if o.br_only {
        "br-only"
    } else {
        "http"
    });
    meta["files"] = Value::Object(
        files
            .iter()
            .map(|(n, b)| (n.clone(), json!({"bytes":b.len(),"sha256":hash(b)})))
            .collect(),
    );
    files.insert("manifest.json".into(), serde_json::to_vec_pretty(&meta)?);
    for (name, b) in &files {
        if b.len() > limit {
            return Err(
                format!("{name} exceeds {limit} bytes, try --static or raise the cap").into(),
            );
        }
    }
    Ok(files)
}
fn publish(out: &Path, files: Files) -> Result<()> {
    if out.try_exists()? {
        return Err("choose a fresh output directory".into());
    }
    let parent = out
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .unwrap_or(Path::new("."));
    let stage = tempfile::tempdir_in(parent)?;
    for (n, b) in &files {
        fs::write(stage.path().join(n), b)?;
    }
    fs::rename(stage.path(), out)?;
    println!("{}", std::str::from_utf8(&files["manifest.json"])?);
    Ok(())
}
fn verify(o: &Options) -> Result<()> {
    let mut expected = build(o)?;
    for entry in fs::read_dir(&o.out)? {
        let e = entry?;
        let name = e
            .file_name()
            .into_string()
            .map_err(|_| "invalid filename")?;
        let bytes = expected
            .remove(&name)
            .ok_or_else(|| format!("unexpected {name}"))?;
        if !e.file_type()?.is_file()
            || e.metadata()?.len() != bytes.len() as u64
            || fs::read(e.path())? != bytes
        {
            return Err(format!("mismatch in {name}").into());
        }
    }
    if let Some(n) = expected.keys().next() {
        return Err(format!("missing {n}").into());
    }
    println!("verified {}", o.out.display());
    Ok(())
}
fn main() -> Result<()> {
    match Cli::parse() {
        Cli::Doctor(o) => doctor::run(o),
        Cli::Audit { url } => audit(&url),
        Cli::Pack(o) => publish(&o.out, build(&o)?),
        Cli::Verify(o) => verify(&o),
    }
}

fn head(url: &str, encoding: &str) -> Result<Value> {
    let out = std::process::Command::new("curl")
        .args([
            "-q",
            "--globoff",
            "--proto",
            "=http,https",
            "-sSI",
            "--connect-timeout",
            "6",
            "--max-time",
            "20",
            "--retry",
            "1",
            "--retry-all-errors",
            "-H",
            &format!("Accept-Encoding: {encoding}"),
            "--",
            url,
        ])
        .output()?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).into_owned().into());
    }
    let text = String::from_utf8_lossy(&out.stdout).replace("\r\n", "\n");
    let mut lines = text
        .trim()
        .rsplit("\n\n")
        .next()
        .unwrap_or_default()
        .lines();
    let status = lines.next().ok_or("empty HTTP response")?;
    if status.split_whitespace().nth(1) != Some("200") {
        return Err(status.to_string().into());
    }
    let h: BTreeMap<_, _> = lines
        .filter_map(|l| l.split_once(':'))
        .map(|(k, v)| (k.to_ascii_lowercase(), v.trim()))
        .collect();
    if !h
        .get("content-type")
        .is_some_and(|s| s.eq_ignore_ascii_case("application/wasm"))
    {
        return Err("expected application/wasm".into());
    }
    Ok(
        json!({"encoding":h.get("content-encoding").copied().unwrap_or("identity").to_ascii_lowercase(),"bytes":h.get("content-length").and_then(|v|v.parse::<u64>().ok()),"vary":h.get("vary"),"cache":h.get("cache-control")}),
    )
}
fn audit(url: &str) -> Result<()> {
    let native = head(url, "br, gzip")?;
    let identity = head(url, "identity")?;
    if identity["encoding"] != "identity" {
        return Err("host ignored identity request".into());
    }
    let advice = match native["encoding"].as_str() {
        Some("br") => "keep native Brotli",
        Some("gzip") => "keep native gzip and benchmark Brotli",
        Some("identity") => "enable HTTP compression or use --static",
        _ => return Err("unsupported response encoding".into()),
    };
    println!(
        "{}",
        serde_json::to_string_pretty(
            &json!({"native":native,"identity":identity,"advice":advice})
        )?
    );
    Ok(())
}
