'use strict';

// Enrutamiento barato antes de despertar Qwen. Estas reglas solo deciden qué
// contexto necesita el pedido; nunca ejecutan ni extraen valores de una acción.
const catalog=require('./skill-catalog.json');
const {normalizeIntent}=require('./message-normalization.mjs');
const {matchNaturalAction}=require('./natural-skill-match.cjs');

const CRUD_RULES=[
 {intent:'delete',operation:'delete',words:/\b(?:borrar|borra|borralo|borrala|borrame|borren|eliminar|elimina|eliminalo|eliminala|eliminame|eliminen|quitar|quita|quitalo|quitala|quitame|sacar|saca|sacalo|sacala|sacame|suprimir|suprime|remover|remove|vaciar|vacia|vacialo|limpiar|limpia|limpialo|archivar|archiva|archivalo|descartar|descarta|descartalo|olvidar|olvida|olvidalo|dar de baja)\b/},
 {intent:'edit',operation:'update',words:/\b(?:editar|edita|editalo|editala|editame|corregir|corregi|corregilo|corregila|corregime|cambiar|cambia|cambialo|cambiala|cambiame|modificar|modifica|modificalo|modificala|modificame|actualizar|actualiza|actualizalo|actualizala|actualizame|ajustar|ajusta|ajustalo|ajustame|arreglar|arregla|arreglalo|arreglame|reemplazar|reemplaza|renombrar|renombra|configurar|configura|establecer|establece|fijar|fija|asignar|asigna|incrementar|incrementa|aumentar|aumenta|reducir|reduce|descontar|descuenta)\b/},
 {intent:'complete',operation:'update',words:/\b(?:completar|completa|complete|completalo|completala|completame|termine|terminar|termina|terminalo|finalizar|finaliza|finalice|marcar|marca|marcalo|cerrar|cierra|cerra|resolver|resolve|resolvi|cumplir|cumpli|recoger|recogi|agarre|hecho|hecha|realizado|realizada)\b|\b(?:dar|dalo|darla) por (?:listo|lista|terminado|terminada|hecho|hecha)\b|\b(?:quedo|esta) (?:listo|lista|terminado|terminada)\b/},
 {intent:'create',operation:'insert',words:/\b(?:crear|crea|crees|cree|crealo|creala|creame|creen|registrar|registra|registres|registre|registralo|registrala|registrame|registren|nuevo|nueva|nuevos|nuevas|agregar|agrega|agregues|agregue|agregalo|agregala|agregame|sumar|suma|sumalo|incluir|inclui|incluye|incluilo|incorporar|incorpora|anadir|anadi|anade|anadilo|anotar|anota|anotes|anote|anotalo|anotala|anotame|apuntar|apunta|apuntalo|apuntame|guardar|guarda|guardes|guarde|guardalo|guardala|guardame|insertar|inserta|insertes|insertalo|cargar|carga|cargues|cargalo|cargame|programar|programa|programes|programalo|programame|recordame)\b|\b(?:dar|dame) de alta\b|\b(?:tengo que|debo|hay que)\b|\b(?:gaste|pague|compre|cobre|recibi|me pagaron|me depositaron)\b/},
 {intent:'read',operation:'select',words:/\b(?:consultar|consulta|consultalo|consultala|consultame|ver|mostrar|mostra|mostralo|mostrala|mostrame|muestra|muestrame|listar|listalo|listala|listame|enumerar|enumera|buscar|busca|buscalo|buscala|buscame|revisar|revisa|revisalo|revisame|dame|decime|pasame)\b|^(?:cual|cuales|cuantos|cuantas|cuanto|cuanta|que|donde)\b/}
];

const COMMON_TYPOS=new Map([
 ['crar','crear'],['creear','crear'],['creaar','crear'],['registar','registrar'],['rejistrar','registrar'],
 ['agragar','agregar'],['agredar','agregar'],['anontar','anotar'],['guadar','guardar'],
 ['actulizar','actualizar'],['modficar','modificar'],['coregir','corregir'],
 ['elminar','eliminar'],['elimnar','eliminar'],['borar','borrar'],['consutar','consultar'],
 ['mostar','mostrar'],['complear','completar'],['complta','completa'],['comleta','completa'],
 ['comletar','completar'],['completarr','completar'],['finalisar','finalizar'],
 ['tareaa','tarea'],['trarea','tarea'],['taera','tarea']
]);

