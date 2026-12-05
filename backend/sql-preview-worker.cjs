const DB=require('./sqlite-android.cjs');
const {snapshot,validateData,validateSql,quote}=require('./sql-data.cjs');
process.once('message',job=>{
 let db;
 try{
  db=new DB(':memory:');db.pragma('hard_heap_limit = 67108864');db.pragma('foreign_keys = OFF');
  for(const table of job.before){db.exec(table.sql);for(const index of table.indexes)db.exec(index);const names=table.columns.map(c=>c.name);const insert=db.prepare('INSERT INTO '+quote(table.name)+' ('+names.map(quote).join(',')+') VALUES ('+names.map(()=>'?').join(',')+')');for(const row of table.rows)insert.run(...names.map(k=>row[k]));}
  for(const [name,seq]of job.sequences||[])db.prepare('UPDATE sqlite_sequence SET seq=? WHERE name=?').run(seq,name);
  for(const table of job.before)for(const trigger of table.triggers)db.exec(trigger);
  db.pragma('foreign_keys = ON');
  const results=[];
  db.transaction(()=>{for(const plan of job.statements){validateSql(plan.sql);const statement=db.prepare(plan.sql);const params=plan.params.map(v=>typeof v==='boolean'?Number(v):v);if(statement.reader===false){const r=statement.run(...params);results.push({changes:Number(r.changes)});}else results.push({rows:statement.all(...params).slice(0,200)});}})();
  if(db.pragma('foreign_key_check').length)throw Error('La propuesta rompe relaciones entre registros.');
  const after=snapshot(db),changes=validateData(job.before,after,job.request);
  process.send({ok:true,after,changes,results},()=>process.exit(0));
 }catch(error){process.send({ok:false,error:error.message},()=>process.exit(0));}
});
