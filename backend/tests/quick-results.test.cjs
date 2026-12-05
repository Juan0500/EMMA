"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { detectarConsultaTareas, vistaTareas, vistaSaldo, vistaMovimientos } = require("../quick-results.cjs");

const db = {
  listarPendientes: () => [{id: 9, descripcion: "Estudiar", fecha_limite: "2026-11-02T19:00:00"}],
  listarCompletadas: () => [{id: 3, descripcion: "Enviar informe", fecha_limite:null}],
  obtenerResumenFinanciero: () => ({saldoCentavos: 3455000, saldoInicialCentavos: 2000000, ingresosCentavos:1500000, gastosCentavos:45000}),
  listarMovimientos: (tipo) => [{id: 4, tipo: tipo || "gasto", monto_centavos: 20000, categoria: "Transporte", descripcion: "Ómnibus", fecha: "2026-10-31"}]
};
for (const input of ["¿Qué tareas tengo pendientes?", "Mostrame mis tareas", "Pasame las tareas pendientes", "Mis tareas", "Lista de pendientes", "¿Cuáles son mis tareas?"]) {
  test(`consulta pendientes rápida: ${input}`, () => assert.equal(detectarConsultaTareas(input), "pendientes"));
}
for (const input of ["Mostrame tareas completadas", "¿Qué tareas ya terminé?", "Pasame las tareas terminadas"]) {
  test(`consulta completadas rápida: ${input}`, () => assert.equal(detectarConsultaTareas(input), "completadas"));
}
for (const input of ["Registrá una tarea: estudiar mañana", "Marcá como completada la tarea 1", "Edita mi tarea 3", "¿Cuánto dinero tengo disponible?"]) {
  test(`no interceptar operación: ${input}`, () => assert.equal(detectarConsultaTareas(input), null));
}
test("tareas se preparan como datos estructurados", () => {
  const out = vistaTareas(db, "pendientes");
  assert.equal(out.view.kind, "tasks");
  assert.equal(out.view.items[0].id, 9);
  assert.match(out.view.items[0].fecha, /19:00/);
});
test("saldo y movimientos devuelven cantidades exactas", () => {
  assert.equal(vistaSaldo(db).saldo, 3455000);
  const lista = vistaMovimientos(db, "Mostrame los gastos");
  assert.equal(lista.kind, "movements");
  assert.equal(lista.items[0].monto, 20000);
});
