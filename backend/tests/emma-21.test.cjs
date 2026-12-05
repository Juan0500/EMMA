'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {mkdtempSync,rmSync}=require('node:fs');
const path=require('node:path'),os=require('node:os');
let Database;try{Database=require('better-sqlite3')}catch{Database=require('node:sqlite').DatabaseSync}
const {crearGuiaIntenciones,patronSeguro}=require('../guia-intenciones.cjs');
function temporal(fn){const d=mkdtempSync(path.join(os.tmpdir(),'emma21-'));try{return fn(path.join(d,'base.db'))}finally{try{rmSync(d,{force:true,recursive:true})}catch{}}}
test('no asume ninguna habilidad ante solicitud ambigua',()=>temporal(p=>{const g=crearGuiaIntenciones({dbPath:p,Database});const r=g.iniciar('exonera la tarea 3');assert.equal(r.guia.etapa,'destino');assert.equal(g.resolver('exonera la tarea 3'),null)}));
test('elige habilidad y solicita datos faltantes',()=>temporal(p=>{const g=crearGuiaIntenciones({dbPath:p,Database});const r=g.iniciar('exonera la tarea 3');g.elegir({id:r.guia.id,op:'local'});let t=g.elegir({id:r.guia.id,op:'accion',tipo:'completar_tarea'});assert.equal(t.guia.etapa,'datos');assert.match(g.elegir({id:r.guia.id,op:'ejecutar',datos:{id:'0'}}).reply,/número/)}));
test('solo aprende tras confirmación y consentimiento',()=>temporal(p=>{const g=crearGuiaIntenciones({dbPath:p,Database});const r=g.iniciar('exonera la tarea 3');g.elegir({id:r.guia.id,op:'local'});g.elegir({id:r.guia.id,op:'accion',tipo:'completar_tarea'});g.elegir({id:r.guia.id,op:'ejecutar',datos:{id:'3'}});assert.equal(g.resolver('exonera la tarea 3'),null);g.vincularPendiente('confirmacion-test');assert.equal(g.alConfirmar('otro-id'),null);const oferta=g.alConfirmar('confirmacion-test');assert.equal(oferta.etapa,'oferta');g.elegir({id:r.guia.id,op:'aprender'});assert.deepEqual(g.resolver('exonera la tarea 7'),{tipo:'completar_tarea',id:7});}));
test('cancelación nunca guarda alias',()=>temporal(p=>{const g=crearGuiaIntenciones({dbPath:p,Database});const r=g.iniciar('exonera la tarea 3');g.elegir({id:r.guia.id,op:'cancelar'});assert.equal(g.resolver('exonera la tarea 3'),null)}));
test('negaciones no se convierten en comandos',()=>{assert.equal(patronSeguro('NO exonera la tarea 3','completar_tarea',3),null);});
test('frases genéricas no se interceptan como órdenes',()=>temporal(p=>{const g=crearGuiaIntenciones({dbPath:p,Database});assert.equal(g.esAmbigua('¿Cuál es la capital de Uruguay?'),false);assert.equal(g.esAmbigua('exonera la tarea 3'),true)}));
test('asociación de gasto reutiliza solo la habilidad, no el importe anterior',()=>temporal(p=>{
 const g=crearGuiaIntenciones({dbPath:p,Database});
 const r=g.iniciar('haceme el gasto');g.elegir({id:r.guia.id,op:'local'});g.elegir({id:r.guia.id,op:'accion',tipo:'gasto'});
 assert.equal(g.elegir({id:r.guia.id,op:'ejecutar',datos:{monto:'120',descripcion:'cena'}}).ejecutar.tipo,'gasto');
 g.vincularPendiente('test-gasto');assert.equal(g.alConfirmar('test-gasto').etapa,'oferta');g.elegir({id:r.guia.id,op:'aprender'});
 assert.deepEqual(g.resolver('haceme el gasto'),{tipo:'gasto'});
 assert.equal(g.resolver('haceme el gasto 150'),null);
}));
