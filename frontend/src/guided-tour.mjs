import catalog from '../../backend/skill-catalog.json' with {type:'json'};
import {closePhrase,confirmationIntent} from '../../backend/text-match.mjs';
import {EMMA_TOUR_CATEGORIES} from './emma-tour-data.mjs';
export const normalizeGuide=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[¿?¡!.,;:«»"']/g,' ').replace(/\s+/g,' ').trim();
const actions=catalog.flatMap(g=>g.actions);
const formActions=new Set(['perfil_conocer','rutina_ensenar','prioridades']);
const steps=[];
const add=(g,s)=>steps.push({...s,group:g.id,groupTitle:g.titulo,id:'guide-'+steps.length});
for(const g of EMMA_TOUR_CATEGORIES)for(const original of g.pasos){
 const a=actions.find(a=>a.id===original.action),save=formActions.has(original.action);
 if(save){add(g,{action:original.action,title:original.etiqueta,kind:'manual',conditional:true,phrase:'Listo, continuar',description:'Abrí el formulario escribiendo /accion '+original.action+' {} en el chat. Completalo y guardalo con tus propios datos. Después escribí «Listo, continuar». No se cargarán datos predefinidos.'});continue;}
 if(original.action==='rutina_ver'){add(g,{title:original.etiqueta,kind:'request',phrase:'Mostrame mi rutina semanal',request:{url:'/api/routine',method:'GET'},action:original.action,description:'Consultá los bloques de tu semana que acabás de guardar.'});continue;}
 if(original.blocked||original.ui||original.action==='diagrama'){add(g,{action:original.action,title:original.etiqueta,kind:'manual',phrase:'Listo, continuar',conditional:true,description:original.blocked?'Los documentos de AnythingLLM están desactivados en demostración. No se enviarán archivos ni consultas al índice personal. Escribí «Listo, continuar» cuando hayas leído esta explicación.':'Esta función necesita un control del dispositivo. '+original.etiqueta+'. Podés acceder desde Habilidades. Cuando la hayas probado, escribí «Listo, continuar». Podés omitirla con /ayuda omitir si no tenés el dispositivo disponible.'});continue;}
 const s={title:original.etiqueta,kind:'chat',phrase:original.frase,command:original.command||original.frase,action:original.action,expectsPending:!!a?.confirmation&&!['editar_movimiento','modulo_agregar','modulo_editar'].includes(original.action),description:a?.description||'Escribí la respuesta para completar los datos que EMMA te pidió.'};
 if(original.followup&&/Sí, es este/i.test(original.frase))s.kind='verify';
 if(original.frase==='dalo por listo'){s.action='completar_tarea';s.description='Probá esta expresión. Si no la reconozco, escribí «Completá la tarea 2». La corrección y el aprendizaje conservan la confirmación.';}
 if(original.action==='perfil_ver'||original.action==='rutina_ver'||original.action==='rutina_plan')s.description='Consultá los datos que acabás de guardar. La respuesta debe usar únicamente tu información declarada.';
 add(g,s);
 const deferred=['editar_movimiento','modulo_agregar','modulo_editar'].includes(original.action);
 const followConfirm=original.followup&&!/Sí, es este/i.test(original.frase);
 if((a?.confirmation&&!deferred)||followConfirm||original.frase==='dalo por listo')add(g,{title:'Confirmar la propuesta',kind:'confirm',phrase:'Confirmar',description:'Revisá los datos que EMMA mostró en el chat. Si son correctos, escribí Confirmar. No se guardará el cambio antes de tu confirmación.'});
}
for(const step of steps){
 const action=actions.find(a=>a.id===step.action);
 step.template=action?.command&&!action.command.startsWith('/')?action.command:null;
 step.instruction=step.kind==='manual'?step.description:action?'Probá «'+action.title+'» con tus propios datos. '+(action.fields?.length?'Indicá: '+action.fields.join(', ')+'. ' : '')+'Podés pedirlo con tus palabras; respondé en el chat si falta algún dato.':step.description;
}
export const EMMA_GUIDE_STEPS=steps;
const introIds=new Set([0,1,2,5,6,11,12,13,14,15].map(i=>steps[i].id));
export const EMMA_INTRO_STEPS=steps.filter(s=>introIds.has(s.id));
export const EMMA_ADVANCED_STEPS=steps.filter(s=>!introIds.has(s.id));
export const guideSteps=mode=>mode==='advanced'?EMMA_ADVANCED_STEPS:mode==='full'?EMMA_GUIDE_STEPS:EMMA_INTRO_STEPS;
export function guideMatches(step,message){return !!step&&(closePhrase(message,step.phrase)||(['confirm','save'].includes(step.kind)&&/^(si|confirmar|confirmo|si confirmar|acepto|ok)$/.test(normalizeGuide(message))));}
export function guideSucceeded(step,message,data){
 if(data?.pending?.tipo==='sql'&&!step.expectsPending&&!['confirm','save','verify'].includes(step.kind))return false;
 const reply=normalizeGuide(data?.reply);
 const failed=Boolean(data?.error)||/^(no pude|no puedo|no reconoci|no hay ninguna operacion|primero|falta |revisa los|cancelad|operacion cancelada|no guarde|no cambie)/.test(reply);
 const confirmedByResponse=!data?.pending&&!failed&&(/\b(registre|guarde|marque|complete|actualice|aplique|cree|confirmad|listo|abro)\b/.test(reply)||Boolean(data?.clientAction));
 // En los pasos de confirmación manda el resultado real de EMMA. Así la guía
 // avanza aunque el usuario diga «sí», «dale» o use otra afirmación válida.
 if(['confirm','save'].includes(step.kind))return !data?.pending&&!failed&&(confirmedByResponse||confirmationIntent(message)==='confirmar');
 const completedTask=step.action==='completar_tarea'&&data?.pending?.tipo==='tarea'&&/^Completar tarea/.test(data.pending.resumen||'');
 const taskCreated=step.action==='crear_tarea'&&data?.pending?.tipo==='tarea'&&/^Tarea:/.test(data.pending.resumen||'');
 const taskRead=(step.action==='consultar_tareas'||step.action==='consultar_tareas_completadas')&&data?.view?.kind==='tasks'&&data.view.status===(step.action==='consultar_tareas'?'pendientes':'completadas');
 const balanceRead=step.action==='consultar_saldo'&&data?.view?.kind==='balance';
 const taskEdited=step.action==='editar_tarea'&&data?.pending?.tipo==='tarea'&&/editar|cambiar|actualizar|modificar/i.test(data.pending.resumen||'');
 const financial=({gasto:'Gasto:',ingreso:'Ingreso:',saldo_inicial:'Saldo inicial:'})[step.action];
 const financialPrepared=financial&&data?.pending?.tipo==='finanzas'&&data.pending.resumen?.startsWith(financial);
 if(!guideMatches(step,message)&&!(step.action&&data?.actionId===step.action)&&!completedTask&&!taskCreated&&!taskRead&&!financialPrepared&&!balanceRead&&!taskEdited)return false;
 if(failed)return false;
 if(data?.source==='qwen_error')return false;
 if(step.expectsPending&&!data?.pending)return false;
 if(step.kind==='chat'&&data?.pending&&!['confirmar','verificar'].includes(data.pending.etapa))return false;
 return !['skill_form','skill_picker'].includes(data?.view?.kind);
}
