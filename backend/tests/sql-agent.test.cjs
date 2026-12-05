const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {EventEmitter}=require('node:events');
const DB=require('../sqlite-android.cjs');
const {createSqlAgent}=require('../sql-agent.cjs');
const {validateSql,inspect,snapshot}=require('../sql-data.cjs');
function setup(t,agentOptions={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'emma-sql-agent-')),file=path.join(dir,'data.sqlite'),db=new DB(file);
 db.exec("CREATE TABLE supermercado_listas(id INTEGER PRIMARY KEY,periodo TEXT NOT NULL UNIQUE,estado TEXT NOT NULL DEFAULT 'abierta',cambio_uyu_por_brl_micros INTEGER,total_final_brl_centavos INTEGER,total_final_uyu_centavos INTEGER,movimiento_id INTEGER);CREATE TABLE supermercado_items(id INTEGER PRIMARY KEY,lista_id INTEGER NOT NULL REFERENCES supermercado_listas(id),nombre TEXT NOT NULL,cantidad_mil INTEGER NOT NULL,unidad TEXT NOT NULL,precio_brl_centavos INTEGER,recogido INTEGER NOT NULL DEFAULT 0,archivado_en TEXT);CREATE TABLE tareas(id INTEGER PRIMARY KEY AUTOINCREMENT,descripcion TEXT NOT NULL,estado TEXT NOT NULL DEFAULT 'pendiente',fecha_limite TEXT);");
 const month=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Montevideo',year:'numeric',month:'2-digit'}).format(new Date());
 db.prepare("INSERT INTO supermercado_listas(id,periodo) VALUES(1,?),(2,'2025-01')").run(month);
 const add=db.prepare("INSERT INTO supermercado_items(id,lista_id,nombre,cantidad_mil,unidad,precio_brl_centavos) VALUES(?,?,?,1000,'un',100)");
 for(let i=1;i<=5;i++)add.run(i,1,'Producto '+i);add.run(6,2,'Producto de otro mes');
 const agent=createSqlAgent({dbPath:file,...agentOptions});t.after(()=>{agent.close();db.close();fs.rmSync(dir,{recursive:true,force:true});});return {agent,db,month,file};
}
test('SQL nuevo limpia un carrito completo solamente después de confirmar',{timeout:15000},async t=>{
 const {agent,db,month}=setup(t);
 const result=await agent.prepare({request:'limpia todo el carrito de este mes',statements:[{sql:'DELETE FROM supermercado_items WHERE lista_id IN (SELECT id FROM supermercado_listas WHERE periodo = ?)',params:[month]}]});
 assert.equal(db.prepare('SELECT count(*) n FROM supermercado_items').get().n,6);assert.ok(result.pending);assert.match(result.reply,/5 registros/);
 const saved=agent.confirm(result.pending.id,'confirmar');assert.equal(saved.error,undefined);assert.equal(db.prepare('SELECT count(*) n FROM supermercado_items').get().n,1);assert.equal(db.prepare('SELECT id FROM supermercado_items').get().id,6);
 assert.equal(db.prepare('SELECT count(*) n FROM emma_sql_audit').get().n,1);
 assert.equal(agent.confirm(result.pending.id,'confirmar').error,true);
});
test('seleccionar tres de cinco y rechazar una propuesta conserva el resto',{timeout:15000},async t=>{
 const {agent,db}=setup(t);
 let result=await agent.prepare({request:'Borrar productos 1, 3 y 5',statements:[{sql:'DELETE FROM supermercado_items WHERE lista_id=? AND id IN (?,?,?)',params:[1,1,3,5]}]});
 agent.confirm(result.pending.id,'cancelar');assert.equal(db.prepare('SELECT count(*) n FROM supermercado_items').get().n,6);
 result=await agent.prepare({request:'Borrar productos 1, 3 y 5',statements:[{sql:'DELETE FROM supermercado_items WHERE lista_id=? AND id IN (?,?,?)',params:[1,1,3,5]}]});
 assert.equal(agent.confirm(result.pending.id,'confirmar').error,undefined);assert.deepEqual(db.prepare('SELECT id FROM supermercado_items ORDER BY id').all().map(x=>x.id),[2,4,6]);
});
test('planes INSERT y UPDATE abiertos fijan el resultado mostrado y detectan conflictos',{timeout:15000},async t=>{
 const {agent,db}=setup(t);
 let result=await agent.prepare({request:'Crear dos tareas nuevas',statements:[{sql:"INSERT INTO tareas(descripcion) VALUES (?), (?)",params:['Leer astronomía','Regar el jazmín']}]});
 assert.equal(agent.confirm(result.pending.id,'confirmar').error,undefined);
 result=await agent.prepare({request:'Modificar varias tareas',statements:[{sql:"UPDATE tareas SET descripcion=upper(descripcion) WHERE id IN (?,?)",params:[1,2]}]});
 db.prepare('UPDATE tareas SET descripcion=? WHERE id=1').run('Otra edición');
 assert.equal(agent.confirm(result.pending.id,'confirmar').error,true);assert.equal(db.prepare('SELECT descripcion FROM tareas WHERE id=2').get().descripcion,'Regar el jazmín');
});
test('no se amplía el mes, se conserva la contabilidad de compras finalizadas y no se ejecuta DDL',{timeout:15000},async t=>{
 const {agent,db}=setup(t);
 await assert.rejects(()=>agent.prepare({request:'Borrar este mes',statements:[{sql:'DELETE FROM supermercado_items',params:[]}]}),/pertenece al mes/);
 db.prepare("UPDATE supermercado_listas SET estado='finalizada' WHERE id=1").run();
 await assert.rejects(()=>agent.prepare({request:'Borrar producto 1',statements:[{sql:'DELETE FROM supermercado_items WHERE id=1',params:[]}]}),/finaliz|total|gasto/);
 assert.equal(db.prepare('SELECT count(*) n FROM supermercado_items').get().n,6);
 for(const sql of ['ATTACH DATABASE ? AS otra','DELETE FROM supermercado_items; DROP TABLE tareas','PRAGMA writable_schema=1','SELECT load_extension(?)','WITH x AS (SELECT 1) SELECT * FROM sqlite_master'])assert.throws(()=>validateSql(sql));
});
test('una sentencia inválida no hace cambios parciales',{timeout:15000},async t=>{
 const {agent,db}=setup(t);
 await assert.rejects(()=>agent.prepare({request:'Cambiar cantidad y borrar un producto',statements:[{sql:'DELETE FROM supermercado_items WHERE id=1',params:[]},{sql:'UPDATE supermercado_items SET cantidad_mil=-1 WHERE id=2',params:[]}]}));
 assert.equal(db.prepare('SELECT count(*) n FROM supermercado_items').get().n,6);
});

