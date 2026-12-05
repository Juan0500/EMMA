"use strict";
// Prueba de rutas sin conectarse a Ollama ni a la base real del usuario.
// Se reemplazan esos servicios por simulaciones en memoria.
const test = require("node:test");
const assert = require("node:assert/strict");
const Module = require("node:module");
const path = require("node:path");

const rutas = {};
const datos = { movimientos: [], saldo: 0, tareas: [] };
const dbMock = {
  dbPath: ':memory:',
  listarPendientes: () => datos.tareas.filter(t=>t.estado==='pendiente'),
  listarCompletadas: () => datos.tareas.filter(t=>t.estado==='completada'),
  crearTarea: (desc, fecha) => {
    const id = datos.tareas.length+1;
    datos.tareas.push({id, descripcion:desc, fecha_limite:fecha,estado:'pendiente'});
    return id;
  },
  buscarTarea: id => datos.tareas.find(t=>t.id===id),
  completarTarea: id => {
    const t=datos.tareas.find(t=>t.id===id);
    if(!t || t.estado!=='pendiente') return false;
    t.estado='completada';return true;
  },
  registrarMovimiento: op => { datos.movimientos.push(op);return datos.movimientos.length; },
  establecerSaldoInicial: monto => { datos.saldo=monto; },
  obtenerResumenFinanciero: () => {
    const ingresosCentavos=datos.movimientos.filter(m=>m.tipo==='ingreso').reduce((s,m)=>s+m.montoCentavos,0);
    const gastosCentavos=datos.movimientos.filter(m=>m.tipo==='gasto').reduce((s,m)=>s+m.montoCentavos,0);
    return { saldoInicialCentavos: datos.saldo, ingresosCentavos, gastosCentavos,
      saldoCentavos: datos.saldo+ingresosCentavos-gastosCentavos };
  },
  listarMovimientos: () => datos.movimientos.map((m,i)=>({id:i+1,...m,monto_centavos:m.montoCentavos}))
};
const fakeApp = { get: (p,fn)=>rutas[`GET ${p}`]=fn,
  post:(p,fn)=>rutas[`POST ${p}`]=fn, put:(p,fn)=>rutas[`PUT ${p}`]=fn,
  patch:(p,fn)=>rutas[`PATCH ${p}`]=fn, delete:(p,fn)=>rutas[`DELETE ${p}`]=fn,
  use() {}, listen(_p,_host,cb) { cb?.(); } };
function expressMock() { return fakeApp; }
expressMock.json=()=>{};
expressMock.raw=()=>{};
expressMock.static=()=>{};

const originalLoad=Module._load;
Module._load=function(req,parent,isMain) {
  if(req==='express') return expressMock;
  if(req==='./db.cjs' && (parent?.filename.endsWith(path.join('backend','server.cjs')) ||
      parent?.filename.endsWith(path.join('backend','chat-history.cjs')))) return dbMock;
  return originalLoad.call(this,req,parent,isMain);
};
const savedFetch=global.fetch;
let aiCalls=0;
global.fetch=async (_url, opts)=> {
  aiCalls++;
  const message=JSON.parse(opts.body).messages.at(-1).content;
  const type=/gaste|gast[eé]/i.test(message) ? 'gasto' : /recibi|recib[ií]/i.test(message) ? 'ingreso' :
    /tengo que/i.test(message) ? 'tarea' : 'general';
  const content=JSON.stringify({tipo:type,descripcion:'comida',id_tarea:'',fecha:'',hora:'',monto:'100',
    categoria:'alimentacion',respuesta:'Hola'});
  return { ok:true,json:async()=>({message:{content}}) };
};
require('../server.cjs');
Module._load=originalLoad;

async function request(method,endpoint,body={}) {
  let status=200, data;
  const res={ status(n){status=n;return this;}, json(obj){data=obj;return this;} };
  await rutas[`${method} ${endpoint}`]({body},res);
  return { status, data };
}

