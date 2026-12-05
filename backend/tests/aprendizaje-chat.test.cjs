"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const Module=require("node:module");
const original=Module._load;
Module._load=function(nombre,...rest){if(nombre==="better-sqlite3")return class SQLiteSimulado{};return original.call(this,nombre,...rest);};
const {responderAprendizaje,sugerenciaDeHorario,validarPrioridades}=require("../aprendizaje-chat.cjs");
const {validarAgenda}=require("../rutina-semanal.cjs");
const {consultarConsejoPersonal,consultarResumenPersonal}=require("../perfil-conversacional.cjs");
Module._load=original;

test("abre enseñanza en el chat sin escribir en base de datos",()=>{
 const r=responderAprendizaje("EMMA, conoceme mejor");
 assert.equal(r.view.kind,"aprendizaje");
 assert.equal(r.view.modo,"perfil");
 assert.equal(responderAprendizaje("¿Qué hora es?"),null);
});
test("horario en lenguaje natural requiere confirmación visual",()=>{
 const r=responderAprendizaje("Trabajo de lunes a viernes de 8:00 a 18:00");
 assert.deepEqual(r.view.sugerencia.dias,[0,1,2,3,4]);
 assert.equal(r.view.sugerencia.inicio,"08:00");
 assert.equal(r.view.sugerencia.fin,"18:00");
 assert.equal(r.view.sugerencia.tipo,"trabajo");
 assert.equal(sugerenciaDeHorario("estudio sábados de 23:00 a 05:00"),null);
});
test("no abre formulario cuando hay una operación pendiente",()=>{
 const r=responderAprendizaje("EMMA, actualizá mi rutina",{ocupado:true});
 assert.equal(r.view,undefined);
 assert.match(r.reply,/confirma|cancel/i);
});
test("valida bloques para evitar asignar tiempo libre sobre trabajo",()=>{
 const fijos=[{dia:0,tipo:"trabajo",descripcion:"oficina",inicio:"08:00",fin:"18:00"}];
 assert.equal(validarAgenda({bloques:fijos}).bloques.length,1);
 assert.throws(()=>validarAgenda({bloques:[...fijos,{dia:0,tipo:"libre",descripcion:"",inicio:"09:00",fin:"10:00"}]}),/superponen/);
});
test("prioridades verifican tipos y no se ejecutan solas",()=>{
 assert.deepEqual(validarPrioridades([{titulo:"Aprobar examen",nivel:"alta",completada:false}]),[{titulo:"Aprobar examen",nivel:"alta",completada:false}]);
 assert.throws(()=>validarPrioridades([{titulo:"Aprobar examen",nivel:"superior",completada:false}]),/nivel/);
});
test("planificacion prioriza la agenda validada y las prioridades sin mezclar texto antiguo",async()=>{
 const gestor={obtener:()=>({datos:{horarios:"estudio 18 a 23 todo el dia",rutina:"trabajo libre 8 a 18",objetivos:"Mejorar en facultad"}})};
 const agenda={obtener:()=>({bloques:[
  {dia:0,tipo:"trabajo",inicio:"08:00",fin:"18:00",descripcion:"oficina"},
  {dia:0,tipo:"estudio",inicio:"19:00",fin:"23:00",descripcion:"facultad"},
  {dia:5,tipo:"libre",inicio:"10:00",fin:"12:00",descripcion:"disponible"}]})};
 const prioridades={obtener:()=>({items:[{titulo:"Preparar parcial",nivel:"alta",completada:false}]})};
 const r=await consultarConsejoPersonal({gestor,rutinaSemanal:agenda,prioridades});
 assert.equal(r.source,"rutina-validada");
 assert.match(r.reply,/sábado 10:00–10:40/);
 assert.match(r.reply,/Preparar parcial/);
 assert.doesNotMatch(r.reply,/libre 8 a 18|18 a 23 todo el dia/);
 const resumen=await consultarResumenPersonal({gestor,rutinaSemanal:agenda});
 assert.match(resumen.reply,/3 espacios|3 bloques|2 compromisos/);
 assert.doesNotMatch(resumen.reply,/trabajo libre 8 a 18/);
});
test("si no hay disponibilidad no inventa horas",async()=>{
 const r=await consultarConsejoPersonal({gestor:{obtener:()=>({datos:{objetivos:"Estudiar"}})},rutinaSemanal:{obtener:()=>({bloques:[{dia:1,tipo:"trabajo",inicio:"08:00",fin:"18:00"}]})}});
 assert.equal(r.source,"rutina-sin-huecos");assert.match(r.reply,/no voy a ubicar/i);
});
