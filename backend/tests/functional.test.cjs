"use strict";
const test = require('node:test');
const assert = require('node:assert/strict');
const { crearEdicionMovimientos, detectarEdicionMovimiento } = require('../movement-edit.cjs');
const { crearDialogoTareas } = require('../task-dialog.cjs');

function fakeDb() {
  const movimientos = new Map([
    [4, { id: 4, tipo: 'gasto', monto_centavos: 20000, categoria: 'Transporte', descripcion: 'transporte', fecha: '2026-10-31' }],
    [2, { id: 2, tipo: 'ingreso', monto_centavos: 1500000, categoria: 'Salario', descripcion: 'sueldo', fecha: '2026-10-31' }]
  ]);
  const historial = [];
  const tareas = [];
  return {
    movimientos, historial, tareas,
    buscarMovimiento: id => movimientos.get(id),
    actualizarMovimiento: ({id,original,montoCentavos,categoria,descripcion}) => {
      const actual=movimientos.get(id);
      if (!actual || actual.monto_centavos !== original.monto_centavos || actual.descripcion !== original.descripcion || actual.categoria !== original.categoria) return false;
      historial.push({id,antes:{...actual},despues:{montoCentavos,categoria,descripcion}});
      Object.assign(actual,{monto_centavos:montoCentavos,categoria,descripcion});
      return true;
    },
    crearTarea: (descripcion,fecha_limite) => { const id=tareas.length+1; tareas.push({id,descripcion,fecha_limite,estado:'pendiente'}); return id; },
    buscarTarea: id=>tareas.find(t=>t.id===id),
    completarTarea: id=>{const t=tareas.find(t=>t.id===id); if (!t||t.estado==='completada') return false; t.estado='completada'; return true;}
  };
}
const moneda=n=>`$${(n/100).toFixed(2)}`;
const validarFecha=(fecha,hora)=>{
  if(hora&&!fecha) return {ok:false,error:'falta fecha'};
  return {ok:true,valor:fecha?`${fecha}T${hora||'00:00'}:00`:null,texto:fecha?`${fecha}${hora?' '+hora:''}`:''};
};

