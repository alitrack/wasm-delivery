// Disposable benchmark origin. Only pinned assets are exposed, never a directory.
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {brotliDecompressSync} from 'node:zlib';
import assert from 'node:assert/strict';
const [file,license,port='0']=process.argv.slice(2);
const br=readFileSync(file), notice=readFileSync(license);
const hash=b=>createHash('sha256').update(b).digest('hex');
const sha='fd083009c21cf350490e41d7d4d7a602fc7331048407a440f4ffbce5ccec0f23';
assert.equal(hash(br),'e7e43905de5ec9b14b823b16b64d54acdc805c117e0789021aae52fa01ec93a7');
assert.equal(hash(brotliDecompressSync(br)),sha);
assert.equal(hash(notice),'8ac615b4d08ee7dd746a3e9ef5b249ea441c7a2be42eab0c94548d630cc618a2');
const path=`/sha256/${sha}/chdb.wasm`;
const server=createServer((req,res)=>{
  res.setHeader('Access-Control-Allow-Origin','*');
  res.setHeader('Timing-Allow-Origin','*');
  res.setHeader('Cross-Origin-Resource-Policy','cross-origin');
  res.setHeader('X-Content-Type-Options','nosniff');
  if(!['GET','HEAD'].includes(req.method)) return res.writeHead(405,{Allow:'GET, HEAD'}).end();
  if(req.url==='/LICENSE') return res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'}).end(notice);
  const binary=req.url===path+'.br.bin';
  if(!binary && req.url!==path) return res.writeHead(404).end();
  res.setHeader('Vary','Accept-Encoding');
  const offers=(req.headers['accept-encoding']||'').toLowerCase().split(',').map(x=>x.trim());
  const offer=offers.find(x=>/^br(?:\s*;|$)/.test(x))??offers.find(x=>/^\*(?:\s*;|$)/.test(x));
  console.log(JSON.stringify({binary,offers:offers.map(x=>['gzip','br','identity','deflate','zstd',''].includes(x)?x:'other')}));
  if(!binary && (!offer || !/^(br|\*)(?:\s*;\s*q\s*=\s*(?:1(?:\.0{0,3})?|0\.\d{1,3}))?$/.test(offer) || Number(offer.split('=')[1]??1)===0))
    return res.writeHead(406,{'Cache-Control':'no-store'}).end();
  console.log(JSON.stringify({method:req.method,encoding:'br',bytes:br.length}));
  res.writeHead(200,{...(binary?{'Content-Type':'application/octet-stream'}:{'Content-Type':'application/wasm','Content-Encoding':'br'}),'Content-Length':br.length,
    'Cache-Control':'public, max-age=31536000, immutable, no-transform','X-Wasm-Source':'pinned-br',
    'Link':'</LICENSE>; rel="license"','ETag':`"${hashBr}"`}).end(br);
});
const hashBr=hash(br);
server.listen(Number(port),'127.0.0.1',()=>console.log(`http://127.0.0.1:${server.address().port}${path}`));
