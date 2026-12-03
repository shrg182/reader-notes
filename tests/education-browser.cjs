const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path');
const {chromium,webkit}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const root=path.resolve(__dirname,'..');
(async()=>{
 let catalog=process.env.EDUCATION_CATALOG_FIXTURE?JSON.parse(await fs.readFile(process.env.EDUCATION_CATALOG_FIXTURE,'utf8')):{format:'calendar182-education-v1',version:1,lessons:[{slug:'01-project-map.md',sourceId:'calendar182:01-project-map.md',editionId:'11111111-1111-4111-a111-111111111111',revision:'a'.repeat(64),title:'The project map',sourceUrl:'https://github.com/shrg182/calendar182/blob/main/education/01-project-map.md',bodyHTML:'<h1>The project map</h1><p>Calendar182 public lesson for personal annotations and learning.</p><table><tbody><tr><td>Source</td><td>Public</td></tr></tbody></table><pre><code>const example = true;</code></pre>'}]};
 let offline=false;
 const server=http.createServer(async(req,res)=>{try{const f=path.resolve(root,'.'+new URL(req.url,'http://test').pathname.replace(/\/$/,'/index.html'));if(!f.startsWith(root+path.sep))throw Error('Path');res.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'text/html');res.end(await fs.readFile(f));}catch{res.writeHead(404).end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await (process.env.TEST_ENGINE==='webkit'?webkit:chromium).launch(process.env.TEST_ENGINE==='webkit'?{}:{channel:'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:1280,height:1000}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/config.js',r=>r.fulfill({contentType:'text/javascript',body:'window.READER_CONFIG={richEditorEnabled:true,offlineEnabled:false};'}));
  await page.route('https://shrg182.github.io/calendar182/education-reader/catalog.json',r=>offline?r.abort():r.fulfill({contentType:'application/json',body:JSON.stringify(catalog)}));
  const url=`http://127.0.0.1:${server.address().port}/#learn=calendar182&lesson=01-project-map.md`;
  await page.goto(url);const dialog=page.locator('#education-library');await dialog.waitFor();
  assert.equal(await dialog.locator('[data-lesson]').count(),catalog.lessons.length);
  const row=()=>dialog.locator('[data-lesson="01-project-map.md"]');await row().getByRole('button',{name:'Add study copy',exact:true}).click();
  const frame=page.frameLocator('#studio-editor');await frame.locator('#editor[contenteditable=true]').waitFor();await page.waitForFunction(()=>!document.querySelector('#save').disabled);
  await page.locator('[data-block=edit] .block-toggle').click();
  async function selectText(){await frame.locator('#editor p').first().evaluate(el=>{const tree=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);let text;while((text=tree.nextNode())&&text.textContent.length<8){}const r=document.createRange();r.setStart(text,0);r.setEnd(text,6);getSelection().removeAllRanges();getSelection().addRange(r);document.dispatchEvent(new Event('selectionchange'));});}
  await selectText();await frame.locator('#formatMenuBtn').click();await frame.locator('[data-command="hiliteColor"]').first().click();
  await selectText();await frame.locator('#formatMenuBtn').click();await frame.locator('[data-command="underline"]').click();
  await frame.locator('#userNoteInput').fill('Private Calendar182 study annotation');await frame.locator('#addUserNoteBtn').click();
  await page.locator('#save').click();await page.waitForFunction(()=>document.querySelector('#save-status').textContent==='Saved on this device');
  const saved=await page.evaluate(async()=>{const db=await import('./storage.js');return (await db.listBooks('local'))[0]});assert.notEqual(saved.id,catalog.lessons.find(l=>l.slug==='01-project-map.md').editionId);const state=JSON.parse(saved.richState).state;
  assert.match(state.bodyHTML,/background-color/);assert.match(state.bodyHTML,/underline/);assert.ok(state.notes.length);assert.match(JSON.stringify(state.notes),/Private Calendar182 study annotation/);assert.ok(state.preferences['calendar182-lesson-v1']);
  await page.reload();await frame.locator('#editor').waitFor();await page.waitForFunction(()=>!document.querySelector('#save').disabled);assert.match(await frame.locator('#editor').innerHTML(),/background-color/);
  // Reopening opens the same annotated record. A changed source offers a separate edition.
  await page.locator('#back').click();await page.locator('#calendar182-education').click();await row().getByRole('button',{name:'Open my copy',exact:true}).waitFor();await dialog.getByRole('button',{name:'Add missing lessons',exact:true}).click();await dialog.getByRole('status').filter({hasText:'missing lessons added'}).waitFor();
  const count=await page.evaluate(async()=>{const db=await import('./storage.js');return (await db.listBooks('local')).length});assert.equal(count,catalog.lessons.length);
  await dialog.getByRole('button',{name:'Close education',exact:true}).click();
  const baseline=await page.evaluate(async id=>{const db=await import('./storage.js');return (await db.listBooks('local')).find(b=>b.id===id)},saved.id);
  const old=catalog.lessons.find(l=>l.slug==='01-project-map.md');catalog={...catalog,lessons:catalog.lessons.map(l=>l===old?{...l,revision:'b'.repeat(64),editionId:'22222222-2222-4222-a222-222222222222'}:l)};
  await page.locator('#calendar182-education').click();await row().getByRole('button',{name:'Create latest edition',exact:true}).click();await frame.locator('#editor').waitFor();await page.waitForFunction(()=>!document.querySelector('#save').disabled);
  const previous=await page.evaluate(async id=>{const db=await import('./storage.js');return (await db.listBooks('local')).find(b=>b.id===id)},saved.id);assert.equal(previous.richState,baseline.richState);
  await page.locator('#back').click();offline=true;await page.locator('#calendar182-education').click();await dialog.getByRole('status').filter({hasText:'offline'}).waitFor();
  for(const width of [320,390,1280]){await page.setViewportSize({width,height:900});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)}
  await page.setViewportSize({width:390,height:900});await dialog.screenshot({path:'/tmp/calendar182-reader-education.png'});
  assert.deepEqual(errors,[]);console.log('PASS: real lesson catalog, rich highlights/underlines/private notes, reload/reopen, collection, duplicate protection, updated edition preserves annotations, offline source catalog and mobile layouts.');
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exit(1)});
