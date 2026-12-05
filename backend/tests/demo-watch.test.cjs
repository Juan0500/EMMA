'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{fork}=require('node:child_process');
test('el tour inicia desde node --watch, igual que el iniciador de EMMA',{timeout:45000},async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'emma-watch-test-'));
 const child=fork(path.join(__dirname,'../server.cjs'),[],{execArgv:['--watch'],env:{...process.env,EMMA_PORT:'0',EMMA_DATA_DIR:dir,EMMA_DEMO_CHILD:''},windowsHide:true,stdio:['ignore','ignore','pipe','ipc']});
 let base,cookie='';let stderr='';child.stderr.on('data',d=>{stderr+=d;});
 t.after(async()=>{
  if(base)await fetch(base+'/api/demo/end',{method:'POST',headers:{Cookie:cookie}}).catch(()=>{});
  await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)return resolve();child.once('exit',resolve);child.kill();});
  await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:150});
 });
 const port=await new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('No inició el backend: '+stderr)),15000);
  child.on('message',m=>{if(Number.isInteger(m?.port)&&m.port>0){clearTimeout(timer);resolve(m.port);}});
  child.once('error',e=>{clearTimeout(timer);reject(e);});
  child.once('exit',()=>{clearTimeout(timer);reject(Error(stderr));});
 });
 base='http://127.0.0.1:'+port;
 const start=await fetch(base+'/api/demo/start',{method:'POST'});
 cookie=start.headers.get('set-cookie')?.split(';')[0]||'';
 const result=await start.json();assert.equal(start.status,200,JSON.stringify(result));assert.equal(result.active,true);
 const catalog=await fetch(base+'/api/skills/actions',{headers:{Cookie:cookie}});
 assert.equal(catalog.status,200);assert.ok((await catalog.json()).groups.length>0);
});


test('los mensajes internos o puertos inválidos no se confunden con el inicio',async()=>{
 const {EventEmitter}=require('node:events'),{waitForDemoReady}=require('../demo-session.cjs');
 const child=new EventEmitter();
 const ready=waitForDemoReady(child,1000);
 child.emit('message',{'watch:require':['server.cjs']});
 child.emit('message',{port:1234});
 child.emit('message',{type:'emma:ready',port:0});
 child.emit('message',{type:'emma:ready',port:12345});
 assert.equal(await ready,12345);assert.equal(child.listenerCount('message'),0);
});

