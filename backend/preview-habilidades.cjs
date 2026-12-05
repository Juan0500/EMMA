'use strict';
// Prediccion de enrutamiento de solo lectura: NO ejecuta ni escribe.
const {detectarConsultaTareas}=require('./quick-results.cjs');
const {detectarMovimientoDirecto,detectarConsultaMovimientosDirecta}=require('./fast-intents.cjs');
const {idCompletar,norm}=require('./intenciones-aprendidas.cjs');
const {detectarEnsenanza}=require('./alias-acciones.cjs');
const {routeRequest}=require('./request-router.cjs');
const catalog=require('./skill-catalog.json');
function predecir(texto,{sinonimos,aliasAcciones,pendiente}={}){
 const s=norm(texto);
 if(!s)return {destino:'sin_texto',etiqueta:'Escribí una frase para ver cómo la interpretaría'};
 if(pendiente)return {destino:'local',etiqueta:'Operación pendiente: confirmar, corregir o cancelar'};
 if(detectarEnsenanza(texto))return {destino:'local',etiqueta:'Enseñar una expresión para completar tareas · requiere confirmación'};
 const aliasNuevo=aliasAcciones?.resolver(texto);
 if(aliasNuevo)return {destino:'local',etiqueta:'Completar tarea #'+aliasNuevo.id+' · frase aprendida, con confirmación',tipo:'completar_tarea'};
 const alias=sinonimos?.resolver(texto);if(alias)return {destino:'local',etiqueta:alias.tipo==='completar_tarea'?'Completar tarea #'+alias.id+' · frase aprendida, requiere confirmación':'Consulta local · frase aprendida',tipo:alias.tipo};
 const id=idCompletar(texto);if(id)return {destino:'local',etiqueta:'Completar tarea #'+id+' · requiere confirmación',tipo:'completar_tarea'};
 if(/\b(memoria|cache) de (mis )?audios?\b/.test(s))return {destino:'local',etiqueta:'Configurar memoria de audio'};
 if(/\b(conoceme mejor|actualiz(a|ar) mi rutina|mi semana por horarios|actualiz(a|ar) mis prioridades)\b/.test(s))return {destino:'local',etiqueta:'Aprendizaje personal en el chat'};
 if(/\b(que podes hacer|que sabes hacer|tus habilidades|que habilidades)\b/.test(s))return {destino:'local',etiqueta:'Catálogo de habilidades'};
 const estado=detectarConsultaTareas(texto);
 if(estado)return {destino:'local',etiqueta:'Consultar tareas '+estado};
 const mov=detectarMovimientoDirecto(texto);
 if(mov)return {destino:'local',etiqueta:mov.tipo==='gasto'?'Registrar gasto · con confirmación':'Registrar ingreso · con confirmación'};
 if(detectarConsultaMovimientosDirecta(texto))return {destino:'local',etiqueta:'Consultar movimientos'};
 if(/^(?:cual es mi saldo|cuanto dinero tengo|mostrame mi saldo|decime mi saldo|mi saldo)\b/.test(s))return {destino:'local',etiqueta:'Consultar saldo'};
 const route=routeRequest(texto);
 if(route.kind==='operation'){
  const action=catalog.flatMap(group=>group.actions).find(item=>item.id===route.actionId);
  return {destino:'local',etiqueta:(action?.title||'Habilidad interna')+' · capturaré los datos del mismo mensaje',tipo:route.actionId||route.intent};
 }
 if(route.kind==='local')return {destino:'local',etiqueta:'Respuesta local inmediata'};
 if(route.kind==='clarify')return {destino:'local',etiqueta:'Falta precisar la habilidad; preguntaré sin despertar Qwen'};
 return {destino:'modelo',etiqueta:'Qwen interpretará esta solicitud · estimación'};
}
module.exports={predecir};
