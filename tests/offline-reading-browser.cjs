const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),project='https://offline-reader.test';
const owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const config={supabaseUrl:project,supabaseKey:'public-test',richEditorEnabled:true,migrationEnabled:true,sharingEnabled:true};
const server=http.createServer(async(req,res)=>{try{const pathname=new URL(req.url,'http://local').pathname;
 if(pathname==='/config.js'){res.setHeader('Content-Type','text/javascript');return res.end('window.READER_CONFIG='+JSON.stringify(config));}
 const f=path.resolve(root,'.'+(pathname==='/'?'/index.html':pathname));if(!f.startsWith(root+path.sep))throw Error('path');
 res.setHeader('Content-Type',f.endsWith('.js')||f.endsWith('.mjs')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.wasm')?'application/wasm':'text/html');res.end(await fs.readFile(f));
 }catch{res.writeHead(404).end();}});
let browser;
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 browser=await chromium.launch({channel:'chrome',headless:true});
 const context=await browser.newContext({viewport:{width:390,height:844}}),page=await context.newPage(),errors=[],calls=[];
 page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(20000);
 let revision=1,saved=null,quota=false;
 await context.route(project+'/**',async route=>{
  const req=route.request(),url=new URL(req.url());calls.push(url.pathname+'?'+url.searchParams);
  const respond=data=>route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
  if(quota)return route.fulfill({status:402,contentType:'application/json',body:JSON.stringify({message:'Egress limit exceeded'})});
  if(url.pathname==='/rest/v1/reader_documents')return respond(url.searchParams.get('select')==='id,revision'?[{id,revision}]:[{id,title:'Travel article',language:'en',content:'字zì Offline original',notes:'',deleted:false,revision}]);
  if(url.pathname==='/rest/v1/reader_import_index')return respond([{id:'source',kind:'edition',book_id:id,title:'Travel article'}]);
  if(url.pathname==='/rest/v1/reader_import_records')return respond([{id:'source',payload:{html:'<p><ruby>字<rt>zì</rt></ruby> Offline original</p>',notes:[{text:'Preserved annotation'}]}}]);
  if(url.pathname==='/rest/v1/rpc/save_reader_rich_document'){
   const body=req.postDataJSON();saved=body.p_document;revision++;
   return respond({document:{...saved,rich_state:saved.richState,revision}});
  }
  return respond([]);
 });
 const origin='http://127.0.0.1:'+server.address().port;
 await page.goto(origin);await page.waitForFunction(()=>!document.querySelector('#new-book').disabled);
 await page.evaluate(async({owner,project})=>{const db=await import('./storage.js');await db.setSetting('session',{projectUrl:project,expires_at:Math.floor(Date.now()/1000)+3600,access_token:'mock',refresh_token:'mock',user:{id:owner,email:'reader@example.test'}});},{owner,project});
 await page.reload();await page.locator('.article-title').waitFor();await page.waitForFunction(()=>!document.querySelector('#new-book').disabled);
 const openOffline=async()=>{await page.locator('#library-view .library-tools-menu > summary').click();await page.locator('#offline-reading').click();await page.locator('#offline-prepare').waitFor();};
 await openOffline();await page.locator('#offline-prepare').click();await page.waitForFunction(()=>document.querySelector('#offline-status')?.textContent.startsWith('Prepared 1')||document.querySelector('#notice').classList.contains('error'));assert.match(await page.locator('#offline-status').textContent(),/^Prepared 1/,await page.locator('#notice').textContent());
 assert.ok(calls.some(p=>p.startsWith('/rest/v1/reader_import_records')),'Imported rich original is prepared before travel');
 assert.equal(await page.evaluate(async owner=>{const db=await import('./storage.js');return db.getSetting('offline-reading:account:'+owner)},owner),true);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await page.screenshot({path:'test-results/offline-reading-phone.png',fullPage:true});
 await page.locator('[data-close="review-dialog"]').click();
 const before=calls.length;await page.reload();await page.waitForFunction(()=>!document.querySelector('#new-book').disabled);
 assert.equal(calls.length,before,'Paused preference prevents automatic cloud requests after reload');
 await context.setOffline(true);await page.reload();await page.locator('.article-title').click();
 const frame=page.frameLocator('#studio-editor');await frame.locator('#editor[contenteditable=true]').waitFor();
 assert.match(await frame.locator('#editor').innerHTML(),/ruby/);assert.match(await frame.locator('#userNoteList').textContent(),/Preserved annotation/);
 await frame.locator('#editor').evaluate(el=>{el.innerHTML+='<p>Edited on the phone offline</p>';window.changed();});
 await page.locator('#save').click();await page.waitForFunction(()=>document.querySelector('#save-status').textContent.includes('library sync paused'));
 await page.reload();await page.locator('.article-title').click();await frame.locator('#editor[contenteditable=true]').waitFor();assert.match(await frame.locator('#editor').textContent(),/Edited on the phone offline/);
 await context.setOffline(false);await page.waitForFunction(()=>!document.querySelector('#save').disabled);
 const stillPaused=calls.length;await page.locator('#save').click();await page.waitForFunction(()=>!document.querySelector('#save').disabled);assert.equal(calls.length,stillPaused,'Saving after reconnect remains device-only');
 await page.locator('#account-button').click();await page.locator('#sync-library').click();await page.waitForFunction(()=>document.querySelector('#notice').textContent==='Library synchronized.');assert.match(saved.content,/Edited on the phone offline/);
 assert.equal(await page.evaluate(async owner=>{const db=await import('./storage.js');return db.getSetting('offline-reading:account:'+owner)},owner),true,'Manual sync leaves pause preference enabled');
 await page.getByRole('button',{name:'Close account',exact:true}).click();await page.locator('#back').click();
 // Interrupted preparation never claims success or drops saved drafts.
 await page.evaluate(async owner=>{const db=await import('./storage.js');await db.setSetting('offline-prepared:account:'+owner,null)},owner);
 await openOffline();quota=true;await page.locator('#offline-prepare').click();await page.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Cloud usage limit reached'));
 assert.equal(await page.evaluate(async owner=>{const db=await import('./storage.js');return db.getSetting('offline-prepared:account:'+owner)},owner),null);
 assert.match((await page.evaluate(async owner=>{const db=await import('./storage.js');return (await db.listBooks('account:'+owner))[0]},owner)).content,/Edited on the phone offline/);
 assert.deepEqual(errors,[]);console.log('PASS phone offline preparation, imported rich originals, offline reload/edit/reopen, persistent pause, manual sync and interrupted preparation');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{await browser?.close();server.close();});
