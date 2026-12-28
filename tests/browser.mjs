import {createServer} from 'node:http';
import {readFileSync as read, readdirSync} from 'node:fs';
import {brotliDecompressSync,gunzipSync} from 'node:zlib';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const [vendor,root]=process.argv.slice(2);
const assets=new Map(), names=['duckdb-eh.wasm','chdb.wasm'];
for(const f of readdirSync(vendor,{recursive:true}).filter(f=>/\.m?js$/.test(f)))assets.set('/vendor/'+f, vendor+'/'+f);
for(const n of names){
  const dir=root+'/'+n+'-http/'+n;
  const raw=read(vendor+'/'+(n===names[1]?'st/':'')+n);
  assert.ok(raw.equals(read(dir)) && raw.equals(brotliDecompressSync(read(dir+'.br'))) && raw.equals(gunzipSync(read(dir+'.gz'))));
  for(const enc of ['br','gz'])assets.set('/'+enc+'/'+n,dir+'.'+enc);
  for(const f of readdirSync(root+'/'+n+'-static')) assets.set('/'+n+'-static/'+f,root+'/'+n+'-static/'+f);
}
let hits=[];
const server=createServer((req,res)=>{
  const p=req.url;
  if(p==='/'){res.setHeader('Content-Type','text/html');res.end('<link rel="icon" href="data:,">');return;}
  if(!assets.has(p)){res.writeHead(404).end();return;}
  const wasm=p.endsWith('.wasm'),part=p.endsWith('.part');
  if(wasm||part)hits.push(p);
  res.setHeader('Content-Type',wasm?'application/wasm':part?'application/octet-stream':'text/javascript');
  if(wasm)res.setHeader('Content-Encoding',p.startsWith('/br/')?'br':'gzip');
  res.end(read(assets.get(p)));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROME});
try{
 for(const name of names){
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  let cold;
  for(const mode of ['br','gz','cold','warm','repair']){
   hits=[];await page.goto('http://127.0.0.1:'+server.address().port);
   if(mode==='repair')await page.evaluate(async()=>{const c=await caches.open('wasm-delivery-v1');await c.put((await c.keys())[0],new Response('bad'))});
   const value=await page.evaluate(async({name,mode})=>{
    const url=p=>new URL(p,location.href).href;
    const start=async wasmUrl=>{
     if(name==='chdb.wasm'){
      const {AsyncChdb}=await import('/vendor/index.js');
      const ch=await AsyncChdb.create({moduleUrl:url('/vendor/st/chdb.mjs'),wasmUrl});
      try{return (await ch.query('SELECT sum(number) FROM numbers(100)','TSV')).text().trim()}finally{await ch.terminate()}
     }
     const d=await import('/vendor/duckdb-wasm.esm.js');
     const db=new d.AsyncDuckDB({log(){}},new Worker('/vendor/duckdb-browser-eh.worker.js'));
     try{await db.instantiate(wasmUrl);const c=await db.connect();return String((await c.query('SELECT sum(i)::INTEGER AS n FROM range(100) t(i)')).get(0).n)}finally{await db.terminate()}
    };
    if(['br','gz'].includes(mode))return start(url('/'+mode+'/'+name));
    return (await import('/'+name+'-static/loader.mjs')).withWasm(start);
   },{name,mode});
   console.log(name,mode,value,hits.length);assert.equal(value,'4950');assert.deepEqual(errors,[]);
   if(mode==='cold'){
     cold=[...hits];assert.deepEqual([...hits].sort(),[...assets.keys()].filter(x=>x.startsWith('/'+name+'-static/')&&x.endsWith('.part')).sort());
   }else assert.deepEqual(hits,mode==='warm'?[]:mode==='repair'?[cold[0]]:['/'+mode+'/'+name]);
  }
  await page.close();
 }
}finally{await browser.close();server.close()}
