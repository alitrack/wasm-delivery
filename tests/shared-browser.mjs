// Pass a workspace with <site>/web for loopback, or --live for the public Pages origin.
import {createServer} from 'node:http';
import {createRequire} from 'node:module';
import {readFileSync,existsSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {catalog} from '../examples/shared.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const root=process.argv[2],live=root==='--live';
assert(root);
const source=readFileSync(new URL('../examples/shared.mjs',import.meta.url),'utf8');
let hits=0, origin='https://alitrack.github.io';
const server=createServer((req,res)=>{
 const url=new URL(req.url,origin);
 const [,site,...parts]=url.pathname.split('/');
 const file=`${root}/${site}/web/${parts.join('/')}`;
 if(url.pathname==='/favicon.ico')return res.writeHead(204).end();
 if(!existsSync(file)||!parts.at(-1))return res.writeHead(404).end();
 if(file.endsWith('.wasm')){
  hits++;
  const bytes=gzipSync(readFileSync(file),{level:1});
  return res.writeHead(200,{'Content-Type':'application/wasm','Content-Encoding':'gzip',
    'Content-Length':bytes.length,'Cache-Control':'public,max-age=600'}).end(bytes);
 }
 res.writeHead(200,{'Content-Type':'text/javascript'}).end(readFileSync(file));
});
if(!live){server.listen(0,'127.0.0.1');await once(server,'listening');origin=`http://127.0.0.1:${server.address().port}`}
let ctx;
try {
 for(const shared of [false,true]){
 ctx=await chromium.launchPersistentContext('',{executablePath:process.env.CHROME});
 const errors=[];
 ctx.on('weberror',e=>errors.push(e.error().message));
 ctx.on('console',m=>{if(m.type()==='error'&&!m.location().url.endsWith('/favicon.ico'))errors.push(m.text())});
 for(const [name,asset] of Object.entries(catalog)){
  for(const [i,path] of asset.sources.entries()){
   const p=await ctx.newPage();
   const site=path.split('/')[1];
   // Use a script as an inert top-level document to avoid app preloads.
   const doc=await p.goto(`${origin}/${site}/vendor/${name==='chdb'?'index':'tslib.esm'}.js`);
   assert.equal(doc.status(),200);
   const before=hits;
   const row=await p.evaluate(async({name,i,source,shared,path,integrity})=>{
    const blob=b=>URL.createObjectURL(b);
    const lib=blob(new Blob([source],{type:'text/javascript'}));
    const {sharedFetch}=await import(lib);
    URL.revokeObjectURL(lib);
    const response=shared?await sharedFetch(name,i):await fetch(path,{integrity,credentials:'omit'});
    const data=await response.blob();
    const entry=performance.getEntriesByName(response.url).at(-1);
    const wasmUrl=blob(data);
    let result=null;
    try {
     if(name==='chdb'){
      const {AsyncChdb}=await import('./index.js');
      const db=await AsyncChdb.create({moduleUrl:new URL('./st/chdb.mjs',location.href).href,wasmUrl});
      try{result=(await db.query('SELECT sum(number) FROM numbers(100)','TSV')).text().trim()}finally{await db.terminate()}
     }else if(name==='duckdbEH'){
      const d=await import('./duckdb-wasm.esm.js');
      const db=new d.AsyncDuckDB({log(){}},new Worker('./duckdb-browser-eh.worker.js'));
      try{await db.instantiate(wasmUrl);const c=await db.connect();result=String((await c.query('SELECT sum(i)::INTEGER AS n FROM range(100) t(i)')).get(0).n)}finally{await db.terminate()}
     }
    }finally{URL.revokeObjectURL(wasmUrl)}
    return {url:response.url,encoding:response.headers.get('content-encoding'),decoded:data.size,encoded:entry.encodedBodySize,transfer:entry.transferSize,result};
   },{name,i,source,shared,path,integrity:asset.integrity});
   console.log(JSON.stringify({shared,name,site,...row}));
   assert.equal(row.url,origin+(shared?asset.sources[0]+'?sha256='+asset.sha256:path));
   assert.equal(row.encoding,'gzip');assert(row.encoded>0 && row.decoded>row.encoded);
   assert.equal(row.result,name==='parquet'?null:'4950');
   assert.equal(row.transfer>0,!shared||i===0);
   if(!live)assert.equal(hits-before,!shared||i===0?1:0);
   await p.close();
  }
 }
 assert.deepEqual(errors,[]);
 await ctx.close();ctx=null;
 }
}finally{await ctx?.close();server.close()}
