import React from 'react';
import './chat-skills-card.css';
const dinero=(c,moneda='BRL')=>new Intl.NumberFormat('es-UY',{style:'currency',currency:moneda,minimumFractionDigits:2}).format((Number(c)||0)/100);
export default function ChatSkillsCard({view,onCommand,disabled=false}){
 if(!view||typeof view!=='object')return null;
 if(view.kind==='guia_chat'){
  const indice=view.modo!=='paso',grupos=Array.isArray(view.grupos)?view.grupos:[],grupo=grupos[0];
  return <section className="emma-conversation-card emma-help-tour" aria-label="Recorrido guiado de EMMA">
   <header><strong>🦊 /ayuda · Guía de EMMA</strong><small>{indice?'Índice de habilidades':`Paso ${view.paso} de ${view.total}`}</small></header>
   {indice?<>
    <p className="emma-conversation-note">Todas las funciones se piden por chat. Elegí un tema para aprender qué hace y qué frase usar; después recorré la guía paso a paso.</p>
    <div className="emma-help-index">{grupos.map((g,i)=><button type="button" key={g.id} disabled={disabled} onClick={()=>onCommand(`/ayuda ${i+1}`)}><strong>{i+1}. {g.titulo}</strong><span>{g.resumen}</span></button>)}</div>
    <div className="emma-help-controls"><button type="button" disabled={disabled} onClick={()=>onCommand('/ayuda 1')}>Empezar recorrido →</button></div>
   </>:<>
    <h3>{grupo?.titulo}</h3><p>{grupo?.resumen}</p>
    <div className="emma-help-how"><strong>Cómo funciona</strong><p>{grupo?.funcionamiento}</p></div>
    <strong>Ejemplos de cómo pedírmelo</strong>
    <div className="emma-help-examples">{(grupo?.acciones||[]).map((a,i)=><div key={i} className="emma-help-example"><span>{a.titulo}</span><code>{a.ejemplo||a.mensaje}</code><button type="button" disabled={disabled} title="Preparar esta acción con sus datos" onClick={()=>onCommand(a.mensaje)}>Preparar acción</button></div>)}</div>
    <div className="emma-help-controls"><button type="button" disabled={disabled} onClick={()=>onCommand('/ayuda anterior')} aria-label="Paso anterior">← Anterior</button><button type="button" disabled={disabled} onClick={()=>onCommand('/ayuda')}>Índice</button><button type="button" disabled={disabled} onClick={()=>onCommand('/ayuda siguiente')} aria-label="Siguiente paso">Siguiente →</button></div>
   </>}
  </section>;
 }
 if(view.kind==='supermercado_chat'){
  const t=view.totales||{},lista=view.lista||{},items=Array.isArray(view.items)?view.items:[];
  return <section className="emma-conversation-card" aria-label="Resumen de compras">
   <header><strong>🛒 Compra {lista.periodo}</strong><small>{lista.estado==='finalizada'?'Finalizada':'En curso'}</small></header>
   <div className="emma-conversation-totals"><div><small>Recogidos</small><strong>{dinero(t.recogido_uyu_centavos,'UYU')}</strong><span>{dinero(t.recogido_brl_centavos)}</span></div><div><small>Estimación</small><strong>{dinero(t.presupuestado_uyu_centavos,'UYU')}</strong><span>{dinero(t.presupuestado_brl_centavos)}</span></div></div>
   <p className="emma-conversation-note">{t.recogidos||0} recogidos · {t.pendientes||0} pendientes · Cambio: {lista.cambio_uyu_por_brl??'sin configurar'} UYU por real</p>
   <div className="emma-conversation-items">
     {items.slice(0,15).map(x=><div className="emma-conversation-item" key={x.id}>
       <div><span>{x.recogido?'✓':'○'} {x.nombre} <small>#{x.id}</small></span><small>{x.cantidad} {x.unidad} · {x.precio_brl_centavos===null?'sin precio':dinero(x.precio_brl_centavos)}</small></div>
       {lista.estado==='abierta'&&<div className="product-actions"><button disabled={disabled} onClick={()=>onCommand('/formulario compra_editar '+JSON.stringify({id:String(x.id),nombre:x.nombre,cantidad:String(x.cantidad),unidad:x.unidad,precio:String(x.precio_brl??'')}))}>Editar</button><button disabled={disabled} onClick={()=>onCommand('/accion compra_eliminar '+JSON.stringify({id:String(x.id)}))}>Eliminar</button></div>}
       {!x.recogido&&lista.estado==='abierta'&&<button disabled={disabled} type="button" onClick={()=>onCommand(`Ya agarré producto #${x.id}`)}>Recogido</button>}
       {x.recogido&&lista.estado==='abierta'&&<button disabled={disabled} type="button" onClick={()=>onCommand(`Devolvé producto #${x.id}`)}>Pendiente</button>}
     </div>)}
     {items.length>15&&<small>Mostrando 15 de {items.length}. Pedile a EMMA el producto que querés modificar.</small>}
   </div>
   {lista.estado==='abierta'&&<div className="emma-conversation-actions"><button disabled={disabled} onClick={()=>onCommand('Cuánto llevo gastado en supermercado')}>Actualizar</button><button disabled={disabled||!t.recogidos||!t.recogido_uyu_centavos} onClick={()=>onCommand('Finalizar compra del supermercado')}>Finalizar compra</button></div>}
  </section>;
 }
 if(view.kind==='modulos_chat')return <section className="emma-conversation-card" aria-label="Módulos creados"><strong>Mis módulos</strong><div className="emma-conversation-items">{(view.items||[]).map(x=><button key={x.id} disabled={disabled} onClick={()=>onCommand(`Mostrame registros del módulo ${x.nombre}`)}>{x.nombre} · {x.campos?.length||0} campos</button>)}</div></section>;
 if(view.kind==='registros_chat')return <section className="emma-conversation-card" aria-label="Registros del módulo"><strong>📂 {view.modulo?.nombre}</strong><p className="emma-conversation-note">Para crear o editar, escribile a EMMA. Estos botones solo envían mensajes al chat.</p><div className="emma-conversation-items">{(view.items||[]).slice(0,15).map((x,i)=><div className="emma-conversation-item" key={x.id}><div><strong>Registro #{i+1}</strong><small>{Object.entries(x.datos||{}).map(([k,v])=>`${k}: ${String(v)}`).join(' · ').slice(0,240)}</small></div><button disabled={disabled} onClick={()=>onCommand(`Editar registro #${i+1} del módulo ${view.modulo.nombre}`)}>Editar</button></div>)}</div><div className="emma-conversation-actions"><button disabled={disabled} onClick={()=>onCommand(`Agregar registro al módulo ${view.modulo.nombre}`)}>Agregar registro</button></div></section>;
 if(view.kind==='lugares_chat')return <section className="emma-conversation-card"><strong>Mis lugares</strong><div className="emma-conversation-items">{(view.items||[]).map(x=><div key={x.id} className="emma-conversation-item"><div><strong>{x.nombre}</strong><small>{x.mensaje||'Sin mensaje'}</small></div></div>)}</div></section>;
 return null;
}
