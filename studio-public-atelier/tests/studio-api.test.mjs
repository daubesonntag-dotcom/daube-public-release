import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { handle } from '../studio-backend.mjs';
import { requestJSON } from '../studio-transport.mjs';
const origin='https://studio.daubesonntag.com';
const db=new DatabaseSync(':memory:');
db.exec("CREATE TABLE projects(id TEXT PRIMARY KEY,title TEXT);CREATE TABLE memberships(project_id TEXT,user_id TEXT,role TEXT,PRIMARY KEY(project_id,user_id));INSERT INTO projects VALUES('p1','Studio'),('p2','Other');INSERT INTO memberships VALUES('p1','owner','owner'),('p1','viewer','viewer');"+readFileSync(new URL('../studio-schema.sql',import.meta.url),'utf8'));
let hubCalls=0,dbQuota=false;
const env={STUDIO_DB:{prepare(sql){if(dbQuota)throw Error("D1_ERROR: code 7500 daily row read limit");const s=db.prepare(sql);return {bind(...args){return {first:async()=>s.get(...args)??null,all:async()=>({results:s.all(...args)}),run:async()=>({meta:{changes:Number(s.run(...args).changes)}})}}}}},HUB:{async fetch(r){hubCalls++;const p=new URL(r.url).pathname,c=r.headers.get('cookie')||'',user=c.includes('daube_sid=owner')?'owner':c.includes('daube_sid=viewer')?'viewer':null;if(p==='/api/login')return Response.json({ok:true,mfa_required:true,challenge:'fixture'});if(!user)return Response.json({ok:false},{status:401});return Response.json(p==='/api/me'?{ok:true,user:{id:user,must_change:false}}:{ok:true,enabled:true})}},ASSETS:{fetch:async()=>new Response('assets')}};
const server=createServer(async(req,res)=>{const chunks=[];for await(const c of req)chunks.push(c);try{const h=new Headers(req.headers);const body=Buffer.concat(chunks);const r=await handle(new Request(origin+req.url,{method:req.method,headers:h,body:body.length?body:undefined}),env);res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()))}catch(e){res.writeHead(500);res.end(String(e))}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+server.address().port;
const call=(path,method='GET',payload,identity='owner',o=origin)=>fetch(base+path,{method,headers:{origin:o,cookie:identity?'daube_sid='+identity:'','content-type':'application/json'},body:payload===undefined?undefined:JSON.stringify(payload)});
const state={timeline:{schema:'daube.studio.timeline.v1',projectId:'LOCAL-STUDIO',fps:24,clips:[]},production:{briefs:{concept:'original'},generation:[]},assets:[]};
test('HTTP unauthenticated SQL project access is rejected before upstream auth',async()=>{const before=hubCalls;assert.equal((await call('/api/studio/projects/p1','GET',undefined,null)).status,401);assert.equal(hubCalls,before)});
test('HTTP method and origin denied',async()=>{assert.equal((await call('/api/studio/projects/p1','DELETE')).status,405);assert.equal((await call('/api/studio/projects/p1','PUT',{revision:0,state},'owner','https://other.invalid')).status,403)});
test('HTTP authenticated indexed SQL project listing',async()=>{const r=await call('/api/studio/session');assert.equal(r.status,200);const x=await r.json();assert.deepEqual(x.projects.map(p=>p.id),['p1']);assert.equal(x.sql,'reachable')});
test('HTTP CAS save/read/no-op/stale, real SQLite',async()=>{let r=await call('/api/studio/projects/p1','PUT',{revision:0,state});assert.equal(r.status,200);const first=await r.json();assert.equal(first.revision,1);assert.match(first.sha256,/^[a-f0-9]{64}$/);r=await call('/api/studio/projects/p1');assert.deepEqual((await r.json()).state,state);r=await call('/api/studio/projects/p1','PUT',{revision:1,state});assert.equal((await r.json()).unchanged,true);assert.equal((await call('/api/studio/projects/p1','PUT',{revision:0,state})).status,409);const changed=structuredClone(state);changed.production.briefs.concept='new';r=await call('/api/studio/projects/p1','PUT',{revision:1,state:changed});assert.equal((await r.json()).revision,2);assert.equal(db.prepare('SELECT revision FROM studio_project_state WHERE project_id=?').get('p1').revision,2)});
test('HTTP viewer cannot write and other project is hidden',async()=>{assert.equal((await call('/api/studio/projects/p1','PUT',{revision:2,state},'viewer')).status,403);assert.equal((await call('/api/studio/projects/p2')).status,404)});
test('HTTP malformed timeline and missing asset digest rejected',async()=>{const bad=structuredClone(state);bad.timeline.clips=[{id:'a',assetId:'missing',track:'V1',start:0,duration:24,sourceIn:0,gainDb:0}];assert.equal((await call('/api/studio/projects/p1','PUT',{revision:2,state:bad})).status,422)});
test('HTTP frontend client uses real backend and classifies auth error',async()=>{const fetcher=(p,o)=>fetch(base+p,{...o,headers:{...o.headers,cookie:'daube_sid=owner',origin}});const x=await requestJSON('/api/studio/session',{fetcher});assert.equal(x.sql,'reachable');await assert.rejects(requestJSON('/api/studio/session',{fetcher:(p,o)=>fetch(base+p,o)}),e=>e.status===401&&e.action==='LOGIN')});
test('transport retries bounded GET but never retries ambiguous writes or 429',async()=>{let n=0;const f=async()=>{n++;return Response.json({ok:false},{status:503})};await assert.rejects(requestJSON('/api/studio/session',{fetcher:f,delay:async()=>{}}),e=>e.status===503);assert.equal(n,3);n=0;await assert.rejects(requestJSON('/api/studio/projects/p1',{method:'PUT',body:{},fetcher:f,delay:async()=>{}}),e=>e.action==='READBACK');assert.equal(n,1);n=0;await assert.rejects(requestJSON('/api/studio/session',{fetcher:async()=>{n++;return Response.json({ok:false},{status:429,headers:{'retry-after':'60'}})}}),e=>e.action==='RATE_LIMIT');assert.equal(n,1)});
test.after(()=>{server.close();db.close()});

