"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { corregirEtiquetas } = require("../correction-spelling.cjs");
const { crearDialogoFinanciero } = require("../finance-dialog.cjs");
const { crearEdicionMovimientos } = require("../movement-edit.cjs");
const { crearDialogoTareas } = require("../task-dialog.cjs");

function crearFinanzas() {
  const registros = [];
  const d = crearDialogoFinanciero({
    db: { registrarMovimiento(x) { registros.push(x); return registros.length; }, establecerSaldoInicial() {} },
    moneda: c => `${c / 100} pesos`, mostrarSaldo: () => "saldo de prueba", fechaActual: () => "2026-11-01"
  });
  return {d,registros};
}

test("Corrige etiquetas con errores mínimos, sin modificar los conceptos personales", () => {
  assert.equal(corregirEtiquetas("La descripsion correta es un xis"), "La descripcion correcta es un xis");
  assert.equal(corregirEtiquetas("El montto correcto es 250"), "El monto correcto es 250");
  assert.equal(corregirEtiquetas("La descripcion es montto"), "La descripcion es montto");
  assert.equal(corregirEtiquetas("La descripcion: xis"), "La descripcion: xis");
});

test("Un mensaje sin sentido en modo editar conserva toda la operación", () => {
  const {d,registros}=crearFinanzas();
  d.proponerMovimiento({tipo:"gasto"}, "Gasté 350 pesos en comida");
  const antes=d.publico();
  d.accion(antes.id,"corregir");
  const r=d.respuestaMensaje("plimfosh otraln");
  assert.match(r.reply,/no pude saber|indicame|correg/i);
  assert.equal(d.publico().id,antes.id);
  assert.match(d.publico().resumen,/350 pesos/);
  assert.match(d.publico().resumen,/Alimentación/);
  assert.equal(registros.length,0);
});

test("Error en etiqueta descripción se entiende y preserva monto y categoría", () => {
  const {d,registros}=crearFinanzas();
  d.proponerMovimiento({tipo:"gasto"}, "Gasté 350 pesos en comida");
  const id=d.publico().id;
  d.accion(id,"corregir");
  d.respuestaMensaje("La descripsion correta es un xis con papas");
  assert.match(d.publico().resumen,/350 pesos/);
  assert.match(d.publico().resumen,/Categoría: Alimentación/);
  assert.match(d.publico().resumen,/un xis con papas/);
  assert.equal(registros.length,0);
  d.accion(id,"cancelar");
  assert.equal(registros.length,0);
});

test("La respuesta 'no' en edición financiera pide aclaración, no descarta", () => {
  const {d}=crearFinanzas();
  d.proponerMovimiento({tipo:"gasto"}, "Gasté 100 pesos en comida");
  const id=d.publico().id;
  d.accion(id,"corregir");
  const r=d.respuestaMensaje("no");
  assert.match(r.reply,/dato|correcto|ajustar/i);
  assert.equal(d.publico().id,id);
});

test("Respuesta corta de categoría completa lo faltante y no sustituye descripción", () => {
  const {d}=crearFinanzas();
  d.proponerMovimiento({tipo:"gasto"}, "Gasté 350 pesos en un xis");
  assert.ok(d.publico().faltantes.includes("categoría"));
  d.respuestaMensaje("Es alimentación");
  assert.equal(d.publico().etapa,"confirmar");
  assert.match(d.publico().resumen,/Descripción: un xis/);
  assert.match(d.publico().resumen,/Categoría: Alimentación/);
});

test("Una palabra desconocida no sobrescribe descripción de un gasto completo", () => {
  const {d}=crearFinanzas();
  d.proponerMovimiento({tipo:"gasto"}, "Gasté 100 pesos en transporte");
  const id=d.publico().id;
  d.accion(id,"corregir");
  d.respuestaMensaje("aljrtiao");
  assert.match(d.publico().resumen,/Categoría: Transporte/);
  assert.match(d.publico().resumen,/Descripción: transporte/);
});

// Movimiento existente, en estado de edición, con texto mal escrito.
test("Edición existente: un 'no' ambiguo mantiene borrador", () => {
  const datos = { id:4,tipo:"gasto",monto_centavos:15000,categoria:"Transporte",descripcion:"ómnibus",fecha:"2026-11-01" };
  const db = { buscarMovimiento(id) { return id===4 ? {...datos} : null; }, actualizarMovimiento(){throw new Error("No debe guardar");} };
  const d=crearEdicionMovimientos({db,moneda:c=>`$${c/100}`,mostrarSaldo:()=>"saldo"});
  d.iniciar(4,"gasto", "");
  const id=d.publico().id;
  d.accion(id,"confirmar"); // seleccionar el movimiento
  assert.equal(d.publico().etapa,"corregir");
  d.respuestaMensaje("no");
  assert.equal(d.publico().id,id);
  d.respuestaMensaje("plmtkjhs");
  assert.equal(d.publico().id,id);
});
