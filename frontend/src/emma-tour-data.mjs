import catalog from '../../backend/skill-catalog.json' with {type:'json'};
const command=a=>'/accion '+a.id+' '+JSON.stringify(a.sample);
export const EMMA_TOUR_CATEGORIES=catalog.map(g=>({
 id:g.id,icon:'🦊',titulo:g.title,subtitulo:'Demostración con funciones reales',estado:'disponible',
 descripcion:g.description+' Los ejemplos usan una base temporal separada. Revisá y confirmá las propuestas antes de avanzar.',
 pasos:g.actions.map(a=>({etiqueta:a.title,frase:a.command.startsWith('/interfaz')?a.title:a.command.replace(/\{(\w+)\}/g,(_,k)=>a.sample[k]),interfaceCommand:a.command,command:command(a),action:a.id,ui:a.command.startsWith('/interfaz')&&!['perfil_conocer','rutina_ensenar','prioridades'].includes(a.id),blocked:g.id==='documentos',respuesta:'Se mostrará el resultado real de esta acción.'}))
}));
const shop=EMMA_TOUR_CATEGORIES.find(g=>g.id==='supermercado');
const step=(action,values,label)=>{const a=catalog.flatMap(g=>g.actions).find(a=>a.id===action);return {etiqueta:label||a.title,frase:a.command.replace(/\{(\w+)\}/g,(_,k)=>values[k]),command:'/accion '+a.id+' '+JSON.stringify(values),action};};
shop.pasos=[
 shop.pasos[0],shop.pasos[1],
 step('compra_agregar',{cantidad:'1',unidad:'un',producto:'pan',precio:'3'},'Agregar otro producto'),
 shop.pasos.find(s=>s.action==='compra_cambio'),shop.pasos.find(s=>s.action==='compra_editar'),
 shop.pasos.find(s=>s.action==='compra_recoger'),shop.pasos.find(s=>s.action==='compra_devolver'),
 step('compra_recoger',{id:'1'},'Volver a marcar la leche recogida'),
 step('compra_eliminar',{id:'2'},'Eliminar el pan y confirmar'),
 shop.pasos.find(s=>s.action==='compra_listar'),shop.pasos.find(s=>s.action==='compra_finalizar')
];
const follow=(etiqueta,frase)=>({etiqueta,frase,command:frase,followup:true});
const modules=EMMA_TOUR_CATEGORIES.find(g=>g.id==='modulos');
modules.pasos=modules.pasos.flatMap(p=>p.action==='modulo_agregar'?[p,follow('Completar los campos y confirmar','Nombre: El principito; Notas: Prestado a un compañero')]:p.action==='modulo_editar'?[p,follow('Corregir los campos y confirmar','Notas: Devuelto durante la exposición')]:[p]);
const finance=EMMA_TOUR_CATEGORIES.find(g=>g.id==='finanzas');
finance.pasos=finance.pasos.flatMap(p=>p.action==='editar_movimiento'?[p,follow('Verificar el movimiento seleccionado','Sí, es este'),follow('Corregir la descripción y confirmar','Descripción: Trabajo de demostración corregido')]:[p]);
const learning=EMMA_TOUR_CATEGORIES.find(g=>g.id==='aprendizaje');
learning.pasos.push(step('crear_tarea',{descripcion:'Probar expresiones conversacionales',fecha:'mañana',hora:'18:00'},'Crear una tarea para probar el aprendizaje y confirmar'),step('consultar_tareas',{},'Entrar en el contexto de Organización'),{etiqueta:'Probar una expresión y aclarar la acción',frase:'dalo por listo',command:'dalo por listo',respuesta:'Qwen propone una acción. Podés corregirla con Elegir otra acción, completar el número de tarea y confirmar. Después usá Aprender expresión.'});

export const EMMA_TOUR_IDS=EMMA_TOUR_CATEGORIES.map(g=>g.id);
export function findTourCategory(query=''){
 const q=String(query).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 if(/^[1-9]\d*$/.test(q))return EMMA_TOUR_CATEGORIES[Number(q)-1]?.id||'';
 const aliases={organizacion:'tareas',tarea:'tareas',gasto:'finanzas',ingresos:'finanzas',compra:'supermercado',carrito:'supermercado',recuerdos:'memoria',rutina:'perfil',sinonimos:'aprendizaje',expresiones:'aprendizaje',modulo:'modulos',playlist:'musica',musica:'musica',qwen:'conversacion',hablar:'voz',gestor:'finanzas',integraciones:'habilidades',datos:'finanzas'};
 return EMMA_TOUR_CATEGORIES.find(g=>g.id===(aliases[q]||q)||g.titulo.toLowerCase()===q)?.id||'';
}

