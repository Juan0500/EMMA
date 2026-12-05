'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const Database=require('../sqlite-android.cjs');
const {createSkillRouter}=require('../skill-router.cjs');
function setup(t,fetchApi){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'emma-skill-'));const file=path.join(dir,'test.sqlite');const db=new Database(file);const router=createSkillRouter({db,fetchApi});t.after(()=>{db.close();fs.rmSync(dir,{recursive:true,force:true});});return {db,router,file};}
test('reglas equivalentes y parámetros validados sin Qwen',t=>{
 const {router}=setup(t,()=>{throw Error('No debe consultar Qwen');});
 for(const phrase of ['Quiero completar una tarea','Completar tarea','Necesito crear una tarea'])assert.equal(router.local(phrase).view.kind,'skill_form');
 assert.throws(()=>router.compile('compra_agregar',{producto:'arroz',cantidad:'2',unidad:'botella',precio:'4'}),/permitido/);
 assert.throws(()=>router.compile('compra_recoger',{id:'0'}),/positivo/);
 assert.throws(()=>router.compile('consultar_saldo',{extra:'x'}),/permitidos/);
});
test('Qwen propone solo IDs del contexto, no ejecuta ni inventa acciones',async t=>{
 let body,calls=0;
 const {db,router}=setup(t,async(_url,opts)=>{calls++;body=JSON.parse(opts.body);return {ok:true,json:async()=>({message:{content:'{"action":"compra_recoger"}'}})};});
 router.choose('compra_listar');
 const result=await router.fallback('ya está en la bolsa');
 assert.equal(result.view.action.id,'compra_recoger');
 assert.ok(body.messages[0].content.includes('Supermercado'));
 assert.ok(!body.messages[0].content.includes('completar_tarea'));
 assert.equal(db.prepare('SELECT count(*) n FROM emma_skill_aliases').get().n,0);
 router.learn('compra_recoger','ya está en la bolsa');
 const again=createSkillRouter({db,fetchApi:()=>{throw Error('No usar modelo');}});
 again.choose('compra_listar');
 assert.equal(again.learned('ya está en la bolsa').view.action.id,'compra_recoger');
 assert.equal(calls,1);
});
test('respuesta desconocida o inventada ofrece opciones de la habilidad',async t=>{
 const {router}=setup(t,async()=>({ok:true,json:async()=>({message:{content:'{"action":"borrar_todo"}'}})}));
 router.choose('compra_listar');
 const result=await router.fallback('hacé esa cosa rara');
 assert.equal(result.view.kind,'skill_picker');
 assert.deepEqual(result.view.groups.map(g=>g.id),['supermercado']);
 assert.throws(()=>router.learn('compra_recoger','producto 14'),/sin datos/);
});
test('corregir una propuesta aprende solo la acción elegida y evita valores particulares',async t=>{
 const {router}=setup(t,async()=>({ok:true,json:async()=>({message:{content:'{"action":"compra_agregar"}'}})}));
 router.choose('compra_listar');await router.fallback('ponelo en orden');
 router.choose('compra_editar');router.compile('compra_editar',{id:'1',nombre:'arroz integral',cantidad:'2',unidad:'kg',precio:'4'});
 const response={reply:'Producto corregido.',pending:null,source:'supermercado'};
 router.observe(response,{path:'/api/operation',body:{action:'confirmar'}});
 assert.equal(response.skillLearning.action,'compra_editar');
 assert.throws(()=>router.learn('compra_editar','arreglá arroz integral'),/particulares/);
 assert.throws(()=>router.learn('compra_editar','arreglá el arroz'),/particulares/);
 router.learn('compra_editar','ponelo en orden');
 assert.equal(router.learned('ponelo en orden').view.action.id,'compra_editar');
});


