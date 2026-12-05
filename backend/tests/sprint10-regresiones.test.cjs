"use strict";
const test = require('node:test');
const assert = require('node:assert/strict');
const { detectarMovimientoDirecto } = require('../fast-intents.cjs');
const { esInicioTarea, esDeclaracionHabito } = require('../chat-intent-guard.cjs');
const { crearDialogoFinanciero } = require('../finance-dialog.cjs');
const { crearDialogoTareas } = require('../task-dialog.cjs');
const { fechaLegible } = require('../date-display.cjs');

function finanzas() {
  const movimientos=[];
  const d=crearDialogoFinanciero({
    db:{registrarMovimiento(x){movimientos.push(x);return movimientos.length},establecerSaldoInicial(){}},
    moneda: c=>`${c/100} pesos`, mostrarSaldo:()=>'',fechaActual:()=> '2026-11-01'
  });
  return {d,movimientos};
}
const validaFecha=()=>({ok:true});

test('FIN-03: una solicitud incompleta de gasto se reconoce sin Qwen ni mutación', () => {
  assert.equal(detectarMovimientoDirecto('Quiero registrar un gasto')?.tipo,'gasto');
  const {d,movimientos}=finanzas();
  d.proponerMovimiento({tipo:'gasto'},'Quiero registrar un gasto');
  assert.equal(d.publico().etapa,'completar');
  assert.deepEqual(d.publico().faltantes,['monto','descripción','categoría']);
  assert.equal(movimientos.length,0);
});

test('FIN-13: gasto con etiquetas no se confunde con edición ni ingreso', () => {
  assert.equal(detectarMovimientoDirecto('Gasté 100 pesos, categoría Transporte y descripción un taxi')?.tipo,'gasto');
  const {d,movimientos}=finanzas();
  d.proponerMovimiento({tipo:'gasto'},'Gasté 100 pesos, categoría Transporte y descripción un taxi');
  assert.match(d.publico().resumen,/Gasto: 100 pesos/);
  assert.match(d.publico().resumen,/Categoría: Transporte/);
  assert.match(d.publico().resumen,/Descripción: un taxi/);
  assert.equal(d.publico().etapa,'confirmar');
  assert.equal(movimientos.length,0);
});

test('FIN-16: las comas separan la categoría de la descripción', () => {
  const {d}=finanzas();
  d.proponerMovimiento({tipo:'ingreso'},'Cobré 700 pesos, categoría Ventas, descripción venta de libros');
  assert.match(d.publico().resumen,/Categoría: Ventas/);
  assert.match(d.publico().resumen,/Descripción: venta de libros/);
});

test('TAR-02: al abrir una tarea sin describirla no se inventa una actividad', () => {
  assert.equal(esInicioTarea('Quiero registrar una tarea'),true);
  const t=crearDialogoTareas({db:{},validarFecha:validaFecha});
  t.crear({descripcion:'limpiar el baño',fecha:'',hora:''},'Quiero registrar una tarea');
  assert.match(t.publico().resumen,/Tarea: sin indicar/);
  assert.equal(t.publico().etapa,'completar');
});

test('RES-05: declarar hábito no se clasifica como orden de tarea', () => {
  assert.equal(esDeclaracionHabito('Casi siempre estudio por las noches'),true);
  assert.equal(esDeclaracionHabito('Generalmente trabajo de mañana'),true);
  assert.equal(esDeclaracionHabito('Recordame que tengo que estudiar por las noches'),false);
});

test('Fechas de tarjetas: hoy y mañana legibles en zona Uruguay', () => {
  const ahora=new Date('2026-11-01T15:00:00.000Z');
  assert.match(fechaLegible('2026-11-01',ahora),/hoy/i);
  assert.match(fechaLegible('2026-11-02',ahora),/mañana/i);
});

test('No se guarda un gasto con datos incompletos al confirmar', () => {
  const {d,movimientos}=finanzas();
  d.proponerMovimiento({tipo:'gasto'},'Quiero registrar un gasto');
  const p=d.publico();
  d.accion(p.id,'confirmar');
  assert.equal(movimientos.length,0);
});
