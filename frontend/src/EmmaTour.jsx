import {useEffect, useMemo, useRef, useState} from 'react';
import {EMMA_TOUR_CATEGORIES,findTourCategory} from './emma-tour-data.mjs';
import './emma-tour.css';

const fmt=(n,moneda='UYU')=>new Intl.NumberFormat('es-UY',{style:'currency',currency:moneda}).format(n);

function Preview({tipo}){
 const title={tarea:'Tarea',tareas:'Mis pendientes','tarea-ok':'Completada',gasto:'Movimiento',saldo:'Saldo de ejemplo',movimientos:'Movimientos de ejemplo','gasto-confirmar':'Revisar gasto',confirmacion:'Confirmación requerida',memoria:'Recuerdo de ejemplo',habilidad:'Habilidad pendiente','alias-confirmar':'Asociación propuesta',alias:'Expresión aprendida', 'modulo-propuesta':'Nuevo módulo',modulo:'Módulo Biblioteca',registro:'Registro de ejemplo', 'lista-vacia':'Compra mensual','lista-pendiente':'Compra mensual',cambio:'Cotización','compra-parcial':'Carrito de ejemplo','cierre-compra':'Cierre de compra',rutina:'Rutina ficticia',lugares:'Lugares guardados',playlist:'Acción sugerida',voz:'Interacción por voz'}[tipo];
 if(!title)return null;
 return <div className="et-preview" aria-label="Tarjeta visual de demostración">
   <div className="et-preview-head"><strong>{title}</strong><span>DEMO · NO GUARDADO</span></div>
   {tipo==='tarea'||tipo==='tareas'||tipo==='tarea-ok'?<div className="et-demo-line"><span>{tipo==='tarea-ok'?'☑':'□'} Estudiar matemáticas</span><small>{tipo==='tarea-ok'?'Finalizada':'Mañana · #1'}</small></div>:null}
   {['gasto','gasto-confirmar','saldo','movimientos'].includes(tipo)&&<>
     {tipo==='saldo'?<div className="et-preview-total">{fmt(5550)}</div>:<div className="et-demo-line"><span>Compras de comida</span><strong>−{fmt(450)}</strong></div>}
     {tipo==='movimientos'&&<div className="et-demo-line"><span>Ingreso de ejemplo</span><strong>+{fmt(6000)}</strong></div>}
     <small>Los importes son inventados para enseñar el flujo.</small>
   </>}
   {['lista-vacia','lista-pendiente','cambio','compra-parcial','cierre-compra'].includes(tipo)&&<>
     <div className="et-demo-line"><span>Leche · 2 unidades</span><small>{['compra-parcial','cierre-compra'].includes(tipo)?'✓ Recogidas · R$ 11,00':'Pendientes'}</small></div>
     <div className="et-demo-line"><span>Arroz · 1 unidad</span><small>Pendiente</small></div>
     {['cambio','compra-parcial','cierre-compra'].includes(tipo)&&<div className="et-demo-line"><span>1 R$</span><strong>{fmt(8.25)}</strong></div>}
     {['compra-parcial','cierre-compra'].includes(tipo)&&<div className="et-preview-total">Gastado: {fmt(90.75)} <small>R$ 11,00</small></div>}
     {tipo==='cierre-compra'&&<small>El gasto solo se registraría tras confirmar en el chat real.</small>}
   </>}
   {tipo==='memoria'&&<div className="et-demo-line"><span>Prefiero estudiar de tarde</span><small>Preferencia ficticia</small></div>}
   {tipo==='habilidad'&&<div className="et-demo-line"><span>Leer notificaciones importantes</span><small>Idea pendiente</small></div>}
   {['alias','alias-confirmar'].includes(tipo)&&<div className="et-demo-line"><span>«mi carrito»</span><strong>Consultar supermercado</strong></div>}
   {['modulo','modulo-propuesta','registro'].includes(tipo)&&<><div className="et-demo-line"><span>Biblioteca</span><small>Título · Persona · Fecha</small></div>{tipo==='registro'&&<div className="et-demo-line"><span>El principito</span><small>Ana · hoy</small></div>}</>}
   {tipo==='rutina'&&<div className="et-demo-line"><span>Martes</span><small>Estudiar después del trabajo</small></div>}
   {tipo==='lugares'&&<div className="et-demo-line"><span>Trabajo</span><small>Playlist al llegar</small></div>}
   {tipo==='playlist'&&<div className="et-demo-line"><span>Tu playlist de trabajo</span><small>EMMA pregunta antes de abrirla</small></div>}
   {tipo==='voz'&&<div className="et-demo-line"><span>Micrófono → transcripción → chat</span><small>No se graba audio durante el tour</small></div>}
   {tipo==='confirmacion'&&<div className="et-demo-line"><span>Confirmar · Corregir · Cancelar</span><small>En el tour no hace cambios</small></div>}
 </div>;
}

