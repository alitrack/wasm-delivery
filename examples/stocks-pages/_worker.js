// Cloudflare Pages advanced mode. Use a separate preview project only.
const origin = 'https://alitrack.github.io/stocks-chdb-demo';
const asset = '/vendor/st/chdb.wasm';
const size = 19830032;
export default {
  async fetch(request, env) {
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, {status:405});
    const url = new URL(request.url);
    const path = url.pathname;
    const accepts = request.cf?.clientAcceptEncoding ?? request.headers.get('Accept-Encoding') ?? '';
    const br = accepts.split(',').some(x => /^br(?:\s*;\s*q=(?:1(?:\.0{0,3})?|0\.(?!0{1,3}$)\d{1,3}))?$/i.test(x.trim()));
    if (path === asset && br && !request.headers.has('Range')) {
      try {
        const data = await env.ASSETS.fetch(new URL('/chdb.bin', url).href);
        if (data.status === 200 && !data.headers.has('Content-Encoding') && (!data.headers.has('Content-Length') || Number(data.headers.get('Content-Length')) === size)) {
          // Pages can stream assets without a length. Verify the pinned representation.
          const bytes = await data.arrayBuffer();
          if (bytes.byteLength !== size) throw Error('Unexpected asset size');
          const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
          const hex = Array.from(digest, x => x.toString(16).padStart(2,'0')).join('');
          if (hex !== 'e7e43905de5ec9b14b823b16b64d54acdc805c117e0789021aae52fa01ec93a7') throw Error('Unexpected asset digest');
          return new Response(request.method === 'HEAD' ? null : bytes, {
            encodeBody:'manual', headers:{'Content-Type':'application/wasm','Content-Encoding':'br',
              'X-Wasm-Source':'pinned-br','Vary':'Accept-Encoding','Cache-Control':'public, max-age=600, no-transform','Content-Length':String(size)}
          });
        }
      } catch { /* Use the original site if the preview asset is unavailable. */ }
    }
    // Fixed origin. Do not send browser credentials or cookies upstream.
    const headers = new Headers();
    for (const k of ['Range','Accept-Encoding']) if (request.headers.has(k)) headers.set(k,request.headers.get(k));
    return fetch(origin + path + url.search, {method:request.method, headers, redirect:'manual'});
  }
};