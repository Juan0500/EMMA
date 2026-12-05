"use strict";
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');
const rutas = {};
const datos = { tareas: [], movimientos: [{id:4,tipo:'gasto',monto_centavos:20000,categoria:'Transporte',descripcion:'transporte',fecha:'2026-10-31'}] };
const dbMock={
  dbPath: ':memory:',
  buscarMovimiento: id => datos.movimientos.find(m=>m.id===id),
  actualizarMovimiento: ({id,original,montoCentavos,categoria,descripcion}) => {
    const m=datos.movimientos.find(m=>m.id===id);
    if(!m || m.monto_centavos!==original.monto_centavos || m.categoria!==original.categoria || m.descripcion!==original.descripcion) return false;
    Object.assign(m,{monto_centavos:montoCentavos,categoria,descripcion}); return true;
  },
  listarMovimientos: (tipo) => datos.movimientos.filter(m=>!tipo||m.tipo===tipo),
  obtenerResumenFinanciero: () => {
    const ingresosCentavos=datos.movimientos.filter(m=>m.tipo==='ingreso').reduce((s,m)=>s+m.monto_centavos,0);
    const gastosCentavos=datos.movimientos.filter(m=>m.tipo==='gasto').reduce((s,m)=>s+m.monto_centavos,0);
    return {saldoInicialCentavos:2000000,ingresosCentavos,gastosCentavos,saldoCentavos:2000000+ingresosCentavos-gastosCentavos};
  },
  listarPendientes: () => datos.tareas.filter(t=>t.estado==='pendiente'),
  listarCompletadas: () => datos.tareas.filter(t=>t.estado==='completada'),
  buscarTarea: id => datos.tareas.find(t=>t.id===id),
  crearTarea: (descripcion,fecha_limite) => { const id=datos.tareas.length+1; datos.tareas.push({id,descripcion,fecha_limite,estado:'pendiente'});return id;},
  completarTarea: id => { const t=datos.tareas.find(t=>t.id===id);if(!t)return false;t.estado='completada';return true; }
};
const app={get:(p,fn)=>{rutas[`GET ${p}`]=fn;},post:(p,fn)=>{rutas[`POST ${p}`]=fn;},
  patch:(p,fn)=>{rutas[`PATCH ${p}`]=fn;},put:(p,fn)=>{rutas[`PUT ${p}`]=fn;},delete:(p,fn)=>{rutas[`DELETE ${p}`]=fn;},
  use(){},listen(_port,_host,cb){cb?.();}};
function express(){return app;} express.json=()=>{}; express.raw=()=>{}; express.static=()=>{};
const oldLoad=Module._load;
Module._load=function(id,parent,isMain){
  if(id==='express') return express;
  if(id==='./db.cjs' && (parent?.filename.endsWith(path.join('backend','server.cjs')) ||
      parent?.filename.endsWith(path.join('backend','chat-history.cjs'))))return dbMock;
  return oldLoad.call(this,id,parent,isMain);
};
const oldFetch=global.fetch;
let calls=0;
global.fetch=async(_uri,opts)=>{
  calls++;
  const msg=JSON.parse(opts.body).messages.at(-1).content;
  const tipo=/tarea|estudiar/i.test(msg) ? 'tarea':'general';
  return {ok:true,json:async()=>({message:{content:JSON.stringify({tipo,descripcion:'Estudiar',id_tarea:'',fecha:'',hora:'',monto:'',categoria:'',respuesta:'Hola'})}})};
};
require('../server.cjs');
Module._load=oldLoad;
async function request(method,url,body={}){
  let status=200,result;
  const res={status(n){status=n;return this;},json(x){result=x;return this;}};
  await rutas[`${method} ${url}`]({body},res);
  return {status, result};
}

test('Rutas HTTP: selección, corrección y guardado sin crear gasto nuevo',async()=>{
  const r=await request('POST','/api/chat',{message:'EMMA, corregí el gasto número 4. No eran 200 pesos, eran 150.'});
  assert.equal(r.status,200);
  assert.equal(r.result.interpretacion.tipo,'editar_movimiento');
  assert.equal(r.result.pending.etapa,'verificar');
  assert.equal(calls,0);
  assert.equal(datos.movimientos.length,1);
  assert.equal(datos.movimientos[0].monto_centavos,20000);
  const id=r.result.pending.id;
  const select=await request('POST','/api/operation',{id,action:'confirmar'});
  assert.equal(select.status,200);
  assert.equal(select.result.pending.etapa,'confirmar');
  assert.match(select.result.pending.resumen,/150/);
  assert.equal(datos.movimientos[0].monto_centavos,20000);
  const op=await request('POST','/api/operation',{id,action:'confirmar'});
  assert.equal(op.status,200);
  assert.equal(op.result.pending,null);
  assert.equal(datos.movimientos.length,1);
  assert.equal(datos.movimientos[0].monto_centavos,15000);
  assert.equal((await request('POST','/api/operation',{id,action:'confirmar'})).status,409);
});
test('Rutas HTTP: tarea incompleta pregunta primero día y luego hora',async()=>{
  const first=await request('POST','/api/chat',{message:'Tengo que estudiar'});
  assert.equal(first.result.pending.etapa,'completar');
  assert.match(first.result.reply,/fecha límite/i);
  assert.equal(datos.tareas.length,0);
  const second=await request('POST','/api/chat',{message:'mañana'});
  assert.match(second.result.reply,/hora fija/i);
  const third=await request('POST','/api/chat',{message:'sin hora'});
  assert.equal(third.result.pending.etapa,'confirmar');
  const id=third.result.pending.id;
  await request('POST','/api/operation',{id,action:'confirmar'});
  assert.equal(datos.tareas.length,1);
});
test.after(()=>{global.fetch=oldFetch;});
