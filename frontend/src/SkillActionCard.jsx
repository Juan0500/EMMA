import {useState} from 'react';
const labels={id:'Número del registro',descripcion:'Descripción',fecha:'Fecha (mañana, AAAA-MM-DD o sin fecha)',hora:'Hora (HH:MM o sin hora)',monto:'Importe en pesos',producto:'Producto',nombre:'Nombre',cantidad:'Cantidad',unidad:'Unidad (un, kg, g, l, ml, paquete)',precio:'Precio unitario en R$',cotizacion:'Pesos uruguayos por 1 R$',recuerdo:'Recuerdo (por ejemplo: mate es una bebida)',termino:'Palabra o recuerdo',frase:'Expresión',objetivo:'Acción que significa',modulo:'Nombre del módulo',url:'Enlace HTTPS',lugar:'Lugar',accion:'Acción de llegada',mensaje:'Mensaje',pregunta:'Pregunta'};
export default function SkillActionCard({view,onCommand,disabled}){
 const [values,setValues]=useState(view.values||{});
 if(view.kind==='skill_picker')return <section className="skill-form"><strong>Elegí una acción</strong>{view.groups.map(g=><details key={g.id} open={view.groups.length===1}><summary>{g.title}</summary><div className="skill-actions">{g.actions.map(a=><button key={a.id} disabled={disabled} onClick={()=>onCommand('/accion '+a.id)}>{a.title}</button>)}</div></details>)}<button disabled={disabled} onClick={()=>onCommand('/ayuda')}>Ver guía completa</button></section>;
 const a=view.action;
 return <form className="skill-form" onSubmit={e=>{e.preventDefault();onCommand('/accion '+a.id+' '+JSON.stringify(values));}}>
 <strong>{a.title}</strong>{view.suggested&&<p>¿Es esta la acción que querías? Podés continuar o elegir otra. Al completar la operación te preguntaré si querés aprender esta expresión.</p>}<small>Completá los datos. Las operaciones conservan sus validaciones y confirmaciones.</small>
 {a.fields.map(f=><label key={f}>{labels[f]||f}<input required maxLength={300} value={values[f]||''} placeholder={a.sample[f]} inputMode={['monto','cantidad','precio','cotizacion','id'].includes(f)?'decimal':undefined} onChange={e=>setValues({...values,[f]:e.target.value})}/></label>)}
 <div className="skill-actions"><button type="submit" disabled={disabled}>{a.fields.length?'Continuar y revisar':'Ejecutar acción'}</button><button type="button" disabled={disabled} onClick={()=>onCommand('/opciones '+(a.group||a.skill||''))}>Elegir otra acción</button></div></form>;
}
export function SkillLearning({offer,onLearn,disabled}){
 const [phrase,setPhrase]=useState(offer.phrase||'');
 const [hidden,setHidden]=useState(false);
 if(hidden)return null;
 return <form className="skill-form" onSubmit={async e=>{e.preventDefault();if(await onLearn(offer.action,phrase))setHidden(true);}}>
 <strong>¿Confirmás que recuerde esta forma de pedirlo?</strong>{offer.title&&<p>Acción: {offer.title}</p>}<small>Guardá solo las palabras de la acción, sin nombres, montos, fechas ni otros datos. Aprenderé la expresión dentro de esta habilidad.</small>
 <label>Expresión<input maxLength={100} required value={phrase} onChange={e=>setPhrase(e.target.value)}/></label><div className="skill-actions"><button disabled={disabled}>Confirmar y aprender expresión</button><button type="button" disabled={disabled} onClick={()=>setHidden(true)}>Ahora no</button></div></form>;
}

