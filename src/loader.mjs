// The build embeds a trusted, ordered list of compressed assets.
async function valid(bytes, part) {
  if (!bytes || bytes.byteLength !== part.size) return false;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return btoa(String.fromCharCode(...digest)) === part.digest;
}

async function read(cache, part) {
  const url = new URL(part.file, import.meta.url);
  if (cache) {
    try {
      const response = await cache.match(url);
      if (response) {
        const data = await response.arrayBuffer();
        if (await valid(data, part)) return [data, true];
        await cache.delete(url);
      }
    } catch { /* A denied cache must not block network recovery. */ }
  }
  const response = await fetch(url, {cache:'no-store', integrity:`sha256-${part.digest}`});
  if (!response.ok) throw Error(`HTTP ${response.status}`);
  const data = await response.arrayBuffer();
  if (!await valid(data, part)) throw Error('invalid compressed bytes');
  try { await cache?.put(url, new Response(data)); } catch { /* optional storage */ }
  return [data, false];
}

export async function withWasm(start, progress = () => {}) {
  let cache, ready = 0, reused = 0;
  try { cache = await caches.open('wasm-delivery-v1'); } catch { /* optional */ }
  const total = parts.reduce((n,p) => n+p.size, 0);
  const chunks = [];
  for (const part of parts) {
    try {
      const [bytes, hit] = await read(cache, part);
      const stream = new Response(bytes).body.pipeThrough(new DecompressionStream('gzip'));
      chunks.push(await new Response(stream).blob());
      ready += part.size;
      if (hit) reused += part.size;
      progress({ready, reused, total});
    } catch (err) { throw Error(`${part.file} ${err.message}`, {cause:err}); }
  }
  const url = URL.createObjectURL(new Blob(chunks, {type:'application/wasm'}));
  try { return await start(url); } finally { URL.revokeObjectURL(url); }
}
