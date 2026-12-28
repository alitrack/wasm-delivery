import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {catalog, sharedFetch} from '../examples/shared.mjs';
const matrix=readFileSync(new URL('../.github/workflows/check-sites.yml',import.meta.url),'utf8');
const groups=new Map();
for(const [,site,path,sha] of matrix.matchAll(/site: (\S+)\s+path: (\S+)\s+sha: '(\w+)'/g)){
 if(!groups.has(sha))groups.set(sha,[]);
 groups.get(sha).push(`/${site}/${path}`);
}
assert.equal(groups.size,8);
assert.deepEqual(Object.values(catalog).map(a=>a.sources),[...groups.values()].filter(g=>g.length>1));
for(const a of Object.values(catalog)){
 assert.deepEqual(a.sources,groups.get(a.sha256));
 assert.equal(a.integrity,'sha256-'+Buffer.from(a.sha256,'hex').toString('base64'));
 if(process.argv[2])assert.equal(createHash('sha256').update(readFileSync(process.argv[2]+a.sources[0].slice('/duckdb-chdb-lab'.length))).digest('hex'),a.sha256);
}
const seen=[];
globalThis.fetch=async (url,opts)=>{
 seen.push([url,opts.integrity,opts.cache]);
 return new Response(null,{status:seen.length===1?404:200,headers:{'Content-Type':'application/wasm'}});
};
await sharedFetch('chdb',1,'https://example.org');
assert.deepEqual(seen.map(x=>x[2]),['default','reload']);
assert.equal(seen[0][1],catalog.chdb.integrity);
assert.equal(seen[1][1],seen[0][1]);
assert.equal(seen[1][0],'https://example.org'+catalog.chdb.sources[1]);
await assert.rejects(sharedFetch('missing',0,'https://example.org'));
globalThis.fetch=async()=>new Response('wrong MIME');
await assert.rejects(sharedFetch('chdb',0,'https://example.org'));
console.log('Catalog, pins, fallback and rejection checks passed');
