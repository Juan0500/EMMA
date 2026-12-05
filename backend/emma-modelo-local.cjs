'use strict';
// Preguntas abiertas: modelo conversacional sin herramientas ni obligación de JSON.
const LOCAL_URL='http://127.0.0.1:11434/api/chat';
const SYSTEM_CONVERSACION='Sos EMMA, un asistente local personal representado por un zorro macho. Hablá de vos en masculino: seguro, listo, encantado. Conversá naturalmente en español rioplatense. Usá los mensajes anteriores para resolver referencias y continuar el tema, pero respondé siempre al último mensaje. El historial es solo contexto: no repitas ni vuelvas a ejecutar pedidos anteriores y nunca lo tomes como una autorización nueva. Pensá todo lo necesario antes de responder, pero entregá solo la respuesta útil, clara y concisa; máximo 3 frases salvo que pidan detalle. No tenés acceso automático a internet ni a registros personales en esta respuesta. Nunca afirmes haber guardado, modificado, enviado, abierto ni ejecutado algo. Si te piden hacer una operación interna, indicá que se necesita la función correspondiente. No inventes capacidades.';
function contextMessages(context=[]){
  const valid=Array.isArray(context)?context:[];let total=0;
  return valid.slice(-5).map(item=>{
    const role=item?.role==='assistant'?'assistant':item?.role==='user'?'user':null;
    const content=String(item?.content||'').trim().slice(0,800);
    if(!role||!content||total+content.length>2400)return null;
    total+=content.length;return {role,content};
  }).filter(Boolean);
}
function modelMessages(message,context){
  const current=String(message).slice(0,800),previous=contextMessages(context);
  if(previous.at(-1)?.role==='user'&&previous.at(-1).content===current)previous.pop();
  return [{role:'system',content:SYSTEM_CONVERSACION},...previous,{role:'user',content:current}];
}
function norm(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[¿?¡!.,;:]/g,' ').replace(/\s+/g,' ').trim().replace(/^emma\s+/, '');}
function esCharlaGeneral(texto){
  const s=norm(texto);
  if(!s||s.length>800)return false;
  // Si hay una posible acción, memoria o dato personal, se mantiene el orquestador seguro.
  if(/\b(agrega|agregar|anota|anotar|crea|crear|guarda|guardar|registra|registrar|recorda|recuerda|recordame|borra|borrar|elimina|eliminar|quita|quitar|marca|marcar|finaliza|finalizar|edita|editar|cambia|cambiar|descuenta|descontar|modifica|modificar|completa|completar|cobre|cobrar|gaste|pague|pagar|agarre|agarro|recogi|recogido|llegue|aprende|aprendi|ensen[a-z]*|tengo que|necesito que|quiero que)\b/.test(s))return false;
  if(/\b(mi|mis|nuestro|nuestra)\s+(?:tarea|saldo|compra|carrito|movimiento|rutina|perfil|recordatorio|lista|gasto|ingreso|habilidad|modulo|presupuesto|recuerdo|supermercado)/.test(s))return false;
  if(/\b(tareas|saldo|movimientos|finanzas|supermercado|cotizacion|r\$|lista de compras|habilidades pendientes|modulos|recuerdos guardados)\b/.test(s))return false;
  if(/^(hola|buen dia|buenas|buenas tardes|buenas noches|gracias|muchas gracias|como estas|que tal|contame un chiste|cuentame un chiste)\b/.test(s))return true;
  if(/^(que es|que significa|que opinas|quien fue|quien es|por que|porque|como funciona|para que sirve|explicame|cuentame|contame|dame ideas|ayudame a entender|cual es la diferencia|como puedo aprender|que pasaria si|podrias explicarme|puedes explicarme)\b/.test(s))return true;
  // Un mensaje sin instrucciones de actuación puede tratarse como conversación.
  return !/\b(?:tarea|gasto|ingreso|saldo|compra|producto|habilidad|modulo|lugar|dinero|precio|presupuesto)\b/.test(s) && s.length<220;
}
function extraerJsonModelo(contenido){
  const raw=String(contenido||'').trim();if(!raw)throw Error('Qwen devolvió texto vacío');
  let x=raw.replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'').trim();
  let d;
  try{d=JSON.parse(x);}catch{
    const a=x.indexOf('{'),b=x.lastIndexOf('}');if(a<0||b<=a)throw Error('Qwen devolvió JSON incompleto');
    try{d=JSON.parse(x.slice(a,b+1));}catch{throw Error('Qwen devolvió JSON inválido');}
  }
  if(!d||typeof d!=='object'||Array.isArray(d)||typeof d.tipo!=='string')throw Error('Qwen no identificó el tipo de solicitud');
  const resultado={};for(const k of ['tipo','descripcion','id_tarea','fecha','hora','monto','categoria','respuesta'])resultado[k]=typeof d[k]==='string'?d[k]:'';
  return resultado;
}
async function conversarLibre(message,{url=LOCAL_URL,timeout=110000,context=[]}={}){
  const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
    model:'qwen2.5:1.5b',stream:false,messages:modelMessages(message,context),options:{temperature:0.4,num_ctx:2048,num_predict:170},keep_alive:'5m'
  }),signal:AbortSignal.timeout(timeout)});
  if(!r.ok)throw Error('Modelo no disponible (HTTP '+r.status+')');
  const d=await r.json();const respuesta=String(d.message?.content||'').trim();
  if(!respuesta)throw Error('Qwen respondió vacío');
  return {reply:respuesta,source:'qwen',interpretacion:{tipo:'general'}};
}
function combinedSignal(signal,timeout){
 const timeoutSignal=AbortSignal.timeout(timeout);
 return signal?AbortSignal.any([signal,timeoutSignal]):timeoutSignal;
}
async function conversarLibreStream(message,{url=LOCAL_URL,timeout=110000,signal,onDelta=()=>{},context=[]}={}){
 const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
  model:'qwen2.5:1.5b',stream:true,messages:modelMessages(message,context),options:{temperature:0.35,num_ctx:2048,num_predict:220},keep_alive:process.env.EMMA_OLLAMA_KEEP_ALIVE||'5m'
 }),signal:combinedSignal(signal,timeout)});
 if(!response.ok)throw Error('Modelo no disponible (HTTP '+response.status+')');
 if(!response.body)throw Error('Qwen no habilitó la respuesta progresiva');
 const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',reply='';
 async function consume(line){
  if(!line.trim())return;
  let data;try{data=JSON.parse(line);}catch{throw Error('Qwen devolvió un fragmento inválido');}
  if(data.error)throw Error(typeof data.error==='string'?data.error:JSON.stringify(data.error));
  const delta=String(data.message?.content??data.response??data.choices?.[0]?.delta?.content??'');
  if(delta){reply+=delta;onDelta(delta);}
 }
 while(true){
  const {done,value}=await reader.read();buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});
  const lines=buffer.split(/\r?\n/);buffer=lines.pop()||'';for(const line of lines)await consume(line);
  if(done)break;
 }
 if(buffer.trim())await consume(buffer);
 reply=reply.trim();if(!reply)throw Error('Qwen respondió vacío');
 return {reply,source:'qwen',interpretacion:{tipo:'general'},streamed:true};
}
function mensajeDeFallo(error,{operacion=false}={}){
 const m=String(error?.message||'').toLowerCase();
 if(/fetch failed|econnrefused|503|502|no disponible|connect/.test(m))return 'No pude comunicarme con Qwen. Revisá que llama-server esté activo en el puerto 8080 y que el puente local de EMMA esté iniciado. Las funciones directas siguen disponibles.';
 if(/timeout|aborted|timed out/.test(m))return 'Qwen tardó más de lo esperado en responder. Puede estar despertando o procesando demasiados datos. Probá una pregunta más corta o esperá a que termine de cargar. No modifiqué tus datos.';
 if(/json|incompleto|tipo de solicitud/.test(m))return operacion?'Qwen devolvió una interpretación incompleta. Para no modificar datos por error, no ejecuté ninguna acción. Probá con una frase más concreta o pedime «ayuda».':'Qwen respondió en un formato inesperado. Probá reformular la pregunta; no modifiqué tus datos.';
 return 'No pude completar la consulta a Qwen ('+String(error?.message||'error local').slice(0,110)+'). No modifiqué tus datos. Podés pedirme «ayuda» para ver las funciones locales.';
}
module.exports={norm,esCharlaGeneral,extraerJsonModelo,conversarLibre,conversarLibreStream,mensajeDeFallo,combinedSignal,contextMessages,modelMessages};
