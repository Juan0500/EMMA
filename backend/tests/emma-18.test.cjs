'use strict';const {test}=require('node:test'),assert=require('node:assert/strict');
const {predecir}=require('../preview-habilidades.cjs');
const {norm,idCompletar,patron}=require('../intenciones-aprendidas.cjs');
const {similitud,esConsultaSegura}=require('../memoria-audio.cjs');
test('indicador no ejecuta acciones ni requiere instancia SQLite',()=>{
 assert.equal(predecir('Gasté 200 pesos en pan').destino,'local');
 assert.match(predecir('¿Cuál es mi saldo?').etiqueta,/saldo/i);
 assert.equal(predecir('finaliza la tarea numero 3').destino,'local');
});
test('completar directo requiere afirmacion',()=>{
 assert.equal(idCompletar('marcá la tarea 3 como completa'),3);
 assert.equal(idCompletar('NO marcá la tarea 3 como completa'),null);
 assert.equal(idCompletar('Si marcás la tarea 3'),null);
});
test('sinonimos permiten otros numeros solo por patron numerico',()=>{
 assert.equal(patron('finaliza la tarea numero 3',3),'finaliza la tarea numero {id}');
 assert.equal(patron('no finalices la tarea 3',3),null);
});
test('memoria audio solo propone consultas seguras',()=>{
 assert.equal(esConsultaSegura('¿Cuál es mi saldo?'),true);
 assert.equal(esConsultaSegura('Gasté 100 pesos'),false);
 assert.equal(similitud(null,null),0);
});
test('aprende solo después de confirmación y conserva el número variable',()=>{
 const {crearIntencionesAprendidas}=require('../intenciones-aprendidas.cjs');
 const filas=new Map();
 class DB {exec(){} prepare(sql){return {
  run:(patron,tipo,fecha)=>{filas.set(patron,{patron,tipo,fecha});return {changes:1}},
  all:()=>Array.from(filas.values())
 }} }
 const m=crearIntencionesAprendidas({dbPath:':memory:',Database:DB});
 m.recordar('finaliza la tarea numero 3','modelo');
 assert.equal(m.iniciarCorreccion('la solicitud anterior era para marcar la tarea 3 como completa')?.id,3);
 assert.equal(m.resolver('finaliza la tarea numero 9'),null);
 assert.match(m.trasConfirmarTarea(),/Aprender frase/i);
 assert.match(m.respuestaAsociacion('Aprender frase'),/Aprendí/);
 assert.deepEqual(m.resolver('finaliza la tarea numero 9'),{tipo:'completar_tarea',id:9,aprendida:true});
 assert.equal(m.resolver('NO finaliza la tarea numero 9'),null);
});
