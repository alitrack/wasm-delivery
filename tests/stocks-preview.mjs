// Replay the stock page with the actual Pages runtime serving the module.
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=createRequire(import.meta.url)('playwright');
const [web,origin]=process.argv.slice(2);
const browser=await chromium.launch({executablePath:process.env.CHROME});
try {
  const page=await browser.newPage();
  await page.route('**/*', async route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin)return route.abort();
    if(url.pathname==='/vendor/st/chdb.wasm')return route.continue();
    if(url.pathname==='/favicon.ico')return route.fulfill({status:204});
    return route.fulfill({path:web+(url.pathname==='/'?'/index.html':url.pathname)});
  });
  await page.goto(origin+'/?lang=en');
  const reply=page.waitForResponse(r=>r.url()===origin+'/vendor/st/chdb.wasm');
  await page.click('#q01 .run');
  const headers=(await reply).headers();
  assert.equal(headers['x-wasm-source'],'pinned-br');
  console.log('Wire encoding',headers['content-encoding']);
  if (!process.argv.includes('--observe')) assert.equal(headers['content-encoding'],'br');
  const button=page.locator('#q01 .result button');
  await button.waitFor();
  assert.equal(await page.locator('#q01 tbody tr').count(),1931);
  const save=page.waitForEvent('download');await button.click();
  const csv=createHash('sha256').update(readFileSync(await (await save).path())).digest('hex');
  assert.equal(csv,'ad6b143846ab281714b0a4a8e523d5fc302ecd75b3fd0e764dc295d77ce7a442');
  console.log('Q01 passed with pinned-br, 1931 rows',csv);
} finally {await browser.close()}
