use serde_json::Value;
use std::{
    io::{BufRead, BufReader, Read, Write},
    net::TcpListener,
    process::Command,
};
const RAW: &[u8] = b"\0asm\x01\0\0\0";
const SHA: &str = "93a44bbb96c751218e4c00d479e4c14358122a389acca16205b1e4d0dc5f9476";
fn check(replies: Vec<(&'static str, Vec<u8>)>, args: &[&str], ok: bool) -> Value {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/x.wasm", listener.local_addr().unwrap());
    let thread = std::thread::spawn(move || {
        let mut offers = vec![];
        for (extra, body) in replies {
            let (mut s, _) = listener.accept().unwrap();
            let mut headers = BufReader::new(&s).lines().map(Result::unwrap);
            assert!(headers.next().unwrap().starts_with("GET /x.wasm "));
            for h in headers.take_while(|h| !h.is_empty()) {
                if let Some(v) = h.strip_prefix("Accept-Encoding: ") {
                    offers.push(v.to_owned());
                }
            }
            write!(s,"HTTP/1.1 200 OK\r\nContent-Type: application/wasm\r\n{extra}Transfer-Encoding: chunked\r\nConnection: close\r\n\r\n{:x}\r\n",body.len()).unwrap();
            s.write_all(&body).unwrap();
            s.write_all(b"\r\n0\r\n\r\n").unwrap();
        }
        offers
    });
    let o = Command::new(env!("CARGO_BIN_EXE_wasm-delivery"))
        .args(["doctor", &url, "--sha256", SHA])
        .args(args)
        .env("NO_PROXY", "127.0.0.1")
        .output()
        .unwrap();
    assert_eq!(o.status.success(), ok, "{:?}", o);
    let v: Value = serde_json::from_slice(&o.stdout).unwrap();
    assert_eq!(v["ok"], ok);
    let offers = thread.join().unwrap();
    assert_eq!(offers[0], "gzip, deflate, br, zstd");
    if offers.len() == 2 {
        assert_eq!(offers[1], "br");
    }
    v
}
fn br() -> Vec<u8> {
    let mut b = vec![];
    brotli::CompressorReader::new(RAW, 4096, 5, 22)
        .read_to_end(&mut b)
        .unwrap();
    b
}
const BR: &str = "Content-Encoding: br\r\n";
#[test]
fn chunked_brotli() {
    let b = br();
    let v = check(vec![(BR, b.clone()), (BR, b.clone())], &[], true);
    assert_eq!(v["checks"][0]["wire_bytes"], b.len());
    assert_eq!(v["checks"][1]["decoded_sha256"], SHA);
}

#[test]
fn catches_larger_negotiated_body() {
    let mut w = flate2::write::GzEncoder::new(vec![], flate2::Compression::fast());
    w.write_all(RAW).unwrap();
    let gz = w.finish().unwrap();
    let b = br();
    let delta = gz.len() - b.len();
    let v = check(
        vec![("Content-Encoding: gzip\r\n", gz), (BR, b)],
        &[],
        false,
    );
    assert_eq!(v["extra_bytes"], delta);
    assert_eq!(v["checks"][0]["decoded_sha256"], SHA);
}
#[test]
fn rejects_wrong_digest() {
    let v = check(vec![("", b"different".to_vec()), (BR, br())], &[], false);
    assert!(
        v["checks"][0]["error"]
            .as_str()
            .unwrap()
            .contains("mismatch")
    );
}
#[test]
fn rejects_corrupt_body() {
    let v = check(vec![(BR, vec![255; 8]), (BR, br())], &[], false);
    assert!(v["checks"][0]["error"].is_string());
    assert_eq!(v["checks"][1]["decoded_sha256"], SHA);
}
#[test]
fn require_br() {
    check(
        vec![("", RAW.to_vec()), (BR, br())],
        &["--require-br"],
        false,
    );
}
#[test]
fn cap() {
    let v = check(
        vec![("", RAW.to_vec()), (BR, br())],
        &["--max-bytes", "7"],
        false,
    );
    assert_eq!(v["checks"][0]["wire_bytes"], 8);
}
#[test]
fn unoffered_encoding() {
    check(
        vec![(BR, br()), ("Content-Encoding: gzip\r\n", vec![1])],
        &[],
        false,
    );
}
#[test]
fn browser_only() {
    let v = check(vec![(BR, br())], &["--browser-only", "--require-br"], true);
    assert_eq!(v["checks"].as_array().unwrap().len(), 1);
}
#[test]
fn rejects_duplicate_encoding() {
    check(
        vec![("Content-Encoding: br\r\nContent-Encoding: br\r\n", br())],
        &["--browser-only"],
        false,
    );
}
#[test]
fn rejects_trailing_bytes() {
    let mut b = br();
    b.extend([1; 65540]);
    check(vec![(BR, b)], &["--browser-only"], false);
}
#[test]
fn rejects_duplicate_mime() {
    check(
        vec![("Content-Type: text/html\r\n", RAW.to_vec())],
        &["--browser-only"],
        false,
    );
}
#[test]
fn file_scheme_is_rejected() {
    let o = Command::new(env!("CARGO_BIN_EXE_wasm-delivery"))
        .args([
            "doctor",
            "file:///non-existent.wasm",
            "--sha256",
            SHA,
            "--browser-only",
        ])
        .output()
        .unwrap();
    assert!(!o.status.success());
    let v: Value = serde_json::from_slice(&o.stdout).unwrap();
    assert!(
        v["checks"][0]["error"]
            .as_str()
            .unwrap()
            .contains("curl failed")
    );
}
