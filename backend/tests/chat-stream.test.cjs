const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{fork}=require('node:child_process');

async function setup(t){
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'emma-stream-')),fixture=path.join(__dirname,'fixtures/sql-model.cjs').split(path.sep).join('/');
 const child=fork(path.join(__dirname,'../server.cjs'),[],{env:{...process.env,EMMA_PORT:'0',EMMA_DATA_DIR:dir,NODE_OPTIONS:'--require="'+fixture+'"'},stdio:['ignore','ignore','pipe','ipc'],windowsHide:true});
 let errors='';child.stderr.on('data',d=>errors+=d);
 t.after(async()=>{await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)return resolve();child.once('exit',resolve);child.kill();});await fs.rm(dir,{recursive:true,force:true,maxRetries:5});});
 const port=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error(errors||'No inició')),15000);child.on('message',m=>{if(m.type==='emma:ready'){clearTimeout(timer);resolve(m.port);}});child.once('error',reject);});
 const base='http://127.0.0.1:'+port;
 async function stream(message,requestId='request-test-123'){
  const response=await fetch(base+'/api/chat/stream',{method:'POST',headers:{'Content-Type':'application/json','X-Emma-Request-ID':requestId},body:JSON.stringify({message,conversation:true,agent:true,temporary:true})});
  const events=(await response.text()).trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);return {response,events};
 }
 return {base,stream};
}

test('stream muestra fases y deltas antes del resultado final',{timeout:20000},async t=>{
 const {stream}=await setup(t);const {response,events}=await stream('Contame un chiste breve');
 assert.equal(response.headers.get('content-type').split(';')[0],'application/x-ndjson');
 assert.equal(events[0].type,'stage');assert.equal(events[0].stage,'local_search');
 assert.ok(events.some(e=>e.type==='stage'&&e.stage==='model'));
 assert.equal(events.filter(e=>e.type==='delta').map(e=>e.text).join(''),'Este es un mensaje progresivo.');
 const result=events.find(e=>e.type==='result');assert.equal(result.data.reply,'Este es un mensaje progresivo.');assert.equal(events.at(-1).type,'done');
});

test('cancelar una petición aborta el modelo y no bloquea el chat',{timeout:20000},async t=>{
 const {base,stream}=await setup(t),requestId='request-cancel-123';
 const response=await fetch(base+'/api/chat/stream',{method:'POST',headers:{'Content-Type':'application/json','X-Emma-Request-ID':requestId},body:JSON.stringify({message:'Contame una respuesta muy lenta',conversation:true,agent:true,temporary:true})});
 const reader=response.body.getReader(),decoder=new TextDecoder();let text='';
 while(!text.includes('"stage":"model"')){const part=await reader.read();assert.equal(part.done,false);text+=decoder.decode(part.value,{stream:true});}
 const cancel=await fetch(base+'/api/chat/cancel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId})}).then(r=>r.json());assert.equal(cancel.cancelled,true);
 while(true){const part=await reader.read();text+=decoder.decode(part.value||new Uint8Array(),{stream:!part.done});if(part.done)break;}
 const events=text.trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);assert.equal(events.find(e=>e.type==='result').data.cancelled,true);
 const next=await stream('hola','request-after-cancel');assert.equal(next.events.find(e=>e.type==='result').data.source,'local');
});
