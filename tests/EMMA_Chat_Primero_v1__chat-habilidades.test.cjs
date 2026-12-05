'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const SQLite=require('../backend/sqlite-android.cjs');
const {crearSupermercado}=require('../backend/supermercado.cjs');
const {crearStudio}=require('../backend/emma-studio.cjs');
const {crearChatHabilidades}=require('../backend/chat-habilidades.cjs');
function setup(){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'emma-chat-')),dbPath=path.join(dir,'emma.sqlite');
 const db=new SQLite(dbPath);
 db.exec(`CREATE TABLE movimientos(id INTEGER PRIMARY KEY AUTOINCREMENT,tipo TEXT NOT NULL,monto_centavos INTEGER NOT NULL,categoria TEXT NOT NULL,descripcion TEXT NOT NULL,fecha TEXT NOT NULL,operacion_id TEXT NOT NULL UNIQUE);CREATE TABLE tareas(id INTEGER PRIMARY KEY AUTOINCREMENT,descripcion TEXT,fecha_limite TEXT,estado TEXT);INSERT INTO tareas(descripcion,estado) VALUES('Mi tarea anterior','pendiente');`);
 db.close();
 const supermercado=crearSupermercado({dbPath});
 const studio=crearStudio({dbPath,skills:{proponer:()=>''},taskDb:{},ocupado:()=>false});
 const tasks={buscarTarea:id=>{const r=new SQLite(dbPath,{readOnly:true});try{return r.prepare('SELECT id,descripcion,estado FROM tareas WHERE id=?').get(id)}finally{r.close()}}};
 const chat=crearChatHabilidades({supermercado,studio,tareasDB:tasks});
 return {supermercado,studio,chat,dbPath,close(){supermercado.close();studio.db.close();fs.rmSync(dir,{recursive:true,force:true})}};
}
test('supermercado completamente por chat: lista, cambio, productos, recogidos, finanzas, confirmación',()=>{
 const f=setup();try{
  let r=f.chat.interpretar('EMMA, creá una lista de supermercado de noviembre de 2026');assert.equal(r.view.lista.periodo,'2026-11');
  r=f.chat.interpretar('Agregá 2 leches a la lista');assert.equal(r.view.items.length,1);assert.equal(r.view.items[0].cantidad,2);
  r=f.chat.interpretar('Precio de leches a 5,50 reales');assert.equal(r.view.items[0].precio_brl_centavos,550);
  r=f.chat.interpretar('Cambio del supermercado: 8,25');assert.equal(r.view.lista.cambio_uyu_por_brl,8.25);
  r=f.chat.interpretar('Ya agarré las leches');assert.equal(r.view.totales.recogidos,1);assert.equal(r.view.totales.recogido_uyu_centavos,9075);
  r=f.chat.interpretar('Cuánto llevo gastado en el supermercado');assert.match(r.reply,/90,75/);
  r=f.chat.interpretar('Finalizar la compra');assert.ok(r.pending?.id);
  const before=new SQLite(f.dbPath,{readOnly:true});
  try {assert.equal(before.prepare('SELECT COUNT(*) as n FROM movimientos').get().n,0);}
  finally {before.close();}
  r=f.chat.interpretar('confirmar');assert.equal(r.view.lista.estado,'finalizada');
  const db=new SQLite(f.dbPath,{readOnly:true});assert.equal(db.prepare('SELECT COUNT(*) as n FROM movimientos').get().n,1);assert.equal(db.prepare('SELECT monto_centavos FROM movimientos').get().monto_centavos,9075);assert.equal(db.prepare('SELECT descripcion FROM tareas').get().descripcion,'Mi tarea anterior');db.close();
  r=f.chat.interpretar('Finalizar compra supermercado');assert.match(r.reply,/No encuentro una compra abierta/);const again=new SQLite(f.dbPath,{readOnly:true});assert.equal(again.prepare('SELECT COUNT(*) as n FROM movimientos').get().n,1);again.close();
 }finally{f.close()}
});
test('crear y editar registros del Studio por chat con confirmación',()=>{
 const f=setup();try{
  let p=f.studio.proponerModulo('Biblioteca',[{nombre:'Titulo',tipo:'texto',obligatorio:true},{nombre:'Prestado',tipo:'si_no'}]);
  f.studio.accion(p.pending.id,'confirmar');
  let r=f.chat.interpretar('Mostrame mis módulos');assert.equal(r.view.items.length,1);
  r=f.chat.interpretar('Agrega un registro al modulo Biblioteca');assert.match(r.reply,/Campo: valor/);
  r=f.chat.interpretar('Titulo: El Principito; Prestado: true');assert.ok(r.pending);
  let list=f.chat.interpretar('confirmar');assert.equal(list.view.items[0].datos.titulo,'El Principito');
  r=f.chat.interpretar('Editar registro #1 del modulo Biblioteca');assert.match(r.reply,/editar/);
  r=f.chat.interpretar('Prestado: false');assert.ok(r.pending);
  r=f.chat.interpretar('confirmar');assert.equal(r.view.items[0].datos.prestado,false);
  r=f.chat.interpretar('Archivar registro #1 del modulo Biblioteca');assert.ok(r.pending);
  r=f.chat.interpretar('cancelar');assert.equal(f.studio.registros(f.studio.listarModulos()[0].id).length,1);
 }finally{f.close()}
});
test('editar tarea desde conversación conserva la fecha y exige confirmar',()=>{
 const f=setup();try{
  let r=f.chat.interpretar('Editá tarea #1: Mi tarea corregida');assert.ok(r.pending);
  const db=new SQLite(f.dbPath,{readOnly:true});assert.equal(db.prepare('SELECT descripcion FROM tareas').get().descripcion,'Mi tarea anterior');db.close();
  r=f.chat.interpretar('confirmar');assert.match(r.reply,/Actualicé/);
  const again=new SQLite(f.dbPath,{readOnly:true});assert.equal(again.prepare('SELECT descripcion FROM tareas').get().descripcion,'Mi tarea corregida');again.close();
 }finally{f.close()}
});
test('alta sin producto no inventa un registro ni reemplaza base existente',()=>{
 const f=setup();try{
  let r=f.chat.interpretar('Agregá un producto a la lista');assert.match(r.reply,/Decime el producto/);
  const lista=f.supermercado.listar();assert.ok(lista.length<=1);
  if(lista.length)assert.equal(f.supermercado.ver(lista[0].id).items.length,0);
 }finally{f.close()}
});
test('frase aprendida para supermercado se resuelve a una acción local conocida',()=>{
 const f=setup();try{
  let r=f.studio.interpretarChat('Aprendé que "mi carrito" significa consultar supermercado');
  assert.ok(r.pending?.id);
  f.studio.accion(r.pending.id,'confirmar');
  r=f.studio.interpretarChat('mi carrito');
  assert.equal(r.redirect,'Mostrame la lista del supermercado');
 }finally{f.close()}
});
test('Qwen ambiguo no cambia SQLite sin confirmación explícita',async()=>{
 const f=setup(),prev=global.fetch;try{
  const mensaje='Me gustaría poner unos yogures en el carrito';
  const first=f.chat.interpretar(mensaje);assert.equal(first.needsModel,true);
  global.fetch=async()=>({ok:true,json:async()=>({message:{content:JSON.stringify({accion:'agregar',producto:'yogur',cantidad:'2',unidad:'un',precio:'',cotizacion:''})}})});
  const p=await f.chat.interpretarModelo(mensaje);assert.ok(p.pending?.id);
  assert.equal(f.supermercado.listar().length,0);
  const result=f.chat.interpretar('confirmar');assert.equal(result.view.items.length,1);assert.equal(result.view.items[0].nombre,'yogur');
 }finally{global.fetch=prev;f.close()}
});
