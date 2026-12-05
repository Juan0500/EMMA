'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {obtenerGuia,esPedidoDeGuia,GRUPOS}=require('../backend/emma-guia-chat.cjs');

test('el tour comienza exclusivamente desde el chat y cubre todas las categorias',()=>{
 const r=obtenerGuia('/ayuda',{modulos:[{nombre:'Biblioteca'}]});
 assert.equal(r.source,'guia_emma');assert.equal(r.view.kind,'guia_chat');assert.equal(r.view.modo,'indice');
 assert.ok(r.view.grupos.some(x=>x.id==='aprendizaje'));
 assert.ok(r.view.grupos.some(x=>x.id==='mis-modulos'));
 assert.ok(r.view.grupos.some(x=>x.id==='supermercado'));
 assert.ok(r.view.grupos.some(x=>x.id==='voz'));
 assert.equal(r.view.total,GRUPOS.length+1);
});
test('navegacion por chat: numero, siguiente, anterior y tema',()=>{
 let r=obtenerGuia('/ayuda 1');assert.equal(r.view.paso,1);assert.equal(r.view.grupos[0].id,'tareas');
 r=obtenerGuia('/ayuda siguiente');assert.equal(r.view.paso,2);assert.equal(r.view.grupos[0].id,'finanzas');
 r=obtenerGuia('/ayuda anterior');assert.equal(r.view.paso,1);
 r=obtenerGuia('/ayuda aprendizaje');assert.equal(r.view.grupos[0].id,'aprendizaje');
 assert.match(r.view.grupos[0].funcionamiento,/SQLite|Qwen/);
 r=obtenerGuia('ayuda supermercado');assert.equal(r.view.grupos[0].id,'supermercado');
 r=obtenerGuia('/ayuda indice');assert.equal(r.view.modo,'indice');
 r=obtenerGuia('/ayuda siguiente');assert.equal(r.view.paso,1);
});
test('la guia no secuestra consultas reales ni acciones',()=>{
 for(const s of ['Listar habilidades pendientes','Agregá 2 leches a la lista','Marcar habilidad #3 como implementada','Quiero aprender a estudiar mejor','¿Qué tareas tengo pendientes?'])assert.equal(obtenerGuia(s),null,s);
 for(const s of ['/ayuda','/ayuda siguiente','/ayuda lugares','qué podés hacer'])assert.equal(esPedidoDeGuia(s),true,s);
});
test('las habilidades incluyen instrucciones y ejemplos sin pedir datos privados',()=>{
 for(const g of GRUPOS){assert.ok(g.resumen&&g.funcionamiento&&g.acciones.length>1,g.id);for(const [titulo,mensaje] of g.acciones){assert.ok(titulo&&mensaje)}}
});
