'use strict';
// Frases aprendidas por el usuario; nunca ejecutan directamente una escritura.
const norm = t => String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[¿?¡!.,;:«»"'`]/g,' ').replace(/\s+/g,' ').trim().replace(/^(?:emma|ema)\s+/,'');
const riesgos = s => /\b(no|nunca|jamas|sin|si|supongamos|quizas|hipoteticamente|elimina|borra|borre|gaste|pague|confirmar|cancelar|ignora|olvida|aprende|aprendi|aprende|aprendelo|guardar|guarda)\b/.test(s);
const now = () => Date.now();
function idCompletar(texto){
 const s=norm(texto);if(riesgos(s))return null;
 const m=s.match(/^(?:marca|marcar|completa|completar)\s+(?:la\s+)?tarea\s+(?:numero\s+|nro\s+|#\s*)?(\d{1,7})(?:\s+como\s+(?:completa|completada|terminada|hecha))?$/);
 return m&&Number(m[1])>0?Number(m[1]):null;
}
const tiposLectura=['consultar_saldo','consultar_tareas','consultar_tareas_completadas','consultar_movimientos'];
function leerTipo(texto){
 const s=norm(texto);
 if(/^(?:cual es mi saldo|mostrame mi saldo|cuanto dinero tengo|mi saldo|decime mi saldo)$/.test(s))return 'consultar_saldo';
 if(/^(?:mostrame mis tareas|mis tareas pendientes|que tareas tengo pendientes|mostra tareas pendientes)$/.test(s))return 'consultar_tareas';
 if(/^(?:mostrame las tareas completadas|tareas completadas|que tareas termine)$/.test(s))return 'consultar_tareas_completadas';
 if(/^(?:mostrame mis movimientos|mis movimientos|ultimos movimientos|mostrame los movimientos)$/.test(s))return 'consultar_movimientos';
 return null;
}
function correccion(texto){
 const s=norm(texto);const m=s.match(/^(?:la solicitud anterior era para|lo anterior era para|quise decir que|quise pedirte que|en realidad queria|no me entendiste queria|no entendiste quiero)\s+(.+)$/);
 if(!m)return null;const id=idCompletar(m[1]);return id?{id,canon:m[1]}:null;
}
function patron(texto,id){
 const s=norm(texto);if(!s||s.length>150||riesgos(s))return null;
 const numbers=[...s.matchAll(/\b\d+\b/g)];if(numbers.length!==1||Number(numbers[0][0])!==id||id<=0)return null;
 return s.replace(/\b\d+\b/,'{id}');
}
function fraseSegura(s){
 const v=norm(s);if(!v||v.length<5||v.length>150||riesgos(v))return false;
 return !/\b(y|tambien|ademas)\b.*\b(tarea|saldo|gasto|ingreso)\b/.test(v);
}
function crearIntencionesAprendidas({dbPath,Database,clock=now}={}){
 if(!dbPath)throw Error('Falta dbPath');const DB=Database||require('./sqlite-android.cjs');const db=new DB(dbPath);
 db.exec("CREATE TABLE IF NOT EXISTS emma_sinonimos_intencion (patron TEXT PRIMARY KEY, tipo TEXT NOT NULL CHECK(tipo='completar_tarea'), creado INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS emma_sinonimos_lectura (frase TEXT PRIMARY KEY,tipo TEXT NOT NULL,creado INTEGER NOT NULL);");
 let intentos=[],porConfirmar=null,propuesta=null,pendienteOlvido=null;
 const olvidarIntentos=()=>{intentos=[];porConfirmar=null;};
 function limpiar(){const desde=clock()-5*60*1000;intentos=intentos.filter(x=>x.fecha>=desde).slice(-5);}
 function recordar(texto,ruta){
  const s=norm(texto);limpiar();
  if(!fraseSegura(s)||['si','no','confirmar','cancelar'].includes(s))return;
  if(!intentos.some(x=>x.texto===s))intentos.push({texto:s,fecha:clock(),ruta});
  intentos=intentos.slice(-5);
 }
 function proponerPatrones(texto,tipo,id){
  limpiar();if(!intentos.length||propuesta||porConfirmar)return false;
  const candidates=[];
  for(const it of intentos){
   const relevante=tipo==='completar_tarea'||(tipo==='consultar_saldo'&&/\b(saldo|plata|dinero|queda|tengo|disponible|cuanto)\b/.test(it.texto))||(tipo.startsWith('consultar_tareas')&&/\b(tareas?|pendientes?|actividades?|quehaceres?)\b/.test(it.texto))||(tipo==='consultar_movimientos'&&/\b(movimientos?|gastos?|ingresos?|transacciones?|cobre|pague)\b/.test(it.texto));
   const p=!relevante?null:tipo==='completar_tarea'?patron(it.texto,id):(fraseSegura(it.texto)&&!/(\d|\b(tarea|saldo|gasto|ingreso)\b.*\b(y|ademas)\b)/.test(it.texto)?it.texto:null);
   if(!p||p===norm(texto)||candidates.some(v=>v.valor===p))continue;
   // Solamente una orden con el mismo número; jamás aprendemos órdenes sin número para escribir datos.
   if(tipo==='completar_tarea'&&!it.texto.includes(String(id)))continue;
   candidates.push({valor:p,ejemplo:it.texto});
  }
  olvidarIntentos();
  if(!candidates.length)return false;
  porConfirmar={tipo,items:candidates.slice(0,3),fecha:clock()};return true;
 }
 function prepararResultado(texto,tipo,id){
  if(!['completar_tarea',...tiposLectura].includes(tipo))return false;
  if(tipo==='completar_tarea'&&!(id>0))return false;
  return proponerPatrones(texto,tipo,id);
 }
 function iniciarCorreccion(texto){
  const v=correccion(texto);if(!v)return null;
  const ok=proponerPatrones(texto,'completar_tarea',v.id);
  return {id:v.id,esAsociable:ok};
 }
 function mensajeOferta(){
  if(!porConfirmar)return '';
  propuesta=porConfirmar;porConfirmar=null;
  return `\n¿Querés que aprenda ${propuesta.items.length} forma(s) de pedir esta acción? ${propuesta.items.map(x=>'«'+x.ejemplo+'»').join('; ')}. Respondé «Aprender frases» o «No aprender». Podrás olvidarlas después.`;
 }
 function trasConfirmarTarea(){return mensajeOferta();}
 function trasConsulta(){return mensajeOferta();}
 const guardarCompletar=db.prepare('INSERT OR REPLACE INTO emma_sinonimos_intencion(patron,tipo,creado) VALUES(?,?,?)');
 const guardarLectura=db.prepare('INSERT OR REPLACE INTO emma_sinonimos_lectura(frase,tipo,creado) VALUES(?,?,?)');
 function listar(){
  const a=db.prepare('SELECT patron,tipo FROM emma_sinonimos_intencion ORDER BY creado DESC LIMIT 80').all().map(x=>({frase:x.patron,tipo:x.tipo,origen:'diálogo'}));
  const b=db.prepare('SELECT frase,tipo FROM emma_sinonimos_lectura ORDER BY creado DESC LIMIT 80').all().map(x=>({...x,origen:'diálogo'}));
  let c=[];try{c=db.prepare('SELECT alias,accion FROM emma_alias_acciones LIMIT 80').all().map(x=>({frase:x.alias,tipo:'completar_tarea',origen:'comando'}));}catch{}
  return [...a,...b,...c].sort((x,y)=>x.frase.localeCompare(y.frase));
 }
 function respuestaAsociacion(texto){
  const s=norm(texto);
  if(pendienteOlvido){
   if(/^(si olvidar frase|confirmar olvido|si borra frase)$/.test(s)){
    const t=pendienteOlvido;pendienteOlvido=null;
    if(t.origen==='comando'){try{db.prepare('DELETE FROM emma_alias_acciones WHERE alias=?').run(t.frase);}catch{}}
    else if(t.tipo==='completar_tarea')db.prepare('DELETE FROM emma_sinonimos_intencion WHERE patron=?').run(t.frase);
    else db.prepare('DELETE FROM emma_sinonimos_lectura WHERE frase=?').run(t.frase);
    return `Olvidé «${t.frase}». No se modificaron tareas.`;
   }
   if(/^(no olvidar|cancelar olvido)$/.test(s)){pendienteOlvido=null;return 'No eliminé la asociación.';}
   pendienteOlvido=null;
  }
  if(propuesta){
   if(/^(?:aprender frase|aprender frases|si aprender frase|si aprender frases|asociar frase|guarda esa expresion)$/.test(s)){
    for(const item of propuesta.items){if(propuesta.tipo==='completar_tarea')guardarCompletar.run(item.valor,propuesta.tipo,clock());else guardarLectura.run(item.valor,propuesta.tipo,clock());}
    const n=propuesta.items.length;propuesta=null;return `Aprendí ${n} forma(s) nuevas. Las reconoceré en el chat, pero mantendré las confirmaciones de seguridad.`;
   }
   if(/^(?:no aprender|no asociar|descartar frase|descartar frases)$/.test(s)){propuesta=null;return 'No guardé esas asociaciones.';}
   propuesta=null;
  }
  if(/^(?:mostra|mostrame|lista|listame|ver|consulta|consultar)\s+(?:mis\s+)?(?:frases|expresiones|comandos)\s+aprendid[ao]s?$/.test(s)||/^(?:que\s+frases\s+aprendiste)$/.test(s)){
   const arr=listar();return arr.length?'Asociaciones aprendidas:\n'+arr.map((r,i)=>`${i+1}. ${r.frase} → ${r.tipo==='completar_tarea'?'completar tarea':r.tipo} (${r.origen})`).join('\n')+'\nPara borrar: «Olvidá la frase aprendida 2».':'Todavía no tengo frases de acciones aprendidas.';
  }
  const o=s.match(/^(?:olvida|olvidate de|borra|elimina)\s+(?:la\s+)?(?:frase|expresion|comando)\s+(?:aprendida\s+)?(?:numero\s+)?(\d{1,3})$/);
  if(o){const row=listar()[Number(o[1])-1];if(!row)return 'No encuentro esa frase. Pedime «Mostrame mis frases aprendidas».';pendienteOlvido=row;return `¿Querés olvidar «${row.frase}»? Respondé «Sí, olvidar frase» o «No olvidar».`}
  return null;
 }
 function resolver(texto){
  const s=norm(texto);if(!s||s.length>150||riesgos(s))return null;
  for(const r of db.prepare('SELECT patron FROM emma_sinonimos_intencion ORDER BY creado DESC LIMIT 80').all()){
   const parts=r.patron.split('{id}');if(parts.length!==2)continue;
   if(!s.startsWith(parts[0])||!s.endsWith(parts[1]))continue;
   const mid=s.slice(parts[0].length,s.length-parts[1].length);
   if(/^\d{1,7}$/.test(mid)&&Number(mid)>0)return {tipo:'completar_tarea',id:Number(mid),aprendida:true};
  }
  for(const r of db.prepare('SELECT frase,tipo FROM emma_sinonimos_lectura LIMIT 80').all())if(s===r.frase&&tiposLectura.includes(r.tipo))return {tipo:r.tipo,aprendida:true};
  return null;
 }
 return {recordar,iniciarCorreccion,prepararResultado,trasConfirmarTarea,trasConsulta,respuestaAsociacion,resolver,descartar:()=>{porConfirmar=null;},propuesta:()=>propuesta,listar};
}
module.exports={crearIntencionesAprendidas,idCompletar,correccion,norm,patron};
