'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{fork}=require('node:child_process');
test('demostración real: todas las acciones abren formularios, CRUD, cierre e aislamiento',{timeout:60000},async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'emma-demo-regression-'));
 const child=fork(path.join(__dirname,'../server.cjs'),[],{env:{...process.env,EMMA_PORT:'0',EMMA_DATA_DIR:dir,EMMA_DEMO_CHILD:''},stdio:['ignore','ignore','pipe','ipc'],windowsHide:true});
 let errors='';child.stderr.on('data',d=>{errors+=d;});
 const port=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error(errors||'No inició')),15000);child.once('message',m=>{clearTimeout(timer);resolve(m.port);});child.once('exit',()=>{clearTimeout(timer);reject(Error(errors));});});
 let cookie='';
 async function api(route,body,real=false){
  const r=await fetch('http://127.0.0.1:'+port+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(cookie&&!real?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
  const set=r.headers.get('set-cookie');if(set)cookie=set.split(';')[0];
  const data=await r.json();assert.ok(r.ok,JSON.stringify(data));return data;
 }
 t.after(async()=>{await api('/api/demo/end',{}).catch(()=>{});await new Promise(resolve=>{child.once('exit',resolve);child.kill();});await fs.rm(dir,{recursive:true,force:true,maxRetries:5});});
 const chat=message=>api('/api/chat',{message,temporary:true});
 const action=(id,data)=>chat('/accion '+id+' '+JSON.stringify(data||{}));
 async function confirm(d){assert.ok(d.pending,JSON.stringify(d));assert.equal(d.pending.etapa,'confirmar',JSON.stringify(d));const result=await api('/api/operation',{id:d.pending.id,action:'confirmar'});assert.ok(!result.error,JSON.stringify(result));return result;}
 const sentinel=await api('/api/chat',{message:'/accion crear_tarea '+JSON.stringify({descripcion:'Registro personal que debe conservarse',fecha:'sin fecha',hora:'sin hora'}),temporary:true},true);
 await api('/api/operation',{id:sentinel.pending.id,action:'confirmar'},true);
 const personalTasks=(await api('/api/studio/tasks',null,true)).items;
 await api('/api/demo/start',{});
 const catalog=require('../skill-catalog.json');
 for(const a of catalog.flatMap(g=>g.actions)){const d=await chat('/accion '+a.id);assert.equal(d.view?.action?.id,a.id,a.id);}
 await confirm(await action('crear_tarea',{descripcion:'Exposición de EMMA',fecha:'mañana',hora:'18:00'}));
 let tasks=await action('consultar_tareas');assert.equal(tasks.view.items.length,1);
 assert.equal(tasks.view.items[0].descripcion,'Exposición de EMMA');
 await confirm(await action('editar_tarea',{id:'1',descripcion:'Exposición corregida'}));
 await confirm(await action('completar_tarea',{id:'1'}));
 tasks=await action('consultar_tareas_completadas');assert.equal(tasks.view.items.length,1);
 const typoTask=await action('crear_tarea',{descripcion:'Confirmación con error de tipeo',fecha:'sin fecha',hora:'sin hora'});
 assert.ok(typoTask.pending);
 const typoConfirmation=await chat('Confimar');assert.equal(typoConfirmation.pending,null);
 assert.match(typoConfirmation.reply,/Registré la tarea/);
 const countBefore=(await action('consultar_tareas')).view.items.length;
 for(const negative of ['NO GRACIAS','mejor no','no lo hagas','no quiero guardar','no confirmes','NEGATIVO','Canclelar']){
  const draft=await action('crear_tarea',{descripcion:'No guardar '+negative,fecha:'sin fecha',hora:'sin hora'});
  assert.ok(draft.pending);
  const rejected=await chat(negative);assert.equal(rejected.pending,null,JSON.stringify(rejected));
  assert.equal((await action('consultar_tareas')).view.items.length,countBefore);
 }
 assert.deepEqual((await api('/api/studio/tasks',null,true)).items,personalTasks);
 await confirm(await action('saldo_inicial',{monto:'2000'}));
 await confirm(await action('ingreso',{monto:'1200',descripcion:'trabajo',categoria:'Salario'}));
 await confirm(await action('gasto',{monto:'450',descripcion:'comida',categoria:'Alimentación'}));
 assert.equal((await action('consultar_movimientos')).view.items.length,2);
 let correction=await action('editar_movimiento',{id:'1'});
 correction=await api('/api/operation',{id:correction.pending.id,action:'confirmar'});
 await confirm(await chat('Descripción: Trabajo de exposición'));
 await action('tareas_periodo',{periodo:'esta semana'});await action('finanzas_periodo',{periodo:'esta semana'});
 await confirm(await action('memoria_guardar',{recuerdo:'mate es una bebida'}));
 assert.match((await action('memoria_consultar',{termino:'mate'})).reply,/bebida/);
 await confirm(await action('memoria_olvidar',{termino:'mate'}));
 await confirm(await action('modulo_crear',{nombre:'Libros'}));
 await action('modulo_agregar',{modulo:'Libros'});
 await confirm(await chat('Nombre: El principito; Notas: Prestado'));
 assert.equal((await action('modulo_consultar',{modulo:'Libros'})).view.items.length,1);
 await action('modulo_editar',{id:'1',modulo:'Libros'});
 await confirm(await chat('Notas: Devuelto'));
 await confirm(await action('modulo_archivar',{id:'1',modulo:'Libros'}));
 assert.equal((await action('modulo_consultar',{modulo:'Libros'})).view.items.length,0);
 await confirm(await action('habilidad_crear',{descripcion:'Idea para después de clase'}));
 await action('habilidad_listar');await action('habilidad_estado',{id:'1'});await action('habilidad_todas');
 await confirm(await action('playlist_guardar',{nombre:'Estudio',url:'https://example.com/playlist'}));
 assert.equal((await action('playlist_listar')).view.playlists[0].url,'');
 await confirm(await action('lugar_crear',{nombre:'Trabajo',mensaje:'Bienvenido'}));
 await confirm(await action('lugar_regla',{lugar:'trabajo',accion:'música'}));
 await action('lugar_llegar',{lugar:'trabajo'});await action('lugar_reglas',{lugar:'trabajo'});
 await confirm(await action('alias_crear',{frase:'mi carrito',objetivo:'consultar supermercado'}));
 await action('alias_usar',{frase:'mi carrito'});
 for(const id of ['perfil_conocer','rutina_ensenar','prioridades','perfil_ver','rutina_ver','rutina_plan','audio_importar','lugar_listar','modulo_listar','diagrama','documentos_panel','voz_dictar','voz_escuchar','voz_configurar','configuracion','historial','chat_temporal'])await action(id);
 assert.match((await action('documentos_preguntar',{pregunta:'Prueba aislada'})).reply,/desactivado/);
 await action('compra_crear');
 const empty=await action('compra_finalizar');assert.ok(!empty.pending);assert.match(empty.reply,/vacía|sin productos/);
 await action('compra_agregar',{cantidad:'2',unidad:'un',producto:'leche',precio:'5.50'});
 await action('compra_agregar',{cantidad:'1',unidad:'un',producto:'pan',precio:'3'});
 await action('compra_cambio',{cotizacion:'8.25'});
 let edited=await confirm(await action('compra_editar',{id:'1',nombre:'leche descremada',cantidad:'3',unidad:'un',precio:'6'}));
 assert.equal(edited.view.items.find(i=>i.id===1).cantidad,3);
 assert.equal(edited.view.totales.presupuestado_brl_centavos,2100);
 const removed=await confirm(await action('compra_eliminar',{id:'2'}));
 assert.equal(removed.view.items.length,1);assert.equal(removed.view.totales.presupuestado_brl_centavos,1800);
 let picked=await action('compra_recoger',{id:'1'});assert.equal(picked.view.totales.recogidos,1);
 await action('compra_devolver',{id:'1'});await action('compra_recoger',{id:'1'});
 const closed=await confirm(await action('compra_finalizar'));assert.equal(closed.view.lista.estado,'finalizada');
 assert.equal((await api('/api/studio/movements',null,true)).items.length,0);
 const blocked=await fetch('http://127.0.0.1:'+port+'/api/documents/upload?name=demo.txt',{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/octet-stream'},body:'Ejemplo'});assert.equal(blocked.status,409);
 const stale=cookie;
 await api('/api/demo/end',{});
 assert.deepEqual((await api('/api/studio/tasks',null,true)).items,personalTasks);
 const expired=await fetch('http://127.0.0.1:'+port+'/api/studio/tasks',{headers:{Cookie:stale}});assert.equal(expired.status,409);
 const modelState=await fetch('http://127.0.0.1:'+port+'/api/model/status',{headers:{Cookie:stale}});assert.equal(modelState.status,200);const diagnostic=await modelState.json();assert.equal(typeof diagnostic.available,'boolean');assert.ok(diagnostic.provider);
 const stillExpired=await fetch('http://127.0.0.1:'+port+'/api/studio/tasks',{headers:{Cookie:stale}});assert.equal(stillExpired.status,409);
 await api('/api/demo/start',{});
 assert.equal((await api('/api/studio/tasks')).items.length,0);
 assert.equal((await api('/api/supermercado/listas')).items.length,0);
});


test('limpieza recuperable tras reiniciar: solo elimina la carpeta temporal del token',{timeout:15000},async()=>{
 const {cleanupOrphan}=require('../demo-session.cjs'),{spawnSync}=require('node:child_process'),{randomBytes}=require('node:crypto');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'emma-demo-orphan-test-'));
 const control=await fs.mkdtemp(path.join(os.tmpdir(),'emma-demo-control-'));
 const token=randomBytes(20).toString('hex');
 const ended=spawnSync(process.execPath,['-e',''],{windowsHide:true});
 assert.equal(ended.status,0);
 await fs.writeFile(path.join(dir,'demo-owner.json'),JSON.stringify({token,parentPid:ended.pid,childPid:ended.pid}));
 await fs.writeFile(path.join(dir,'emma.sqlite'),'Solo datos de prueba');
 await fs.writeFile(path.join(control,'conservar.txt'),'No pertenece a esa sesión');
 try{await cleanupOrphan(token);await assert.rejects(fs.access(dir));await fs.access(path.join(control,'conservar.txt'));}
 finally{await fs.rm(dir,{recursive:true,force:true});await fs.rm(control,{recursive:true,force:true});}
});

