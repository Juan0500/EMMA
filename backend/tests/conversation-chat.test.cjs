const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{fork}=require('node:child_process');
async function setup(t){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'emma-conversation-'));
 const fixture=path.join(__dirname,'fixtures/conversation-model.cjs').replace(/\\/g,'/');
 const child=fork(path.join(__dirname,'../server.cjs'),[],{env:{...process.env,EMMA_PORT:'0',EMMA_DATA_DIR:dir,NODE_OPTIONS:'--require="'+fixture+'"'},stdio:['ignore','ignore','pipe','ipc'],windowsHide:true});
 let errors='';child.stderr.on('data',d=>errors+=d);
 t.after(async()=>{await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)return resolve();child.once('exit',resolve);child.kill();});await fs.rm(dir,{recursive:true,force:true,maxRetries:5});});
 const port=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error(errors||'No inició')),15000);child.on('message',m=>{if(m.type==='emma:ready'){clearTimeout(timer);resolve(m.port);}});child.once('error',reject);});
 async function api(route,body){const r=await fetch('http://127.0.0.1:'+port+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();assert.ok(r.ok,JSON.stringify(d));return d;}
 const chat=async message=>{const d=await api('/api/chat',{message,conversation:true});assert.ok(!['skill_form','skill_picker'].includes(d.view?.kind),JSON.stringify(d));assert.ok(!d.skillLearning);assert.ok(!d.guia);return d;};
 return {api,chat};
}
test('tareas: preguntas, fecha y hora juntas, confirmación y resultados sin menús',{timeout:30000},async t=>{
 const {api,chat}=await setup(t);
 assert.match((await chat('crea una tarea')).reply,/Qué tarea/);
 assert.match((await chat('Leer un capítulo de astronomía')).reply,/cuándo/);
 const draft=await chat('mañana a las 19:00');assert.equal(draft.pending.etapa,'confirmar');assert.match(draft.pending.resumen,/astronomía/);
 assert.equal((await api('/api/studio/tasks')).items.length,0);
 await chat('Sí');assert.equal((await api('/api/studio/tasks')).items.length,1);
 const listed=await chat('Mostrame mis tareas pendientes');assert.equal(listed.view.kind,'tasks');assert.match(listed.view.items[0].descripcion,/astronomía/);
 assert.match((await chat('completar una tarea')).reply,/su número/);
 assert.ok((await chat('la 1')).pending);await chat('no gracias');
 assert.equal((await api('/api/studio/tasks')).items[0].estado,'pendiente');
 await chat('completar una tarea');await chat('1');await chat('Confirmar');
 assert.equal((await api('/api/studio/tasks')).items[0].estado,'completada');
});
test('Qwen interpreta el dato esperado y se aplica únicamente después de confirmarlo',{timeout:30000},async t=>{
 const {api,chat}=await setup(t);
 assert.match((await chat('registrar un gasto')).reply,/importe/);
 const proposal=await chat('lo equivalente a cien y medio');assert.match(proposal.reply,/100.50/);assert.match(proposal.reply,/correcto/);assert.equal(proposal.pending,null);
 assert.equal((await api('/api/studio/movements')).items.length,0);
 assert.match((await chat('Sí')).reply,/De qué fue/);
 const draft=await chat('comida');assert.ok(draft.pending);assert.match(draft.pending.resumen,/100[.,]50/);
 assert.equal((await api('/api/studio/movements')).items.length,0);
 await chat('Confirmar');const items=(await api('/api/studio/movements')).items;assert.equal(items.length,1);assert.equal(items[0].monto_centavos,10050);
});
test('una interpretación rechazada no rellena el dato ni ejecuta la operación',{timeout:30000},async t=>{
 const {api,chat}=await setup(t);
 await chat('registrar un gasto');await chat('lo equivalente a cien y medio');
 assert.match((await chat('No')).reply,/importe/);
 const draft=await chat('35 pesos en comida');assert.ok(draft.pending);await chat('no gracias');
 assert.equal((await api('/api/studio/movements')).items.length,0);
});

