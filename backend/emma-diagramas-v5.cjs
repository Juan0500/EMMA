'use strict';
// MER visual declarativo: cada entidad genera un modulo CRUD; relaciones se validan al editar registros.
const {randomUUID}=require('node:crypto');
const Database=require('./sqlite-android.cjs');
const {camposValidos}=require('./emma-studio.cjs');
const MAX_NODES=6,MAX_EDGES=12;
const slug=t=>String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,32);
const label=t=>String(t||'').trim().slice(0,80);
function validarDiagrama(graph){
 if(!graph||!Array.isArray(graph.nodes)||graph.nodes.length<1||graph.nodes.length>MAX_NODES)throw Error('El diagrama requiere entre 1 y 6 entidades.');
 const ids=new Set(),names=new Set();
 const nodes=graph.nodes.map(n=>{const id=String(n.id||'');const nombre=label(n.nombre);const key=slug(nombre);if(!/^[a-z][a-z0-9_-]{0,35}$/.test(id)||ids.has(id)||nombre.length<3||names.has(key))throw Error('Las entidades deben tener nombres e identificadores únicos.');ids.add(id);names.add(key);return {id,nombre,descripcion:label(n.descripcion||''),campos:camposValidos(n.campos),x:Math.max(0,Math.min(900,Number(n.x)||0)),y:Math.max(0,Math.min(650,Number(n.y)||0))};});
 const edges=Array.isArray(graph.edges)?graph.edges:[];
 if(edges.length>MAX_EDGES)throw Error('Demasiadas conexiones (máximo 12).');
 const relations=edges.map(e=>{const from=String(e.from||''),to=String(e.to||''),tipo=e.tipo==='flujo'?'flujo':'relacion';if(!ids.has(from)||!ids.has(to)||from===to)throw Error('Relación inválida: conectá entidades distintas.');return {from,to,tipo};});
 const keys=new Set();for(const rel of relations.filter(x=>x.tipo==='relacion')){const v=rel.from+'>'+rel.to;if(keys.has(v))throw Error('Hay relaciones repetidas.');keys.add(v);}
 return {nombre:label(graph.nombre||'Nuevo mini sistema'),nodes,edges:relations};
}
function crearDiagramasV5({dbPath}){
 const db=new Database(dbPath,{timeout:5000});db.pragma('journal_mode=WAL');db.exec(`CREATE TABLE IF NOT EXISTS emma_v5_diagramas (id TEXT PRIMARY KEY,nombre TEXT NOT NULL,grafo_json TEXT NOT NULL,modulos_json TEXT NOT NULL,creado_en TEXT NOT NULL DEFAULT (datetime('now')))`);
 let pending=null;const publico=()=>pending&&pending.expira>Date.now()?{id:pending.id,tipo:'diagrama_v5',etapa:'confirmar',resumen:pending.resumen,permiteCorregir:false}:(pending=null);
 function proponer(graph,occupied=false){if(occupied||publico())throw Error('Confirmá o cancelá primero la operación pendiente.');const valid=validarDiagrama(graph);pending={id:randomUUID(),expira:Date.now()+900000,valid,resumen:`Crear «${valid.nombre}» con ${valid.nodes.length} entidades CRUD y ${valid.edges.filter(x=>x.tipo==='relacion').length} relaciones validadas.`};return {reply:pending.resumen+' ¿Confirmás?',pending:publico()};}
 const save=db.transaction(g=>{
  const ids=Object.fromEntries(g.nodes.map(n=>[n.id,randomUUID()]));
  const insert=db.prepare('INSERT INTO emma_studio_modulos (id,nombre,descripcion,campos_json) VALUES(?,?,?,?)');
  const audit=db.prepare(`INSERT INTO emma_studio_auditoria (origen,operacion,registro_id,anterior_json,nuevo_json) VALUES('diagrama','crear',?,'',?)`);
  for(const n of g.nodes){const campos=n.campos.slice();for(const e of g.edges.filter(x=>x.tipo==='relacion'&&x.from===n.id)){
    const parent=g.nodes.find(x=>x.id===e.to),key='ref_'+slug(parent.nombre);if(campos.some(x=>x.key===key))throw Error('Campo de relación repetido');campos.push({key,nombre:`Referencia a ${parent.nombre}`,tipo:'texto',obligatorio:false,refModule:ids[e.to]});}
    insert.run(ids[n.id],n.nombre,n.descripcion,JSON.stringify(campos));audit.run(ids[n.id],JSON.stringify({nombre:n.nombre,campos}));
  }
  db.prepare('INSERT INTO emma_v5_diagramas(id,nombre,grafo_json,modulos_json) VALUES(?,?,?,?)').run(randomUUID(),g.nombre,JSON.stringify(g),JSON.stringify(ids));
  return {ids,modules:g.nodes.map(n=>n.nombre)};
 });
 function confirmar(id,action){if(!publico()||pending.id!==id)return {error:true,reply:'La propuesta del diagrama expiró.'};if(action==='cancelar'){pending=null;return {reply:'No creé módulos.'};}if(action!=='confirmar')return {error:true,reply:'Elegí Confirmar o Cancelar.'};const g=pending.valid;pending=null;try{const result=save(g);return {reply:`Creé ${result.modules.length} módulos CRUD: ${result.modules.join(', ')}. Las conexiones de relación validan sus IDs; los enlaces de flujo son descriptivos, no ejecutan acciones automáticamente.`};}catch(e){return {error:true,reply:'No pude crear el diagrama: '+e.message};}}
 function listar(){return db.prepare('SELECT id,nombre,grafo_json,modulos_json,creado_en FROM emma_v5_diagramas ORDER BY creado_en DESC LIMIT 50').all().map(x=>({...x,grafo:JSON.parse(x.grafo_json),modulos:JSON.parse(x.modulos_json),grafo_json:undefined,modulos_json:undefined}));}
 function registrar(app,occupied){app.get('/api/diagrams',(_req,res)=>res.json({items:listar()}));app.post('/api/diagrams/propose',(req,res)=>{try{res.json(proponer(req.body,occupied()));}catch(e){res.status(400).json({error:e.message});}});}
 return {registrar,proponer,publico,confirmar,listar};
}
module.exports={crearDiagramasV5,validarDiagrama};
