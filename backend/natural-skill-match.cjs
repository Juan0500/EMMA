'use strict';

const catalog=require('./skill-catalog.json');
const {normalizeIntent}=require('./message-normalization.mjs');
const {editDistance}=require('./text-match.mjs');

const STOP=new Set(['a','al','de','del','el','la','las','los','un','una','unos','unas','mi','mis','tu','tus','por','para','con','en','que','quiero','necesito','podes','puedes','favor','me']);
const ACTION_HINTS={
 crear_tarea:['crear tarea','anotar pendiente','guardar recordatorio','tengo que'],
 consultar_tareas:['mostrar tareas','ver pendientes','que tareas tengo','listar tareas'],
 editar_tarea:['editar tarea','cambiar tarea','corregir pendiente'],
 completar_tarea:['completar tarea','terminar tarea','marcar pendiente listo'],
 consultar_tareas_completadas:['tareas completadas','tareas terminadas','que tareas hice'],
 tareas_periodo:['tareas esta semana','tareas semana pasada','tareas este mes','tareas de hoy','tareas del periodo'],
 saldo_inicial:['saldo inicial','establecer saldo','fijar saldo'],
 ingreso:['registrar ingreso','cobre dinero','recibi pago'],
 gasto:['registrar gasto','gaste dinero','pague pesos'],
 consultar_saldo:['mostrar saldo','cuanto dinero tengo','ver balance'],
 consultar_movimientos:['mostrar movimientos','listar gastos ingresos','ver finanzas'],
 editar_movimiento:['editar movimiento','corregir gasto','cambiar ingreso'],
 finanzas_periodo:['movimientos esta semana','gastos este mes','ingresos de hoy','finanzas del periodo'],
 compra_crear:['crear lista supermercado','nueva lista compras','abrir carrito'],
 compra_agregar:['agregar producto','sumar a la lista','poner en carrito'],
 compra_cambio:['cotizacion real','cambio del supermercado','valor del real'],
 compra_editar:['editar producto','cambiar producto del carrito'],
 compra_recoger:['marcar producto recogido','ya agarre producto','producto comprado'],
 compra_devolver:['devolver producto','desmarcar producto'],
 compra_listar:['mostrar lista supermercado','ver carrito','listar compras'],
 compra_eliminar:['eliminar producto','sacar del carrito'],
 compra_finalizar:['finalizar compra','cerrar lista supermercado'],
 memoria_guardar:['recorda que','guardar recuerdo','acordate de'],
 memoria_consultar:['que recordas de','consultar recuerdo','que sabes de'],
 memoria_olvidar:['olvidar recuerdo','borra lo que recordas'],
 perfil_conocer:['conoceme mejor','actualizar perfil','contarte de mi'],
 perfil_ver:['que sabes de mi','mostrar mi perfil'],
 rutina_ensenar:['guardar rutina','actualizar horarios','contarte mi semana'],
 rutina_ver:['mostrar rutina','ver horarios semanales'],
 rutina_plan:['organizar semana','planificar mi semana'],
 prioridades:['guardar prioridad','actualizar prioridades'],
 habilidad_crear:['nueva habilidad','anotar funcionalidad','idea para emma'],
 habilidad_listar:['habilidades pendientes','funciones por implementar'],
 habilidad_estado:['habilidad implementada','marcar funcion lista'],
 habilidad_todas:['que habilidades tenes','que sabes hacer'],
 alias_crear:['aprende que significa','ensenarte expresion','guardar sinonimo'],
 modulo_crear:['crear modulo','nuevo modulo para registrar'],
 modulo_listar:['mostrar modulos','listar mis modulos'],
 modulo_agregar:['agregar registro modulo','nuevo registro'],
 modulo_consultar:['mostrar registros modulo','consultar modulo'],
 modulo_editar:['editar registro modulo','cambiar registro'],
 modulo_archivar:['archivar registro modulo','eliminar registro modulo'],
 diagrama:['abrir editor visual','crear diagrama'],
 playlist_guardar:['guardar playlist','anotar lista de musica'],
 playlist_listar:['mostrar playlists','listar musica'],
 audio_importar:['guardar musica telefono','importar audio'],
 lugar_crear:['configurar lugar','guardar ubicacion'],
 lugar_regla:['cuando llegue sugerime','regla para lugar'],
 lugar_llegar:['llegue a','estoy en lugar'],
 lugar_reglas:['acciones en lugar','que hacer al llegar'],
 lugar_listar:['mostrar lugares','listar ubicaciones'],
 documentos_panel:['abrir documentos','mostrar documentos'],
 documentos_preguntar:['preguntar documentos','buscar en archivos'],
 voz_dictar:['dictar mensaje','usar microfono'],
 voz_escuchar:['escuchar respuesta','leer en voz alta'],
 voz_configurar:['configurar voz','probar voz'],
 configuracion:['abrir configuracion','mostrar ajustes'],
 historial:['abrir historial','ver conversaciones anteriores'],
 chat_temporal:['activar chat temporal','conversacion temporal']
};

