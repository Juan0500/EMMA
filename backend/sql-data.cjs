const {createHash}=require('node:crypto');
const catalog=require('./skill-catalog.json');
const allowed=new Set(catalog.flatMap(g=>g.sqlTables||[]));
const quote=name=>'"'+String(name).replace(/"/g,'""')+'"';
function tableMetadata(db){
 return db.prepare("SELECT name,sql FROM sqlite_master WHERE type='table' AND sql IS NOT NULL ORDER BY name").all().filter(t=>!t.name.startsWith('sqlite_')).map(t=>({...t,readOnly:!allowed.has(t.name),columns:db.prepare('PRAGMA table_info('+quote(t.name)+')').all(),indexes:db.prepare("SELECT sql FROM sqlite_master WHERE type='index' AND tbl_name=? AND sql IS NOT NULL").all(t.name).map(x=>x.sql),triggers:db.prepare("SELECT sql FROM sqlite_master WHERE type='trigger' AND tbl_name=? AND sql IS NOT NULL").all(t.name).map(x=>x.sql)}));
}
function snapshot(db){
 return tableMetadata(db).map(t=>({...t,rows:db.prepare('SELECT * FROM '+quote(t.name)).all()}));
}
// Context inspection is intentionally bounded. A complete snapshot is still
// taken immediately before simulation, so confirmation safety never relies on
// these sampled rows.
function inspect(db,{tables=[],rowLimit=20}={}){
 const include=new Set(tables),limit=Math.max(0,Math.min(100,Number(rowLimit)||0));
 return tableMetadata(db).map(t=>{
  if(!include.has(t.name)||!limit)return {...t,total:null,rows:[]};
  const total=Number(db.prepare('SELECT count(*) total FROM '+quote(t.name)).get().total);
  const keys=t.columns.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>c.name);
  const order=keys.length?' ORDER BY '+keys.map(k=>quote(k)+' DESC').join(', '):'';
  const rows=db.prepare('SELECT * FROM '+quote(t.name)+order+' LIMIT ?').all(limit);
  return {...t,total,rows};
 });
}
const canon=value=>JSON.stringify(value);
const digest=data=>createHash('sha256').update(canon(data.map(t=>({...t,rows:[...t.rows].sort((a,b)=>canon(a).localeCompare(canon(b)))})))).digest('hex');
function diff(before,after){
 const changes=[];
 for(const table of before){
  const keys=table.columns.filter(c=>c.pk).sort((a,b)=>a.pk-b.pk).map(c=>c.name);
  if(!keys.length)throw Error('No se puede confirmar una tabla sin identificador: '+table.name);
  const key=row=>canon(keys.map(k=>row[k]));
  const old=new Map(table.rows.map(r=>[key(r),r])),now=new Map(after.find(t=>t.name===table.name).rows.map(r=>[key(r),r]));
  for(const [id,row]of old){const next=now.get(id);if(!next)changes.push({table:table.name,keys,before:row,after:null});else if(canon(row)!==canon(next))changes.push({table:table.name,keys,before:row,after:next});}
  for(const [id,row]of now)if(!old.has(id))changes.push({table:table.name,keys,before:null,after:row});
 }
 return changes;
}
function validateData(before,after,request=''){
 const rows=name=>after.find(t=>t.name===name)?.rows||[],previous=name=>before.find(t=>t.name===name)?.rows||[];
 const lists=new Map(rows('supermercado_listas').map(l=>[l.id,l])),oldLists=new Map(previous('supermercado_listas').map(l=>[l.id,l]));
 const modifications=diff(before,after);
 if(!modifications.length)return modifications;
 for(const change of modifications){
  if(before.find(t=>t.name===change.table).readOnly)throw Error('Esa tabla guarda estado interno de EMMA. Usá sus herramientas para cambiar ese estado; sus datos se pueden consultar.');
  if(before.find(t=>t.name===change.table).triggers.length)throw Error('Esta tabla tiene automatizaciones que requieren su adaptador: '+change.table);
  if(change.table==='supermercado_items'){
   const normalized=request.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
   const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/Montevideo',year:'numeric',month:'2-digit'}).formatToParts(new Date());
   const current=parts.find(x=>x.type==='year').value+'-'+parts.find(x=>x.type==='month').value;
   const period=/este mes|mes actual/.test(normalized)?current:normalized.match(/\b20\d{2}-(?:0[1-9]|1[0-2])\b/)?.[0];
   if(period)for(const item of [change.before,change.after].filter(Boolean))if((lists.get(item.lista_id)||oldLists.get(item.lista_id))?.periodo!==period)throw Error('El producto '+item.id+' pertenece al mes '+(lists.get(item.lista_id)||oldLists.get(item.lista_id))?.periodo+'; pediste únicamente '+period+'. Corregí el filtro de lista_id y periodo.');
  }
 }
 for(const item of rows('supermercado_items')){
  if(!Number.isSafeInteger(item.cantidad_mil)||item.cantidad_mil<=0||item.cantidad_mil>10000000||!['un','kg','g','l','ml','paquete'].includes(item.unidad)||item.precio_brl_centavos!==null&&(!Number.isSafeInteger(item.precio_brl_centavos)||item.precio_brl_centavos<0||item.precio_brl_centavos>100000000))throw Error('Producto con cantidad, unidad o precio inválido.');
 }
 for(const list of lists.values()){
  if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(list.periodo))throw Error('Mes de compra inválido.');
  if(list.estado==='finalizada'){
   const picked=rows('supermercado_items').filter(x=>x.lista_id===list.id&&!x.archivado_en&&x.recogido);
   if(!picked.length||picked.some(x=>x.precio_brl_centavos===null)||!Number.isSafeInteger(list.cambio_uyu_por_brl_micros)||list.cambio_uyu_por_brl_micros<=0)throw Error('No se puede finalizar una compra vacía o sin total válido.');
   const brl=picked.reduce((s,x)=>s+Number((BigInt(x.cantidad_mil)*BigInt(x.precio_brl_centavos)+500n)/1000n),0);
   const uyu=Number((BigInt(brl)*BigInt(list.cambio_uyu_por_brl_micros)+500000n)/1000000n);
   const mov=rows('movimientos').find(x=>x.id===list.movimiento_id);
   if(uyu<=0||list.total_final_brl_centavos!==brl||list.total_final_uyu_centavos!==uyu||!mov||mov.tipo!=='gasto'||mov.monto_centavos!==uyu||mov.operacion_id!=='supermercado-lista-'+list.id)throw Error('La compra finalizada debe conservar el gasto único y los totales correctos.');
  }
 }
 for(const m of rows('movimientos'))if(/^supermercado-lista-/.test(m.operacion_id)){const list=lists.get(Number(m.operacion_id.slice('supermercado-lista-'.length)));if(!list||list.estado!=='finalizada'||list.movimiento_id!==m.id)throw Error('No se puede dejar un gasto del supermercado desconectado de su compra.');}
 for(const m of rows('movimientos'))if(!Number.isSafeInteger(m.monto_centavos)||m.monto_centavos<=0||!m.operacion_id||!m.categoria||!m.descripcion||!/^\d{4}-\d{2}-\d{2}/.test(m.fecha))throw Error('Movimiento financiero inválido.');
 for(const t of rows('tareas'))if(t.fecha_limite){const m=t.fecha_limite.match(/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):00)?$/);if(!m)throw Error('Fecha de tarea inválida.');const date=new Date(Date.UTC(Number(m[1]),Number(m[2])-1,Number(m[3])));if(date.getUTCFullYear()!==Number(m[1])||date.getUTCMonth()+1!==Number(m[2])||date.getUTCDate()!==Number(m[3])||Number(m[4]||0)>23||Number(m[5]||0)>59)throw Error('Fecha u hora de tarea inválida.');}
 for(const x of rows('emma_perfil'))require('./perfil-usuario.cjs').validarPerfil(JSON.parse(x.datos));
 for(const x of rows('emma_rutina_semanal'))require('./rutina-semanal.cjs').validarAgenda(JSON.parse(x.datos));
 for(const x of rows('emma_prioridades_personales'))require('./aprendizaje-chat.cjs').validarPrioridades(JSON.parse(x.datos));
 for(const m of rows('emma_studio_modulos'))require('./emma-studio.cjs').camposValidos(JSON.parse(m.campos_json));
 for(const r of rows('emma_studio_registros')){const m=rows('emma_studio_modulos').find(x=>x.id===r.modulo_id);if(!m)throw Error('Módulo inexistente.');require('./emma-studio.cjs').datosValidos(JSON.parse(m.campos_json),JSON.parse(r.datos_json));}
 for(const x of rows('emma_v5_musica')){const u=new URL(x.url);if(u.protocol!=='https:'||u.username||u.password)throw Error('La playlist necesita un enlace HTTPS válido.');}
 for(const x of rows('emma_v5_diagramas')){require('./emma-diagramas-v5.cjs').validarDiagrama(JSON.parse(x.grafo_json));JSON.parse(x.modulos_json);}
 for(const x of rows('emma_skill_aliases'))if(!catalog.some(g=>g.id===x.skill&&g.actions.some(a=>a.id===x.action)))throw Error('La expresión apunta a una acción inexistente.');
 return modifications;
}
// Tokenize comments and quoted strings instead of trusting a keyword regex on raw SQL.
function validateSql(sql){
 if(typeof sql!=='string'||sql.length>12000)throw Error('SQL inválido o demasiado largo.');
 const tokens=[];let i=0,ended=false;
 while(i<sql.length){
  const c=sql[i];if(/\s/.test(c)){i++;continue;}
  if(sql.slice(i,i+2)==='--'){i=sql.indexOf('\n',i+2);if(i<0)break;continue;}
  if(sql.slice(i,i+2)==='/*'){const end=sql.indexOf('*/',i+2);if(end<0)throw Error('Comentario SQL sin cerrar.');i=end+2;continue;}
  if(c===';'){if(ended)throw Error('Usá una sentencia por elemento.');ended=true;i++;continue;}
  if(ended)throw Error('Usá una sentencia por elemento.');
  if(c==="'"||c==='"'||c==='`'||c==='['){const close=c==='['?']':c;let word='';i++;let closed=false;while(i<sql.length){if(sql[i]===close){if(sql[i+1]===close){word+=close;i+=2;continue;}i++;closed=true;break;}word+=sql[i++];}if(!closed)throw Error('Cadena SQL sin cerrar.');if(c!=="'")tokens.push(word.toLowerCase());continue;}
  const match=sql.slice(i).match(/^[A-Za-z_][A-Za-z_0-9]*/);if(match){tokens.push(match[0].toLowerCase());i+=match[0].length;}else i++;
 }
 if(!['select','with','insert','update','delete','replace'].includes(tokens[0]))throw Error('Se permiten consultas y cambios de datos de las habilidades; no cambios del esquema.');
 if(tokens.some(t=>/^(?:attach|detach|pragma|vacuum|create|drop|alter|begin|commit|rollback|savepoint|release|load_extension|readfile|writefile|fts3_tokenizer)$/.test(t)||t.startsWith('sqlite_')))throw Error('La sentencia sale del acceso de datos de las habilidades.');
 return sql;
}
module.exports={snapshot,inspect,digest,diff,validateData,validateSql,quote,allowed};
