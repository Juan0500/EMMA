'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { mkdtempSync, rmSync, readFileSync } = require('node:fs');
const path = require('node:path'), os = require('node:os');
let Database; try { Database = require('better-sqlite3'); } catch { Database = require('node:sqlite').DatabaseSync; }
const { crearGuiaIntenciones, patronSeguro } = require('../guia-intenciones.cjs');
function dbTemporal(fn) { const d=mkdtempSync(path.join(os.tmpdir(),'emma22-'));
  const g=crearGuiaIntenciones({dbPath:path.join(d,'db.sqlite'),Database});
  try { return fn(g); } finally { g.cerrar(); rmSync(d,{force:true,recursive:true}); } }
function preparar(g, inicial, tipo, datos) {
  const r=g.iniciar(inicial); g.elegir({id:r.guia.id,op:'local'});
  g.elegir({id:r.guia.id,op:'accion',tipo});
  g.elegir({id:r.guia.id,op:'ejecutar',datos});
  return r.guia.id;
}
test('la habilidad crear tarea aprende la frase elegida, nunca los datos completados',()=>dbTemporal(g=>{
 const id=preparar(g,'neva task','crear_tarea',{descripcion:'Comprar pan'});
 g.vincularPendiente('confirmar-1');
 const oferta=g.alConfirmar('confirmar-1'); assert.equal(oferta.frase,'neva task');
 assert.equal(oferta.accion,'crear_tarea'); assert.equal(oferta.etapa,'oferta');
 assert.match(g.elegir({id,op:'aprender',frase:'nueva task'}).reply,/Aprendí/);
 assert.deepEqual(g.resolver('nueva task'),{tipo:'crear_tarea'});
 assert.equal(g.resolver('comprar pan'),null);
 assert.equal(g.resolver('neva task'),null);
}));
test('una expresión válida se puede aprender con un dato distinto después',()=>dbTemporal(g=>{
 const id=preparar(g,'registrar cosita','gasto',{descripcion:'almuerzo',monto:'150'});
 g.vincularPendiente('fin-1');g.alConfirmar('fin-1');
 g.elegir({id,op:'aprender',frase:'anota un gasto'});
 assert.deepEqual(g.resolver('anota un gasto'),{tipo:'gasto'});
 assert.equal(g.resolver('almuerzo'),null);
}));
test('sin confirmar la operación no ofrece ni aprende',()=>dbTemporal(g=>{
 const id=preparar(g,'neva task','crear_tarea',{descripcion:'Comprar pan'});
 assert.equal(g.alConfirmar('otro-id'),null);
 assert.equal(g.elegir({id,op:'aprender',frase:'nueva task'}).guia.etapa,'esperando');
 assert.equal(g.resolver('nueva task'),null);
}));
test('neva task abre la aclaración local sin depender de Qwen',()=>dbTemporal(g=>{
 assert.equal(g.esAmbigua('neva task'),true);
 const r=g.iniciar('neva task');
 assert.equal(r.guia.etapa,'destino');
}));
test('la frase rechazada conserva oferta y permite corregirla',()=>dbTemporal(g=>{
 const id=preparar(g,'neva task','crear_tarea',{descripcion:'Comprar pan'});
 g.vincularPendiente('fin-2');g.alConfirmar('fin-2');
 const r=g.elegir({id,op:'aprender',frase:'comprar 24 caramelos'});
 assert.equal(r.guia.etapa,'oferta');assert.equal(g.resolver('comprar 24 caramelos'),null);
 assert.match(g.elegir({id,op:'aprender',frase:'nueva task'}).reply,/Aprendí/);
}));
test('cancelar no guarda expresiones',()=>dbTemporal(g=>{
 const id=preparar(g,'neva task','crear_tarea',{descripcion:'Cantar'});
 g.elegir({id,op:'cancelar'}); assert.equal(g.resolver('neva task'),null);
}));
test('completar tarea reutiliza el número variable sin guardar el dato anterior',()=>dbTemporal(g=>{
 const id=preparar(g,'exonera la tarea 3','completar_tarea',{id:'3'});
 g.vincularPendiente('fin-3');g.alConfirmar('fin-3');
 g.elegir({id,op:'aprender',frase:'exonera la tarea 3'});
 assert.deepEqual(g.resolver('exonera la tarea 8'),{tipo:'completar_tarea',id:8});
 assert.equal(patronSeguro('no exonera la tarea 3','completar_tarea',3),null);
}));
test('el zorro permite arrastre y conserva su posición',()=>{
 const zorro=readFileSync(path.join(__dirname,'../../frontend/src/ZorroAnimado.jsx'),'utf8');
 assert.match(zorro,/setPointerCapture/);
 assert.match(zorro,/localStorage.setItem/);
});
test('la integración conserva la descripción ingresada en la guía',()=>{
 const server=readFileSync(path.join(__dirname,'../server.cjs'),'utf8');
 assert.match(server,/tareas\.crear\(\{descripcion:String\(datos\.descripcion\|\|''\),fecha:'',hora:''\},''\)/);
});
