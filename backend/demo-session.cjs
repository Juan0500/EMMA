'use strict';
const {fork}=require('node:child_process');
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),http=require('node:http');
const {randomBytes}=require('node:crypto');
function waitForDemoReady(child,timeoutMs=15000){
 return new Promise((resolve,reject)=>{
  const cleanup=()=>{clearTimeout(timer);child.off('message',onMessage);child.off('error',onError);child.off('exit',onExit);};
  const onMessage=m=>{
   // Node --watch también usa IPC para informar dependencias. No son señales de inicio.
   if(m?.type!=='emma:ready'||!Number.isInteger(m.port)||m.port<1||m.port>65535)return;
   cleanup();resolve(m.port);
  };
  const onError=e=>{cleanup();reject(e);};
  const onExit=()=>{cleanup();reject(Error('No pudo iniciar la base temporal.'));};
  const timer=setTimeout(()=>{cleanup();reject(Error('La demostración no pudo iniciar a tiempo.'));},timeoutMs);
  child.on('message',onMessage);child.once('error',onError);child.once('exit',onExit);
 });
}
async function cleanupOrphan(key){
 if(!/^[a-f0-9]{40}$/.test(key||''))return;
 for(const entry of await fs.readdir(os.tmpdir(),{withFileTypes:true})){
  if(!entry.isDirectory()||!entry.name.startsWith('emma-demo-'))continue;
  const dir=path.join(os.tmpdir(),entry.name);
  let owner;try{owner=JSON.parse(await fs.readFile(path.join(dir,'demo-owner.json'),'utf8'));}catch{continue;}
  if(owner.token!==key)continue;
  for(const pid of [owner.parentPid,owner.childPid]){
   if(!Number.isSafeInteger(pid)||pid<=0)throw Error('Metadatos de demostración inválidos.');
   let alive=false;try{process.kill(pid,0);alive=true;}catch{}
   if(alive)throw Error('La demostración sigue abierta en otra instancia de EMMA. Finalizala allí primero.');
  }
  await fs.rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:150});
 }
}
function registerDemo(app){
 if(process.env.EMMA_DEMO_CHILD==='1'){
  process.once('disconnect',()=>process.exit(0));
  app.use((_q,r,next)=>{const json=r.json.bind(r);r.json=payload=>{function scrub(v){if(!v||typeof v!=='object')return;for(const [key,x]of Object.entries(v)){if((key==='url'||key==='href')&&typeof x==='string'&&/^https?:/i.test(x))v[key]='';else scrub(x);}}scrub(payload);return json(payload);};next();});
  app.use('/api/documents',(_q,r)=>r.status(409).json({error:'Los documentos usan un índice externo a la base temporal. Probá esa integración fuera de la demostración.'}));
  return;
 }
 const sessions=new Map();
 const token=q=>(q.headers.cookie||'').match(/(?:^|;\s*)emma_demo=([a-f0-9]{40})(?:;|$)/)?.[1];
 const cookie=(r,value)=>r.setHeader('Set-Cookie','emma_demo='+value+'; Path=/; HttpOnly; SameSite=Strict'+(!value?'; Max-Age=0':''));
 async function remove(key){
  const s=sessions.get(key);if(!s)return cleanupOrphan(key);
  clearTimeout(s.timer);
  await new Promise(resolve=>{if(s.child.exitCode!==null||s.child.signalCode!==null)return resolve();s.child.once('exit',resolve);s.child.kill();});
  // La única carpeta eliminada es la creada por mkdtemp para esta sesión.
  await fs.rm(s.dir,{recursive:true,force:true,maxRetries:5,retryDelay:150});
  sessions.delete(key);
 }
 app.get('/api/demo/status',(q,r)=>{const key=token(q);r.set('Cache-Control','no-store');r.json({active:sessions.has(key),expired:!!key&&!sessions.has(key)});});
 app.post('/api/demo/start',async(q,r)=>{
  if(sessions.has(token(q)))return r.json({active:true});
  if(sessions.size>=3)return r.status(409).json({error:'Hay otras demostraciones abiertas. Finalizalas primero.'});
  let dir,child;
  try{
   await cleanupOrphan(token(q));
   dir=await fs.mkdtemp(path.join(os.tmpdir(),'emma-demo-'));
   const childEnv={...process.env,EMMA_DEMO_CHILD:'1',EMMA_PORT:'0',EMMA_DATA_DIR:dir};
   delete childEnv.WATCH_REPORT_DEPENDENCIES;
   child=fork(path.join(__dirname,'server.cjs'),[],{execArgv:[],env:childEnv,stdio:['ignore','ignore','ignore','ipc'],windowsHide:true});
   const port=await waitForDemoReady(child);
   const key=randomBytes(20).toString('hex');
   await fs.writeFile(path.join(dir,'demo-owner.json'),JSON.stringify({token:key,parentPid:process.pid,childPid:child.pid}));
   const s={child,dir,port};sessions.set(key,s);
   s.timer=setTimeout(()=>{remove(key).catch(console.error);},2*60*60*1000);s.timer.unref();
   cookie(r,key);r.json({active:true});
  }catch(e){if(child)child.kill();if(dir)await fs.rm(dir,{recursive:true,force:true,maxRetries:5}).catch(()=>{});r.status(500).json({error:e.message});}
 });
 app.post('/api/demo/end',async(q,r)=>{
  try{await remove(token(q));cookie(r,'');r.json({active:false,cleaned:true});}
  catch{r.status(500).json({error:'No terminó la limpieza temporal. Reiniciá EMMA antes de otra demostración.'});}
 });
 app.use('/api',(q,r,next)=>{
  // El motor es compartido: su estado no depende de una base de demostración.
  // Mantener el rechazo de cookies caducadas para todas las operaciones y datos.
  if(q.method==='GET'&&q.path==='/model/status')return next();
  const key=token(q);if(!key)return next();
  const s=sessions.get(key);if(!s)return r.status(409).json({code:'DEMO_EXPIRED',error:'La sesión de práctica venció. Se necesita iniciar una nueva práctica aislada o finalizar la demostración.'});
  const proxy=http.request({hostname:'127.0.0.1',port:s.port,path:q.originalUrl,method:q.method,headers:{...q.headers,host:'127.0.0.1:'+s.port,cookie:''}},up=>{
   r.writeHead(up.statusCode,up.headers);up.pipe(r);
  });
  proxy.on('error',()=>{if(!r.headersSent)r.status(503).json({error:'La demostración dejó de responder. Finalizala desde Ayuda.'});else r.destroy();});
  q.pipe(proxy);
 });
 process.once('exit',()=>{for(const s of sessions.values())s.child.kill();});
 return {remove,sessions};
}
module.exports={registerDemo,cleanupOrphan,waitForDemoReady};