const DOMAIN_HINTS={
 tareas:/\b(?:tarea|tareas|pendiente|pendientes|recordatorio|recordatorios|agenda|compromiso|recordame)\b|\b(?:tengo que|debo|hay que)\b/,
 finanzas:/\b(?:dinero|plata|pesos|gasto|gastos|ingreso|ingresos|saldo|movimiento|movimientos|pague|gaste|cobre|recibi|depositaron)\b/,
 supermercado:/\b(?:supermercado|carrito|compras|lista de compras|producto|productos|bolsa)\b/,
 memoria:/\b(?:definicion|significa|significado|recuerdo|recuerdos)\b/,
 perfil:/\b(?:perfil|rutina|horarios|prioridades|mi semana)\b/,
 habilidades:/\b(?:habilidad|habilidades|nueva habilidad|funcionalidad|funcionalidades|funcion nueva|funciones nuevas|desarrollar|implementar|idea para emma)\b/,
 aprendizaje:/\b(?:expresion|expresiones|sinonimo|sinonimos)\b/,
 modulos:/\b(?:modulo|modulos|registro|registros)\b/,
 musica:/\b(?:musica|playlist|playlists|cancion|canciones)\b/,
 lugares:/\b(?:lugar|lugares|ubicacion|llegue)\b/,
 documentos:/\b(?:documento|documentos|pdf|archivo|archivos)\b/,
 voz:/\b(?:voz|dictar|microfono|audio)\b/,
 interfaz:/\b(?:configuracion|ajustes|historial|avatar|chat temporal)\b/
};

function normalizeRouting(text){
 return normalizeIntent(text).split(' ').map(word=>COMMON_TYPOS.get(word)||word).join(' ');
}

function localReply(intent){
 // La bienvenida fija solo corresponde a un saludo mínimo. Otros saludos y
 // mensajes compuestos pasan a conversación para no ocultar lo que se pidió.
 if(/^(?:hola|holi)(?:\s+emma)?$/.test(intent))return '¡Hola! Soy EMMA. ¿En qué puedo ayudarte?';
 if(/^(?:gracias|muchas gracias|perfecto gracias|genial gracias|te agradezco|mil gracias)$/.test(intent))return '¡De nada! Cuando quieras seguimos.';
 if(/^(?:chau|adios|hasta luego|nos vemos|hasta manana|buen descanso)$/.test(intent))return '¡Hasta luego!';
 if(/^(?:como te llamas|cual es tu nombre|quien sos|quien eres)$/.test(intent))return 'Me llamo EMMA. Soy tu asistente personal local y siempre te pido confirmación antes de cambiar datos.';
 return '';
}

function domainScores(intent){
 const padded=' '+intent+' ';
 return catalog.map(group=>{
  const terms=(group.routingTerms||[]).reduce((score,term)=>score+(padded.includes(' '+term+' ')?1:0),0);
  const special=DOMAIN_HINTS[group.id]?.test(intent)?2:0;
  return {id:group.id,score:terms+special};
 }).filter(x=>x.score>0).sort((a,b)=>b.score-a.score);
}

function questionFor(operation){
 if(operation==='insert')return '¿Qué querés crear o registrar? Por ejemplo: una tarea, un gasto, un producto o un registro de un módulo.';
 if(operation==='select')return '¿Qué información querés consultar? Por ejemplo: tareas, saldo, movimientos, compras o registros.';
 if(operation==='update')return '¿Qué dato o registro querés cambiar? Indicame también si es una tarea, un movimiento, un producto u otro módulo.';
 return '¿Qué dato querés eliminar y de qué sección? Necesito identificar los registros exactos antes de preparar una propuesta.';
}

function matchRule(intent,candidate){
 const match=candidate.words.exec(intent);if(!match)return null;
 const before=intent.slice(0,match.index);
 const boundary=Math.max(before.lastIndexOf(','),before.lastIndexOf(';'),before.lastIndexOf('.'),before.lastIndexOf(' pero '),before.lastIndexOf(' sino '));
 const clause=before.slice(boundary+1);
 if(/\b(?:no|nunca|jamas|sin)\b/.test(clause))return null;
 return match;
}

