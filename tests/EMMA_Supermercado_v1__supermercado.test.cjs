'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const os=require('node:os');
const SQLite=require('../backend/sqlite-android.cjs');
const {crearSupermercado}=require('../backend/supermercado.cjs');
function fixture(){
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'emma-supermercado-'));
 const dbPath=path.join(folder,'emma.sqlite');
 const db=new SQLite(dbPath);
 db.exec(`CREATE TABLE movimientos (id INTEGER PRIMARY KEY AUTOINCREMENT, tipo TEXT NOT NULL CHECK(tipo IN ('ingreso','gasto')), monto_centavos INTEGER NOT NULL CHECK(monto_centavos>0), categoria TEXT NOT NULL, descripcion TEXT NOT NULL, fecha TEXT NOT NULL, operacion_id TEXT NOT NULL UNIQUE, creado_en TEXT NOT NULL DEFAULT (datetime('now')));
 CREATE TABLE tareas (id INTEGER PRIMARY KEY, descripcion TEXT, estado TEXT);INSERT INTO tareas (id,descripcion,estado) VALUES(44,'Tarea personal anterior','pendiente');`);
 db.close();
 const svc=crearSupermercado({dbPath});
 return {svc, dbPath, cleanup(){svc.close();fs.rmSync(folder,{recursive:true,force:true})}};
}
test('crear, editar, recoger, cambio, total BRL y UYU; historial previo intacto',()=>{
 const f=fixture();try{
  const list=f.svc.crearLista('2026-11').lista;
  assert.equal(f.svc.crearLista('2026-11').lista.id,list.id,'mismo mes reusa misma lista');
  assert.equal(f.svc.listar().length,1);
  f.svc.agregar(list.id,{nombre:'Leche',cantidad:'3',unidad:'un',precio_brl:'5,50'});
  let d=f.svc.agregar(list.id,{nombre:'Arroz',cantidad:'1,250',unidad:'kg',precio_brl:'12,00'});
  const arroz=d.items.find(x=>x.nombre==='Arroz');const leche=d.items.find(x=>x.nombre==='Leche');
  assert.equal(d.totales.presupuestado_brl_centavos,3150); // 16,50+15,00
  assert.throws(()=>f.svc.marcar(list.id,leche.id,true),/cotización/);
  f.svc.fijarCambio(list.id,'8,25');
  d=f.svc.marcar(list.id,arroz.id,true);
  assert.equal(d.totales.recogido_brl_centavos,1500);
  assert.equal(d.totales.recogido_uyu_centavos,12375);
  d=f.svc.marcar(list.id,leche.id,true);
  assert.equal(d.totales.recogido_brl_centavos,3150);
  assert.equal(d.totales.recogido_uyu_centavos,25988);
  d=f.svc.editar(list.id,arroz.id,{cantidad:'2,000',precio_brl:'12,00'});
  assert.equal(d.totales.recogido_brl_centavos,4050);
  assert.equal(d.totales.recogido_uyu_centavos,33413);
  d=f.svc.marcar(list.id,leche.id,false);
  assert.equal(d.totales.recogido_brl_centavos,2400);
  const before=new SQLite(f.dbPath,{readOnly:true});
  assert.equal(before.prepare('SELECT descripcion FROM tareas WHERE id=44').get().descripcion,'Tarea personal anterior');before.close();
 } finally{f.cleanup()}
});
test('cierre atómico idempotente; solo recogidos, cargo único en finanzas',()=>{
 const f=fixture();try{
  const list=f.svc.crearLista('2026-12').lista;
  f.svc.agregar(list.id,{nombre:'Azúcar',cantidad:'2',precio_brl:'4,50'});
  let d=f.svc.agregar(list.id,{nombre:'Pan',cantidad:'1',precio_brl:'8,00'});
  const pan=d.items.find(x=>x.nombre==='Pan');
  f.svc.fijarCambio(list.id,'7,5');
  f.svc.marcar(list.id,pan.id,true);
  assert.throws(()=>f.svc.finalizar(list.id,false),/confirmar/);
  let cierre=f.svc.finalizar(list.id,true);
  assert.equal(cierre.lista.estado,'finalizada');
  assert.equal(cierre.lista.total_final_brl_centavos,800);
  assert.equal(cierre.lista.total_final_uyu_centavos,6000);
  assert.equal(cierre.totales.pendientes,1);
  assert.equal(cierre.ya_finalizada,false);
  cierre=f.svc.finalizar(list.id,true);
  assert.equal(cierre.ya_finalizada,true);
  assert.throws(()=>f.svc.agregar(list.id,{nombre:'extra'}),/finalizada/);
  assert.throws(()=>f.svc.fijarCambio(list.id,'8'),/finalizada/);
  assert.throws(()=>f.svc.editar(list.id,pan.id,{nombre:'otro'}),/finalizada/);
  const db=new SQLite(f.dbPath,{readOnly:true});const mov=db.prepare('SELECT * FROM movimientos').all();
  assert.equal(mov.length,1);assert.equal(mov[0].tipo,'gasto');assert.equal(mov[0].categoria,'supermercado');assert.equal(mov[0].monto_centavos,6000);
  assert.equal(mov[0].operacion_id,'supermercado-lista-'+list.id);
  db.close();
 }finally{f.cleanup()}
});
test('no cerrar sin recogidos, sin cambio o con recogidos sin importe; validaciones y archivo',()=>{
 const f=fixture();try{
  const id=f.svc.crearLista('2027-01').lista.id;
  assert.throws(()=>f.svc.finalizar(id,true),/cotización/);
  f.svc.fijarCambio(id,'9');
  assert.throws(()=>f.svc.finalizar(id,true),/No hay productos/);
  f.svc.agregar(id,{nombre:'Huevos',cantidad:1});
  const item=f.svc.ver(id).items[0];
  assert.throws(()=>f.svc.marcar(id,item.id,true),/precio/);
  assert.throws(()=>f.svc.editar(id,item.id,{precio_brl:'-2'}),/precio/);
  assert.throws(()=>f.svc.agregar(id,{nombre:'Mal',cantidad:'0'}),/cantidad/);
  assert.throws(()=>f.svc.fijarCambio(id,'0'),/fuera de rango/);
  f.svc.archivar(id,item.id);
  assert.equal(f.svc.ver(id).items.length,0);
  const db=new SQLite(f.dbPath,{readOnly:true});assert.equal(db.prepare('SELECT COUNT(*) AS n FROM supermercado_items').get().n,1);db.close();
 }finally{f.cleanup()}
});
