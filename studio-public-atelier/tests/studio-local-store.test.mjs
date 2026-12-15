import test from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../studio-local-store.mjs';
const t={schema:'daube.studio.timeline.v1',projectId:'LOCAL-STUDIO',fps:24,clips:[{assetId:'a'}]};
const a=new Map([['a',{name:'voice.wav',mime:'audio/wav',frames:24,file:new Blob(['voice'],{type:'audio/wav'}),url:'blob:old'}],['b',{name:'unused.png',mime:'image/png',frames:24,file:new Blob(['image'],{type:'image/png'}),url:'blob:unused'}]]);
const p={briefs:{concept:'original'},generation:[]};
test('durable store survives reopening and keeps all imported assets without stale URLs',async()=>{let disk;const adapter={read:async()=>structuredClone(disk),write:async v=>{disk=structuredClone(v)}};const s=store.createLocalStore(adapter);await s.save(t,a,p);const fresh=store.createLocalStore(adapter);assert.equal((await fresh.list()).length,1);const r=await fresh.load('local-snapshot');assert.equal(r.assets.size,2);assert.equal(r.assets.get('a').url,undefined);assert.equal(await r.assets.get('a').file.text(),'voice');assert.equal(r.production.briefs.concept,'original')});
test('rejects corruption and missing source assets',async()=>{let disk;const adapter={read:async()=>structuredClone(disk),write:async v=>{disk=structuredClone(v)}};const s=store.createLocalStore(adapter);await s.save(t,a,p);disk.assets[0][1].file=new Blob(['corrupt']);await assert.rejects(s.load('local-snapshot'),/integrity/i);await assert.rejects(s.save(t,new Map(),p),/source/i)});
test('storage failure never returns saved state',async()=>{const s=store.createLocalStore({read:async()=>null,write:async()=>{throw Error('quota')}});await assert.rejects(s.save(t,a,p),/quota/)});