function resolveAction(skill,intentKind,intent){
 const group=catalog.find(item=>item.id===skill);if(!group)return null;
 let candidates=group.actions.filter(action=>action.intentKind===intentKind);
 if(candidates.length===1)return candidates[0].id;
 if(skill==='tareas'&&intentKind==='read'){
  if(/\b(?:completad|terminad|finalizad|cumplid|hech)\w*\b/.test(intent))return 'consultar_tareas_completadas';
  if(/\b(?:hoy|ayer|manana|semana|mes|periodo|desde|hasta|entre)\b|\d{1,4}[-/.]\d{1,2}/.test(intent))return 'tareas_periodo';
  return 'consultar_tareas';
 }
 if(skill==='finanzas'&&intentKind==='create'){
  if(/\b(?:ingreso|ingresos|cobre|recibi|depositaron|me pagaron)\b/.test(intent))return 'ingreso';
  if(/\b(?:gasto|gastos|gaste|pague|compre)\b/.test(intent))return 'gasto';
 }
 if(skill==='finanzas'&&intentKind==='read'){
  if(/\bsaldo\b/.test(intent))return 'consultar_saldo';
  if(/\b(?:hoy|ayer|manana|semana|mes|periodo|desde|hasta|entre)\b|\d{1,4}[-/.]\d{1,2}/.test(intent))return 'finanzas_periodo';
  if(/\b(?:movimiento|movimientos|gasto|gastos|ingreso|ingresos)\b/.test(intent))return 'consultar_movimientos';
 }
 if(skill==='finanzas'&&intentKind==='edit')return /\bsaldo(?:\s+inicial)?\b/.test(intent)?'saldo_inicial':/\b(?:movimiento|gasto|ingreso)\b/.test(intent)?'editar_movimiento':null;
 if(skill==='supermercado'&&intentKind==='create'){
  if(/\b(?:producto|productos)\b|\b(?:agrega|agregues|anade|suma|incluye)\b/.test(intent))return 'compra_agregar';
  if(/\b(?:crea|crear|crees|nueva)\b.{0,20}\b(?:lista|carrito)\b/.test(intent))return 'compra_crear';
 }
 if(skill==='modulos'&&intentKind==='create'){
  if(/\b(?:registro|registros)\b/.test(intent))return 'modulo_agregar';
  if(/\bmodulo\b/.test(intent))return 'modulo_crear';
 }
 return candidates.length===1?candidates[0].id:null;
}

