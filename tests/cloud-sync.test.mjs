import test from 'node:test';
import assert from 'node:assert/strict';
import {Cloud} from '../cloud.js';
const id=n=>`aaaaaaaa-aaaa-4aaa-8aaa-${String(n).padStart(12,'0')}`;
const setup=()=>{const cloud=new Cloud({appUrl:'https://reader.test/',supabaseUrl:'https://db.test',supabaseKey:'public'});cloud.token=async()=>'test';return cloud;};
test('unchanged and dirty same-revision editions download only the revision index',async()=>{
 const cloud=setup(),calls=[];cloud.request=async path=>{calls.push(path);return [{id:id(1),revision:2}];};
 assert.deepEqual(await cloud.list([{id:id(1),revision:2,dirty:true}]),[]);
 assert.equal(calls.length,1);assert.match(calls[0],/select=id,revision/);
});
test('new, deleted, and remotely edited editions download in bounded batches',async()=>{
 const cloud=setup(),index=Array.from({length:102},(_,i)=>({id:id(i),revision:2})),calls=[];
 cloud.request=async path=>{calls.push(path);const url=new URL(path,'https://db.test');if(url.searchParams.get('select')==='id,revision')return index;
 return url.searchParams.get('id').slice(4,-1).split(',').map(id=>({id,revision:2,deleted:true}));};
 const rows=await cloud.list([{id:id(0),revision:2},{id:id(1),revision:1,dirty:true}]);
 assert.equal(rows.length,101);assert.equal(calls.length,4);assert.equal(rows[0].id,id(1));assert.equal(rows[0].deleted,true);
});
test('revision index paginates beyond 1000 editions',async()=>{
 const cloud=setup(),index=Array.from({length:1001},(_,i)=>({id:id(i),revision:1})),calls=[];
 cloud.request=async path=>{calls.push(path);const offset=Number(new URL(path,'https://db.test').searchParams.get('offset'));return index.slice(offset,offset+1000);};
 assert.deepEqual(await cloud.list(index),[]);assert.equal(calls.length,2);
});
test('partial content responses fail without pretending synchronization succeeded',async()=>{
 const cloud=setup();cloud.request=async path=>path.includes('select=id,revision')?[{id:id(1),revision:1}]:[];
 await assert.rejects(()=>cloud.list(),/incomplete library/);
});
test('quota errors retain session and defer automatic retries',async()=>{
 const cloud=setup(),oldFetch=globalThis.fetch;cloud.session={user:{id:'owner'}};
 globalThis.fetch=async()=>Response.json({message:'Egress quota exceeded'},{status:402});
 try{await assert.rejects(()=>cloud.request('/rest/v1/reader_documents'),/Device drafts are retained/);assert.ok(cloud.autoSyncAfter>Date.now()+59*60*1000);assert.equal(cloud.session.user.id,'owner');}finally{globalThis.fetch=oldFetch;}
});