test('ambiguous write resolved by same-project digest readback, never resubmitted',async()=>{
 const path='/api/studio/projects/p1',next=structuredClone(state);next.production.briefs.concept='reconciled';const before=(await (await call(path)).json()).revision;
 let writes=0;const fetcher=async(p,o)=>{if(o.method==='PUT'){writes++;await call(p,'PUT',JSON.parse(o.body));throw Error('response lost')}return call(p)};
 const {saveWithReadback}=await import('../studio-transport.mjs');const result=await saveWithReadback(path,before,next,{fetcher,delay:async()=>{}});assert.equal(result.reconciled,true);assert.equal(result.revision,before+1);assert.equal(writes,1);
});
test('ambiguous write without matching digest remains unresolved',async()=>{
 const {saveWithReadback}=await import('../studio-transport.mjs');let writes=0;const fetcher=async(p,o)=>{if(o.method==='PUT'){writes++;throw Error('not sent')}return call(p)};
 await assert.rejects(saveWithReadback('/api/studio/projects/p1',0,state,{fetcher,delay:async()=>{}}),e=>e.action==='RECONCILE');assert.equal(writes,1);
});

import {createPersistence} from '../studio-persistence.mjs';
import {saveWithReadback} from '../studio-transport.mjs';
test('connected persistence reloads SQL state and keeps media bytes in the existing device store',async()=>{
 const records=new Map();const storage=async(k,v)=>v===undefined?structuredClone(records.get(k)):(records.set(k,structuredClone(v)),undefined);
 const fetcher=(path,o)=>fetch(base+path,{...o,headers:{...o.headers,cookie:'daube_sid=owner',origin}});
 const options={storage,request:(p,o)=>requestJSON(p,{...o,fetcher}),saveRemote:(p,r,s)=>saveWithReadback(p,r,s,{fetcher})};
 const first=createPersistence(options);await first.connect();await first.select('p1');await first.load('project:p1');
 const t={schema:'daube.studio.timeline.v1',projectId:'LOCAL-STUDIO',fps:24,clips:[{id:'shot',assetId:'a',track:'V1',start:0,sourceIn:0,duration:24,gainDb:0}]};
 const a=new Map([['a',{name:'frame.png',mime:'image/png',frames:24,file:new Blob(['fixture-pixels'],{type:'image/png'})}]]);
 const p={briefs:{concept:'one workspace'},generation:[]};
 assert.equal((await first.save(t,a,p)).state,'SQL_METADATA');
 const next=createPersistence(options);await next.connect();await next.select('p1');const loaded=await next.load('project:p1');assert.deepEqual(loaded.timeline,t);assert.deepEqual(loaded.production,p);assert.equal(await loaded.assets.get('a').file.text(),'fixture-pixels');
 const raw=await (await call('/api/studio/projects/p1')).json();assert.equal(raw.state.assets[0].bytes,14);assert.equal(Object.hasOwn(raw.state.assets[0],'file'),false);
});

test('D1 quota is a non-retryable rate limit, not a generic backend failure',async()=>{dbQuota=true;try{let n=0;await assert.rejects(requestJSON('/api/studio/session',{fetcher:(p,o)=>{n++;return call(p)},delay:async()=>{}}),e=>e.status===429&&e.action==='RATE_LIMIT');assert.equal(n,1)}finally{dbQuota=false}});
test('200 HTML from wrong endpoint is a protocol error without repeat calls',async()=>{let n=0;await assert.rejects(requestJSON('/api/studio/session',{fetcher:async()=>{n++;return new Response('<html>wrong route</html>',{headers:{'content-type':'text/html'}})},delay:async()=>{}}),e=>e.action==='FIX_ROUTE');assert.equal(n,1)});
