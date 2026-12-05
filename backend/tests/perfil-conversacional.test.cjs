"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { detectarConsultaPerfil, responderConsultaPerfil, detectarConsejoPersonal,
  contextoPersonalParaModelo, consultarConsejoPersonal } = require("../perfil-conversacional.cjs");
const fake = { obtener: () => ({ datos: {
  ocupacion: "Trabajo en una tienda y estudio programación",
  horarios: "Lunes a viernes trabajo de 9 a 16", rutina: "Ceno temprano",
  actividades: "Camino por la rambla", objetivos: "Terminar el curso",
  intereses: "Videojuegos", preferencias: "Prefiero descansos cortos"
} }) };
test("consultas a rutina y horarios se detectan, no son vocabulario", () => {
  assert.equal(detectarConsultaPerfil("EMMA, ¿qué sabés de mi rutina y mis horarios?"), true);
  assert.equal(detectarConsultaPerfil("¿Cuáles son mis horarios?"), true);
  assert.equal(detectarConsultaPerfil("¿Qué sabés de mí?"), true);
  assert.equal(detectarConsultaPerfil("¿Qué significa xis?"), false);
  assert.equal(detectarConsultaPerfil("¿Qué sabés de xis?"), false);
  assert.equal(detectarConsultaPerfil("Gasté 200 pesos"), false);
});
test("responde con datos reales y vista para tarjetas, sin inventar", () => {
  const r = responderConsultaPerfil(fake);
  assert.equal(r.view.kind, "perfil");
  assert.equal(r.view.items.length, 7);
  assert.match(JSON.stringify(r.view), /lunes a viernes/i);
  const vacio = responderConsultaPerfil({ obtener: () => ({ datos: {} }) });
  assert.match(vacio.reply, /no completaste/i);
  assert.equal(vacio.view, null);
});
test("detección específica de planificación, sin interceptar operaciones", () => {
  assert.equal(detectarConsejoPersonal("EMMA, teniendo en cuenta mi trabajo y mis estudios, ¿cómo puedo organizar mejor mi semana?"), true);
  assert.equal(detectarConsejoPersonal("Ayudame a organizar mi rutina"), true);
  assert.equal(detectarConsejoPersonal("Gasté 100 pesos en comida"), false);
  assert.equal(detectarConsejoPersonal("Quiero registrar una tarea para mañana"), false);
  assert.equal(detectarConsejoPersonal("¿Cuál es mi saldo?"), false);
});
test("el contexto contiene horarios y ocupación de forma prioritaria", () => {
  const c = contextoPersonalParaModelo(fake,"organizar mi semana con trabajo y estudios", "rapida");
  assert.match(c,/9 a 16/);
  assert.match(c,/programación/);
  assert.match(c,/No inventes/);
});
test("la planificación usa agenda validada sin delegar horarios al modelo", async t => {
  const orig = global.fetch;
  global.fetch = async () => { throw Error('No debe llamar al modelo'); };
  t.after(()=>{global.fetch=orig;});
  const rutinaSemanal={obtener:()=>({bloques:[
    {dia:0,tipo:'trabajo',descripcion:'Tienda',inicio:'09:00',fin:'16:00'},
    {dia:1,tipo:'libre',descripcion:'Curso',inicio:'18:00',fin:'19:00'}]})};
  const r=await consultarConsejoPersonal({gestor:fake,rutinaSemanal,mensaje:"¿Cómo puedo organizar mi semana?"});
  assert.equal(r.source,"rutina-validada");
  assert.match(r.reply,/Terminar el curso/);
  assert.match(r.reply,/martes 18:00/);
});
test("sin perfil no llama al modelo ni inventa actividades",async t=>{
  const orig=global.fetch;
  global.fetch=()=>{throw Error("No debe llamar al modelo")};
  t.after(()=>{global.fetch=orig;});
  const r=await consultarConsejoPersonal({gestor:{obtener:()=>({datos:{}})},mensaje:"¿Cómo organizo mi semana?",model:"x",url:"x"});
  assert.match(r.reply,/enseñame mi rutina/i);
});