test('Detecta edición de movimiento existente antes de inferir un gasto nuevo',()=>{
  assert.deepEqual(detectarEdicionMovimiento('EMMA, corregí el gasto número 4. No eran 200 pesos, eran 150.'),{id:4,tipo:'gasto'});
  assert.equal(detectarEdicionMovimiento('Gasté 200 pesos en transporte'),null);
  assert.equal(detectarEdicionMovimiento('Corregí el gasto #4').id,4);
});
test('Movimiento ya guardado: cambia solo tras confirmar y registra una auditoría',()=>{
  const db=fakeDb();
  const ed=crearEdicionMovimientos({db,moneda,mostrarSaldo:()=>''});
  const reply=ed.iniciar(4,'gasto','EMMA, corregí el gasto número 4. No eran 200 pesos, eran 150.');
  assert.match(reply,/200\.00/);
  assert.equal(ed.publico().etapa,'verificar');
  assert.equal(db.movimientos.get(4).monto_centavos,20000);
  const id=ed.publico().id;
  const selected=ed.accion(id,'confirmar');
  assert.match(selected.reply,/150\.00/);
  assert.equal(ed.publico().etapa,'confirmar');
  const confirmed=ed.accion(id,'confirmar');
  assert.match(confirmed.reply,/Actualicé el gasto #4/);
  assert.equal(db.movimientos.get(4).monto_centavos,15000);
  assert.equal(db.historial.length,1);
  assert.equal(ed.accion(id,'confirmar').error,true);
  assert.equal(db.historial.length,1);
});
test('Edición cancelada no modifica SQLite',()=>{
  const db=fakeDb();
  const ed=crearEdicionMovimientos({db,moneda,mostrarSaldo:()=>''});
  ed.iniciar(4,'gasto','Corregí el gasto #4');
  assert.equal(ed.publico().etapa,'verificar');
  ed.accion(ed.publico().id,'confirmar');
  assert.equal(ed.publico().etapa,'corregir');
  const r=ed.respuestaMensaje('El importe es 100');
  assert.match(r.reply,/100\.00/);
  const id=ed.publico().id;
  ed.accion(id,'cancelar');
  assert.equal(db.movimientos.get(4).monto_centavos,20000);
  assert.equal(db.historial.length,0);
});
test('Rechaza cambios al tipo incorrecto o ID inexistente',()=>{
  const db=fakeDb();
  const ed=crearEdicionMovimientos({db,moneda,mostrarSaldo:()=>''});
  assert.match(ed.iniciar(4,'ingreso','Corregí el ingreso #4'),/es un gasto/);
  assert.match(ed.iniciar(99,'gasto','Corregí el gasto #99'),/No encontré/);
  assert.equal(ed.publico(),null);
});
test('La descripción y la categoría se pueden corregir antes de confirmar',()=>{
  const db=fakeDb();
  const ed=crearEdicionMovimientos({db,moneda,mostrarSaldo:()=>''});
  ed.iniciar(4,'gasto','Corregí el gasto #4');
  ed.accion(ed.publico().id,'confirmar');
  ed.respuestaMensaje('La descripción es taxi');
  assert.match(ed.publico().resumen,/taxi/);
  ed.accion(ed.publico().id,'corregir');
  ed.respuestaMensaje('La categoría es Transporte');
  assert.match(ed.publico().resumen,/Transporte/);
  ed.accion(ed.publico().id,'confirmar');
  assert.equal(db.movimientos.get(4).descripcion,'taxi');
});
test('Una tarea sin fecha pide datos antes de permitir Confirmar',()=>{
  const db=fakeDb();
  const tasks=crearDialogoTareas({db,validarFecha});
  const r=tasks.crear({descripcion:'Estudiar programación',fecha:'',hora:''},'Tengo que estudiar programación');
  assert.match(r,/fecha límite/i);
  assert.equal(tasks.publico().etapa,'completar');
  assert.equal(db.tareas.length,0);
  assert.match(tasks.accion(tasks.publico().id,'confirmar').reply,/fecha límite/i);
  assert.equal(db.tareas.length,0);
  const change=tasks.respuestaMensaje('Mañana');
  assert.match(change.reply,/hora fija/i);
  assert.equal(tasks.publico().etapa,'completar');
  tasks.respuestaMensaje('Sin hora');
  assert.equal(tasks.publico().etapa,'confirmar');
  assert.equal(db.tareas.length,0);
  tasks.accion(tasks.publico().id,'confirmar');
  assert.equal(db.tareas.length,1);
});
test('Una tarea sin fecha explícita es válida y requiere confirmación',()=>{
  const db=fakeDb(); const tasks=crearDialogoTareas({db,validarFecha});
  tasks.crear({descripcion:'Comprar pan',fecha:'',hora:''},'Registrá comprar pan sin fecha');
  assert.equal(tasks.publico().etapa,'confirmar');
  tasks.accion(tasks.publico().id,'confirmar');
  assert.equal(db.tareas[0].fecha_limite,null);
});
test('Una tarea con fecha y hora expresas llega a confirmación; sin inventar fechas',()=>{
  const db=fakeDb(); const tasks=crearDialogoTareas({db,validarFecha});
  tasks.crear({descripcion:'Estudiar',fecha:'mañana',hora:'19:00'},'Mañana tengo que estudiar a las 19:00');
  assert.equal(tasks.publico().etapa,'confirmar');
  tasks.accion(tasks.publico().id,'cancelar');
  assert.equal(db.tareas.length,0);
  tasks.crear({descripcion:'Estudiar',fecha:'mañana',hora:'19:00'},'Tengo que estudiar');
  assert.equal(tasks.publico().etapa,'completar');
  assert.match(tasks.publico().faltantes.join(','),/fecha/);
});
test('Completar una tarea existente conserva el mismo flujo de confirmación',()=>{
  const db=fakeDb();db.crearTarea('Preparar presentación',null);
  const tasks=crearDialogoTareas({db,validarFecha});
  tasks.completar(1);
  assert.equal(tasks.publico().etapa,'confirmar');
  tasks.accion(tasks.publico().id,'confirmar');
  assert.equal(db.tareas[0].estado,'completada');
});
