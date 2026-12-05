"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { crearDialogoTareas } = require("../task-dialog.cjs");

function setup() {
  const tareas = new Map();
  let id = 1;
  const db = {
    crearTarea(desc, fecha) {
      const nuevo = id++;
      tareas.set(nuevo, { id: nuevo, descripcion: desc, fecha_limite: fecha, estado: "pendiente" });
      return nuevo;
    },
    buscarTarea(num) { return tareas.get(num); },
    completarTarea(num) {
      const t = tareas.get(num);
      if (!t || t.estado === "completada") return false;
      t.estado = "completada"; return true;
    }
  };
  function validarFecha(fecha, hora) {
    if (!fecha && !hora) return { ok: true, valor: null, texto: "" };
    if (!fecha) return { ok: false, error: "¿Para qué día es la tarea?" };
    if (hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return { ok: false, error: "Hora inválida" };
    return { ok: true, valor: `${fecha}T${hora || "00:00"}:00`, texto: `${fecha}${hora ? ` a las ${hora}` : ""}` };
  }
  return { dialogo: crearDialogoTareas({ db, validarFecha }), tareas, db };
}

test("Crear tarea: no guardar sin confirmar", () => {
  const { dialogo, tareas } = setup();
  const r = dialogo.crear({ descripcion: "Estudiar", fecha: "mañana", hora: "19:00" });
  assert.match(r, /Confirmar/); assert.equal(tareas.size, 0);
  assert.equal(dialogo.publico().tipo, "tarea");
});

test("Confirmar tarea crea una vez; segunda confirmación no duplica", () => {
  const { dialogo, tareas } = setup();
  dialogo.crear({ descripcion: "Estudiar", fecha: "mañana", hora: "19:00" });
  const id = dialogo.publico().id;
  assert.match(dialogo.accion(id, "confirmar").reply, /Registré la tarea #1/);
  assert.equal(tareas.size, 1);
  assert.equal(dialogo.publico(), null);
  assert.equal(dialogo.accion(id, "confirmar").error, true);
  assert.equal(tareas.size, 1);
});

test("Cancelar no modifica tareas", () => {
  const { dialogo, tareas } = setup();
  dialogo.crear({ descripcion: "Tarea", fecha: "", hora: "" });
  const op = dialogo.publico();
  assert.match(dialogo.accion(op.id, "cancelar").reply, /cancelada/);
  assert.equal(tareas.size, 0);
});

test("Corregir descripción y hora antes de guardar", () => {
  const { dialogo, tareas } = setup();
  dialogo.crear({ descripcion: "Estudiar programación", fecha: "mañana", hora: "19:00" });
  const id = dialogo.publico().id;
  dialogo.accion(id, "corregir");
  dialogo.respuestaMensaje("La descripción es estudiar matemáticas");
  dialogo.accion(id, "corregir");
  dialogo.respuestaMensaje("a las 20:30");
  const r = dialogo.accion(id, "confirmar");
  assert.match(r.reply, /matemáticas/);
  assert.equal(tareas.get(1).fecha_limite, "mañanaT20:30:00");
});

test("Tarea sin descripción solicita dato; luego permite confirmar", () => {
  const { dialogo, tareas } = setup();
  assert.match(dialogo.crear({ descripcion: "", fecha: "", hora: "" }), /actividad/);
  assert.equal(dialogo.publico().etapa, "completar");
  dialogo.respuestaMensaje("Preparar presentación");
  assert.equal(dialogo.publico().etapa, "completar");
  dialogo.respuestaMensaje("sin fecha");
  assert.equal(dialogo.publico().etapa, "confirmar");
  const id = dialogo.publico().id;
  dialogo.accion(id, "confirmar");
  assert.equal(tareas.get(1).descripcion, "Preparar presentación");
});

test("Hora sin fecha solicita fecha; respuesta mañana completa", () => {
  const { dialogo } = setup();
  assert.match(dialogo.crear({ descripcion: "Estudiar", fecha: "", hora: "19:00" }), /fecha límite|qué día|para qué día/i);
  dialogo.respuestaMensaje("mañana");
  assert.equal(dialogo.publico().etapa, "confirmar");
  assert.match(dialogo.publico().resumen, /mañana/);
});

test("Completar tarea requiere confirmar y no duplica", () => {
  const { dialogo, tareas, db } = setup();
  db.crearTarea("Leer", null);
  const r = dialogo.completar(1);
  assert.match(r, /Confirmar/);
  assert.equal(tareas.get(1).estado, "pendiente");
  const id = dialogo.publico().id;
  dialogo.accion(id, "confirmar");
  assert.equal(tareas.get(1).estado, "completada");
  assert.match(dialogo.completar(1), /ya estaba completada/);
});

test("No confirma operación pendiente de completar con datos incompletos", () => {
  const { dialogo, tareas } = setup();
  dialogo.crear({ descripcion: "", fecha: "", hora: "" });
  const id = dialogo.publico().id;
  assert.match(dialogo.accion(id, "confirmar").reply, /actividad/i);
  assert.equal(tareas.size, 0);
});

test("El ID obsoleto no opera otro borrador", () => {
  const { dialogo, tareas } = setup();
  dialogo.crear({ descripcion: "Uno", fecha: "", hora: "" });
  const anterior = dialogo.publico().id;
  dialogo.crear({ descripcion: "Dos", fecha: "", hora: "" });
  assert.equal(dialogo.accion(anterior, "confirmar").error, true);
  assert.equal(tareas.size, 0);
});

test("Extrae actividad, fecha y hora de una habilidad incrustada en una frase larga", () => {
  const {dialogo,tareas}=setup();
  const message="hoy necesito que crees una tarea para mí, sobre estudiar álgebra mañana a las 19:00";
  const reply=dialogo.crear({descripcion:"dato del modelo",fecha:"hoy",hora:"08:00"},message);
  assert.match(reply,/estudiar álgebra/);assert.match(reply,/mañana/);assert.match(reply,/19:00/);
  assert.doesNotMatch(dialogo.publico().resumen,/Fecha: hoy/);
  const id=dialogo.publico().id;dialogo.accion(id,"confirmar");
  assert.equal(tareas.get(1).descripcion,"estudiar álgebra");
  assert.equal(tareas.get(1).fecha_limite,"mañanaT19:00:00");
});