export default function EmmaTour({onClose,onUseExample,initialCategory=''}){
 const [category,setCategory]=useState(()=>findTourCategory(initialCategory)||'tareas');
 const [step,setStep]=useState(0);
 const [done,setDone]=useState([]);
 const [search,setSearch]=useState('');
 const [played,setPlayed]=useState([]);
 const [showIntro,setShowIntro]=useState(()=>!Boolean(findTourCategory(initialCategory)));
 const [visited,setVisited]=useState(()=>findTourCategory(initialCategory)?[findTourCategory(initialCategory)]:[]);
 const closeRef=useRef(null);
 const feedRef=useRef(null);
 const current=EMMA_TOUR_CATEGORIES.find(x=>x.id===category)||EMMA_TOUR_CATEGORIES[0];
 const ready=done.includes(step);
 const filtered=useMemo(()=>EMMA_TOUR_CATEGORIES.filter(x=>`${x.titulo} ${x.subtitulo} ${x.descripcion}`.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().includes(search.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase())),[search]);
 const exercise=current.pasos[step]||current.pasos[current.pasos.length-1];
 useEffect(()=>{closeRef.current?.focus();const onKey=e=>{if(e.key==='Escape')onClose();};window.addEventListener('keydown',onKey);return()=>window.removeEventListener('keydown',onKey);},[onClose]);
 useEffect(()=>{feedRef.current?.scrollTo({top:0,behavior:'smooth'});},[category,step]);
 function selectCategory(id){setCategory(id);setStep(0);setDone([]);setPlayed([]);setVisited(v=>v.includes(id)?v:[...v,id]);setShowIntro(false);}
 function play(){if(ready||!exercise)return;setDone(v=>[...v,step]);setPlayed(v=>[...v,{step,user:exercise.frase,assistant:exercise.respuesta,vista:exercise.vista||null}]);}
 function next(){if(step<current.pasos.length-1){setStep(v=>v+1);return;}const i=EMMA_TOUR_CATEGORIES.findIndex(c=>c.id===category);selectCategory(EMMA_TOUR_CATEGORIES[(i+1)%EMMA_TOUR_CATEGORIES.length].id);}
 function back(){if(step>0){setStep(v=>v-1);return;}setShowIntro(true);}
 function reset(){setStep(0);setDone([]);setPlayed([]);}
 return <div className="et-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}>
  <section className="et-window" role="dialog" aria-modal="true" aria-label="Recorrido interactivo de EMMA">
   <header className="et-header">
    <div className="et-logo" aria-hidden="true">🦊</div>
    <div className="et-header-text"><span className="et-header-kicker">CENTRO DE APRENDIZAJE</span><strong>Conocé a EMMA</strong><small>Practicá cada habilidad con ejemplos reales de uso</small></div>
    <span className="et-safe-mark">◈ Simulación segura</span>
    <button ref={closeRef} className="et-close" type="button" aria-label="Cerrar recorrido" onClick={onClose}>×</button>
   </header>
   <div className="et-banner" role="status"><span aria-hidden="true">◉</span> Modo práctica: no se consulta Qwen, no se envían mensajes y <strong>no se modifica tu base de datos.</strong></div>
   <div className="et-main">
    <aside className="et-sidebar" aria-label="Categorías de habilidades">
     <div className="et-sidebar-top"><strong>Explorar habilidades</strong><small>{EMMA_TOUR_CATEGORIES.length} áreas explicadas</small></div>
     <input className="et-search" type="search" aria-label="Buscar habilidad en la guía" placeholder="Buscar habilidad…" value={search} onChange={e=>setSearch(e.target.value)}/>
     <div className="et-category-list">{filtered.map(c=><button type="button" key={c.id} className={`et-category ${category===c.id?'active':''}`} onClick={()=>selectCategory(c.id)} aria-current={category===c.id?'step':undefined}><span className="et-category-icon">{c.icon}</span><span><strong>{c.titulo}</strong><small>{c.subtitulo}</small></span>{visited.includes(c.id)&&<span className="et-visited" aria-label="Visitada">✓</span>}</button>)}{filtered.length===0&&<p className="et-empty">No encontré esa categoría.</p>}</div>
    </aside>
    <section className="et-content">
     <div className="et-mobile-pick"><label htmlFor="et-topic">Elegí qué querés aprender</label><select id="et-topic" value={category} onChange={e=>selectCategory(e.target.value)}>{EMMA_TOUR_CATEGORIES.map(c=><option value={c.id} key={c.id}>{c.titulo}</option>)}</select></div>
     {showIntro?<div className="et-intro"><span className="et-pill">GUÍA PARA PRINCIPIANTES</span><h2>Aprendé usando EMMA, sin miedo a equivocarte.</h2><p>Vas a recorrer conversaciones simuladas: qué escribir, qué puede responder EMMA y cuándo tenés que confirmar. Podés practicar todas las categorías o elegir una.</p>
      <div className="et-feature-grid"><div><strong>01</strong><span>Elegí una habilidad</span><small>Explorá tareas, compras, memoria y más.</small></div><div><strong>02</strong><span>Simulá cada mensaje</span><small>Vas viendo el diálogo y los resultados.</small></div><div><strong>03</strong><span>Usala de verdad</span><small>Copiá el ejemplo al chat cuando quieras.</small></div></div>
      <button type="button" className="et-primary" onClick={()=>{setShowIntro(false);setVisited(v=>v.includes(category)?v:[...v,category]);}}>Comenzar recorrido <span aria-hidden="true">→</span></button>
      <p className="et-footnote">Los ejemplos usan importes, nombres y registros inventados. Si una capacidad requiere configuración o todavía está pendiente, la guía lo indica.</p>
     </div>:<>
      <div className="et-section-head"><div><span className="et-eyebrow">HABILIDAD {EMMA_TOUR_CATEGORIES.findIndex(x=>x.id===category)+1} DE {EMMA_TOUR_CATEGORIES.length}</span><h2><span aria-hidden="true">{current.icon}</span> {current.titulo}</h2><p>{current.descripcion}</p></div><span className={`et-status ${current.estado}`}>{current.estado==='pendiente'?'En desarrollo':current.estado==='condicional'?'Requiere configuración':'Función disponible'}</span></div>
      <div className="et-progress" aria-label={`Paso ${step+1} de ${current.pasos.length}`}><span style={{width:`${(step+(ready?1:0))/current.pasos.length*100}%`}}/></div>
      <div className="et-step-title"><div><span className="et-step-count">{String(step+1).padStart(2,'0')}</span><div><small>PASO {step+1} DE {current.pasos.length}</small><h3>{exercise.etiqueta}</h3></div></div><button type="button" className="et-link" onClick={reset}>Reiniciar práctica</button></div>
      <div className="et-chat" ref={feedRef} aria-live="polite">
       <div className="et-chat-info">Conversación ficticia de entrenamiento · no se envía nada</div>
       {played.filter(x=>x.step<=step).map((m,i)=><div className="et-demo-exchange" key={`${category}-${m.step}`}>
        <div className="et-bubble et-user"><strong>Vos</strong><p>{m.user}</p></div>
        <div className="et-bubble et-emma"><strong>🦊 EMMA · ejemplo</strong><p>{m.assistant}</p>{m.vista&&<Preview tipo={m.vista}/>}</div>
       </div>)}
       {!ready&&<div className="et-demo-hint">Tu turno: practicá cómo pedir <strong>{exercise.etiqueta.toLowerCase()}</strong>.</div>}
      </div>
      <div className="et-compose"><div className="et-compose-caption">{ready?'Paso completado':'Ejemplo para enviar en esta simulación'}</div><div className="et-compose-line"><div className="et-fake-input">{exercise.frase}</div><button type="button" className="et-primary" disabled={ready} onClick={play}>{ready?'Enviado ✓':'Simular envío ↗'}</button></div>
        <div className="et-compose-tools"><button type="button" className="et-secondary" onClick={()=>onUseExample(exercise.frase)} title="Solo coloca el ejemplo en el campo de mensaje, sin enviarlo">Usar ejemplo en el chat real</button><span>Este botón únicamente prepara el mensaje; no lo envía.</span></div>
      </div>
      <div className="et-navigation"><button type="button" className="et-secondary" onClick={back}>← {step===0?'Introducción':'Anterior'}</button><span>{step+1} / {current.pasos.length}</span><button type="button" className="et-primary" disabled={!ready} onClick={next}>{step===current.pasos.length-1?'Próxima habilidad →':'Siguiente paso →'}</button></div>
     </>}
    </section>
   </div>
  </section>
 </div>;
}
