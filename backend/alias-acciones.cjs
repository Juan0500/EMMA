'use strict';
// EMMA 19. Aprendizaje acotado: una expresion del usuario puede invocar
// EXCLUSIVAMENTE el flujo existente completar_tarea, con confirmacion.
const { randomUUID } = require('node:crypto');
const TIMEOUT = 10 * 60 * 1000;
function normalizar(t) {
  return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .toLowerCase().replace(/[¿?¡!.,;:«»"'`]/g,' ').replace(/\s+/g,' ').trim()
    .replace(/^(?:emma|ema)\s+/, '');
}
function aliasValido(raw) {
  const s=normalizar(raw);
  if(!/^[a-z]+(?: [a-z]+){0,2}$/.test(s)||s.length<3||s.length>38) return null;
  // Evitar secuestrar ordenes de seguridad, negaciones o acciones existentes.
  if(/\b(?:no|nunca|jamas|sin|si|cancelar|confirmar|corregir|ayuda|guardar|borrar|eliminar|gastar|pagar|ingreso|saldo|tarea|completar|completa|terminar|termina|finalizar|finaliza|recordar|recorda|aprende|aprender)\b/.test(s))return null;
  return s;
}
function esCompletarTarea(significado){
  const s=normalizar(significado).replace(/^que\s+/, '');
  return /^(?:(?:marcar|dar por|poner|dejar)\s+(?:(?:como|por)\s+)?)?(?:completad[ao]s?|complet[ao]r?|terminad[ao]s?|terminar|finalizad[ao]s?|finalizar|hech[ao]s?|hecha|list[ao]s?)\s+(?:(?:una?|las?)\s+)?tareas?$/.test(s)
   || /^(?:completar|terminar|finalizar|marcar como completa|marcar como completada|dar por terminada|dar por completada)\s+(?:(?:una?|las?)\s+)?tareas?$/.test(s);
}
function detectarEnsenanza(texto){
 const s=normalizar(texto);
 // Enseñanza solo explicita: no basta describir una posibilidad o preguntar.
 if(/^(?:si |supongamos |imagina |podria |podes |puedes |que pasaria)/.test(s))return null;
 const m=s.match(/^(?:(?:quiero|necesito) que (?:aprendas|recuerdes|guardes)|(?:aprende|aprendete|recorda|recuerda|memoriza|guarda|ensena|enseniame))\s+que\s+(?:(?:la )?(?:palabra|expresion|termino|comando)\s+)?([a-z ]{3,40}?)\s+(?:significa|quiere decir|equivale a|es lo mismo que)\s+(.+)$/);
 if(!m)return null;
 const alias=aliasValido(m[1]);
 if(!alias)return {error:'La expresión no es válida como comando. Elegí de una a tres palabras diferentes de «confirmar», «cancelar» o «completar».'};
 if(!esCompletarTarea(m[2]))return null; // Otros significados siguen con memoria ordinaria.
 return {alias,accion:'completar_tarea'};
}
function interpretarUso(texto,alias){
 const s=normalizar(texto);
 if(/\b(?:no|nunca|jamas|sin|si|cuando|quizas|tal vez|supongamos|hipoteticamente)\b/.test(s))return null;
 const base=alias.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const re=new RegExp('^'+base+'(?:\\s+(?:la|el))?\\s+(?:tarea\\s*(?:(?:numero|nro|num|#)\\s*)?|#\\s*)?(\\d{1,7})$');
 const m=s.match(re);
 return m&&Number(m[1])>0?Number(m[1]):null;
}
function crearAliasAcciones({dbPath,Database,now=()=>Date.now()}={}) {
 if(!dbPath)throw Error('Falta la ruta de datos');
 const DB=Database||require('./sqlite-android.cjs');
 const db=new DB(dbPath);
 db.exec("CREATE TABLE IF NOT EXISTS emma_alias_acciones (alias TEXT PRIMARY KEY, accion TEXT NOT NULL CHECK(accion='completar_tarea'), creado_ms INTEGER NOT NULL)");
 const listar=db.prepare('SELECT alias, accion FROM emma_alias_acciones ORDER BY creado_ms DESC LIMIT 100');
 const guardar=db.prepare('INSERT OR REPLACE INTO emma_alias_acciones (alias, accion, creado_ms) VALUES (?,?,?)');
 let pendiente=null;
 function actual(){if(pendiente&&pendiente.vence<=now())pendiente=null;return pendiente;}
 function publico(){const p=actual();return p?{id:p.id,tipo:'aprendizaje_accion',etapa:'confirmar',permiteCorregir:false,resumen:`Asociar «${p.alias}» a completar una tarea. Se pedirá confirmación antes de completarla.`}:null;}
 function proponer(texto,{ocupado=false}={}){
   const info=detectarEnsenanza(texto);if(!info)return null;
   if(info.error)return info.error;
   if(ocupado||actual())return 'Tenés una confirmación pendiente. Confirmala o cancelala antes de enseñarme otro comando.';
   pendiente={...info,id:randomUUID(),vence:now()+TIMEOUT};
   return `¿Querés que aprenda «${info.alias}» como forma de completar una tarea? Por ejemplo: «${info.alias} la tarea 3». No completaré nada sin tu confirmación.`;
 }
 function accion(id,tipo){
  const p=actual();
  if(!p||p.id!==id)return {error:true,reply:'La confirmación de aprendizaje venció o cambió.'};
  if(tipo==='cancelar'){pendiente=null;return {reply:'No aprendí esa expresión.'};}
  if(tipo==='corregir')return {reply:'Cancelá y enseñame de nuevo la expresión correcta.'};
  if(tipo!=='confirmar')return {error:true,reply:'Acción desconocida.'};
  guardar.run(p.alias,'completar_tarea',now()); pendiente=null;
  return {reply:`Aprendí que «${p.alias}» significa completar una tarea. Probá «${p.alias} la tarea 3». Siempre pediré confirmación.`};
 }
 function respuestaTexto(texto){
  const p=actual();if(!p)return null;
  const s=normalizar(texto);
  if(/^(?:si|ok|acepto|confirmar|confirmo|aprende|aprendelo|guardalo)$/.test(s))return accion(p.id,'confirmar').reply;
  if(/^(?:no|cancelar|ahora no|no gracias|descartar)$/.test(s))return accion(p.id,'cancelar').reply;
  return null;
 }
 function resolver(texto){
  const s=normalizar(texto);
  if(!s||s.length>140||/\b(?:no|nunca|sin|si|cuando|quizas|supongamos)\b/.test(s))return null;
  for(const entry of listar.all()) {
    if(entry.accion!=='completar_tarea')continue;
    const id=interpretarUso(texto,entry.alias);
    if(id)return {tipo:'completar_tarea',id,aprendida:true,alias:entry.alias};
  }
  return null;
 }
 function faltaNumero(texto){
  const s=normalizar(texto);
  return listar.all().some(r=>r.accion==='completar_tarea'&&s===r.alias)?'¿Qué número de tarea querés completar? Por ejemplo: «'+s+' la tarea 3».':null;
 }
 return {proponer,publico,accion,respuestaTexto,resolver,faltaNumero,listar:()=>listar.all()};
}
module.exports={crearAliasAcciones,detectarEnsenanza,aliasValido,interpretarUso,esCompletarTarea};