test('la inspección para contexto limita filas sin reemplazar el snapshot de seguridad',t=>{
 const {db}=setup(t);const add=db.prepare('INSERT INTO tareas(descripcion) VALUES(?)');
 for(let i=1;i<=55;i++)add.run('Tarea '+i);
 const schemaOnly=inspect(db),sampled=inspect(db,{tables:['tareas'],rowLimit:3});
 assert.equal(schemaOnly.find(x=>x.name==='tareas').rows.length,0);
 assert.equal(sampled.find(x=>x.name==='tareas').total,55);
 assert.deepEqual(sampled.find(x=>x.name==='tareas').rows.map(x=>x.id),[55,54,53]);
 assert.equal(snapshot(db).find(x=>x.name==='tareas').rows.length,55);
});

test('el plan recibe contexto acotado y mantiene Qwen cargado sin clasificador redundante',{timeout:15000},async t=>{
 let modelCalls=0;
 const {agent,db}=setup(t,{fetchApi:async(_url,options)=>{
  modelCalls++;const body=JSON.parse(options.body),input=JSON.parse(body.messages.at(-1).content);
  assert.equal(body.keep_alive,'5m');assert.equal(body.format?.properties?.skills,undefined);
  const tasks=input.contexto.datos.find(x=>x.tabla==='tareas');assert.equal(tasks.total,45);assert.equal(tasks.filas.length,20);
  assert.deepEqual(input.contexto.datos.map(x=>x.tabla),['tareas']);
  return new Response(JSON.stringify({message:{content:JSON.stringify({summary:'',question:'',response:'Contexto revisado.',statements:[]})}}));
 }});
 const add=db.prepare('INSERT INTO tareas(descripcion) VALUES(?)');for(let i=1;i<=45;i++)add.run('Tarea '+i);
 const result=await agent.propose('Mostrame mis tareas',{route:{kind:'operation',operation:'select',intent:'read',skills:['tareas']}});
 assert.equal(result.reply,'Contexto revisado.');assert.equal(modelCalls,1);
});

