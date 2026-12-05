'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {obtenerGuia,esPedidoDeGuia}=require('../backend/emma-guia-chat.cjs');
const {esCharlaGeneral,extraerJsonModelo,conversarLibre,mensajeDeFallo}=require('../backend/emma-modelo-local.cjs');
test('guía general con ejemplos completos y sin datos personales',()=>{
 const r=obtenerGuia('¿Qué podés hacer y cómo te lo pido?',{modulos:[{nombre:'Biblioteca'}]});
 assert.equal(r.source,'guia_emma');assert.equal(r.view.kind,'guia_chat');
 assert.ok(r.view.grupos.some(x=>x.id==='finanzas'));
 assert.ok(r.view.grupos.some(x=>x.id==='mis-modulos'));
 assert.ok(r.reply.includes('Ayuda')||r.reply.includes('ejemplos'));
});
test('guía de tema acota las habilidades',()=>{
 const r=obtenerGuia('ayuda supermercado');assert.equal(r.view.grupos.length,1);assert.equal(r.view.grupos[0].id,'supermercado');
 assert.ok(r.view.grupos[0].acciones.some(x=>/cotización/.test(x.titulo)));
});
test('no secuestra comandos reales ni listados de pendientes',()=>{
 for(const s of ['Agregá 2 leches a la lista','Listar habilidades pendientes','¿Cuál es mi saldo?', 'Mostrame las tareas pendientes'])assert.equal(obtenerGuia(s),null,s);
 assert.equal(esPedidoDeGuia('¿Qué habilidades tenés?'),true);
});
test('separa conversación normal de posibles escrituras',()=>{
 assert.equal(esCharlaGeneral('¿Por qué el cielo es azul?'),true);
 assert.equal(esCharlaGeneral('Explicame qué es un modelo de lenguaje'),true);
 for(const s of ['Agregá una tarea mañana','Gasté 500 pesos','Mi saldo cuánto es','Ya agarré el arroz','Recordá que trabajo a las 8','Quiero que guardes una habilidad'])assert.equal(esCharlaGeneral(s),false,s);
});
test('rescata JSON con envoltorio sin ejecutar nada',()=>{
 let p=extraerJsonModelo('```json\n{"tipo":"general","respuesta":"Hola"}\n```');
 assert.equal(p.tipo,'general');assert.equal(p.descripcion,'');
 p=extraerJsonModelo('Nota:\n{"tipo":"consultar_tareas","respuesta":""}\n');
 assert.equal(p.tipo,'consultar_tareas');
 assert.throws(()=>extraerJsonModelo('{"tipo":"tarea","descripcion":"algo"'),/incompleto|inválido/);
});
test('conversa con respuestas libres sin formato JSON',async()=>{
 const prev=global.fetch;
 global.fetch=async (url,opts)=>{
  const req=JSON.parse(opts.body);
  assert.equal(req.format,undefined);
  assert.equal(req.messages.at(-1).role,'user');
  return {ok:true,json:async()=>({message:{content:'La luz se dispersa en la atmósfera.'}})};
 };
 try{const r=await conversarLibre('¿Por qué el cielo es azul?');assert.equal(r.source,'qwen');assert.match(r.reply,/dispersa/);}
 finally{global.fetch=prev;}
});
test('diagnóstico específico del modelo apagado',()=>{
 assert.match(mensajeDeFallo(new Error('fetch failed')),/Qwen/);
 assert.match(mensajeDeFallo(new Error('JSON incompleto'),{operacion:true}),/no ejecuté ninguna acción/);
});
