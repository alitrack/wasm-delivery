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
        if (data.status === 200 && !data.headers.has('Content-Encoding') && Number(data.headers.get('Content-Length')) === size) {
          return new Response(request.method === 'HEAD' ? null : data.body, {
            encodeBody:'manual', headers:{'Content-Type':'application/wasm','Content-Encoding':'br',
              'Vary':'Accept-Encoding','Cache-Control':'public, max-age=600, no-transform','Content-Length':String(size)}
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
