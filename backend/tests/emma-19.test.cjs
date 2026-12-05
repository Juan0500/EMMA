'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {crearAliasAcciones, detectarEnsenanza}=require('../alias-acciones.cjs');
const {predecir}=require('../preview-habilidades.cjs');
const filas=new Map();
class MemDB { exec(){} prepare(sql){return {
 run(alias,accion,creado){filas.set(alias,{alias,accion,creado});return {changes:1};},
 all(){return [...filas.values()]}
}} }
function nueva(){filas.clear();return crearAliasAcciones({dbPath:':memory:',Database:MemDB});}
test('acepta ensenanza explicita en español uruguayo',()=>{
 assert.deepEqual(detectarEnsenanza('Emma, aprendé que exonera significa terminar una tarea'),{alias:'exonera',accion:'completar_tarea'});
 assert.deepEqual(detectarEnsenanza('EMMA, memorizá que la palabra exonera significa finalizar una tarea'),{alias:'exonera',accion:'completar_tarea'});
 assert.equal(detectarEnsenanza('si yo dijera exonera, qué pasaría'),null);
 assert.equal(detectarEnsenanza('aprendé que cancelar significa terminar una tarea')?.error?.length>0,true);
 assert.equal(detectarEnsenanza('aprendé que exonera significa pagar un gasto'),null);
});
test('no aprende sin confirmación',()=>{
 const m=nueva();assert.match(m.proponer('Aprendé que exonera significa completar una tarea'),/confirmaci[oó]n/);
 assert.equal(m.resolver('exonera la tarea 3'),null);
 assert.equal(filas.size,0);
 assert.equal(m.accion(m.publico().id,'cancelar').error,undefined);
 assert.equal(m.resolver('exonera la tarea 3'),null);
});
test('aprende y reconoce id variable pero nunca guarda tarea',()=>{
 const m=nueva();m.proponer('Emma, recordá que exonera significa terminar una tarea');
 assert.match(m.accion(m.publico().id,'confirmar').reply,/Aprendí/);
 assert.equal(filas.size,1);
 assert.equal(m.resolver('exonera la tarea 3').id,3);
 assert.equal(m.resolver('exonera la tarea 902').id,902);
 assert.equal(m.resolver('exonera tarea número 4').id,4);
 assert.equal(m.resolver('exonera'),null);
 assert.match(m.faltaNumero('exonera'),/número/);
});
test('bloquea negaciones, hipotéticos, dobles operaciones y conflicto con otros textos',()=>{
 const m=nueva();m.proponer('aprendé que exonera significa completar una tarea');m.accion(m.publico().id,'confirmar');
 for(const t of ['no exonera la tarea 3','si exonera la tarea 3','exonera la tarea 3 y borrala','exonera las tareas 3 y 4','¿podrías exonera la tarea 3?','exonera la tarea 0'])assert.equal(m.resolver(t),null,t);
});
test('persiste en SQLite y aparece en vista previa',()=>{
 const m=nueva();m.proponer('aprendé que exonera significa completar una tarea');m.accion(m.publico().id,'confirmar');
 const nuevo=crearAliasAcciones({dbPath:':memory:',Database:MemDB});
 assert.equal(nuevo.resolver('exonera la tarea 5')?.id,5);
 const p=predecir('exonera la tarea 5',{aliasAcciones:nuevo});
 assert.equal(p.destino,'local');assert.match(p.etiqueta,/frase aprendida/i);
 const q=predecir('aprendé que exonera significa completar una tarea',{aliasAcciones:nuevo});
 assert.equal(q.destino,'local');
});
test('confirmar texto y caducar no causa escrituras inesperadas',()=>{
 filas.clear();let reloj=100;const m=crearAliasAcciones({dbPath:':memory:',Database:MemDB,now:()=>reloj});
 m.proponer('aprendé que exonera significa completar una tarea');
 reloj+=11*60*1000;assert.equal(m.publico(),null);
 assert.equal(m.respuestaTexto('confirmar'),null);
 assert.equal(m.resolver('exonera la tarea 99'),null);
});
