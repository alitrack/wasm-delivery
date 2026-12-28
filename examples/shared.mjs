export const catalog = {
  "parquet": {
    "sha256": "22765c8f7dc741cda2b571a66ac7bb355295d7d69a6c37e5315b265672984f55",
    "integrity": "sha256-InZcj33HQc2itXGmase7NVKV19aabDflMVsmVnKYT1U=",
    "sources": [
      "/duckdb-chdb-lab/extensions/v1.4.3/wasm_eh/parquet.duckdb_extension.wasm",
      "/stocks-parquet-demo/extensions/v1.4.3/wasm_eh/parquet.duckdb_extension.wasm"
    ]
  },
  "duckdbEH": {
    "sha256": "4c221bfa59c11f24dbd750e70c90b9252eca6eec5633936e6a2ec766e55fd879",
    "integrity": "sha256-TCIb+lnBHyTb11DnDJC5JS7KbuxWM5Nuai7HZuVf2Hk=",
    "sources": [
      "/duckdb-chdb-lab/vendor/duckdb-eh.wasm",
      "/stocks-parquet-demo/vendor/duckdb-eh.wasm",
      "/stocks-vortex-demo/vendor/duckdb-eh.wasm"
    ]
  },
  "chdb": {
    "sha256": "fd083009c21cf350490e41d7d4d7a602fc7331048407a440f4ffbce5ccec0f23",
    "integrity": "sha256-/QgwCcIc81BJDkHX1NemAvxzMQSEB6RA9P+85czsDyM=",
    "sources": [
      "/duckdb-chdb-lab/vendor/st/chdb.wasm",
      "/stocks-chdb-demo/vendor/st/chdb.wasm"
    ]
  }
};

// The query isolates browser cache versions. Only integrity authenticates the bytes.
export async function sharedFetch(name, sourceIndex, origin = location.origin) {
  const asset = Object.hasOwn(catalog, name) && catalog[name];
  if (!asset || !Number.isInteger(sourceIndex) || !asset.sources[sourceIndex]) {
    throw new TypeError('Unknown shared asset or fallback');
  }
  const primary = asset.sources[0] + '?sha256=' + asset.sha256;
  const fallback = asset.sources[sourceIndex];
  const failures = [];
  for (const path of [primary, fallback]) {
    try {
      const response = await fetch(new URL(path, origin).href, {
        integrity: asset.integrity, cache: path === primary ? 'default' : 'reload',
        redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(120000)
      });
      if (response.status === 200 && /^application\/wasm(?:;|$)/i.test(response.headers.get('Content-Type'))) {
        return response;
      }
      await response.body?.cancel();
      throw new Error(`Invalid WASM response at ${path} (${response.status})`);
    } catch (error) {
      failures.push(error);
    }
  }
  throw new AggregateError(failures, `No verified source for ${name}`);
}
