import worker from '../examples/stocks-pages/_worker.js';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {brotliDecompressSync} from 'node:zlib';
import {createHash} from 'node:crypto';
const data=readFileSync(process.argv[2]);
const path='/vendor/st/chdb.wasm';
const original=globalThis.fetch;
let fallback=0;
globalThis.fetch=async(url,opts)=>{
  assert.equal(url,'https://alitrack.github.io/stocks-chdb-demo'+path);
  assert(!opts.headers.has('Cookie'));fallback++;return new Response(null,{status:204});
};
try{
 for(const [enc,method,variant,status] of [
  ['gzip, br','GET','ok',200],['br','HEAD','ok',200],['gzip','GET','ok',204],
  ['br;q=0','GET','ok',204],['br','GET','short',204],['br','GET','error',204],
  ['br','GET','range',204],['br','GET','chunked',200],['br','GET','corrupt',204],['br','GET','truncated',204],['br','POST','ok',405],['br','GET','cf',204]]){
  const headers={'Accept-Encoding':enc,Cookie:'test'};
  if(variant==='range')headers.Range='bytes=0-5';
  const req=new Request('https://example.org'+path,{headers,method});
  if(variant==='cf')req.cf={clientAcceptEncoding:'gzip'};
  const res=await worker.fetch(req,{ASSETS:{async fetch(url){
   assert.equal(url,'https://example.org/chdb.bin');
   if(variant==='error')throw Error('offline');
   if(variant==='chunked')return new Response(data);
   if(variant==='truncated')return new Response(data.subarray(1));
   if(variant==='corrupt'){const copy=Buffer.from(data);copy[0]^=1;return new Response(copy)}
   return new Response(data,{headers:{'Content-Length':String(variant==='short'?1:data.length)}});
  }}});
  assert.equal(res.status,status);
  if(status===200){
   assert.equal(res.headers.get('Content-Encoding'),'br');
   assert.equal(res.headers.get('Content-Type'),'application/wasm');
   if(method==='HEAD')assert.equal(res.body,null);
   else assert.equal(createHash('sha256').update(brotliDecompressSync(await res.arrayBuffer())).digest('hex'),'fd083009c21cf350490e41d7d4d7a602fc7331048407a440f4ffbce5ccec0f23');
  }
 }
 assert.equal(fallback,8);console.log('12 worker routing checks passed');
}finally{globalThis.fetch=original}