test('Qwen interpreta una corrección del borrador y no la aplica antes de confirmar',{timeout:30000},async t=>{
 const {api,chat}=await setup(t);
 const draft=await chat('Creá una tarea para Leer astronomía sin fecha sin hora');assert.ok(draft.pending);
 const proposal=await chat('prefiero la próxima jornada');assert.match(proposal.reply,/Entendí tu respuesta como/);assert.equal(proposal.pending.id,draft.pending.id);
 assert.equal((await api('/api/studio/tasks')).items.length,0);
 const corrected=await chat('Sí');assert.ok(corrected.pending);assert.equal(corrected.pending.id,draft.pending.id);assert.match(corrected.pending.resumen,/mañana|\d{4}-\d{2}-\d{2}/);
 assert.equal((await api('/api/studio/tasks')).items.length,0);
 await chat('Confirmar');assert.equal((await api('/api/studio/tasks')).items.length,1);
});
test('perfil, prioridades y rutina también se completan por texto sin reemplazar datos previos',{timeout:30000},async t=>{
 const {api,chat}=await setup(t);
 await chat('/accion perfil_conocer {}');
 assert.match((await chat('Soy estudiante de ingeniería')).reply,/Lo guardo/);
 assert.equal((await api('/api/profile')).datos.ocupacion,'');await chat('Sí');
 assert.match((await api('/api/profile')).datos.ocupacion,/ingeniería/);
 await chat('/accion perfil_conocer {}');await chat('mi objetivo es preparar el artículo');await chat('Sí');
 const profile=(await api('/api/profile')).datos;assert.match(profile.ocupacion,/ingeniería/);assert.match(profile.objetivos,/artículo/);
 await chat('/accion prioridades {}');await chat('Preparar la defensa');await chat('alta');assert.equal((await api('/api/learning/priorities')).items.length,0);await chat('Confirmar');assert.equal((await api('/api/learning/priorities')).items.length,1);
 await chat('/accion rutina_ensenar {}');await chat('los lunes estudio de 8 a 10');assert.equal((await api('/api/routine')).bloques.length,0);await chat('Sí');assert.equal((await api('/api/routine')).bloques.length,1);
});

test('aprendizaje de expresiones mediante conversación y cancelación explícita de interpretaciones',{timeout:30000},async t=>{
 const {api,chat}=await setup(t);
 const suggestion=await chat('dejame un pendiente');assert.match(suggestion.reply,/Querés crear tarea/);
 assert.match((await chat('Sí')).reply,/Qué tarea/);
 await chat('Regar mi jazmín');const draft=await chat('sin fecha');assert.ok(draft.pending);
 const saved=await chat('Confirmar');assert.match(saved.reply,/Querés que recuerde/);
 assert.match((await chat('Sí')).reply,/Aprendí/);
 assert.match((await chat('dejame un pendiente')).reply,/Qué tarea/);
 await chat('cancelar');
 await chat('registrar un gasto');await chat('lo equivalente a cien y medio');
 assert.match((await chat('cancelar')).reply,/lo dejamos/);
 assert.equal((await api('/api/studio/movements')).items.length,0);
});
test('supermercado se usa con mensajes, sin controles por producto ni gasto vacío',{timeout:30000},async t=>{
 const {api,chat}=await setup(t);
 const created=await chat('/accion compra_crear {}');assert.equal(created.view.kind,'supermercado_chat');
 const empty=await chat('Finalizar compra del supermercado');assert.equal(empty.pending,null);
 assert.equal((await api('/api/studio/movements')).items.length,0);
 await chat('/accion compra_agregar');
 for(const text of ['2','un','manzanas'])assert.ok(!(await chat(text)).view);
 const added=await chat('3');assert.equal(added.pending,null);assert.match(added.reply,/Producto agregado/);
 const listed=await chat('Mostrame la lista del supermercado');assert.equal(listed.view.kind,'supermercado_chat');assert.match(listed.view.items[0].nombre,/manzanas/);
});

test('una fecha expresada de otra forma se interpreta como respuesta a la pregunta de fecha',{timeout:30000},async t=>{
 const {api,chat}=await setup(t);await chat('crea una tarea');await chat('Leer un capítulo');
 const proposal=await chat('en la siguiente jornada');assert.match(proposal.reply,/entendí «mañana» como fecha/);
 const next=await chat('Sí');assert.match(next.reply,/qué hora/);assert.equal((await api('/api/studio/tasks')).items.length,0);
 const draft=await chat('sin hora');assert.ok(draft.pending);await chat('No');assert.equal((await api('/api/studio/tasks')).items.length,0);
});

test('una solicitud completa se separa en descripción, fecha y hora y se ejecuta con una sola confirmación',{timeout:30000},async t=>{
 const {api,chat}=await setup(t);
 const proposal=await chat('nueva tarea estudiar para mañana a las 19:00 hs');
 assert.match(proposal.reply,/Descripción: estudiar/);assert.match(proposal.reply,/Fecha: mañana/);assert.match(proposal.reply,/Hora: 19:00/);assert.doesNotMatch(proposal.reply,/Qué tarea|Para cuándo/);
 assert.equal((await api('/api/studio/tasks')).items.length,0);
 const saved=await chat('Sí');assert.equal(saved.pending,null);const tasks=(await api('/api/studio/tasks')).items;assert.equal(tasks.length,1);assert.equal(tasks[0].descripcion,'estudiar');assert.match(tasks[0].fecha_limite,/T19:00:00$/);
});
