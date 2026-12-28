// Build a private version store outside Git. The caller supplies the licensed assets.
import {catalog} from './shared.mjs';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join,basename} from 'node:path';
import assert from 'node:assert/strict';
const [labWeb,store]=process.argv.slice(2);
assert(labWeb && store,'Usage: node examples/snapshot.mjs LAB_WEB STORE');
const entries=Object.values(catalog).map(({sources,sha256})=>{
 const relative=sources[0].slice('/duckdb-chdb-lab/'.length);
 const bytes=readFileSync(join(labWeb,relative));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),sha256,relative);
 return {bytes,sha256,name:basename(relative)};
});
for(const {bytes,sha256,name} of entries){
 const dir=join(store,'sha256',sha256);
 mkdirSync(dir,{recursive:true});
 const file=join(dir,name);
 try{writeFileSync(file,bytes,{flag:'wx'})}catch(e){if(e.code!=='EEXIST')throw e}
 assert(readFileSync(file).equals(bytes),`Conflicting version at ${file}`);
 console.log(sha256,name,bytes.length);
}
