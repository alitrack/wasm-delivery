use std::{fs, io::Read};
fn main() {
    let b = fs::read(std::env::args().nth(1).unwrap()).unwrap();
    for (q, buf) in [(6, 4194304), (7, 65536), (9, 65536)] {
        let mut out = vec![];
        brotli::CompressorReader::new(b.as_slice(), buf, q, 22)
            .read_to_end(&mut out)
            .unwrap();
        println!("{q} {buf} {}", out.len());
    }
}
