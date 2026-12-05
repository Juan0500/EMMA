"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { crearEdicionMovimientos, montoCorregido, detectarEdicionMovimiento } = require("../movement-edit.cjs");
const { fechaLegible } = require("../date-display.cjs");
const { crearDialogoTareas } = require("../task-dialog.cjs");
const monedas = n => `$${(n/100).toFixed(2)}`;
function fakeDB() {
  const m = {id:4,tipo:"gasto",monto_centavos:20000,categoria:"Transporte",descripcion:"taxi",fecha:"2026-10-30"};
  let cambios = 0;
  const tareas = [];
  return {
    m, tareas, get cambios(){return cambios;}, buscarMovimiento: id => id===4 ? {...m} : undefined,
    actualizarMovimiento: ({id,original,montoCentavos,categoria,descripcion}) => {
      if (id!==4 || m.monto_centavos!==original.monto_centavos || m.descripcion!==original.descripcion) return false;
      Object.assign(m,{monto_centavos:montoCentavos,categoria,descripcion}); cambios++;return true;
    },
    crearTarea: (d,f) => {tareas.push({d,f});return tareas.length;},
    buscarTarea:()=>undefined
  };
}
function crear(db) {return crearEdicionMovimientos({db, moneda:monedas, mostrarSaldo:()=>"Saldo correcto"});}

test("Identifica solicitud sin indicar el nuevo importe",()=>{
  assert.deepEqual(detectarEdicionMovimiento("Necesito ajustar el movimiento 4"),{id:4,tipo:null});
  assert.deepEqual(detectarEdicionMovimiento("Corregí el gasto #4: no eran 100"),{id:4,tipo:"gasto"});
  assert.equal(detectarEdicionMovimiento("Gasté 4 pesos en comida"),null);
});
test("No confunde el importe negado con el nuevo valor",()=>{
  for (const s of ["no eran 100 pesos","No eran 100.","el importe no era 100", "No fue 100"]) {
    assert.equal(montoCorregido(s), undefined, s);
  }
  for (const s of ["No eran 100 pesos, eran 150", "no eran 100, en realidad eran 150", "no era 100 sino 150", "El importe correcto es 150", "150"]) {
    assert.equal(montoCorregido(s),15000,s);
  }
});
test("Inicia la selección del movimiento, pide dato, y no actualiza antes de confirmar dos veces",()=>{
  const db=fakeDB(); const ed=crear(db);
  const texto=ed.iniciar(4,null,"Necesito ajustar el movimiento 4");
  assert.match(texto,/¿Es este el movimiento/);
  assert.equal(ed.publico().etapa,"verificar");
  assert.equal(db.cambios,0);
  const id=ed.publico().id;
  assert.match(ed.accion(id,"confirmar").reply,/¿Qué querés modificar/);
  assert.equal(ed.publico().etapa,"corregir");
  const incomplete=ed.respuestaMensaje("No eran 100 pesos");
  assert.match(incomplete.reply,/Cuál es el importe correcto/);
  assert.equal(ed.publico().etapa,"corregir");
  assert.equal(db.cambios,0);
  assert.match(ed.respuestaMensaje("El importe correcto es 150").reply,/150/);
  assert.equal(ed.publico().etapa,"confirmar");
  assert.equal(db.cambios,0);
  assert.match(ed.accion(id,"confirmar").reply,/Actualicé el gasto/);
  assert.equal(db.m.monto_centavos,15000);
  assert.equal(db.cambios,1);
  assert.equal(ed.accion(id,"confirmar").error,true);
  assert.equal(db.cambios,1);
});
test("Comando que trae importe nuevo lo prepara solo después de elegir el movimiento",()=>{
  const db=fakeDB(); const ed=crear(db);
  ed.iniciar(4,"gasto","Corregí el gasto #4. No eran 200 pesos, eran 150.");
  assert.equal(ed.publico().etapa,"verificar");
  assert.equal(ed.respuestaMensaje("sí").manejado, true);
  assert.equal(ed.publico().etapa,"confirmar");
  assert.match(ed.publico().resumen,/Después: \$150/);
  assert.equal(db.cambios,0);
  ed.accion(ed.publico().id,"confirmar");
  assert.equal(db.m.monto_centavos,15000);
});

test("Mensaje inicial con importe negado pregunta por el valor correcto, no lo utiliza",()=>{
  const db=fakeDB();const ed=crear(db);
  ed.iniciar(4,"gasto","Quiero corregir el gasto #4, no eran 100 pesos");
  const r=ed.accion(ed.publico().id,"confirmar");
  assert.match(r.reply,/Cuál es el importe correcto/);
  assert.equal(ed.publico().etapa,"corregir");
  assert.equal(db.cambios,0);
});
test("La selección de otro ID o categoría no modifica nada",()=>{
  const db=fakeDB(); const ed=crear(db);
  assert.match(ed.iniciar(4,"ingreso","Corregir ingreso #4"), /es un gasto/);
  assert.equal(ed.publico(),null);
  assert.match(ed.iniciar(99,null,"Ajustar movimiento #99"),/No encontré/);
  assert.equal(db.cambios,0);
});

