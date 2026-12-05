import catalog from '../../backend/skill-catalog.json' with {type:'json'};

const normalize=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}/]+/gu,' ').replace(/\s+/g,' ').trim();
const HELP=[
 ['/ayuda','Abrir la guía de habilidades'],
 ['/ayuda comenzar','Comenzar una demostración segura'],
 ['/ayuda continuar','Continuar el recorrido'],
 ['/ayuda pausar','Pausar la guía'],
 ['/ayuda omitir','Omitir el paso actual'],
 ['/ayuda finalizar','Finalizar y limpiar la demostración']
].map(([value,label])=>({id:'help-'+value,value,label,group:'Ayuda'}));

const FIELD_LABELS={descripcion:'descripción',fecha:'fecha',hora:'hora',monto:'importe',id:'número',producto:'producto',nombre:'nombre',cantidad:'cantidad',unidad:'unidad',precio:'precio',cotizacion:'cotización',categoria:'categoría',recuerdo:'recuerdo',termino:'término',frase:'expresión',objetivo:'acción',modulo:'módulo',url:'enlace',lugar:'lugar',accion:'acción',mensaje:'mensaje',pregunta:'pregunta',periodo:'período'};
const ACTIONS=catalog.filter(group=>group.id!=='interfaz').flatMap(group=>group.actions.filter(action=>action.availability==='Implementada'&&!String(action.command||'').startsWith('/interfaz ')).map(action=>{
 const natural=String(action.command||action.title).replace(/\{(\w+)\}/g,(_,field)=>'['+(FIELD_LABELS[field]||field)+']').replace(/\s+/g,' ').trim();
 const fields=(action.fields||[]).map(field=>FIELD_LABELS[field]||field);
 return {id:'action-'+action.id,value:natural,label:action.title,group:group.title,hint:fields.length?'Completá '+fields.join(', '):'',
  search:[action.title,action.command,...(action.intentExamples||[])].join(' ')};
}));

export const CHAT_AUTOCOMPLETE_ITEMS=[...HELP,...ACTIONS];

export function chatSuggestions(input,limit=5){
 const raw=String(input||''),query=normalize(raw);if(!query||raw.length>160||raw.includes('\n'))return [];
 const slash=raw.trimStart().startsWith('/'),tokens=query.split(' ').filter(Boolean);
 return CHAT_AUTOCOMPLETE_ITEMS.map(item=>{
  if(slash&&!item.value.startsWith('/'))return null;
  const value=normalize(item.value),haystack=normalize(item.value+' '+item.label+' '+(item.search||''));
  let score=Infinity;
  if(value===query)score=0;
  else if(value.startsWith(query))score=1+(value.length-query.length)/1000;
  else if(!slash&&query.length>=3&&tokens.every(token=>haystack.split(' ').some(word=>word.startsWith(token))))score=3+(haystack.indexOf(tokens[0])<0?1:haystack.indexOf(tokens[0])/1000);
  else if(!slash&&query.length>=4&&haystack.includes(query))score=5+haystack.indexOf(query)/1000;
  return Number.isFinite(score)?{...item,score}:null;
 }).filter(Boolean).sort((a,b)=>a.score-b.score||a.label.localeCompare(b.label,'es')).slice(0,limit);
}

