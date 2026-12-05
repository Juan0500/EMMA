const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),{fork}=require('node:child_process');
test('chat SQL: carrito completo, selección aclarada y aislamiento de la demostración',{timeout:60000},async t=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'emma-sql-chat-'));const fixture=path.join(__dirname,'fixtures/sql-model.cjs').split(path.sep).join('/');
 const child=fork(path.join(__dirname,'../server.cjs'),[],{env:{...process.env,EMMA_PORT:'0',EMMA_DATA_DIR:dir,NODE_OPTIONS:'--require="'+fixture+'"'},stdio:['ignore','ignore','pipe','ipc'],windowsHide:true});
 let errors='';child.stderr.on('data',d=>errors+=d);let cookie='',base;
 t.after(async()=>{if(base)await fetch(base+'/api/demo/end',{method:'POST',headers:{Cookie:cookie}}).catch(()=>{});await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)return resolve();child.once('exit',resolve);child.kill();});await fs.rm(dir,{recursive:true,force:true,maxRetries:5});});
 const port=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error(errors||'No inició')),15000);child.on('message',m=>{if(m.type==='emma:ready'){clearTimeout(timer);resolve(m.port);}});child.once('error',reject);});base='http://127.0.0.1:'+port;
 async function api(route,body,personal=false){const r=await fetch(base+route,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(!personal&&cookie?{Cookie:cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});const c=r.headers.get('set-cookie');if(c)cookie=c.split(';')[0];const d=await r.json();assert.ok(r.ok,JSON.stringify(d));return d;}
 const chat=message=>api('/api/chat',{message,conversation:true,temporary:true});
 const month=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Montevideo',year:'numeric',month:'2-digit'}).format(new Date());
 const personal=await api('/api/supermercado/listas',{periodo:month},true);await api('/api/supermercado/listas/'+personal.lista.id+'/items',{nombre:'Personal que se conserva',cantidad:1,unidad:'un',precio_brl:5},true);
 await api('/api/demo/start',{});
 const current=await api('/api/supermercado/listas',{periodo:month});
 for(let i=1;i<=5;i++)await api('/api/supermercado/listas/'+current.lista.id+'/items',{nombre:'Producto '+i,cantidad:1,unidad:'un',precio_brl:i});
 const old=await api('/api/supermercado/listas',{periodo:'2025-01'});await api('/api/supermercado/listas/'+old.lista.id+'/items',{nombre:'Otro mes',cantidad:1,unidad:'un',precio_brl:2});
 const question=await chat('borra solo 3 de 5 productos del carrito de este mes');assert.match(question.reply,/Cuáles/);assert.equal(question.pending,null);
 const proposal=await chat('1, 3 y 5');assert.equal(proposal.pending.tipo,'sql');assert.match(proposal.reply,/3 registros/);
 assert.equal((await api('/api/supermercado/listas/'+current.lista.id)).items.length,5);
 await chat('Sí');assert.deepEqual((await api('/api/supermercado/listas/'+current.lista.id)).items.map(x=>x.id),[2,4]);
 const all=await chat('limpia todo el carrito de este mes');assert.equal(all.pending.tipo,'sql');
 await chat('Confirmar');assert.equal((await api('/api/supermercado/listas/'+current.lista.id)).items.length,0);
 assert.equal((await api('/api/supermercado/listas/'+old.lista.id)).items.length,1);
 assert.equal((await api('/api/supermercado/listas/'+personal.lista.id,null,true)).items[0].nombre,'Personal que se conserva');
 assert.equal((await api('/api/studio/movements')).items.length,0);
});
