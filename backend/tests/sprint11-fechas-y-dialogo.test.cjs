"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const { leerPeriodo, detectarConsultaRango, consultarRango }=require("../date-queries.cjs");
const { crearDialogoFinanciero }=require("../finance-dialog.cjs");
const ahora=new Date("2026-11-01T18:00:00.000Z");
function p(frase){return detectarConsultaRango(frase,ahora);}
const validos=[
 ["¿Qué tareas cumplí ayer?","tareas","completadas","2026-10-31","2026-11-01"],
 ["¿Cuánto cobré de sueldo el mes anterior?","finanzas","sueldo","2026-10-01","2026-11-01"],
 ["¿Qué te pedí el 30 de octubre?","historial","peticiones","2026-10-30","2026-10-31"],
 ["Mostrame movimientos del 10 al 20 de octubre","finanzas","todos","2026-10-10","2026-10-21"],
 ["Listame los gastos de la semana pasada","finanzas","gasto","2026-10-19","2026-10-26"],
 ["¿Cuáles fueron mis peticiones de hoy?","historial","peticiones","2026-11-01","2026-11-02"],
 ["Mostrame tareas creadas el 1 de noviembre","tareas","creadas","2026-11-01","2026-11-02"],
 ["¿Cuáles son mis tareas para el 01/11/2026?","tareas","programadas","2026-11-01","2026-11-02"],
 ["¿Cuántos ingresos tuve en octubre de 2026?","finanzas","ingreso","2026-10-01","2026-11-01"],
 ["Dame los movimientos entre 2026-10-31 y 2026-11-01","finanzas","todos","2026-10-31","2026-11-02"],
];
for(const [mensaje,dominio,accion,ini,fin] of validos){test(mensaje,()=>{
 const r=p(mensaje);assert.ok(r);assert.equal(r.dominio,dominio);assert.equal(r.accion,accion);assert.equal(r.rango.inicio,ini);assert.equal(r.rango.fin,fin);
});}
test("No responde a órdenes de alta o modificación",()=>{
 assert.equal(p("Gasté 100 pesos ayer"),null);
 assert.equal(p("Creá una tarea para mañana"),null);
 assert.equal(p("Cambiá el importe del gasto de ayer"),null);
});
test("Cruce de año, meses con días inválidos y rango invertido",()=>{
 const dec=new Date("2027-01-05T18:00:00Z");
 assert.equal(leerPeriodo("mes pasado",dec).inicio,"2026-12-01");
 assert.equal(leerPeriodo("el 31/02/2026",ahora),null);
 assert.equal(leerPeriodo("del 20 al 10 de octubre",ahora),null);
});
test("Los límites diarios siguen medianoche en Uruguay",()=>{
 const r=leerPeriodo("ayer",ahora);
 assert.equal(new Date(r.startMs).toISOString(),"2026-10-31T03:00:00.000Z");
 assert.equal(new Date(r.endMs).toISOString(),"2026-11-01T03:00:00.000Z");
});
function fakeDb(data){
 let closed=false;
 const db={prepare(sql){return {
   get(...args){if(/COUNT\(\*\)/i.test(sql)) return {n:data.length,cantidad:data.length,total:data.reduce((acc,x)=>acc+(x.monto_centavos||0),0)};throw Error('GET no esperado')},
   all(...args){if(/LIMIT 80/.test(sql))return data.slice(0,80);throw Error('ALL no esperado')}
 }},close(){closed=true}};
 return {db,closed:()=>closed};
}
test("La consulta de sueldo suma solo SQLite y presenta importes UYU",()=>{
 const m=fakeDb([{id:1,tipo:'ingreso',monto_centavos:200000,categoria:'Salario',descripcion:'sueldo',fecha:'2026-10-30'}]);
 const r=consultarRango("¿Cuánto cobré de sueldo el mes anterior?",{now:ahora,openDb:()=>m.db});
 assert.match(r.reply,/2\.000/);assert.match(r.reply,/sueldo/i);assert.equal(m.closed(),true);
});
test("Consultas de tareas completadas y peticiones anteriores",()=>{
 const t=fakeDb([{id:3,descripcion:'Repasar',fecha_limite:'2026-11-02',estado:'completada'}]);
 const a=consultarRango("¿Qué tareas cumplí ayer?",{now:ahora,openDb:()=>t.db});
 assert.match(a.reply,/Repasar/);
 const h=fakeDb([{content:'Decime las tareas de mañana',created_ms:Date.parse('2026-10-31T15:30:00Z')}]);
 const b=consultarRango("¿Qué te pedí ayer?",{now:ahora,openDb:()=>h.db});
 assert.match(b.reply,/Decime las tareas/);
});
function f(){const guardados=[];const d=crearDialogoFinanciero({db:{registrarMovimiento(op){guardados.push(op);return guardados.length}},moneda:c=>`${c/100} pesos`,mostrarSaldo:()=>'',fechaActual:()=>"2026-11-01"});return {d,guardados};}
test("Con un borrador abierto reconoce los 100 pesos antes de categoría y descripción",()=>{
 const {d,guardados}=f();d.proponerMovimiento({tipo:'gasto'},"Quiero registrar un gasto");
 d.respuestaMensaje("Gasté 100 pesos, categoría Transporte y descripción un taxi");
 assert.match(d.publico().resumen,/100 pesos/);assert.match(d.publico().resumen,/Transporte/);assert.match(d.publico().resumen,/un taxi/);
 assert.equal(d.publico().etapa,'confirmar');assert.equal(guardados.length,0);
});
test("Un número dentro de la descripción no sustituye el importe",()=>{
 const {d,guardados}=f();d.proponerMovimiento({tipo:'gasto'},"Quiero registrar un gasto");
 d.respuestaMensaje("La categoría es Transporte y la descripción son 2 boletos");
 assert.equal(d.publico().etapa,'completar');assert.ok(d.publico().faltantes.includes('monto'));assert.equal(guardados.length,0);
});
test("Respuestas de aclaración sin ejemplos particulares",()=>{
 const {d}=f(); d.proponerMovimiento({tipo:'gasto'},"Quiero registrar un gasto");
 d.accion(d.publico().id,'corregir');
 const r=d.respuestaMensaje('blablabla');
 assert.doesNotMatch(r.reply,/\bxis\b|\b250\b|\btaxi\b/i);
});
