import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fork} from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import catalog from '../backend/skill-catalog.json' with {type:'json'};
import {EMMA_GUIDE_STEPS,EMMA_INTRO_STEPS,EMMA_ADVANCED_STEPS,guideMatches,guideSucceeded} from '../frontend/src/guided-tour.mjs';
import {guideLayout,intersects} from '../frontend/src/guide-layout.mjs';
test('la guía escrita cubre el catálogo y separa las confirmaciones',()=>{
 const covered=new Set(EMMA_GUIDE_STEPS.map(s=>s.action));
 for(const a of catalog.flatMap(g=>g.actions))assert.ok(covered.has(a.id),a.id);
 assert.equal(new Set(EMMA_GUIDE_STEPS.map(s=>s.id)).size,EMMA_GUIDE_STEPS.length);
 assert.equal(EMMA_GUIDE_STEPS[0].action,'crear_tarea');
 assert.equal(EMMA_GUIDE_STEPS[1].kind,'confirm');
 assert.equal(guideMatches(EMMA_GUIDE_STEPS[1],'Sí'),true);
 assert.equal(guideSucceeded(EMMA_GUIDE_STEPS[1],'cancelar',{reply:'Cancelado',pending:null}),false);
 assert.equal(guideSucceeded(EMMA_GUIDE_STEPS[1],'claro',{reply:'Registré la tarea #1.',pending:null}),true);
 assert.equal(guideSucceeded(EMMA_GUIDE_STEPS[1],'sí, dale',{reply:'Marqué la tarea como completada.',pending:null}),true);
 assert.equal(guideSucceeded(EMMA_GUIDE_STEPS[0],EMMA_GUIDE_STEPS[0].phrase,{error:'Error'}),false);
 assert.equal(guideSucceeded(EMMA_GUIDE_STEPS[0],EMMA_GUIDE_STEPS[0].phrase,{reply:'No pude guardar',pending:null}),false);
 assert.equal(guideSucceeded(EMMA_GUIDE_STEPS[0],'Anotá estudiar',{pending:{tipo:'tarea',etapa:'confirmar',resumen:'Tarea: estudiar'}}),true);
 assert.equal(guideSucceeded(EMMA_GUIDE_STEPS[0],'Anotá estudiar',{pending:{tipo:'tarea',etapa:'completar',resumen:'Tarea: estudiar'}}),false);
});
test('el panel grande y el zorro reservan espacio; el pequeño puede flotar',()=>{
 for(const [w,h]of [[1880,960],[1366,900],[1024,768],[390,844],[600,700]]){
  const l=guideLayout({viewport:{w,h},anchor:{x:w-160,y:h-200,size:112},size:{w:480,h:640}});
  const pet={x:l.pet.x,y:l.pet.y,w:l.pet.size,h:l.pet.size};
  assert.ok(!intersects(l.panel,pet));
  assert.ok(l.panel.x>=0&&l.panel.y>=0&&l.panel.x+l.panel.w<=w&&l.panel.y+l.panel.h<=h);
  assert.ok(l.mode==='dock'?l.reserveWidth>l.panel.w:l.reserveHeight>=l.panel.h);
 }
 const small=guideLayout({viewport:{w:1366,h:900},anchor:{x:1200,y:600,size:112},size:{w:290,h:230}});
 assert.equal(small.mode,'float');assert.equal(small.reserveWidth,0);
});
test('recorrido lineal completo: operaciones reales y modelo simulado, sin saltos por errores',{timeout:60000},async t=>{
 const root=fileURLToPath(new URL('../backend/',import.meta.url)),dir=await fs.mkdtemp(path.join(os.tmpdir(),'emma-linear-flow-'));
 const fixture=path.join(root,'tests/fixtures/guide-model.cjs').replace(/\\/g,'/');
 const child=fork(path.join(root,'server.cjs'),[],{env:{...process.env,EMMA_PORT:'0',EMMA_DATA_DIR:dir,EMMA_DEMO_CHILD:'',NODE_OPTIONS:'--require="'+fixture+'"'},stdio:['ignore','ignore','pipe','ipc'],windowsHide:true});
 let base,cookie='',errors='';child.stderr.on('data',d=>{errors+=d;});
 t.after(async()=>{if(base)await fetch(base+'/api/demo/end',{method:'POST',headers:{Cookie:cookie}}).catch(()=>{});await new Promise(resolve=>{if(child.exitCode!==null||child.signalCode!==null)return resolve();child.once('exit',resolve);child.kill();});await fs.rm(dir,{recursive:true,force:true,maxRetries:5});});
 const port=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error(errors||'No inició')),15000);child.on('message',m=>{if(m?.type==='emma:ready'){clearTimeout(timer);resolve(m.port);}});child.once('error',reject);});
 base='http://127.0.0.1:'+port;
 async function api(route,method='GET',body){
  const r=await fetch(base+route,{method,headers:{Cookie:cookie,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  const set=r.headers.get('set-cookie');if(set)cookie=set.split(';')[0];const d=await r.json();assert.ok(r.ok,route+': '+JSON.stringify(d));return d;
 }
 await api('/api/demo/start','POST');
 let completed=0,manual=0;
 for(const step of [...EMMA_INTRO_STEPS,...EMMA_ADVANCED_STEPS]){
  if(step.kind==='manual'){manual++;continue;}
  if(step.kind==='prepare')continue;
  let data;
  if(step.kind==='save')data=await api(step.save.url,'PUT',step.save.body);
  else if(step.kind==='request')data=await api(step.request.url,step.request.method);
  else data=await api('/api/chat','POST',{message:step.command||step.phrase,temporary:true});
  if(step.phrase==='dalo por listo'&&data.view?.kind==='skill_form')data=await api('/api/chat','POST',{message:'Completá la tarea 2',temporary:true});
  assert.equal(guideSucceeded(step,step.phrase,data),true,step.id+' '+step.title+': '+JSON.stringify(data));
  completed++;
 }
 assert.ok(completed>60);assert.ok(manual>0);
 const tasks=await api('/api/studio/tasks');assert.ok(tasks.items.every(t=>t.estado==='completada'));
});

