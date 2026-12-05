const {sugerenciaDeHorario}=require('./aprendizaje-chat.cjs');
const {conversationResult}=require('./conversation-result.mjs');
const {categoriaPorConcepto}=require('./finance-dialog.cjs');
const {confirmationIntent}=require('./text-match.mjs');
const {normalizeIntent}=require('./message-normalization.mjs');
const {parseCatalogMessage}=require('./catalog-parser.cjs');
const {candidatos:referenciasImporte}=require('./money-words.cjs');
const fieldLabels={descripcion:'descripción',fecha:'fecha',hora:'hora',monto:'importe',id:'número',producto:'producto',nombre:'nombre',cantidad:'cantidad',unidad:'unidad',precio:'precio',cotizacion:'cotización',categoria:'categoría',recuerdo:'recuerdo',termino:'término',frase:'expresión',objetivo:'acción asociada',modulo:'módulo',url:'enlace',lugar:'lugar',accion:'acción',mensaje:'mensaje',pregunta:'pregunta',periodo:'período'};
const questions={descripcion:'¿Qué querés anotar?',fecha:'¿Para cuándo? Podés decir mañana, una fecha o «sin fecha».',hora:'¿A qué hora? También podés decir «sin hora».',monto:'¿Cuál es el importe?',id:'¿Cuál es el número del registro?',producto:'¿Qué producto querés agregar?',nombre:'¿Qué nombre querés usar?',cantidad:'¿Cuánto necesitás?',unidad:'¿En qué unidad? Por ejemplo, un, kg o l.',precio:'¿Cuál es el precio unitario en reales?',cotizacion:'¿Cuántos pesos uruguayos equivale un real?',categoria:'¿En qué categoría lo registro?',recuerdo:'¿Qué querés que recuerde?',termino:'¿Sobre qué palabra o recuerdo?',frase:'¿Qué expresión querés usar?',objetivo:'¿Qué acción significa esa expresión?',modulo:'¿En qué módulo?',url:'¿Cuál es el enlace HTTPS?',lugar:'¿En qué lugar?',accion:'¿Qué acción querés asociar?',mensaje:'¿Qué mensaje querés recibir?',pregunta:'¿Qué querés preguntar?',periodo:'¿De qué período? Por ejemplo, hoy, esta semana o este mes.'};
function importeLiteral(text){
 const raw=String(text||'');
 const refs=referenciasImporte(raw,value=>{const n=Number(String(value).replace(',','.'));return Number.isFinite(n)?Math.round(n*100):null;});
 if(refs.length!==1||refs[0].centavos<=0)return null;
 const rest=normalizeIntent(raw.slice(0,refs[0].inicio)+' '+raw.slice(refs[0].fin))
  .replace(/\b(?:pesos?|uyu|uruguayos?)\b/g,' ').replace(/^(?:(?:el|un)\s+)?(?:monto|importe|saldo|valor)(?:\s+es)?\s*/,'').trim();
 return rest?null:String(refs[0].centavos/100);
}
function createConversationSkills({router,execute,pending,fetchApi=fetch,applyPending,extras,validateDate}){
 let flow=null,lesson=null,repair=null;
 const cancel=()=>{flow=null;lesson=null;repair=null;router.clear();return {reply:'De acuerdo, lo dejamos. No guardé ningún cambio.',source:'conversation',pending:pending()};};
 const ask=()=>{
  const field=flow.action.fields.find(f=>!flow.values[f]);
  flow.field=field;
  const specific=flow.action.id==='crear_tarea'&&field==='descripcion'?'¿Qué tarea querés crear?':field==='descripcion'&&['gasto','ingreso'].includes(flow.action.id)?'¿De qué fue?':field==='id'&&flow.action.group==='tareas'?'¿Qué tarea? Decime su número.':questions[field]||'¿Qué valor querés usar para '+field+'?';
  const captured=Object.entries(flow.values).filter(([,value])=>String(value||'').trim());
  const missing=flow.action.fields.filter(name=>!flow.values[name]).map(name=>fieldLabels[name]||name);
  const understood=captured.length?' Datos reconocidos: '+captured.map(([name,value])=>(fieldLabels[name]||name)+': «'+value+'»').join('; ')+'.':'';
  return {reply:'Reconocí la habilidad «'+flow.action.title+'».'+understood+' Me falta: '+missing.join(', ')+'. '+specific+' Si no era esta acción, decime «cancelar».',source:'conversation',pending:null};
 };
 async function run(action,values){
  const compiled=router.compile(action.id,values);flow=null;
  const result=await execute(compiled);
  if(result.view?.kind==='skill_interface')return {reply:'Abro '+String(result.view.title||action.title||'la herramienta').toLowerCase()+'.',clientAction:{command:result.view.command},source:result.source||'interfaz',actionId:action.id,pending:pending()};
  return {...result,actionId:action.id,pending:pending()};
 }
 async function begin(action,values={}){
  flow={stage:'fields',action,values:{...values}};lesson=null;
  if(!action.fields.length)return run(action,{});
  if(action.fields.every(f=>flow.values[f]))return run(action,flow.values);
  return ask();
 }
 async function adapt(data,input){
  if(data.view?.kind==='skill_interface')return {reply:'Abro '+String(data.view.title||'la herramienta').toLowerCase()+'.',clientAction:{command:data.view.command},source:data.source||'interfaz',pending:null};
  if(data.view?.kind==='skill_form'){
   const {action,values={},suggested}=data.view;
   if(suggested){
    const captured={...values};
    if(action.id==='crear_tarea'&&normalizeIntent(captured.fecha)==='sin fecha')captured.hora='sin hora';
    if(Object.keys(captured).length){
     if(action.fields.some(f=>!captured[f])){flow={stage:'fields',action,values:captured};lesson=null;return ask();}
     flow={stage:'suggest',action,values:captured,complete:true};return {reply:'Entendí que querés '+action.title.toLowerCase()+':\n'+Object.entries(captured).map(([k,v])=>({descripcion:'Descripción',fecha:'Fecha',hora:'Hora',monto:'Importe',id:'Número',producto:'Producto',categoria:'Categoría'}[k]||k)+': '+v).join('\n')+'\n¿Confirmás que lo haga con estos datos?',source:'conversation',pending:null};
    }
    flow={stage:'suggest',action,values};return {reply:'¿Querés '+action.title.toLowerCase()+'? Si entendí mal, contame qué necesitás.',source:'conversation',pending:null};
   }
   return begin(action,values);
  }
  if(data.view?.kind==='aprendizaje'&&extras){
   const mode=data.view.modo||'semana';
   if(data.actionId==='rutina_ver'){const blocks=extras.routine.obtener().bloques;return {reply:blocks.length?blocks.map(b=>['lunes','martes','miércoles','jueves','viernes','sábado','domingo'][b.dia]+' '+b.inicio+'–'+b.fin+': '+b.descripcion+' ('+b.tipo+')').join('\n'):'Todavía no tengo horarios guardados. Podés contarme cómo es tu semana.',source:'conversation',pending:null};}
   flow={stage:'extra',extra:mode,phase:'input',action:router.find(mode==='perfil'?'perfil_conocer':mode==='prioridades'?'prioridades':'rutina_ensenar'),values:{},field:mode};lesson=null;
   return {reply:mode==='perfil'?'¿Qué querés contarme de vos? Podés decir, por ejemplo, «soy estudiante» o «mi objetivo es terminar el proyecto».':mode==='prioridades'?'¿Qué querés anotar como prioridad?':'Contame un horario de tu semana. Por ejemplo, «los lunes estudio de 8 a 10».',source:'conversation',pending:null};
  }
  if(data.view?.kind==='skill_picker'){
   const actions=data.view.groups.flatMap(g=>g.actions);flow={stage:'pick',actions,offset:0};lesson=null;
   return choices();
  }
  if(data.guia?.kind==='guia'&&!data.pending){
   const a=router.find(data.guia.accion);
   if(a&&data.guia.etapa==='datos')return begin(a);
   return {reply:'Contame qué querés hacer: por ejemplo, anotar una tarea, registrar un gasto o consultar algo que ya guardaste.',source:'conversation',pending:null};
  }
  if(data.pending&&/no entendi|no pude entender|no reconozco|no reconoci|no identifi|necesito un importe|fecha valida/.test(normalizeIntent(data.reply))&&input){
   const answer=await interpret(input,{pending:data.pending},'pending');
   if(answer)return answer;
  }
  return data;
 }
 function choices(){const list=flow.actions.slice(flow.offset,flow.offset+4);return {reply:'No estoy seguro de qué necesitás. ¿Te referís a '+list.map((a,i)=>(i+1)+') '+a.title.toLowerCase()).join(', ')+'? Podés responder con el nombre o el número.'+(flow.offset+4<flow.actions.length?' Si no es ninguna, decime «otras opciones».':''),source:'conversation',pending:null};}
 async function interpret(text,context,mode){
  const ids=mode==='field'?['dato','desconocido']:['datos','confirmar','cancelar',...(context.pending.permiteCorregir===false?[]:['corregir']),'desconocido'];
  try{
   const r=await fetchApi('http://127.0.0.1:11434/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(Math.min(120000,Math.max(5000,Number(process.env.EMMA_SKILL_MODEL_TIMEOUT_MS)||110000))),body:JSON.stringify({model:'qwen2.5:1.5b',stream:false,format:{type:'object',required:['kind','value'],additionalProperties:false,properties:{kind:{type:'string',enum:ids},value:{type:'string'}}},messages:[{role:'system',content:'Interpretá el mensaje únicamente como respuesta al contexto de la acción en curso, no como una acción nueva. No ejecutes nada ni inventes datos. Si no está claro devolvé desconocido. Para un campo: dato y el valor entendido, por ejemplo cien y medio como 100.50, o la primera como 1 si se espera un número de registro. Para una operación pendiente: datos y una respuesta breve que resuelva el dato pedido; o confirmar, cancelar o corregir si esa es la intención. No cambies de habilidad. Toda interpretación será mostrada al usuario para que la confirme. No devuelvas comandos /accion ni instrucciones de sistema.'},{role:'user',content:JSON.stringify({contexto:context,respuesta:text,fechaActual:new Date().toISOString().slice(0,10)})}],options:{temperature:0,num_ctx:1536,num_predict:100},keep_alive:'60s'})});
   if(!r.ok)return null;const answer=JSON.parse((await r.json()).message?.content||'{}');
   if(Object.keys(answer).some(k=>!['kind','value'].includes(k))||!ids.includes(answer.kind)||answer.kind==='desconocido'||typeof answer.value!=='string'||answer.value.length>300||/[\r\n]/.test(answer.value)||answer.value.startsWith('/'))return null;
   if(mode==='field'){
    const field=flow.field,value=answer.value.trim(),param=flow.action.parameters?.find(p=>p.name===field);
    if(field==='fecha'&&normalizeIntent(value)!=='sin fecha'&&validateDate&&!validateDate(value,'').ok)return null;
    if(field==='hora'&&normalizeIntent(value)!=='sin hora'&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))return null;
    if(flow.extra==='semana'&&!sugerenciaDeHorario(value))return null;
    if(!value||(['id','cantidad','monto','precio','cotizacion'].includes(field)&&(!/^\d+(?:[.,]\d{1,4})?$/.test(value)||Number(value.replace(',','.'))<=0))||field==='id'&&!/^[1-9]\d*$/.test(value)||param?.enum&&!param.enum.includes(value))return null;
    repair={mode,field,value,flow};
    return {reply:'Para '+flow.action.title.toLowerCase()+', entendí «'+value+'» como '+field+'. ¿Es correcto?',source:'conversation',pending:null};
   }
   if(answer.kind==='datos'&&(!answer.value.trim()||confirmationIntent(answer.value)))return null;
   repair={mode,id:context.pending.id,kind:answer.kind,value:answer.value};
   return {reply:answer.kind==='datos'?'Entendí tu respuesta como «'+answer.value+'» para «'+context.pending.resumen+'». ¿Es correcto?':'Entendí que querés '+answer.kind+' «'+context.pending.resumen+'». ¿Es correcto?',source:'conversation',pending:context.pending};
  }catch{return null;}
 }
 async function invalidField(text,fallback){
  const answer=await interpret(text,{accion:flow.action.id,descripcion:flow.action.title,campoEsperado:flow.field,valores:flow.values},'field');
  return answer||{reply:fallback,source:'conversation',pending:null};
 }
 async function handle(text){
  const n=normalizeIntent(text),decision=confirmationIntent(text);
  if(repair){
   const proposal=repair;
   if(decision==='confirmar'){
    repair=null;
    if(proposal.mode==='field'){flow=proposal.flow;return handle(proposal.value);}
    if(pending()?.id!==proposal.id)return {reply:'Esa operación ya no está pendiente. Contame qué querés hacer ahora.',source:'conversation',pending:pending()};
    return applyPending(proposal);
   }
   if(decision==='cancelar'&&/^(cancelar|cancela|cancelalo|dejalo|no quiero seguir)$/.test(n)){repair=null;return proposal.mode==='field'?cancel():applyPending({...proposal,kind:'cancelar'});}
   if(decision==='cancelar'){repair=null;return proposal.mode==='field'?ask():{reply:'De acuerdo, no usaré esa interpretación. ¿Qué querías responder?',source:'conversation',pending:pending()};}
   repair=null;
  }
  if(lesson){
   if(decision==='cancelar'){lesson=null;return {reply:'Está bien, no aprenderé esa expresión.',source:'conversation',pending:null};}
   if(lesson.stage==='phrase'){
    lesson.phrase=text.trim();lesson.stage='confirm';return {reply:'¿Querés que recuerde «'+lesson.phrase+'» para '+lesson.title.toLowerCase()+'?',source:'conversation',pending:null};
   }
   if(decision==='confirmar'){
    if(!lesson.phrase){lesson.stage='phrase';return {reply:'¿Qué palabras querés usar para pedirlo? Decime solo la forma general, sin nombres, importes ni fechas.',source:'conversation',pending:null};}
    try{const result=router.learn(lesson.action,lesson.phrase);lesson=null;return {...result,pending:null};}catch(error){lesson.stage='phrase';return {reply:error.message+' ¿Qué expresión general querés usar?',source:'conversation',pending:null};}
   }
   lesson=null; // A new request always takes precedence over an optional learning offer.
  }
  if(!flow)return null;
  if(decision==='cancelar')return cancel();
  if(text.startsWith('/')){flow=null;return null;}
  if(flow.stage==='extra'){
   if(flow.phase==='review'){
    if(decision!=='confirmar')return {reply:'¿Guardo esos datos? Decime sí, o cancelá y contame qué querés cambiar.',source:'conversation',pending:null};
    try{
     const op=flow;
     if(op.extra==='perfil')extras.profile.establecer({...extras.profile.obtener().datos,...op.values});
     else if(op.extra==='prioridades')extras.priorities.guardar({items:[...extras.priorities.obtener().items,{titulo:op.values.titulo,nivel:op.values.nivel,completada:false}]});
     else {const current=extras.routine.obtener().bloques;const blocks=op.schedule.dias.map(dia=>({dia,tipo:op.schedule.tipo,inicio:op.schedule.inicio,fin:op.schedule.fin,descripcion:op.description}));extras.routine.establecer({bloques:[...current,...blocks.filter(b=>!current.some(old=>JSON.stringify(old)===JSON.stringify(b)))]});}
     flow=null;return {reply:'Listo, guardé esos datos.',source:'conversation',pending:null};
    }catch(error){flow.phase='input';return {reply:error.message+' Contame los datos corregidos.',source:'conversation',pending:null};}
   }
   if(flow.extra==='perfil'){
    const labels={ocupacion:'ocupación',objetivos:'objetivos',preferencias:'preferencias',intereses:'intereses',actividades:'actividades',horarios:'horarios',rutina:'rutina'};
    if(flow.phase==='value'){flow.values[flow.field]=text.trim();}
    else {
     const explicit=text.match(/^(?:mi |mis )?(ocupaci[oó]n|objetivos?|preferencias?|intereses|actividades|horarios|rutina)\s*(?:es|son|:)?\s+(.+)$/i);
     const key=explicit?Object.keys(labels).find(k=>normalizeIntent(labels[k]).replace(/s$/,'')===normalizeIntent(explicit[1]).replace(/s$/,'')):null;
     if(key)flow.values[key]=explicit[2];
     else if(/^(soy|trabajo|estudio)\b/.test(n))flow.values.ocupacion=text.trim();
     else if(Object.hasOwn(labels,n)){flow.field=n;flow.phase='value';return {reply:'¿Qué querés que recuerde sobre tus '+labels[n]+'?',source:'conversation',pending:null};}
     else return {reply:'¿Eso describe tu ocupación, tus objetivos, tus intereses o tus preferencias?',source:'conversation',pending:null};
    }
   }else if(flow.extra==='prioridades'){
    if(flow.phase==='level'){
     if(!['alta','media','baja'].includes(n))return {reply:'¿Le damos prioridad alta, media o baja?',source:'conversation',pending:null};flow.values.nivel=n;
    }else {flow.values.titulo=text.trim();flow.phase='level';return {reply:'¿Le damos prioridad alta, media o baja?',source:'conversation',pending:null};}
   }else {
    const schedule=sugerenciaDeHorario(text);if(!schedule)return invalidField(text,'Necesito el día, la actividad y el horario. Por ejemplo: los lunes estudio de 8 a 10.');
    flow.schedule=schedule;flow.description=text.trim();flow.values={horario:text.trim()};
   }
   flow.phase='review';return {reply:'Entendí: '+Object.entries(flow.values).map(([k,v])=>k+': '+v).join('; ')+'. ¿Lo guardo?',source:'conversation',pending:null};
  }
  if(flow.stage==='suggest'){
   if(decision==='confirmar'){const confirmed=flow;const result=await begin(flow.action,flow.values);return confirmed.complete&&result.pending?applyPending({id:result.pending.id,kind:'confirmar'}):result;}
   flow=null;return null;
  }
  if(flow.stage==='pick'){
   if(n==='otras opciones'){flow.offset=(flow.offset+4)%flow.actions.length;return choices();}
   const index=/^[1-4]$/.test(n)?flow.offset+Number(n)-1:-1;
   const a=flow.actions[index]||flow.actions.find(a=>normalizeIntent(a.title)===n);
   if(a){router.choose(a.id);return begin(a);}
   flow=null;return null;
  }
  if(/^(por que|que es|como funciona|explicame)\b/.test(n))return null;
  const parsed=parseCatalogMessage(text);
  if(parsed){flow=null;return null;}
  const field=flow.field;let value=text.trim();
  if(field==='monto'&&['gasto','ingreso'].includes(flow.action.id)){
   const combined=value.match(/^(.+?)\s+(?:en|por)\s+(.+)$/i);
   if(combined){const amount=importeLiteral(combined[1]);if(amount){value=amount;flow.values.descripcion=combined[2];flow.values.categoria=categoriaPorConcepto(flow.action.id,combined[2]);}}
  }
  if(field==='descripcion'&&flow.action.id==='crear_tarea'){
   const task=parseCatalogMessage('Creá una tarea para '+value);
   if(task){value=task.values.descripcion;if(/\b(?:hoy|manana|sin fecha)\b|\d{1,4}[-/.]\d{1,2}/.test(n)){flow.values.fecha=task.values.fecha;if(task.values.hora!=='sin hora')flow.values.hora=task.values.hora;}}
  }
  if(field==='fecha'){
   if(/^(sin fecha|no tiene fecha|sin plazo|cuando pueda)$/.test(n)){value='sin fecha';flow.values.hora='sin hora';}
   else {const match=value.match(/^(.*?)\s+(?:a las?\s+)?(\d{1,2}:\d{2})$/);if(match){value=match[1];flow.values.hora=match[2];}}
  }
  if(field==='fecha'&&normalizeIntent(value)!=='sin fecha'&&validateDate){const check=validateDate(value,'');if(!check.ok)return invalidField(text,check.error);}
  if(field==='hora'){
   if(/^(sin hora|cualquier hora|no tiene hora)$/.test(n))value='sin hora';
   else {const simple=value.match(/^(?:a las?\s+)?(\d{1,2})(?::(\d{2}))?$/);if(simple)value=simple[1].padStart(2,'0')+':'+(simple[2]||'00');if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(value))return invalidField(text,'¿A qué hora? Podés usar 19:00 o decir sin hora.');}
  }
  if(field==='id'){const match=n.match(/^(?:(?:la|el|numero|tarea|producto|registro)\s+)*(\d+)$/);if(match)value=match[1];else return invalidField(text,'Decime el número del registro que querés usar.');}
  if(['monto','precio','cantidad','cotizacion'].includes(field)){
   if(field==='monto'){
    const amount=importeLiteral(value);
    if(!amount)return invalidField(text,'Necesito un importe mayor que cero. '+questions[field]);
    value=amount;
   }else{
    const match=value.match(/^([+-]?\d+(?:[.,]\d{1,4})?)\s*(?:pesos|reales|uy[u]|brl|kg|un)?$/i);
    if(!match||Number(match[1].replace(',','.'))<=0)return invalidField(text,'Necesito un número mayor que cero. '+questions[field]);value=match[1];
   }
  }
  const param=flow.action.parameters?.find(p=>p.name===field);
  if(!value||value.length>300||/[\r\n]/.test(value))return {reply:'Decímelo en una sola frase, de hasta 300 caracteres.',source:'conversation',pending:null};
  if(param?.enum&&!param.enum.includes(value))return invalidField(text,'Podés usar '+param.enum.join(', ')+'. ¿Cuál preferís?');
  flow.values[field]=value;
  if(field==='descripcion'&&['gasto','ingreso'].includes(flow.action.id)&&!flow.values.categoria)flow.values.categoria=categoriaPorConcepto(flow.action.id,value);
  if(field==='descripcion'&&flow.values.fecha==='sin fecha')flow.values.hora='sin hora';
  if(flow.action.fields.some(f=>!flow.values[f]))return ask();
  const {action,values}=flow;
  try{return await run(action,values);}catch(error){flow={stage:'fields',action,values,field};delete flow.values[field];return {reply:error.message+' '+questions[field],source:'conversation',pending:pending()};}
 }
 function format(data){
  const out={...data,guia:null};
  if(out.reply)out.reply=out.reply.replace(/Elegí Confirmar, Corregir o Cancelar\./g,'Podés decirme sí, corregir los datos o cancelar.').replace(/Elegí Confirmar o Cancelar\./g,'Podés decirme sí o cancelar.');
  if(data.skillLearning){lesson={...data.skillLearning,stage:'confirm'};out.reply=(out.reply||'Listo.')+' '+(lesson.phrase?'¿Querés que recuerde «'+lesson.phrase+'» para '+lesson.title.toLowerCase()+'?':'¿Querés enseñarme una forma de pedir '+lesson.title.toLowerCase()+'?')+' Podés responder sí o no.';delete out.skillLearning;}
  const richViews=new Set(['tasks','balance','movements','skills','supermercado_chat','modulos_chat','registros_chat','lugares_chat','perfil','music_library','diagram_designer','context_rules','tour_chat']);
  const summary=richViews.has(out.view?.kind)?null:conversationResult(out.view);
  if(summary!==null){out.reply=(out.reply||'Esto encontré:')+'\n'+summary;out.view=null;}
  return out;
 }
 return {handle,adapt,format,interpretPending:text=>interpret(text,{pending:pending()},'pending'),clear(){flow=null;lesson=null;repair=null;},get collecting(){return !!flow;},get hasRepair(){return !!repair;}};
}
module.exports={createConversationSkills};
