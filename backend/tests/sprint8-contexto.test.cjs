"use strict";
const test = require('node:test');
const assert = require('node:assert/strict');
const {crearContextoBreve} = require('../contexto-breve.cjs');
const {crearDialogoFinanciero} = require('../finance-dialog.cjs');

test('Calcula suma sin Ollama y guarda el resultado de un turno', () => {
  const c = crearContextoBreve();
  c.avanzar();
  assert.deepEqual(c.calcular('Emma, ¿cuánto es 120 + 35?').valor,155);
  c.avanzar();
  assert.equal(c.referencia('bien, crea un gasto con ese valor').valor,155);
});

test('No inventa resultado de respuestas antiguas ni de un cálculo ambiguo', () => {
  const c=crearContextoBreve();
  c.avanzar();
  assert.match(c.referencia('crea un gasto con ese valor').error,/No tengo/);
  assert.equal(c.calcular('Cuánto es mi saldo'),null);
  assert.equal(c.calcular('20 / 0').valor,undefined);
  c.calcular('100 + 30');c.avanzar();c.avanzar();
  assert.match(c.referencia('crea un gasto con ese valor').error,/No tengo/);
});

test('Una referencia de cálculo inicia borrador SIN guardar automáticamente', () => {
  const items=[];
  const c=crearContextoBreve(); c.avanzar(); c.calcular('150+200'); c.avanzar();
  const {valor}=c.referencia('Emma, crea un gasto con ese valor');
  const dialogo=crearDialogoFinanciero({db:{ registrarMovimiento:(op)=>{items.push(op);return 1;} },moneda:v=>`UYU ${v/100}`,mostrarSaldo:()=>'',fechaActual:()=> '2026-11-01'});
  const respuesta=dialogo.proponerMovimiento({tipo:'gasto'},`Gasté ${valor} pesos`);
  assert.match(respuesta,/descripci|en qué|fue/i);
  assert.equal(dialogo.publico().etapa,'completar');
  assert.equal(items.length,0);
});

test('El diálogo pide cada dato faltante de modo específico y conserva los demás',()=>{
 const dialogo=crearDialogoFinanciero({db:{},moneda:v=>`UYU ${v/100}`,mostrarSaldo:()=>'',fechaActual:()=> '2026-11-01'});
 assert.match(dialogo.proponerMovimiento({tipo:'gasto'},'Gasté 350 pesos en un xis'), /categoría/i);
 const id=dialogo.publico().id;
 assert.match(dialogo.respuestaMensaje('Es alimentación').reply,/¿Está bien así/i);
 const antes=dialogo.publico().resumen;
 dialogo.accion(id,'corregir');
 const despues=dialogo.respuestaMensaje('La descripsion correcta es un xis con papas');
 assert.match(despues.reply,/actualicé la descripción/i);
 assert.match(dialogo.publico().resumen,/Alimentación/);
 assert.match(dialogo.publico().resumen,/350/);
 assert.match(dialogo.publico().resumen,/xis con papas/);
});
