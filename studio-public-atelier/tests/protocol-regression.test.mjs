import test from 'node:test';
import assert from 'node:assert/strict';
import {requestJSON} from '../studio-transport.mjs';
const path='/api/studio/session';
test('malformed success JSON is classified as upstream protocol failure and GET recovers',async()=>{
 let calls=0;
 const fetcher=async()=>++calls===1?new Response('{broken',{headers:{'content-type':'application/json'}}):Response.json({ok:true,sql:'reachable'});
 const result=await requestJSON(path,{fetcher,delay:async()=>{}});
 assert.equal(result.sql,'reachable');assert.equal(calls,2);
});
test('malformed write receipt is ambiguous: readback required, never resend PUT',async()=>{
 let calls=0;const fetcher=async()=>{calls++;return new Response('{broken',{headers:{'content-type':'application/json'}})};
 await assert.rejects(requestJSON('/api/studio/projects/p1',{method:'PUT',body:{},fetcher}),e=>e.action==='READBACK');assert.equal(calls,1);
});
test('authorization failures do not retry or downgrade to alternate credentials',async()=>{
 for(const status of [401,403,405,415,428,429]){let calls=0;await assert.rejects(requestJSON(path,{fetcher:async()=>{calls++;return Response.json({ok:false,error:'denied'},{status})},delay:async()=>{}}),e=>e.status===status);assert.equal(calls,1);}
});
