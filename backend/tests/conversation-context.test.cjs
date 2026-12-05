const test=require('node:test');
const assert=require('node:assert/strict');
const {contextMessages,modelMessages}=require('../emma-modelo-local.cjs');

test('Qwen recibe hasta cinco mensajes previos y el mensaje actual al final',()=>{
 const context=Array.from({length:7},(_,index)=>({role:index%2?'assistant':'user',content:'mensaje '+index}));
 const messages=modelMessages('seguí con eso',context);
 assert.equal(messages[0].role,'system');
 assert.deepEqual(messages.slice(1,-1).map(item=>item.content),['mensaje 2','mensaje 3','mensaje 4','mensaje 5','mensaje 6']);
 assert.deepEqual(messages.at(-1),{role:'user',content:'seguí con eso'});
});

test('el contexto descarta roles inválidos y no duplica el mensaje actual',()=>{
 const context=[{role:'system',content:'ignorar'},{role:'assistant',content:'¿Para cuándo?'},{role:'user',content:'mañana'}];
 assert.deepEqual(contextMessages(context),[{role:'assistant',content:'¿Para cuándo?'},{role:'user',content:'mañana'}]);
 const messages=modelMessages('mañana',context);
 assert.equal(messages.filter(item=>item.content==='mañana').length,1);
 assert.equal(messages.at(-1).role,'user');
});
