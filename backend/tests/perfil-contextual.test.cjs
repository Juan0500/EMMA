"use strict";
const test = require('node:test');
const assert = require('node:assert/strict');
const {consultarResumenPersonal, consultarConsejoPersonal, detectarConsultaPerfil,
  detectarConsejoPersonal, hechosEnRespuesta, sintesisLocal, planLocal} = require('../perfil-conversacional.cjs');
const datos = { ocupacion:'Trabajo en una librería y estudio ingeniería',
  horarios:'Lunes a viernes de 10 a 17', rutina:'Salgo a caminar después de cenar',
  actividades:'Entreno natación los martes', objetivos:'Aprobar cálculo',
  intereses:'Guitarra', preferencias:'Me concentro mejor en sesiones cortas' };
const gestor = {obtener:()=>({datos})};
test('consulta de perfil usa solo hechos estructurados y no depende de Qwen',async t=>{
  const original=global.fetch;global.fetch=()=>{throw Error('No debe llamar a Qwen');};t.after(()=>{global.fetch=original;});
  const r=await consultarResumenPersonal({gestor,mensaje:'¿Qué sabés de mi rutina y mis horarios?'});
  assert.equal(r.source,'perfil-estructurado');
  assert.match(r.reply,/ingeniería/);
  assert.equal(r.view,undefined);
});
test('sin agenda validada pide cargar la rutina y no consulta al modelo',async t=>{
  const original=global.fetch;global.fetch=()=>{throw Error('No debe llamar a Qwen');};t.after(()=>{global.fetch=original;});
  const r=await consultarConsejoPersonal({gestor,mensaje:'¿Cómo organizo mejor mi semana con el trabajo y el estudio?'});
  assert.equal(r.source,'rutina-sin-agenda');
  assert.match(r.reply,/enseñame mi rutina/i);
});
test('con agenda usa únicamente espacios libres confirmados',async t=>{
  const original=global.fetch;global.fetch=()=>{throw Error('No debe llamar a Qwen');};t.after(()=>{global.fetch=original;});
  const rutinaSemanal={obtener:()=>({bloques:[
    {dia:0,tipo:'trabajo',descripcion:'Librería',inicio:'10:00',fin:'17:00'},
    {dia:1,tipo:'libre',descripcion:'Estudio',inicio:'18:00',fin:'19:00'}]})};
  const r=await consultarConsejoPersonal({gestor,rutinaSemanal,mensaje:'¿Cómo organizo mi semana?'});
  assert.equal(r.source,'rutina-validada');
  assert.match(r.reply,/Aprobar cálculo/);
  assert.match(r.reply,/martes 18:00/);
});
test('el resumen local conserva hechos personales sin fórmulas genéricas',async()=>{
  const r=await consultarResumenPersonal({gestor,mensaje:'¿Qué sabés de mí?'});
  assert.equal(r.source,'perfil-estructurado');
  assert.match(r.reply,/librería/);
  assert.match(r.reply,/Aprobar cálculo/);
});
test('sin perfil no se llama a Ollama',async t=>{
  const old=global.fetch;global.fetch=()=>{throw new Error('NO');};t.after(()=>global.fetch=old);
  const r=await consultarResumenPersonal({gestor:{obtener:()=>({datos:{}})},mensaje:'¿Qué recordás?'});
  assert.equal(r.source,'perfil');assert.match(r.reply,/conoceme mejor/i);
});
test('no se interceptan tareas ni gastos y se conserva la deteccion',()=>{
  assert.ok(detectarConsultaPerfil('EMMA, ¿qué sabés de mi rutina y mis horarios?'));
  assert.ok(detectarConsultaPerfil('EMMA, ¿qué entendiste de mi rutina y mis horarios?'));
  assert.ok(detectarConsejoPersonal('¿Cómo puedo organizar mi semana y mis estudios?'));
  assert.equal(detectarConsejoPersonal('Gasté $600 en comida'),false);
  assert.equal(detectarConsultaPerfil('¿Qué significa EMMA?'),false);
});
test('filtros y respaldo no inventan horarios o guardados',()=>{
  const items=[{id:'horarios',valor:'Sábado por la tarde'},{id:'objetivos',valor:'Aprender francés'}];
  assert.equal(hechosEnRespuesta('Es fundamental llevar una agenda',items),0);
  assert.match(planLocal(items),/Sábado por la tarde/);
  assert.match(sintesisLocal(items),/Aprender francés/);
  assert.doesNotMatch(planLocal(items),/ya agend/);
});
