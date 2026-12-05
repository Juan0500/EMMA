"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {validarAgenda,crearRutinaSemanal,libresValidos,sugerenciaSegura,respetaDisponibilidad}=require("../rutina-semanal.cjs");
const {consultarConsejoPersonal,consultarResumenPersonal}=require("../perfil-conversacional.cjs");
const datos={ocupacion:"Trabajo en biblioteca y estudio ingeniería", horarios:"texto antiguo impreciso",rutina:"texto antiguo", objetivos:"Aprobar álgebra",intereses:"Dibujar"};
const gestor={obtener:()=>({datos})};
const bloques=[
{dia:0,tipo:"trabajo",descripcion:"Biblioteca",inicio:"08:00",fin:"18:00"},
{dia:0,tipo:"estudio",descripcion:"Universidad",inicio:"19:00",fin:"22:00"},
{dia:1,tipo:"libre",descripcion:"Espacio para estudiar",inicio:"18:00",fin:"19:00"},
{dia:4,tipo:"libre",descripcion:"Espacio para objetivos",inicio:"17:00",fin:"18:00"}];

test("valida dias, horas, solapamientos y turnos nocturnos",()=>{
 assert.equal(validarAgenda({bloques}).bloques.length,4);
 assert.throws(()=>validarAgenda({bloques:[bloques[0],{...bloques[0],inicio:"17:00",fin:"19:00"}]}),/superponen/);
 assert.throws(()=>validarAgenda({bloques:[{...bloques[0],fin:"07:00"}]}),/posterior/);
 assert.throws(()=>validarAgenda({bloques:[{...bloques[0],inicio:"33:00"}]}),/HH:MM/);
 assert.throws(()=>validarAgenda({bloques:[{...bloques[0],dia:7}]}),/día/);
 assert.equal(libresValidos(bloques).length,2);
});
test("agenda persistente SQLite independiente del perfil",()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),"emma-rutina-test-"));const dbPath=path.join(dir,"emma.sqlite");
 try {
 let r=crearRutinaSemanal({dbPath});r.establecer({bloques});r.cerrar();
 r=crearRutinaSemanal({dbPath});assert.equal(r.obtener().bloques.length,4);assert.match(r.contexto(),/prioridad sobre horarios antiguos/);r.eliminar();assert.equal(r.obtener().bloques.length,0);r.cerrar();
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test("no inventa disponibilidad; respeta bloques confirmados",()=>{
 const r=sugerenciaSegura(bloques,"Aprobar álgebra");
 assert.match(r,/martes de 18:00 a 18:40/);
 assert.doesNotMatch(r,/lunes de 19:00 a 19:40/);
 assert.equal(respetaDisponibilidad("martes de 18:00 a 18:40",bloques),true);
 assert.equal(respetaDisponibilidad("lunes de 19:00 a 21:00",bloques),false);
 assert.equal(respetaDisponibilidad("lunes de 18:00 a 18:40",bloques),false);
 assert.match(sugerenciaSegura(bloques.filter(b=>b.tipo!=="libre")),/Tiempo libre confirmado/);
});
test("sin tiempo libre declarado no llama a Qwen ni inventa agenda",async t=>{
 const orig=global.fetch; global.fetch=()=>{throw new Error("NO DEBE LLAMAR QWEN");};t.after(()=>{global.fetch=orig;});
 const r=await consultarConsejoPersonal({gestor,rutinaSemanal:{obtener:()=>({bloques:bloques.filter(b=>b.tipo!=="libre")})},mensaje:"Organizame la semana",model:"qwen2.5:1.5b",url:"http://mock"});
 assert.equal(r.source,"rutina-sin-huecos");assert.match(r.reply,/espacios libres confirmados/);
});
test("usa agenda estructurada local y bloquea horarios incorrectos",async t=>{
 const orig=global.fetch; t.after(()=>{global.fetch=orig;});
 global.fetch=async ()=>{throw Error('No debe llamar a Qwen');};
 const r=await consultarConsejoPersonal({gestor,rutinaSemanal:{obtener:()=>({bloques})},mensaje:"Organizame la semana",model:"qwen2.5:1.5b",url:"http://mock"});
 assert.equal(r.source,"rutina-validada");assert.match(r.reply,/martes 18:00–18:40/);
});
test("pregunta que sabe de mi integra la agenda estructurada",async t=>{
 const orig=global.fetch;t.after(()=>global.fetch=orig);
 global.fetch=async ()=>{throw Error('No debe llamar a Qwen');};
 const r=await consultarResumenPersonal({gestor,rutinaSemanal:{obtener:()=>({bloques})},mensaje:"Qué sabés de mí",model:"qwen2.5:1.5b",url:"http://mock"});
 assert.equal(r.source,'perfil-estructurado');assert.ok(r.reply.length>50);
});