test("Cancelar la selección no modifica ningún movimiento",()=>{
  const db=fakeDB(); const ed=crear(db);
  ed.iniciar(4,null,"Necesito modificar el movimiento 4");
  const id=ed.publico().id;
  assert.match(ed.accion(id,"cancelar").reply,/cancelada/);
  assert.equal(ed.publico(),null);
  assert.equal(db.cambios,0);
});
test("Fechas: hoy, ayer, día cercano, año actual y año anterior",()=>{
  const ahora=new Date("2026-11-01T13:30:00Z"); // domingo, Uruguay 10:30
  assert.equal(fechaLegible("2026-11-01",ahora),"hoy (01/11)");
  assert.equal(fechaLegible("2026-10-31",ahora),"ayer (31/10)");
  assert.equal(fechaLegible("2026-10-29",ahora),"jueves pasado (29/10)");
  assert.equal(fechaLegible("2026-11-06",ahora),"próximo viernes (06/11)");
  assert.equal(fechaLegible("2026-02-13",ahora),"13/02");
  assert.equal(fechaLegible("2025-12-10",ahora),"10/12/2025");
  assert.equal(fechaLegible("2026-02-30",ahora),"2026-02-30");
});
test("Una tarea sin fecha queda como flexible y no se planifica sin datos",()=>{
  const db=fakeDB(); const tareas=crearDialogoTareas({db,validarFecha:(f,h)=>({ok:true,valor:f||null,texto:f||""})});
  const r=tareas.crear({descripcion:"Estudiar inglés",fecha:"",hora:""},"Tengo que estudiar inglés");
  assert.match(r,/pendiente de planificación/);
  tareas.respuestaMensaje("sin fecha");
  assert.equal(tareas.publico().etapa,"confirmar");
  const saved=tareas.accion(tareas.publico().id,"confirmar");
  assert.match(saved.reply,/Quedó sin fecha fija/);
  assert.equal(db.tareas.length,1);
  assert.equal(db.tareas[0].f,null);
});

test("Acepta 'Sí, es este' y variantes del texto que muestra la UI", () => {
  for (const frase of ["Sí, es este", "Si es este", "sí, es éste.", "Sí, es ese", "es este", "correcto", "sí"]) {
    const db = fakeDB();
    const ed = crear(db);
    ed.iniciar(4, null, "Necesito ajustar el movimiento 4");
    assert.equal(ed.publico().etapa, "verificar", frase);
    const respuesta = ed.respuestaMensaje(frase);
    assert.equal(respuesta.manejado, true, frase);
    assert.match(respuesta.reply, /Qué querés modificar/, frase);
    assert.equal(ed.publico().etapa, "corregir", frase);
    assert.equal(db.cambios, 0, frase);
  }
});

test("Si el importe nuevo ya coincide con el guardado, no propone confirmar una edición inexistente", () => {
  const db = fakeDB();
  db.m.monto_centavos = 15000;
  const ed = crear(db);
  ed.iniciar(4, null, "Necesito ajustar el movimiento 4");
  ed.respuestaMensaje("Sí, es este");
  assert.match(ed.respuestaMensaje("No eran 200 pesos").reply, /tiene registrado \$150.*no \$200/s);
  const r = ed.respuestaMensaje("150 pesos");
  assert.match(r.reply, /ya tiene esos datos|no hay ningún cambio/i);
  assert.equal(ed.publico().etapa, "corregir");
  assert.equal(db.cambios, 0);
  assert.match(ed.respuestaMensaje("El importe correcto es 140").reply, /Después: \$140/);
  assert.equal(ed.publico().etapa, "confirmar");
  assert.match(ed.accion(ed.publico().id, "confirmar").reply, /Actualicé/);
  assert.equal(db.m.monto_centavos, 14000);
  assert.equal(db.cambios, 1);
});

test("Editar al mismo importe en una solicitud inicial tampoco genera un cambio", () => {
  const db = fakeDB();
  const ed = crear(db);
  ed.iniciar(4, "gasto", "Corregí el gasto #4: no eran 100, eran 200");
  const r = ed.respuestaMensaje("Sí, es este");
  assert.match(r.reply, /no hay ningún cambio/i);
  assert.equal(ed.publico().etapa, "corregir");
  assert.equal(db.cambios, 0);
});

test("Cancela la selección textual con frase completa", () => {
  const db = fakeDB();
  const ed = crear(db);
  ed.iniciar(4, null, "Necesito ajustar el movimiento 4");
  assert.match(ed.respuestaMensaje("No, no es este").reply, /cancelada/i);
  assert.equal(ed.publico(), null);
  assert.equal(db.cambios, 0);
});
