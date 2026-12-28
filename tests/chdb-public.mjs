// Usage: node tests/chdb-public.mjs <stock web> <lab web> <baseline URL> <pilot URL> <new JSONL> [pairs]
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {readFileSync as read,appendFileSync,writeFileSync,statSync,createReadStream} from 'node:fs';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const [stock,lab,gzip,br,out,pairs='4']=process.argv.slice(2);
const sha='fd083009c21cf350490e41d7d4d7a602fc7331048407a440f4ffbce5ccec0f23';
const integrity='sha256-'+Buffer.from(sha,'hex').toString('base64');
const csv='ad6b143846ab281714b0a4a8e523d5fc302ecd75b3fd0e764dc295d77ce7a442';
const urls={gzip,br};
assert([1,4].includes(+pairs));
writeFileSync(out,'',{flag:'wx'});
let mode;
const server=createServer((req,res)=>{
 const path=new URL(req.url,'http://localhost').pathname;
 if(path==='/favicon.ico')return res.writeHead(204).end();
 const m=path.match(/^\/(stock|lab)\/(.*)$/);
 if(!m)return res.writeHead(404).end();
 const decoder=m[2].match(/^vendor\/(brotli_wasm(?:_bg\.wasm|\.js))$/);
 const file=decoder?process.env.DECODER+'/'+decoder[1]:(m[1]==='stock'?stock:lab)+'/'+(m[2]||'index.html');
 if(!statSync(file,{throwIfNoEntry:false})?.isFile())return res.writeHead(404).end();
 res.setHeader('Cache-Control',decoder?'public,max-age=600':'no-store');
 res.setHeader('Content-Type',({html:'text/html',js:'text/javascript',mjs:'text/javascript',css:'text/css',json:'application/json',wasm:'application/wasm'})[file.split('.').pop()]||'application/octet-stream');
 if(m[2]==='vendor/worker.js'){
   // Instrument the identical pinned chDB worker in both local checkouts. Keep browser caching enabled.
   const script=read(file,'utf8').replace('const resp = await fetch(url);',`
    const options={integrity:${JSON.stringify(integrity)},signal:AbortSignal.timeout(120000)};
    const target=${JSON.stringify(mode==='fallback'?br+'/missing':urls[mode])};
    let resp;
    if(target!==${JSON.stringify(gzip)}){
      try {
        const [packed,codec]=await Promise.all([fetch(target,{integrity:'sha256-5+Q5Bd5eybFLgjsWtk1UrNyAXBF+B4kCGq5S+gHsk6c=',signal:options.signal}),import('./brotli_wasm.js').then(async m=>{await m.default();return m})]);
        if(!packed.ok)throw Error('Missing packed asset');
        const bytes=new Uint8Array(await packed.arrayBuffer());
        const start=performance.now();const decoded=codec.decompress(bytes);const decodeMs=performance.now()-start;
        if(decoded.length!==158095894 || 'sha256-'+btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',decoded))))!==options.integrity)throw Error('Decoded hash mismatch');
        const entry=performance.getEntriesByName(packed.url).at(-1);
        console.log('PILOT '+JSON.stringify({url:packed.url,decoded:decoded.length,encoded:entry?.encodedBodySize,transfer:entry?.transferSize,decodeMs,codecBytes:performance.getEntriesByType('resource').filter(e=>e.name.includes('/brotli_wasm')).reduce((n,e)=>n+e.transferSize,0)}));
        return decoded;
      }catch(e){console.warn('Packed asset failed',String(e))}
    }
    resp=await fetch(${JSON.stringify(gzip)},{integrity:options.integrity,signal:AbortSignal.timeout(120000)});
   `).replace('return out;\n}\nasync function init',`const entry=performance.getEntriesByName(resp.url).at(-1);
    console.log('PILOT '+JSON.stringify({url:resp.url,decoded:loaded,encoded:entry?.encodedBodySize,transfer:entry?.transferSize}));
    return out;\n}\nasync function init`);
   return res.end(script);
 }
 createReadStream(file).pipe(res);
});
server.listen(0,'127.0.0.1');await once(server,'listening');
const home=`http://127.0.0.1:${server.address().port}`;
try{
 for(const [index,order] of ['gzip br','br gzip','br gzip','gzip br','fallback'].entries()){
  if(index>=+pairs&&index!==4)continue;
  for(mode of order.split(' ')){
   const ctx=await chromium.launchPersistentContext('',{executablePath:process.env.CHROME});
   try{
    const p=ctx.pages()[0],errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('console',m=>{if(m.type()==='error'&&!m.location().url.endsWith('/missing'))errors.push(m.text())});
    for(const phase of mode==='fallback'?['recovery']:mode==='br'&&index===0?['cold','warm','lab','partition']:['cold','warm']){
     const second=['lab','partition'].includes(phase);
     const address=phase==='partition'?home.replace('127.0.0.1','localhost'):home;
     const reports=[],headers=[];
     const log=m=>{if(m.text().startsWith('PILOT '))reports.push(JSON.parse(m.text().slice(6)))};
     const response=r=>{if(Object.values(urls).includes(r.url()))headers.push(r.headers()['content-encoding']||'identity')};
     p.on('console',log);p.on('response',response);
     let ms,result;
     if(second){
      await p.goto(address+'/lab/engine.js');
      result=await p.evaluate(async()=>{
       const {start}=await import('./engine.js');const db=await start();
       try{return (await db.clients[1].query('SELECT sum(number) FROM numbers(100)','TSV')).text().trim()}
       finally{await db.close()}
      });assert.equal(result,'4950');
     }else{
      await p.goto(home+'/stock/?lang=en');await p.waitForSelector('#q01 .run');
      ms=await p.evaluate(async()=>{
       const el=document.querySelector('#q01 .result'),begin=performance.now();
       const done=new Promise(resolve=>{const o=new MutationObserver(()=>{if(el.querySelector('table')){o.disconnect();resolve(performance.now()-begin)}});o.observe(el,{childList:true,subtree:true})});
       document.querySelector('#q01 .run').click();
       return Promise.race([done,new Promise((_,reject)=>setTimeout(()=>reject(Error(el.innerText.slice(0,180))),255000))]);
      });
      assert.equal(await p.locator('#q01 tbody tr').count(),1931);
      const save=p.waitForEvent('download');await p.click('#q01 .result button');
      result=createHash('sha256').update(read(await (await save).path())).digest('hex');assert.equal(result,csv);
     }
     p.off('console',log);p.off('response',response);
     assert.deepEqual(errors,[]);assert.equal(reports.length,1);
     const report=reports[0];assert.equal(report.decoded,158095894);
     const expected=mode==='fallback'?'gzip':mode;
     assert.equal(report.url,urls[expected]);assert.deepEqual(headers,[expected==='br'?'identity':'gzip']);
     if(mode==='br'){
       assert.equal(report.encoded,19830032);
       if(phase==='cold')assert(report.transfer>0);
     }
     const row={index,phase,mode,ms,result,browser:ctx.browser()?.version(),encoding:headers[0],decoded:report.decoded,
       ...(mode==='br'?{encoded:report.encoded,transfer:report.transfer,decodeMs:report.decodeMs,codecBytes:report.codecBytes}:{})};
     console.log(JSON.stringify(row));appendFileSync(out,JSON.stringify(row)+'\n');
    }
   }finally{await ctx.close()}
  }
 }
}finally{server.close()}