test('cancelar una planificación aborta Ollama y libera el agente',{timeout:15000},async t=>{
 let fetchStarted=false;const stages=[];
 const {agent}=setup(t,{fetchApi:async(_url,options)=>new Promise((resolve,reject)=>{
  fetchStarted=true;options.signal.addEventListener('abort',()=>reject(options.signal.reason||Object.assign(Error('abort'),{name:'AbortError'})),{once:true});
 })});
 const controller=new AbortController();
 const planning=agent.propose('Creá una tarea',{signal:controller.signal,onProgress:(stage,label)=>stages.push([stage,label]),route:{kind:'operation',operation:'insert',intent:'create',skills:['tareas']}});
 while(!fetchStarted)await new Promise(resolve=>setImmediate(resolve));
 controller.abort();
 await assert.rejects(planning,error=>error.name==='AbortError'&&error.code==='ABORT_ERR');
 assert.equal(agent.planning,false);assert.equal(agent.publico(),null);
 assert.ok(stages.some(([stage])=>stage==='context'));assert.ok(stages.some(([stage])=>stage==='model'));
});

test('cancelar durante la simulación termina el worker aislado',{timeout:15000},async t=>{
 const controller=new AbortController();let killed=false;
 const {agent}=setup(t,{spawnPreview:()=>{
  const child=new EventEmitter();child.stderr=new EventEmitter();
  child.kill=()=>{killed=true;return true;};child.send=()=>setImmediate(()=>controller.abort());
  return child;
 }});
 await assert.rejects(agent.prepare({request:'Crear tarea',statements:[{sql:'INSERT INTO tareas(descripcion) VALUES(?)',params:['Cancelar simulación']}],signal:controller.signal}),error=>error.name==='AbortError'&&error.code==='ABORT_ERR');
 assert.equal(killed,true);assert.equal(agent.publico(),null);
});

test('las consultas y los cambios sobre historial usan confirmación sin bloquearse por mensajes nuevos',{timeout:15000},async t=>{
 const {agent,db}=setup(t);db.exec("CREATE TABLE chat_messages(id INTEGER PRIMARY KEY,role TEXT,content TEXT); INSERT INTO chat_messages VALUES(1,'user','Anterior')");
 let result=await agent.prepare({request:'Contar productos por lista',statements:[{sql:'SELECT lista_id,count(*) cantidad FROM supermercado_items GROUP BY lista_id',params:[]}]});assert.ok(result.pending);assert.doesNotMatch(result.reply,/cantidad: 5/);assert.match(agent.confirm(result.pending.id,'confirmar').reply,/cantidad: 5/);
 result=await agent.prepare({request:'Borrar mensaje 1',statements:[{sql:'DELETE FROM chat_messages WHERE id=?',params:[1]}]});
 db.prepare('INSERT INTO chat_messages VALUES(2,?,?)').run('user','Mensaje nuevo posterior a la propuesta');
 assert.equal(agent.confirm(result.pending.id,'confirmar').error,undefined);assert.equal(db.prepare('SELECT count(*) n FROM chat_messages').get().n,1);
});


test('el agente devuelve errores reales al modelo para reparar SQL sin reinterpretar valores con reglas',{timeout:15000},async t=>{
 let calls=0,neverRepair=false;
 const {db,agent}=setup(t,{fetchApi:async(_url,options)=>{
  const body=JSON.parse(options.body);
  if(body.format?.properties?.skills)return new Response(JSON.stringify({message:{content:JSON.stringify({skills:['tareas']})}}));
  const input=JSON.parse(body.messages.at(-1).content);calls++;
  if(calls>1&&!neverRepair){assert.match(input.errorSimulacion,/no column named hora/);assert.match(input.previousPlan.statements[0].sql,/hora/);}
  const broken=neverRepair||calls===1;
  return new Response(JSON.stringify({message:{content:JSON.stringify({summary:'Estudiar a las 19:00',question:'',statements:[{sql:broken?'INSERT INTO tareas(descripcion,hora) VALUES (?,?)':'INSERT INTO tareas(descripcion,fecha_limite) VALUES (?,?)',params:['Estudiar',broken?'19:00':'2026-11-27T19:00:00']}]})}}));
 }});
 const proposal=await agent.propose('Estudiar mañana a las 7 P.M.');assert.equal(calls,2);assert.ok(proposal.pending);assert.equal(db.prepare('SELECT count(*) n FROM tareas').get().n,0);
 assert.equal(agent.confirm(proposal.pending.id,'confirmar').error,undefined);assert.equal(db.prepare('SELECT fecha_limite FROM tareas').get().fecha_limite,'2026-11-27T19:00:00');
 neverRepair=true;const rejected=await agent.propose('Otra tarea');assert.equal(rejected.pending,null);assert.match(rejected.reply,/No pude validar ese cambio/);assert.doesNotMatch(rejected.reply,/no column|parameter|SQLite/i);assert.equal(db.prepare('SELECT count(*) n FROM tareas').get().n,1);
});
