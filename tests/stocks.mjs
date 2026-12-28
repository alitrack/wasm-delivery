// node tests/stocks.mjs <stocks-chdb-demo> <gzip> <brotli> <new results.jsonl>
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {readFileSync as read, appendFileSync, writeFileSync, statSync, createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {brotliDecompressSync,gunzipSync} from 'node:zlib';
import {setTimeout as delay} from 'node:timers/promises';
import {once} from 'node:events';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const [repo,gz,br,out]=process.argv.slice(2);
const web=repo+'/web', wasm='/vendor/st/chdb.wasm';
const hash=b=>createHash('sha256').update(b).digest('hex');
const source=hash(read(web+wasm)), expected=JSON.parse(read(repo+'/tests/expected.json'))['00-q01.csv'];
const bodies={gzip:read(gz),br:read(br)};
assert.equal(hash(gunzipSync(bodies.gzip)),source);
assert.equal(hash(brotliDecompressSync(bodies.br)),source);
writeFileSync(out,'',{flag:'wx'});
let encoding,hits;
const server=createServer(async(req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path===wasm){
  const data=bodies[encoding];
  hits.push(req.headers['accept-encoding']);
  res.writeHead(200,{'Content-Type':'application/wasm','Content-Length':data.length,'Content-Encoding':encoding,'Cache-Control':'public,max-age=600','Vary':'Accept-Encoding'});
  const t=performance.now();
  for(let i=0;i<data.length&&!res.destroyed;i+=65536){
   const end=Math.min(i+65536,data.length);
   await delay(Math.max(0,t+end/10000-performance.now()));
   res.write(data.subarray(i,end));
  }
  res.end(); return;
 }
 const f=web+(path==='/'?'/index.html':path);
 if(!statSync(f,{throwIfNoEntry:false})?.isFile()){res.writeHead(404).end();return;}
 const types={html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',json:'application/json'};
 res.setHeader('Content-Type',types[f.split('.').pop()]||'application/octet-stream');
 createReadStream(f).pipe(res);
});
server.listen(0,'127.0.0.1');await once(server,'listening');
try{
 for(const [index,pair] of ['gzip br','br gzip','br gzip','gzip br'].entries())for(encoding of pair.split(' ')){
  const ctx=await chromium.launchPersistentContext('',{executablePath:process.env.CHROME});
  try{
   const page=ctx.pages()[0],errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   for(const phase of ['cold','warm']){
    hits=[];
    await page.goto(`http://127.0.0.1:${server.address().port}/?lang=en`);
    await page.waitForSelector('#q01 .run');
    const ms=await page.evaluate(async()=>{
     const result=document.querySelector('#q01 .result');
     const begin=performance.now();
     const done=new Promise(resolve=>{const observer=new MutationObserver(()=>{if(result.querySelector('table')){observer.disconnect();resolve(performance.now()-begin)}});observer.observe(result,{childList:true,subtree:true})});
     document.querySelector('#q01 .run').click();
     return Promise.race([done,new Promise((_,reject)=>setTimeout(()=>reject(Error(result.innerText.slice(0,150))),30000))]);
    });
    const download=page.waitForEvent('download');await page.click('#q01 .result button');
    const file=await (await download).path();
    const csv=hash(read(file));
    const {execFileSync}=await import('node:child_process');
    const digest=execFileSync('python3',['-B','-c','from verify import digest,Path,sys; print(digest(Path(sys.argv[1])))',file],{cwd:repo+'/tests',encoding:'utf8'}).trim();
    assert.equal(digest,expected);
    assert.equal(await page.locator('#q01 tbody tr').count(),1931);
    assert.deepEqual(errors,[]);assert.equal(hits.length,phase==='cold'?1:0);
    if(hits.length)assert(hits[0].split(/, */).includes(encoding));
    const row={index,encoding,phase,ms,bytes:hits.length*bodies[encoding].length,source,csv,browser:ctx.browser()?.version()};
    appendFileSync(out,JSON.stringify(row)+'\n');console.log(index,encoding,phase,ms);
   }
  }finally{await ctx.close()}
 }
}finally{server.close()}
