'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{fork}=require('node:child_process');
test('el historial guarda las operaciones reales y conserva los formularios dentro del chat',{timeout:30000},async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'emma-thought-history-'));
 const child=fork(path.join(__dirname,'../server.cjs'),[],{env:{...process.env,EMMA_PORT:'0',EMMA_DATA_DIR:dir,EMMA_DEMO_CHILD:''},stdio:['ignore','ignore','ignore','ipc'],windowsHide:true});
 t.after(async()=>{await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)return resolve();child.once('exit',resolve);child.kill();});await fs.rm(dir,{recursive:true,force:true,maxRetries:5});});
 const port=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('No inició')),12000);child.on('message',m=>{if(m?.type==='emma:ready'){clearTimeout(timer);resolve(m.port);}});child.once('error',reject);});
 const api=async(route,body)=>{const r=await fetch('http://127.0.0.1:'+port+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();assert.ok(r.ok,JSON.stringify(d));return d;};
 for(const message of ['/accion crear_tarea','/opciones tareas','/ayuda tareas'])await api('/api/chat',{message});
 assert.equal((await api('/api/history?period=hoy')).messages.length,6);
 const operation=await api('/api/chat',{message:'/accion crear_tarea '+JSON.stringify({descripcion:'Exposición lineal',fecha:'sin fecha',hora:'sin hora'})});
 await api('/api/operation',{id:operation.pending.id,action:'confirmar'});
 const history=await api('/api/history?period=hoy');
 assert.equal(history.messages.length,10);
 assert.ok(history.messages.some(m=>m.content.includes('Exposición lineal')));
 assert.ok(history.messages.every(m=>m.view?.kind!=='tour_chat'));
 assert.equal((await api('/api/studio/tasks')).items[0].descripcion,'Exposición lineal');
});