function routeRequest(text,{active=''}={}){
 const intent=normalizeRouting(text);
 const local=localReply(intent);
 if(local)return {kind:'local',reply:local,source:'local',reason:'respuesta_inmediata'};
 if(/^(?:buen dia|buenos dias|muy buenas|buenas|buenas tardes|buenas noches|como estas|como andas|todo bien|que tal)(?:\s+emma)?$/.test(intent)||/^(?:hola|holi)(?:\s+emma)?\s+(?:buen dia|buenos dias|buenas|como estas|como andas|todo bien|que tal)$/.test(intent))return {kind:'conversation',reason:'saludo_contextual'};
 if(/^(?:que es|que significa|por que|como funciona|como (?:puedo|se|hago para)|explicame|contame|cuentame|cual es la diferencia)\b/.test(intent)||/^(?:la palabra|si digo|cuando digo)\b/.test(intent)||/\b(?:como (?:puedo|se|hago para)|que significa|que pasaria si|ejemplo de)\s+(?:crear|crea|crees|registrar|agregar|anotar|guardar|editar|borrar|eliminar)\b/.test(intent))return {kind:'conversation',reason:'pregunta_explicativa'};

 const rawRules=CRUD_RULES.filter(candidate=>candidate.words.test(intent));
 let rules=CRUD_RULES.filter(candidate=>matchRule(intent,candidate));
 if(rawRules.length&&!rules.length)return {kind:'conversation',reason:'negacion_sin_operacion'};
 const readRule=rules.find(candidate=>candidate.intent==='read');
 const asksForResults=readRule&&(/^(?:cual|cuales|cuantos|cuantas|cuanto|cuanta|que|donde)\b/.test(intent)||/\b(?:consultar|consulta|consultame|ver|mostrar|mostra|mostrame|muestra|muestrame|listar|listame|buscar|busca|buscame|revisar|revisa|revisame|dame|decime|pasame)\b/.test(intent));
 // «¿Qué tareas terminé?» es SELECT, no una orden de completar seguida de
 // otra de consultar. Conservamos múltiples acciones si hay un conector real.
 if(asksForResults&&rules.length>1&&!/\b(?:y|ademas|luego|despues)\b/.test(intent))rules=[readRule];
 const rule=rules[0];
 const scored=domainScores(intent);
 const unique=scored.length===1||scored[0]?.score>scored[1]?.score;
 let skills=rules.length>1?scored.map(x=>x.id):unique?[scored[0].id]:[];
 if(!skills.length&&rule&&active&&catalog.some(group=>group.id===active))skills=[active];
 const scopedApproximate=matchNaturalAction(intent,{skills:skills.length?skills:[],intent:rule?.intent||''});
 const globalApproximate=matchNaturalAction(intent,{intent:rule?.intent||''});
 const approximate=!scopedApproximate||globalApproximate&&(globalApproximate.confidence>scopedApproximate.confidence+.08||globalApproximate.matchedWords>scopedApproximate.matchedWords)
  ?globalApproximate:scopedApproximate;
 if(rule&&approximate&&!skills.includes(approximate.skill))skills=[approximate.skill];

 if(!rule&&approximate){
  const operation=approximate.intent==='create'?'insert':approximate.intent==='delete'?'delete':approximate.intent==='read'?'select':'update';
  return {kind:'operation',operation,intent:approximate.intent,skills:[approximate.skill],actionId:approximate.actionId,confidence:approximate.confidence,recognizedWords:approximate.matchedWords,source:'similarity',reason:'coincidencia_aproximada'};
 }

 // Nombrar un área sin indicar qué hacer no es permiso para buscar ni modificar.
 if(!rule&&scored.length)return {kind:'clarify',reply:'Entendí el tema, pero no la acción. ¿Querés consultar, crear, modificar o eliminar algo?',skills:unique?[scored[0].id]:[],reason:'dominio_sin_accion'};
 if(!rule)return {kind:'conversation',reason:'sin_indicios_de_operacion'};
 if(scored.length>1&&scored[0].score===scored[1].score){
  const names=scored.slice(0,3).map(item=>catalog.find(group=>group.id===item.id)?.title||item.id);
  return {kind:'clarify',reply:'Detecté más de una habilidad: '+names.join(' y ')+'. ¿Cuál querés hacer primero?',skills:scored.map(x=>x.id),operation:rule.operation,intent:rule.intent,reason:'varias_habilidades'};
 }
 if(!skills.length&&approximate)return {kind:'operation',operation:rule.operation,intent:rule.intent,skills:[approximate.skill],actionId:approximate.actionId,confidence:approximate.confidence,recognizedWords:approximate.matchedWords,source:'similarity',reason:'coincidencia_aproximada'};
 if(!skills.length)return {kind:'clarify',reply:questionFor(rule.operation),operation:rule.operation,intent:rule.intent,reason:'accion_sin_dominio'};
 if(rules.length>1)return {kind:'operation',operation:'multiple',intent:'multiple',skills:[...new Set(skills)],source:'rules',reason:'varias_operaciones_explicitas'};

 const actionId=skills.length===1?resolveAction(skills[0],rule.intent,intent):null;
 const naturalAction=!actionId?matchNaturalAction(intent,{skills,intent:rule.intent}):null;
 const resolved=actionId||naturalAction?.actionId;
 return {kind:'operation',operation:rule.operation,intent:rule.intent,skills,...(resolved?{actionId:resolved}:{}),...(naturalAction?{confidence:naturalAction.confidence,recognizedWords:naturalAction.matchedWords}:{}),source:naturalAction?'similarity':'rules',reason:resolved?(naturalAction?'coincidencia_aproximada':'habilidad_local'):'verbo_y_dominio'};
}

module.exports={routeRequest,normalizeRouting,resolveAction,CRUD_RULES,DOMAIN_HINTS,COMMON_TYPOS};
