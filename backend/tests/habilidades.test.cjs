"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { crearGestorHabilidades, interpretarPeriodo } = require("../habilidades.cjs");

function configurar(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "emma-habilidades-"));
  let reloj = new Date("2026-11-01T23:00:00Z");
  const nombre = path.join(dir, "test.sqlite");
  const app = crearGestorHabilidades({ dbPath: nombre, ahora: () => reloj });
  t.after(() => { app.cerrar(); fs.rmSync(dir, {recursive:true, force:true}); });
  return { app, setFecha: (fecha) => { reloj = new Date(fecha); }, nombre };
}
test("catálogo actual de habilidades del proyecto", t => {
  const {app} = configurar(t);
  assert.ok(app.catalogo().find(s => s.id === "tareas").acciones.some(a=>a.id==='crear_tarea'));
  assert.ok(app.catalogo().find(s => s.id === "voz").acciones.some(a=>a.id==='voz_escuchar'));
  assert.match(app.procesarMensaje("¿Qué habilidades tenés?"), /Organización/);
});
test("no se guarda sin confirmación, y se cancela sin guardar", t => {
  const {app} = configurar(t);
  assert.match(app.procesarMensaje("¿Podés enviar un correo?"), /¿Querés anotarla/);
  assert.equal(app.solicitudes().length, 0);
  assert.equal(app.publico().tipo, "habilidad");
  assert.match(app.accion(app.publico().id, "cancelar").reply, /no anoté/);
  assert.equal(app.solicitudes().length, 0);
});
test("confirmación con boton o texto y duplicados", t => {
  const {app} = configurar(t);
  app.procesarMensaje("Anotá una habilidad: controlar luces inteligentes");
  assert.match(app.accion(app.publico().id, "confirmar").reply, /habilidad #1/);
  assert.equal(app.solicitudes().length, 1);
  assert.match(app.procesarMensaje("Anotá una habilidad: CONTROLAR luces inteligentes"), /Ya está registrada/);
  assert.equal(app.solicitudes().length, 1);
  app.procesarMensaje("¿Podés buscar el clima?");
  assert.match(app.procesarMensaje("sí"), /Anoté/);
  assert.equal(app.solicitudes().length, 2);
});
test("informes día y semana en Montevideo con cambio de fecha", t => {
  const {app,setFecha} = configurar(t);
  app.procesarMensaje("Quiero que aprendas a crear PDFs");
  app.procesarMensaje("sí");
  assert.match(app.procesarMensaje("resumen de habilidades de hoy"), /#1/);
  assert.match(app.procesarMensaje("habilidades registradas el 01\/11\/2026"), /#1/);
  assert.match(app.procesarMensaje("habilidades de esta semana"), /#1/);
  setFecha("2026-11-02T14:00:00Z");
  assert.match(app.procesarMensaje("habilidades de ayer"), /#1/);
  assert.match(app.procesarMensaje("habilidades de hoy"), /No encontré/);
});
test("marcar implementada y devolver a pendiente solo cambia estado", t => {
  const {app} = configurar(t);
  app.procesarMensaje("Anotá una habilidad: crear alarmas");
  app.procesarMensaje("confirmar");
  assert.match(app.procesarMensaje("Marcá la habilidad 1 como implementada"), /implementada/);
  assert.equal(app.solicitudes()[0].estado, "implementada");
  assert.match(app.procesarMensaje("habilidades implementadas esta semana"), /#1/);
  assert.match(app.procesarMensaje("Marcá la habilidad #1 como pendiente"), /pendiente/);
  assert.equal(app.solicitudes()[0].estado, "pendiente");
});
test("no secuestra preguntas generales ni funciones existentes", t => {
  const {app} = configurar(t);
  assert.equal(app.procesarMensaje("¿Podés explicarme qué es la fotosíntesis?"), null);
  assert.match(app.procesarMensaje("¿Podés registrar una tarea?"), /ya tengo/);
  assert.equal(app.procesarMensaje("Gasté 100 pesos en comida"), null);
  assert.equal(app.procesarMensaje("Quiero registrar una tarea"), null);
  assert.equal(app.procesarMensaje("¿Cuál es mi saldo?"), null);
  assert.equal(app.procesarMensaje("Hola Emma"), null);
});
test("cambio de tema descarta propuesta sin bloquear al asistente", t => {
  const {app} = configurar(t);
  app.procesarMensaje("¿Podés poner una alarma?");
  assert.ok(app.publico());
  assert.equal(app.procesarMensaje("Quiero registrar una tarea"), null);
  assert.equal(app.publico(), null);
  assert.equal(app.solicitudes().length, 0);
});
test("ocupación y validaciones impiden solicitudes no válidas", t => {
  const {app} = configurar(t);
  assert.match(app.procesarMensaje("¿Podés mandar un correo?", {ocupado:true}), /Primero terminá/);
  assert.equal(app.publico(), null);
  assert.match(app.procesarMensaje("Anotá una habilidad: x"), /Describime/);
  assert.match(app.procesarMensaje("Marcá la habilidad 999 como implementada"), /No encontré/);
  assert.match(app.procesarMensaje("habilidades del 31\/02\/2026"), /No reconocí/);
});
test("solicitudes se recuperan de SQLite tras reiniciar", t => {
  const {app, nombre} = configurar(t);
  app.procesarMensaje("Anotá una habilidad: enviar recordatorios al teléfono");
  app.procesarMensaje("sí");
  const copia = crearGestorHabilidades({dbPath:nombre});
  assert.equal(copia.solicitudes().length, 1);
  assert.equal(copia.solicitudes()[0].estado,"pendiente");
  copia.cerrar();
});
test("semana empieza lunes y fechas específicas", () => {
  const base = new Date("2026-11-01T23:00:00Z");
  assert.deepEqual(interpetar("habilidades esta semana", base), ["2026-10-26", "2026-11-02"]);
  assert.deepEqual(interpetar("habilidades semana pasada", base), ["2026-10-19", "2026-10-26"]);
});
function interpetar(texto, base) {const p = interpretarPeriodo(texto, base); return [p.inicio,p.fin];}
