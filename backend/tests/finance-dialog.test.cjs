"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  crearDialogoFinanciero, centavosImporte, conceptoDesdeMensaje, categoriaPorConcepto
} = require("../finance-dialog.cjs");

function setup() {
  const data = { saldo: 0, movimientos: [], ultimoId: 0 };
  const db = {
    establecerSaldoInicial(x) { data.saldo = x; },
    registrarMovimiento(op) { data.movimientos.push({ ...op }); return ++data.ultimoId; }
  };
  const dialog = crearDialogoFinanciero({
    db,
    moneda: n => `UYU ${n/100}`,
    mostrarSaldo: () => `Saldo de prueba: ${data.saldo + data.movimientos.reduce((s,m)=>s+(m.tipo==='ingreso'?m.montoCentavos:-m.montoCentavos),0)}`,
    fechaActual: () => "2026-11-01"
  });
  return { dialog, data };
}

test("extrae moneda uruguaya sin usar floats para guardarla", () => {
  assert.equal(centavosImporte("15.000"),1500000);
  assert.equal(centavosImporte("1.234,50"),123450);
  assert.equal(centavosImporte("1234.50"),123450);
  assert.equal(centavosImporte("0", true),0);
  assert.equal(centavosImporte("0"),null);
  assert.equal(centavosImporte("1,200"),null);
});

test("reconoce importes escritos con mil en cifras o palabras",()=>{
 for(const message of ['Gasté 10 mil pesos en comida','Gasté diez mil pesos en comida']){
  const {dialog,data}=setup();
  dialog.proponerMovimiento({tipo:'gasto'},message);
  assert.match(dialog.publico().resumen,/UYU 10000/,message);
  assert.equal(dialog.publico().etapa,'confirmar',message);
  dialog.accion(dialog.publico().id,'confirmar');
  assert.equal(data.movimientos[0].montoCentavos,1000000,message);
 }
});

test("no inventa ni descripción ni categoría cuando solo se menciona dinero", () => {
  const {dialog,data} = setup();
  const reply = dialog.proponerMovimiento({tipo:'gasto'}, "Gasté 100 pesos");
  assert.match(reply,/en qué gastaste|descripción|gastaste/i);
  assert.deepEqual(dialog.publico().faltantes,["descripción","categoría"]);
  assert.match(dialog.publico().resumen,/sin indicar/);
  assert.equal(data.movimientos.length,0);
  dialog.respuestaMensaje("en comida");
  const p=dialog.publico();
  assert.equal(p.etapa,"confirmar");
  assert.match(p.resumen,/Alimentación/);
  assert.match(p.resumen,/comida/);
  assert.equal(data.movimientos.length,0);
  const confirmed = dialog.accion(p.id,'confirmar');
  assert.match(confirmed.reply,/Registré/);
  assert.equal(data.movimientos.length,1);
  assert.equal(data.movimientos[0].montoCentavos,10000);
  assert.equal(data.movimientos[0].categoria,'Alimentación');
  assert.equal(dialog.publico(),null);
  assert.equal(dialog.accion(p.id,'confirmar').error,true);
  assert.equal(data.movimientos.length,1);
});

test("permite corregir monto y descripción sin reclasificar la categoría implícitamente", () => {
  const {dialog,data} = setup();
  dialog.proponerMovimiento({tipo:'gasto'}, "Gasté 100 pesos en comida");
  const id=dialog.publico().id;
  assert.equal(dialog.publico().etapa,'confirmar');
  dialog.accion(id,'corregir');
  dialog.respuestaMensaje('El importe es 200');
  assert.match(dialog.publico().resumen,/UYU 200/);
  dialog.accion(id,'corregir');
  dialog.respuestaMensaje('La descripción es taxi');
  assert.match(dialog.publico().resumen,/Alimentación/);
  assert.match(dialog.publico().resumen,/taxi/);
  assert.equal(data.movimientos.length,0);
  dialog.accion(id,'confirmar');
  assert.equal(data.movimientos[0].montoCentavos,20000);
  assert.equal(data.movimientos[0].categoria,'Alimentación');
  assert.equal(data.movimientos[0].descripcion,'taxi');
});

test("cancelar y rechazar confirmación duplicada no alteran SQLite", () => {
  const {dialog,data} = setup();
  dialog.proponerMovimiento({tipo:'ingreso'}, "Hoy recibí 15.000 pesos de sueldo");
  const p=dialog.publico();
  assert.match(p.resumen,/Salario/);
  assert.match(p.resumen,/15000/);
  dialog.accion(p.id,'cancelar');
  assert.equal(data.movimientos.length,0);
  assert.equal(dialog.accion(p.id,'confirmar').error,true);
});

test("saldo inicial configurable requiere confirmación", () => {
  const {dialog,data} = setup();
  dialog.proponerSaldoInicial('saldo inicial 20000 pesos');
  assert.equal(data.saldo,0);
  const p=dialog.publico();
  assert.equal(p.etapa,'confirmar');
  dialog.accion(p.id,'confirmar');
  assert.equal(data.saldo,2000000);
});

test("saldo inicial sin monto pide dato; no utiliza valor supuesto", () => {
  const {dialog,data} = setup();
  dialog.proponerSaldoInicial('establecer saldo inicial');
  assert.deepEqual(dialog.publico().faltantes,['monto']);
  dialog.respuestaMensaje('El saldo es 250');
  assert.equal(dialog.publico().etapa,'confirmar');
  dialog.accion(dialog.publico().id,'confirmar');
  assert.equal(data.saldo,25000);
});

test("concepto de usuario no se inventa a partir del modelo", () => {
  assert.equal(conceptoDesdeMensaje('Gasté 100 pesos'), '');
  assert.equal(conceptoDesdeMensaje('Gasté 450 pesos en comida'), 'comida');
  assert.equal(conceptoDesdeMensaje('Hoy recibí 15.000 pesos de sueldo'), 'sueldo');
  assert.equal(categoriaPorConcepto('gasto','sueldo'),'');
});

test("si una corrección contiene dos importes, pide uno solo", () => {
  const {dialog} = setup();
  dialog.proponerMovimiento({tipo:'gasto'}, "Gasté 100 pesos en comida");
  const id=dialog.publico().id;
  dialog.accion(id,'corregir');
  const r=dialog.respuestaMensaje('El monto era 200, no 100');
  assert.match(r.reply,/más de un importe/);
  assert.match(dialog.publico().resumen,/UYU 100/);
});

test("corrige frases naturales 'no era comida, era transporte' sin conservar la primera categoría", () => {
  const { dialog } = setup();
  dialog.proponerMovimiento({tipo: 'gasto'}, 'Gasté 100 pesos en comida');
  const id=dialog.publico().id;
  dialog.accion(id,'corregir');
  dialog.respuestaMensaje('no era comida, era transporte');
  assert.match(dialog.publico().resumen,/Categoría: Transporte/);
  assert.match(dialog.publico().resumen,/Descripción: transporte/);
});
