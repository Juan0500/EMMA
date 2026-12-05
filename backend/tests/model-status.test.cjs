const test=require('node:test'),assert=require('node:assert/strict');
const {modelStatus}=require('../model-status.cjs');
test('Windows comprueba Ollama y la existencia del modelo sin cargarlo',async()=>{
 let called;
 const status=await modelStatus({platform:'win32',fetchApi:async url=>{called=url;return {ok:true,json:async()=>({models:[{name:'qwen2.5:1.5b'}]})};}});
 assert.equal(called,'http://127.0.0.1:11434/api/tags');assert.equal(status.available,true);assert.equal(status.provider,'Ollama');
 const missing=await modelStatus({platform:'win32',fetchApi:async()=>({ok:true,json:async()=>({models:[{name:'otro'}]})})});
 assert.equal(missing.available,false);assert.equal(missing.reason,'model_missing');
});
test('diagnóstico distingue respuesta inválida, servicio desconectado y error HTTP',async()=>{
 for(const [fetchApi,reason]of [
  [async()=>({ok:true,json:async()=>({})}),'invalid_response'],
  [async()=>{throw Error('offline');},'unreachable'],
  [async()=>({ok:false,status:503}),'service_error'],
  [async()=>{throw Object.assign(Error('timeout'),{name:'TimeoutError'});},'timeout']
 ]){const result=await modelStatus({platform:'win32',fetchApi});assert.equal(result.available,false);assert.equal(result.reason,reason);assert.match(result.detail,/Ollama/);assert.doesNotMatch(result.detail,/8080/);}
});
test('Android conserva la comprobación de llama-server dormido',async()=>{
 const result=await modelStatus({platform:'linux',fetchApi:async url=>{assert.equal(url,'http://127.0.0.1:8080/props');return {ok:true,json:async()=>({is_sleeping:true})};}});
 assert.equal(result.available,true);assert.equal(result.sleeping,true);
});
