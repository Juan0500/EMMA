const connections=[];
const SQLite=require('../sqlite-android.cjs');
require.cache[require.resolve('../sqlite-android.cjs')].exports=class extends SQLite { constructor(...args){super(...args);connections.push(this);} };
'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const os=require('node:os');const fs=require('node:fs'),path=require('node:path');
const {crearContextoV5}=require('../emma-contexto-v5.cjs');
const {validarDiagrama,crearDiagramasV5}=require('../emma-diagramas-v5.cjs');
const Database=require('../sqlite-android.cjs');
function cleanup(dir){ for(const db of connections){if(db.open)db.close();} connections.length=0; fs.rmSync(dir,{recursive:true,force:true}); }
function setup(){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'emma-mobile-'));const dbPath=path.join(dir,'test.sqlite');const db=new Database(dbPath);db.exec(`CREATE TABLE emma_studio_modulos (id TEXT PRIMARY KEY,nombre TEXT NOT NULL,descripcion TEXT NOT NULL DEFAULT '',campos_json TEXT NOT NULL,creado_en TEXT DEFAULT CURRENT_TIMESTAMP,activo INTEGER DEFAULT 1);CREATE TABLE emma_studio_registros (id TEXT PRIMARY KEY,modulo_id TEXT NOT NULL,datos_json TEXT NOT NULL,creado_en TEXT DEFAULT CURRENT_TIMESTAMP,actualizado_en TEXT DEFAULT CURRENT_TIMESTAMP,archivado INTEGER DEFAULT 0);CREATE TABLE emma_studio_auditoria (id INTEGER PRIMARY KEY AUTOINCREMENT,origen TEXT,operacion TEXT,registro_id TEXT,anterior_json TEXT,nuevo_json TEXT,fecha TEXT DEFAULT CURRENT_TIMESTAMP);CREATE TABLE tareas(id INTEGER PRIMARY KEY, descripcion TEXT,fecha_limite TEXT,estado TEXT);INSERT INTO tareas VALUES(1,'Tarea existente',null,'pendiente');`);db.close();return {dbPath,dir};}
const skills=()=>({proponer:desc=>'Anotar '+desc,publico:()=>null,informe:()=> 'Habilidades pendientes'});
function make(x){return crearContextoV5({dbPath:x.dbPath,skills:skills(),tareasPendientes:()=>({reply:'Tareas pendientes'}),consultaSaldo:()=>({reply:'Saldo'}),consultaSupermercado:()=>({reply:'Compra'})});}
test('Anotá nueva habilidad no se confunde con un módulo',()=>{const x=setup(),em=make(x);assert.match(em.interceptar('Anotá nueva habilidad: que lea notificaciones').reply,/Anotar lea notificaciones/);assert.match(em.interceptar('Guardá una función nueva: revisar correo').reply,/Anotar revisar correo/);cleanup(x.dir);});
test('Playlist no se escribe sin confirmar y permite varias',()=>{const x=setup(),em=make(x);const msg='Guardá playlist Trabajo: https://www.youtube.com/playlist?list=abc';const proposal=em.interceptar(msg);assert.equal(em.listarAcciones().playlists.length,0);assert.ok(proposal.pending);em.confirmar(proposal.pending.id,'confirmar');assert.equal(em.listarAcciones().playlists.length,1);assert.equal(em.interceptar('Mostrame mis playlists').view.kind,'music_library');cleanup(x.dir);});
test('Un lugar ofrece varias acciones y se pueden solicitar en un mismo mensaje',()=>{const x=setup(),em=make(x);for(const a of ['música','tareas']){const o=em.interceptar('Cuando llegue al trabajo, sugerime '+a);assert.ok(o.pending);em.confirmar(o.pending.id,'confirmar');}assert.equal(em.listarAcciones().reglas.length,2);assert.match(em.interceptar('Llegué al trabajo, quiero escuchar música').reply,/música|biblioteca/i);assert.match(em.interceptar('Llegué al trabajo, qué dejé pendiente ayer?').reply,/pendientes de ayer|pendientes actuales/);cleanup(x.dir);});
test('El diagrama MER crea módulos solo tras confirmar, preserva tareas',()=>{const x=setup(),di=crearDiagramasV5({dbPath:x.dbPath});const graph={nombre:'Gestión',nodes:[{id:'proyecto',nombre:'Proyecto',x:20,y:20,campos:[{nombre:'Nombre',tipo:'texto',obligatorio:true}]},{id:'actividad',nombre:'Actividad',x:200,y:70,campos:[{nombre:'Descripción',tipo:'texto'}]}],edges:[{from:'actividad',to:'proyecto',tipo:'relacion'}]};const p=di.proponer(graph);let d=new Database(x.dbPath);assert.equal(d.prepare('SELECT COUNT(*) AS n FROM emma_studio_modulos').get().n,0);d.close();const result=di.confirmar(p.pending.id,'confirmar');assert.match(result.reply,/Creé 2 módulos/);d=new Database(x.dbPath);assert.equal(d.prepare('SELECT COUNT(*) AS n FROM emma_studio_modulos').get().n,2);assert.equal(d.prepare('SELECT descripcion FROM tareas WHERE id=1').get().descripcion,'Tarea existente');const row=d.prepare('SELECT campos_json FROM emma_studio_modulos WHERE nombre=?').get('Actividad');assert.ok(JSON.parse(row.campos_json).some(c=>c.refModule));d.close();cleanup(x.dir);});
test('Rechaza relaciones a entidad desconocida y no altera SQLite',()=>{assert.throws(()=>validarDiagrama({nombre:'X',nodes:[{id:'a',nombre:'Proyecto',campos:[{nombre:'Nombre',tipo:'texto'}]}],edges:[{from:'a',to:'b',tipo:'relacion'}]}),/Relación inválida/);});
test('Una habilidad futura del tour se confirma antes de persistir',()=>{
 const {crearGestorHabilidades}=require('../habilidades.cjs');const x=setup();const h=crearGestorHabilidades({dbPath:x.dbPath});
 const em=crearContextoV5({dbPath:x.dbPath,skills:h,tareasPendientes:()=>({reply:'Tareas'}),consultaSaldo:()=>({reply:'Saldo'}),consultaSupermercado:()=>({reply:'Compra'})});
 const proposal=em.interceptar('Anotá nueva habilidad: leer notificaciones importantes');
 assert.match(proposal.reply,/¿Querés anotarla/);assert.equal(h.solicitudes().length,0);
 const id=h.publico().id;h.accion(id,'confirmar');assert.equal(h.solicitudes().length,1);
 const d=new Database(x.dbPath);assert.equal(d.prepare('SELECT descripcion FROM tareas WHERE id=1').get().descripcion,'Tarea existente');d.close();h.cerrar();cleanup(x.dir);
});
test('Relaciones del MER validan IDs y evitan archivar padres usados',()=>{
 const {crearStudio}=require('../emma-studio.cjs');const x=setup(),di=crearDiagramasV5({dbPath:x.dbPath});
 const graph={nombre:'Prueba',nodes:[{id:'padre',nombre:'Proyecto',campos:[{nombre:'Nombre',tipo:'texto',obligatorio:true}]},{id:'hijo',nombre:'Actividad',campos:[{nombre:'Nombre',tipo:'texto',obligatorio:true}]}],edges:[{from:'hijo',to:'padre',tipo:'relacion'}]};
 const req=di.proponer(graph);di.confirmar(req.pending.id,'confirmar');
 const studio=crearStudio({dbPath:x.dbPath});const [activity,project]=['Actividad','Proyecto'].map(n=>studio.listarModulos().find(x=>x.nombre===n));
 const p=studio.nuevoRegistro(project.id,{nombre:'Sistema'});
 assert.throws(()=>studio.nuevoRegistro(activity.id,{nombre:'A',ref_proyecto:'id inexistente'}),/referencia/);
 const child=studio.nuevoRegistro(activity.id,{nombre:'A',ref_proyecto:p.id});assert.ok(child.id);
 assert.throws(()=>studio.archivarRegistro(project.id,p.id),/referenciado/);
 studio.archivarRegistro(activity.id,child.id);studio.archivarRegistro(project.id,p.id);
 studio.db.close();cleanup(x.dir);
});

test('Se puede asignar una playlist concreta a un lugar, sin reproducir automáticamente',()=>{
 const x=setup(),em=make(x);const music=em.interceptar('Guardá playlist Relax: https://www.youtube.com/playlist?list=relax');
 assert.ok(music.pending);em.confirmar(music.pending.id,'confirmar');
 const rule=em.interceptar('Cuando llegue al trabajo, sugerime playlist Relax');
 assert.ok(rule.pending);em.confirmar(rule.pending.id,'confirmar');
 const arrival=em.interceptar('Llegué al trabajo, quiero escuchar música');
 assert.match(arrival.reply,/Relax/);assert.match(arrival.link.url,/list=relax/);
 assert.equal(em.listarAcciones().reglas[0].accion,'musica');
 cleanup(x.dir);
});