test('expresiones persisten entre procesos y rechaza negaciones antes de Qwen',async t=>{
 const {router,file}=setup(t,()=>{throw Error('No llamar al modelo');});
 router.choose('compra_listar');
 const denied=await router.fallback('no quiero finalizar nada');
 assert.equal(denied.view.kind,'skill_picker');
 const {execFileSync}=require('node:child_process');
 const script="const DB=require(process.argv[1]),{createSkillRouter}=require(process.argv[2]);const db=new DB(process.argv[3]);const r=createSkillRouter({db});if(process.argv[4]==='write'){r.learn('compra_recoger','ya va en la bolsa');}else{r.choose('compra_listar');console.log(r.learned('ya va en la bolsa').view.action.id);}db.close();";
 const args=['-e',script,path.join(__dirname,'../sqlite-android.cjs'),path.join(__dirname,'../skill-router.cjs'),file];
 execFileSync(process.execPath,[...args,'write'],{stdio:['ignore','pipe','pipe']});
 assert.equal(execFileSync(process.execPath,[...args,'read'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim(),'compra_recoger');
});


test('títulos y expresiones aprendidas toleran errores pequeños sin ejecutar acciones',t=>{
 const {router}=setup(t,()=>{throw Error('No debe consultar Qwen');});
 assert.equal(router.local('Quiero compltar una tarea').view.action.id,'completar_tarea');
 router.choose('compra_listar');router.learn('compra_listar','mi carrito');
 assert.equal(router.learned('MI CARRITO!').view.action.id,'compra_listar');
 assert.equal(router.learned('mi carito').view.action.id,'compra_listar');
 assert.equal(router.learned('no mi carrito'),null);
});



test('Qwen orienta sin contexto y el aprendizaje solo aparece tras confirmar la operación',async t=>{
 let calls=0;
 const {router,db}=setup(t,async(_url,opts)=>{
  calls++;const body=JSON.parse(opts.body),key=body.format.properties.skill?'skill':'action';
  return {ok:true,json:async()=>({message:{content:JSON.stringify({[key]:key==='skill'?'tareas':'crear_tarea'})}})};
 });
 const proposal=await router.fallback('dejame un pendiente');
 assert.equal(proposal.view.action.id,'crear_tarea');assert.equal(proposal.view.suggested,true);
 assert.equal(router.confirmSuggestion().view.action.id,'crear_tarea');
 assert.equal(calls,1);assert.equal(db.prepare('SELECT count(*) n FROM emma_skill_aliases').get().n,0);
 router.compile('crear_tarea',{descripcion:'Comprar lápices',fecha:'mañana',hora:'sin hora'});
 const pending={reply:'Revisá la tarea',pending:{id:'draft-1',tipo:'tarea'},actionId:'crear_tarea'};
 router.observe(pending,{path:'/api/chat',body:{message:'otra forma',temporary:true}});
 assert.equal(pending.skillLearning,undefined);
 const success={reply:'Registré la tarea.',pending:null,source:'tarea'};
 router.observe(success,{path:'/api/chat',body:{message:'CONFIMAR'}});
 assert.equal(success.skillLearning.phrase,'dejame un pendiente');
 assert.equal(db.prepare('SELECT count(*) n FROM emma_skill_aliases').get().n,0);
 assert.throws(()=>router.learn('crear_tarea','dejame comprar lápices'),/particulares/);
 router.learn('crear_tarea',success.skillLearning.phrase);
 const restored=createSkillRouter({db,fetchApi:()=>{throw Error('No debe consultar modelo');}});
 assert.equal(restored.learned('EMMA, por favor DEJAME UN PENDIENTE!').view.action.id,'crear_tarea');
 assert.throws(()=>router.learn('completar_tarea','dejame un pendiente'),/otra acción/);
});

test('el contexto no impide redirigir a otra habilidad y una corrección conserva la frase original',async t=>{
 let correction=false;
 const {router}=setup(t,async(_url,opts)=>{
  const body=JSON.parse(opts.body),key=body.format.properties.skill?'skill':'action';
  const options=body.format.properties[key].enum;
  const action=options.includes('otra_habilidad')?'otra_habilidad':correction?'ingreso':'gasto';
  const input=JSON.parse(body.messages.at(-1).content);
  if(correction)assert.equal(input.solicitudAnterior,'poneme eso en las cuentas');
  return {ok:true,json:async()=>({message:{content:JSON.stringify({[key]:key==='skill'?'finanzas':action})}})};
 });
 router.choose('compra_listar');
 assert.equal((await router.fallback('poneme eso en las cuentas')).view.action.id,'gasto');
 correction=true;
 const corrected=await router.fallback('me refería a una entrada de dinero');
 assert.equal(corrected.view.action.id,'ingreso');assert.equal(corrected.view.original,'poneme eso en las cuentas');
});