const PERIOD_WORDS=/\b(?:hoy|ayer|anteayer|semana|mes|periodo|desde|hasta|entre|enero|febrero|marzo|abril|mayo|junio|julio|agosto|setiembre|septiembre|octubre|noviembre|diciembre)\b/;

function words(value){return normalizeIntent(value).split(/\s+/).filter(word=>word&&!STOP.has(word));}
function alike(a,b){if(a===b)return true;const min=Math.min(a.length,b.length);if(min<4)return false;return editDistance(a,b)<=(min>=8?2:1);}
function phraseScore(input,phrase){
 const normalized=normalizeIntent(phrase).replace(/\{\w+\}/g,' ').replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();
 if(!normalized)return {score:0,matched:0};
 if((' '+input+' ').includes(' '+normalized+' '))return {score:1,matched:normalized.split(/\s+/).filter(Boolean).length||1};
 const source=words(input),expected=[...new Set(words(normalized))];
 if(!expected.length)return {score:0,matched:0};
 let matched=0;const used=new Set();
 for(const token of expected){const index=source.findIndex((candidate,i)=>!used.has(i)&&alike(candidate,token));if(index>=0){used.add(index);matched++;}}
 return {score:matched/expected.length,matched};
}
function phrases(action){
 const generated=String(action.command||'').replace(/\{\w+\}/g,' ');
 return [action.title,generated,...(action.intentExamples||[]),...(action.examples||[]),...(ACTION_HINTS[action.id]||[])];
}
function matchNaturalAction(text,{skills=[],intent=''}={}){
 const input=normalizeIntent(text);
 if(!input||/\b(?:no|nunca|jamas|cancelar|ignora|omite)\b/.test(input))return null;
 let actions=catalog.flatMap(group=>group.actions.map(action=>({...action,skill:group.id})));
 actions=actions.filter(action=>!['alias_usar','qwen_pregunta'].includes(action.id));
 if(skills.length)actions=actions.filter(action=>skills.includes(action.skill));
 if(intent)actions=actions.filter(action=>action.intentKind===intent||action.intentKind==='control');
 const results=[];
 for(const action of actions){
  let best={score:0,matched:0};
  for(const phrase of phrases(action)){const candidate=phraseScore(input,phrase);if(candidate.score>best.score||(candidate.score===best.score&&candidate.matched>best.matched))best=candidate;}
  let score=best.score;
  if(action.fields?.includes('periodo')&&PERIOD_WORDS.test(input))score=Math.min(1,score+.16);
  if(action.fields?.includes('id')&&/(?:#|numero\s*)?\d+\b/.test(input))score=Math.min(1,score+.06);
  const safeRead=['read','control'].includes(action.intentKind);
  const enough=best.matched>=2||(best.matched===1&&safeRead&&score>=.9);
  if(enough)results.push({actionId:action.id,skill:action.skill,confidence:Number(score.toFixed(2)),matchedWords:best.matched,title:action.title,intent:action.intentKind});
 }
 results.sort((a,b)=>b.confidence-a.confidence||b.matchedWords-a.matchedWords||a.title.localeCompare(b.title,'es'));
 if(!results.length||results[0].confidence<.62)return null;
 if(results[1]&&results[0].actionId!==results[1].actionId&&results[0].confidence-results[1].confidence<.08&&results[0].matchedWords<=results[1].matchedWords)return null;
 return results[0];
}

module.exports={matchNaturalAction,ACTION_HINTS,phraseScore};