test('API: gasto incompleto pide descripción sin adoptar la comida inventada por el LLM', async () => {
  const result=await request('POST','/api/chat',{message:'Gasté 100 pesos'});
  assert.equal(result.status,200);
  assert.equal(result.data.pending.etapa,'completar');
  assert.deepEqual(result.data.pending.faltantes,['descripción','categoría']);
  assert.equal(datos.movimientos.length,0);
  assert.equal(aiCalls,0); // la ruta financiera determinista evita Qwen
  const follow=await request('POST','/api/chat',{message:'en transporte'});
  assert.equal(follow.data.pending.etapa,'confirmar');
  assert.match(follow.data.pending.resumen,/Transporte/);
  assert.match(follow.data.pending.resumen,/transporte/);
  assert.equal(aiCalls,0); // corrección tampoco requiere invocar el LLM
  const id=follow.data.pending.id;
  const confirmed=await request('POST','/api/operation',{id,action:'confirmar'});
  assert.equal(confirmed.status,200);
  assert.equal(confirmed.data.pending.tipo,'memoria');
  assert.equal(datos.movimientos.length,1);
  assert.equal(datos.movimientos[0].montoCentavos,10000);
  await request('POST','/api/operation',{id:confirmed.data.pending.id,action:'cancelar'});
  const duplicate=await request('POST','/api/operation',{id,action:'confirmar'});
  assert.equal(duplicate.status,409);
  assert.equal(datos.movimientos.length,1);
});

test('API: corrección vía botón no guarda hasta confirmar', async () => {
  const initial=await request('POST','/api/chat',{message:'Recibí 15.000 pesos de sueldo'});
  assert.equal(initial.data.pending.etapa,'confirmar');
  const id=initial.data.pending.id;
  await request('POST','/api/operation',{id,action:'corregir'});
  assert.equal(datos.movimientos.length,1);
  const change=await request('POST','/api/chat',{message:'El monto es 16000'});
  assert.equal(change.data.pending.etapa,'confirmar');
  assert.match(change.data.pending.resumen,/16.000/);
  await request('POST','/api/operation',{id,action:'cancelar'});
  assert.equal(datos.movimientos.length,1);
});

test('API: tareas siguen operando y saldo no cambia por tareas', async () => {
  const result=await request('POST','/api/chat',{message:'Tengo que estudiar'});
  assert.equal(datos.tareas.length,0);
  assert.equal(result.data.pending.tipo,'tarea');
  assert.equal(result.data.pending.etapa,'completar');
  const completed=await request('POST','/api/chat',{message:'sin fecha'});
  assert.equal(completed.data.pending.etapa,'confirmar');
  const id=completed.data.pending.id;
  const confirm=await request('POST','/api/operation',{id,action:'confirmar'});
  assert.match(confirm.data.reply,/Registré la tarea/);
  assert.equal(datos.tareas.length,1);
  const saldo=await request('POST','/api/chat',{message:'¿Cuál es mi saldo?'});
  assert.equal(saldo.data.pending,undefined);
  assert.match(saldo.data.reply,/saldo registrado/i);
  assert.equal(datos.movimientos.length,1);
});

test('API: permite corregir y cancelar una tarea sin guardar', async () => {
  const first=await request('POST','/api/chat',{message:'Tengo que estudiar'});
  const id=first.data.pending.id;
  assert.equal(datos.tareas.length,1);
  const correction=await request('POST','/api/operation',{id,action:'corregir'});
  assert.match(correction.data.reply,/Qué querés cambiar/);
  await request('POST','/api/chat',{message:'La descripción es repasar física'});
  assert.match((await request('GET','/api/pending')).data.pending.resumen,/física/);
  await request('POST','/api/operation',{id,action:'cancelar'});
  assert.equal(datos.tareas.length,1);
});

test('API: confirmar una tarea corregida solo una vez', async () => {
  const first=await request('POST','/api/chat',{message:'Tengo que estudiar'});
  const id=first.data.pending.id;
  await request('POST','/api/operation',{id,action:'corregir'});
  await request('POST','/api/chat',{message:'La descripción es repasar álgebra'});
  await request('POST','/api/chat',{message:'sin fecha'});
  const confirmed=await request('POST','/api/operation',{id,action:'confirmar'});
  assert.match(confirmed.data.reply,/repasar álgebra/);
  assert.equal(datos.tareas.length,2);
  await request('POST','/api/operation',{id,action:'confirmar'});
  assert.equal(datos.tareas.length,2);
});

test.after(()=>{ global.fetch=savedFetch; });
