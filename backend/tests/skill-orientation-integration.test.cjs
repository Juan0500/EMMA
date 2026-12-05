const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{fork}=require('node:child_process');
test('normalización, propuesta, confirmación y aprendizaje persistente por HTTP',{timeout:45000},async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'emma-orientation-http-'));
 let child,base;
 const stop=async()=>{if(!child||child.exitCode!==null||child.signalCode!==null)return;await new Promise(resolve=>{child.once('exit',resolve);child.kill();});};
 t.after(async()=>{await stop();await fs.rm(dir,{recursive:true,force:true,maxRetries:5});});
 async function start(disabled=false){
  const fixture=path.join(__dirname,'fixtures/skill-orientation-model.cjs').replace(/\\/g,'/');
  child=fork(path.join(__dirname,'../server.cjs'),[],{env:{...process.env,EMMA_PORT:'0',EMMA_DATA_DIR:dir,EMMA_TEST_MODEL_DISABLED:disabled?'1':'0',NODE_OPTIONS:'--require="'+fixture+'"'},stdio:['ignore','ignore','ignore','ipc'],windowsHide:true});
  const port=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('No inició')),12000);child.on('message',m=>{if(m.type==='emma:ready'){clearTimeout(timer);resolve(m.port);}});child.once('error',reject);});
  base='http://127.0.0.1:'+port;
 }
 async function api(route,body){const r=await fetch(base+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();assert.ok(r.ok,JSON.stringify(d));return d;}
 const chat=message=>api('/api/chat',{message,temporary:true});
 await start();
 const proposed=await chat('EMMA, por favor dejame un pendiente');
 assert.equal(proposed.view.action.id,'crear_tarea');assert.equal(proposed.view.suggested,true);
 assert.equal((await api('/api/studio/tasks')).items.length,0);
 const accepted=await chat('Sí');assert.equal(accepted.view.action.id,'crear_tarea');assert.equal(accepted.pending,null);
 const draft=await chat('/accion crear_tarea '+JSON.stringify({descripcion:'Regar mi jazmín',fecha:'sin fecha',hora:'sin hora'}));
 assert.ok(draft.pending);assert.equal(draft.skillLearning,undefined);
 const saved=await chat('EMMA, por favor CONFIMAR');
 assert.equal(saved.pending,null);assert.equal(saved.skillLearning.action,'crear_tarea');
 await api('/api/skills/learn',{action:saved.skillLearning.action,phrase:'dejame un pendiente'});
 await stop();await start(true);
 const learned=await chat('EMMA, POR FAVOR DEJAME UN PENDIENTE!');
 assert.equal(learned.source,'aprendida');assert.equal(learned.view.action.id,'crear_tarea');
 assert.equal((await api('/api/studio/tasks')).items.length,1);
});
