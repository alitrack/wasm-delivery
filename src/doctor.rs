use crate::{Digest, Result, Sha256, Value, json};
use std::{
    fs::File,
    io::{BufReader, Read},
    process::Command,
};

#[derive(clap::Args)]
pub struct Options {
    url: String,
    /// Trusted SHA-256 of the uncompressed WASM
    #[arg(long)]
    sha256: String,
    /// Require Brotli on every response
    #[arg(long)]
    require_br: bool,
    /// Reject encoded bodies larger than this many bytes
    #[arg(long)]
    max_bytes: Option<std::num::NonZeroU64>,
    /// Only send the Chromium-style offer, skipping the comparison GET
    #[arg(long)]
    browser_only: bool,
}
fn digest(mut input: impl Read) -> Result<(u64, String)> {
    let mut state = Sha256::new();
    let mut buf = [0; 65536];
    let mut n = 0u64;
    loop {
        let count = input.read(&mut buf)?;
        if count == 0 {
            break;
        }
        n += count as u64;
        if n > 1 << 30 {
            return Err("decoded body exceeds 1 GiB".into());
        }
        state.update(&buf[..count]);
    }
    Ok((n, format!("{:x}", state.finalize())))
}
fn probe(o: &Options, offer: &str, row: &mut Value) -> Result<()> {
    let dir = tempfile::tempdir()?;
    let path = dir.path().join("body");
    // Omit --compressed so the file holds exactly the encoded response body.
    let out = Command::new("curl")
        .args([
            "-q",
            "--globoff",
            "--proto",
            "=http,https",
            "-sS",
            "--connect-timeout",
            "10",
            "--max-time",
            "120",
            "--max-filesize",
            "1073741824",
            "-H",
            &format!("Accept-Encoding: {offer}"),
            "-w",
            "%{response_code}\n%{header_json}",
            "-o",
        ])
        .arg(&path)
        .arg("--")
        .arg(&o.url)
        .output()?;
    if !out.status.success() {
        return Err(format!("curl failed ({})", out.status).into());
    }
    let stdout = String::from_utf8_lossy(&out.stdout);
    let (status, headers) = stdout.split_once('\n').ok_or("curl 7.83+ required")?;
    row["status"] = json!(status.trim());
    if status.trim() != "200" {
        return Err("expected HTTP 200".into());
    }
    let h: Value = serde_json::from_str(headers.trim())?;
    let header = |key: &str| {
        h[key]
            .as_array()
            .and_then(|a| if a.len() == 1 { a[0].as_str() } else { None })
    };
    let encoding = if h.get("content-encoding").is_some() {
        header("content-encoding")
            .ok_or("ambiguous encoding")?
            .to_ascii_lowercase()
    } else {
        "identity".into()
    };
    row["encoding"] = json!(encoding);
    let file = File::open(path)?;
    let len = file.metadata()?.len();
    row["wire_bytes"] = json!(len);
    if len > 1 << 30 {
        return Err("encoded body exceeds 1 GiB".into());
    }
    if !header("content-type").is_some_and(|s| s.eq_ignore_ascii_case("application/wasm")) {
        return Err("expected application/wasm".into());
    }
    if encoding != "identity" && !offer.split(", ").any(|item| item == encoding) {
        return Err("encoding was not offered".into());
    }
    let input = BufReader::new(file);
    let (n, sha) = match encoding.as_str() {
        "br" => {
            let mut source = input;
            let mut decoder = brotli::Decompressor::new(&mut source, 65536);
            let result = digest(&mut decoder)?;
            // A second read after EOF surfaces any trailing bytes buffered by this decoder.
            let mut byte = [0];
            if decoder.read(&mut byte)? != 0 || source.read(&mut byte)? != 0 {
                return Err("trailing Brotli data".into());
            }
            result
        }
        "gzip" => digest(flate2::read::MultiGzDecoder::new(input))?,
        "identity" => digest(input)?,
        _ => return Err("unsupported or stacked encoding".into()),
    };
    row["decoded_bytes"] = json!(n);
    row["decoded_sha256"] = json!(sha);
    if !sha.eq_ignore_ascii_case(&o.sha256) {
        return Err("decoded SHA-256 mismatch".into());
    }
    if o.require_br && encoding != "br" {
        return Err("Brotli required".into());
    }
    if o.max_bytes.is_some_and(|cap| len > cap.get()) {
        return Err("encoded body exceeds --max-bytes".into());
    }
    Ok(())
}
pub fn run(o: Options) -> Result<()> {
    if o.sha256.len() != 64 || !o.sha256.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("expected 64 hexadecimal SHA-256 digits".into());
    }
    let mut checks = vec![];
    let mut ok = true;
    for offer in ["gzip, deflate, br, zstd", "br"] {
        let mut row = json!({"accept_encoding":offer});
        if let Err(e) = probe(&o, offer, &mut row) {
            ok = false;
            row["error"] = json!(e.to_string());
        }
        checks.push(row);
        if o.browser_only {
            break;
        }
    }
    let mut report = json!({});
    if let [mixed, single] = checks.as_slice()
        && mixed["decoded_sha256"].as_str().is_some()
        && mixed["decoded_sha256"] == single["decoded_sha256"]
        && single["encoding"] == "br"
    {
        let extra = mixed["wire_bytes"]
            .as_u64()
            .unwrap()
            .saturating_sub(single["wire_bytes"].as_u64().unwrap());
        report["extra_bytes"] = json!(extra);
        if extra > 0 {
            ok = false;
            report["error"] = json!("negotiated body larger than Brotli for identical content");
        }
    }
    report["ok"] = json!(ok);
    report["checks"] = json!(checks);
    println!("{}", serde_json::to_string_pretty(&report)?);
    if !ok {
        return Err("delivery check failed".into());
    }
    Ok(())
}
