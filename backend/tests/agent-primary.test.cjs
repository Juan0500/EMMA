const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{fork}=require('node:child_process');
test('Qwen es el intérprete de PC: mensaje completo, variantes, confirmación y herramienta nativa',{timeout:60000},async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'emma-sql-chat-'));const fixture=path.join(__dirname,'fixtures/sql-model.cjs').split(path.sep).join('/');
 const child=fork(path.join(__dirname,'../server.cjs'),[],{env:{...process.env,EMMA_PORT:'0',EMMA_DATA_DIR:dir,EMMA_TEST_FORBID_RESOURCE_CLASSIFIER:'1',NODE_OPTIONS:'--require="'+fixture+'"'},stdio:['ignore','ignore','pipe','ipc'],windowsHide:true});
 let errors='';child.stderr.on('data',d=>errors+=d);let cookie='',base;
 t.after(async()=>{if(base)await fetch(base+'/api/demo/end',{method:'POST',headers:{Cookie:cookie}}).catch(()=>{});await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)return resolve();child.once('exit',resolve);child.kill();});await fs.rm(dir,{recursive:true,force:true,maxRetries:5});});
 const port=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error(errors||'No inició')),15000);child.on('message',m=>{if(m.type==='emma:ready'){clearTimeout(timer);resolve(m.port);}});child.once('error',reject);});base='http://127.0.0.1:'+port;
 async function api(route,body,personal=false){const r=await fetch(base+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(!personal&&cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});const c=r.headers.get('set-cookie');if(c)cookie=c.split(';')[0];const d=await r.json();assert.ok(r.ok,JSON.stringify(d));return d;}
 const chat=message=>api('/api/chat',{message,conversation:true,agent:true,temporary:true});

 for(const time of ['19hs','19:00','19 horas','7 PM','7 P.M.']){
  const count=(await api('/api/studio/tasks')).items.length;
  const proposal=await chat('nueva tarea estudiar para mañana a las '+time);
  assert.equal(proposal.pending.tipo,'tarea');assert.match(proposal.reply,/estudiar/);assert.match(proposal.reply,/19:00/);assert.equal(proposal.performance.modelCalls,0);
  assert.equal((await api('/api/studio/tasks')).items.length,count);
  const saved=await chat('Sí');assert.equal(saved.pending,null);const tasks=(await api('/api/studio/tasks')).items;assert.equal(tasks.length,count+1);assert.match(tasks.at(-1).fecha_limite,/T19:00:00$/);
 }
 const contextualStart=await chat('creá una tarea');assert.equal(contextualStart.pending.tipo,'tarea');assert.match(contextualStart.reply,/actividad|tarea/i);
 const contextualDescription=await chat('repasar álgebra');assert.equal(contextualDescription.pending.tipo,'tarea');assert.match(contextualDescription.reply,/fecha/i);assert.equal(contextualDescription.performance.modelCalls,0);
 const contextualDate=await chat('mañana');assert.equal(contextualDate.pending.tipo,'tarea');assert.match(contextualDate.reply,/hora/i);assert.equal(contextualDate.performance.modelCalls,0);
 const contextualTime=await chat('a las 20');assert.equal(contextualTime.pending.etapa,'confirmar');assert.match(contextualTime.pending.resumen,/repasar álgebra/i);assert.match(contextualTime.pending.resumen,/20:00/);assert.equal(contextualTime.performance.modelCalls,0);
 const contextualCancel=await chat('cancelar');assert.equal(contextualCancel.pending,null);
 const completeDirect=await chat('completá la tarea #1');assert.equal(completeDirect.pending.tipo,'tarea');assert.match(completeDirect.pending.resumen,/Completar tarea #1/);assert.equal(completeDirect.performance.modelCalls,0);
 await chat('cancelar');
 const completeTypo=await chat('complta la tarea 1');assert.equal(completeTypo.pending.tipo,'tarea');assert.equal(completeTypo.performance.modelCalls,0);await chat('cancelar');
 const editTask=await chat('editá la tarea 1: repasar la exposición');assert.equal(editTask.pending.tipo,'chat_habilidad');assert.match(editTask.pending.resumen,/repasar la exposición/i);assert.equal(editTask.performance.modelCalls,0);
 const edited=await chat('sí');assert.equal(edited.pending,null);assert.equal((await api('/api/studio/tasks')).items.find(task=>task.id===1).descripcion,'repasar la exposición');
 const capabilities=await chat('bien, que sabes hacer?');assert.match(capabilities.reply,/Me alegro.*Puedo organizar tareas/i);assert.equal(capabilities.performance.modelCalls,0);
 const taskView=await chat('mostrame mis tareas');assert.equal(taskView.view.kind,'tasks');assert.equal(taskView.performance.modelCalls,0);
 const weekly=await chat('Mostrame mis tareas de esta semana');assert.equal(weekly.pending,null);assert.equal(weekly.actionId,'tareas_periodo');assert.equal(weekly.performance.modelCalls,0);assert.doesNotMatch(weekly.reply,/confirm/i);
 const balanceView=await chat('mostrame el saldo');assert.equal(balanceView.view.kind,'balance');assert.equal(balanceView.performance.modelCalls,0);
 const guidedAction=await chat('/accion crear_tarea');assert.match(guidedAction.reply,/qué tarea/i);assert.equal(guidedAction.pending,null);await chat('cancelar');
 const guidedProfile=await chat('/accion perfil_conocer {}');assert.match(guidedProfile.reply,/qué querés contarme/i);assert.equal(guidedProfile.pending,null);await chat('cancelar');
 for(const amount of ['10 mil','diez mil']){const money=await chat('Gasté '+amount+' pesos en comida');assert.match(money.pending.resumen,/10[.]?000/);assert.equal(money.performance.modelCalls,0);await chat('cancelar');}
 const incompleteProduct=await chat('Poné leche en el carrito');assert.match(incompleteProduct.reply,/Reconocí la habilidad/i);assert.match(incompleteProduct.reply,/Datos reconocidos: producto: «leche»/i);assert.match(incompleteProduct.reply,/Me falta: cantidad, unidad, precio/i);assert.equal(incompleteProduct.performance.modelCalls,0);await chat('cancelar');
 const newAbility=await chat('Quiero que anotes como nueva habilidad: un temporizador visual en pantalla');assert.equal(newAbility.pending.tipo,'habilidad');assert.equal(newAbility.performance.modelCalls,0);await chat('cancelar');
 const native=await chat('quiero configurar la voz');assert.equal(native.pending,null);assert.equal(native.clientAction.command,'/interfaz configuracion');assert.equal(native.performance.modelCalls,0);
  const hello=await chat('hola');assert.match(hello.reply,/Hola/);assert.equal(hello.pending,null);assert.equal(hello.source,'local');assert.equal(hello.performance.modelCalls,0);
});
