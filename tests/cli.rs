use std::{fs, path::Path, process::Command};
fn invoke(dir: &Path, args: &[&str]) -> bool {
    Command::new(env!("CARGO_BIN_EXE_wasm-delivery"))
        .current_dir(dir)
        .args(args)
        .status()
        .unwrap()
        .success()
}
fn fixture() -> tempfile::TempDir {
    let d = tempfile::tempdir().unwrap();
    fs::write(d.path().join("x.wasm"), b"\0asm\x01\0\0\0").unwrap();
    d
}
#[test]
fn http_package() {
    let d = fixture();
    let p = d.path();
    assert!(invoke(p, &["pack", "x.wasm", "out"]));
    for f in ["x.wasm", "x.wasm.gz", "x.wasm.br", "manifest.json"] {
        assert!(p.join("out").join(f).is_file(), "missing {f}");
    }
}
#[test]
fn limited() {
    let d = fixture();
    let p = d.path();
    assert!(invoke(
        p,
        &["pack", "x.wasm", "out", "--static", "--max-bytes", "4096"]
    ));
    assert!(p.join("out/loader.mjs").exists());
    assert!(!p.join("out/x.wasm").exists());
    assert!(!invoke(
        p,
        &["pack", "x.wasm", "bad", "--static", "--max-bytes", "1"]
    ));
    assert!(!p.join("bad").exists());
}
#[test]
fn tampering() {
    let d = fixture();
    let p = d.path();
    let check = || invoke(p, &["verify", "x.wasm", "out"]);
    assert!(invoke(p, &["pack", "x.wasm", "out"]));
    assert!(check());
    fs::write(p.join("out/x.wasm.gz"), b"bad").unwrap();
    assert!(!check());
}

#[test]
fn audit_local() {
    use std::{
        io::{Read, Write},
        net::TcpListener,
    };
    let s = TcpListener::bind("127.0.0.1:0").unwrap();
    let url = format!("http://{}/test.wasm", s.local_addr().unwrap());
    let t = std::thread::spawn(move || {
        for _ in 0..2 {
            let (mut sock, _) = s.accept().unwrap();
            let mut req = [0; 2048];
            let n = sock.read(&mut req).unwrap();
            let request = String::from_utf8_lossy(&req[..n]);
            let enc = if request.contains("identity") {
                "Content-Length: 800"
            } else {
                "Content-Encoding: gzip\r\nContent-Length: 300"
            };
            write!(sock,"HTTP/1.1 200 OK\r\nContent-Type: application/wasm\r\n{enc}\r\nVary: Accept-Encoding\r\nConnection: close\r\n\r\n").unwrap();
        }
    });
    let out = Command::new(env!("CARGO_BIN_EXE_wasm-delivery"))
        .args(["audit", &url])
        .env("NO_PROXY", "127.0.0.1")
        .output()
        .unwrap();
    assert!(out.status.success());
    let text = String::from_utf8(out.stdout).unwrap();
    assert!(text.contains("gzip") && text.contains("800") && text.contains("300"));
    t.join().unwrap();
}
#[test]
fn br_only() {
    let d = fixture();
    let p = d.path();
    assert!(invoke(
        p,
        &["pack", "x.wasm", "out", "--br-only", "--max-bytes", "4096"]
    ));
    assert!(p.join("out/x.wasm.br").exists());
    assert!(!p.join("out/x.wasm").exists());
    assert!(!p.join("out/x.wasm.gz").exists());
    assert!(invoke(p, &["verify", "x.wasm", "out", "--br-only"]));
}
#[test]
fn refuse_invalid_body() {
    let d = fixture();
    let p = d.path();
    fs::write(p.join("x.wasm"), b"\0asm\x01\0\0\0\xff").unwrap();
    assert!(!invoke(p, &["pack", "x.wasm", "out"]));
    assert!(!p.join("out").exists());
}
#[test]
fn refuses_overwrite_and_extra_files() {
    let d = fixture();
    let p = d.path();
    assert!(invoke(p, &["pack", "x.wasm", "out"]));
    assert!(!invoke(p, &["pack", "x.wasm", "out"]));
    fs::write(p.join("out/stale"), b"old").unwrap();
    assert!(!invoke(p, &["verify", "x.wasm", "out"]));
}
