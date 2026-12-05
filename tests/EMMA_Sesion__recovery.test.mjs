import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSessionFetch} from '../frontend/src/session-fetch.mjs';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json'}});
test('historial y chat recuperan una sola base aislada antes de reintentar',async()=>{
 let starts=0,recovered=0,ready=false;
 const executed=[];
 const api=createSessionFetch(async(url,init)=>{
  if(String(url).endsWith('/api/demo/start')){starts++;await new Promise(r=>setTimeout(r,5));ready=true;return json({active:true});}
  if(!ready)return json({code:'DEMO_EXPIRED'},409);
  executed.push({url,body:init?.body});return json({reply:'Dentro de demostración',isolated:true});
 },{onRecovered:()=>{recovered++;}});
 const results=await Promise.all([api('/api/history'),api('/api/chat',{method:'POST',body:'{"message":"crea una tarea"}'})]);
 assert.equal(starts,1);assert.equal(recovered,1);assert.equal(executed.length,2);
 assert.equal((await results[1].json()).isolated,true);assert.match(executed[1].body,/crea una tarea/);
});
test('estado vencido también recupera antes de devolver el estado inicial',async()=>{
 let ready=false;
 const api=createSessionFetch(async url=>{if(String(url).endsWith('/api/demo/start')){ready=true;return json({active:true});}return json({active:ready,expired:!ready});});
 assert.deepEqual(await (await api('/api/demo/status')).json(),{active:true,expired:false});
});
test('errores normales 409 no repiten operaciones; una recuperación fallida no ejecuta datos',async()=>{
 let calls=0;
 const normal=createSessionFetch(async()=>{calls++;return json({reply:'Revisá el borrador'},409);});
 assert.equal((await normal('/api/operation',{method:'POST'})).status,409);assert.equal(calls,1);
 const failed=createSessionFetch(async url=>String(url).endsWith('/api/demo/start')?json({error:'No inició'},500):json({code:'DEMO_EXPIRED'},409));
 await assert.rejects(()=>failed('/api/chat',{method:'POST',body:'no reenviar'}),/No inició/);
});
