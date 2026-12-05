import {useCallback, useEffect, useState} from 'react';
import './supermercado.css';

const dinero=(centavos,moneda)=>centavos===null||centavos===undefined?'Sin cotización':`${moneda==='BRL'?'R$':'$U'} ${new Intl.NumberFormat('es-UY',{minimumFractionDigits:2,maximumFractionDigits:2}).format(centavos/100)}`;
const mesAhora=()=>{
 const parts=new Intl.DateTimeFormat('en-US',{year:'numeric',month:'2-digit',timeZone:'America/Montevideo'}).formatToParts(new Date());
 return `${parts.find(x=>x.type==='year').value}-${parts.find(x=>x.type==='month').value}`;
};
async function api(url,method='GET',body){
 const res=await fetch(url,{method,cache:'no-store',headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 const data=await res.json().catch(()=>({}));
 if(!res.ok)throw new Error(data.error||`Error HTTP ${res.status}`);
 return data;
}
const UNIDADES=[['un','unidades'],['kg','kg'],['g','gramos'],['l','litros'],['ml','ml'],['paquete','paquetes']];
const formVacio={nombre:'',cantidad:'1',unidad:'un',precio_brl:''};
export default function SupermercadoPanel({onClose}){
 const [listas,setListas]=useState([]);
 const [actual,setActual]=useState(null);
 const [periodo,setPeriodo]=useState(mesAhora);
 const [cambio,setCambio]=useState('');
 const [form,setForm]=useState(formVacio);
 const [editando,setEditando]=useState(null);
 const [busy,setBusy]=useState(false);
 const [loading,setLoading]=useState(true);
 const [error,setError]=useState('');
 const [aviso,setAviso]=useState('');
 const cerrado=actual?.lista?.estado==='finalizada';
 const id=actual?.lista?.id;
 const t=actual?.totales;
 const recogidos=actual?.items.filter(x=>x.recogido)||[];
 const pendientes=actual?.items.filter(x=>!x.recogido)||[];
 const fetchListas=useCallback(async()=>{const r=await api('/api/supermercado/listas');setListas(r.items);return r.items;},[]);
 useEffect(()=>{let activo=true;(async()=>{try{
   const r=await api('/api/supermercado/listas');if(!activo)return;
   setListas(r.items);const sel=r.items.find(x=>x.periodo===mesAhora())||r.items[0];
   if(sel){const d=await api(`/api/supermercado/listas/${sel.id}`);if(activo){setActual(d);setPeriodo(sel.periodo);setCambio(d.lista.cambio_uyu_por_brl===null?'':String(d.lista.cambio_uyu_por_brl).replace('.',','));}}
 }catch(e){if(activo)setError(e.message)}finally{if(activo)setLoading(false)}})();return()=>{activo=false};},[]);
 async function ejecutar(fn){if(busy)return;setBusy(true);setError('');setAviso('');try{await fn();}catch(e){setError(e.message)}finally{setBusy(false)}}
 function sincronizar(r){setActual(r);setCambio(r.lista.cambio_uyu_por_brl===null?'':String(r.lista.cambio_uyu_por_brl).replace('.',','));}
 async function guardarCambio(e){e.preventDefault();await ejecutar(async()=>{const r=await api(`/api/supermercado/listas/${id}/cambio`,'PUT',{cambio_uyu_por_brl:cambio});sincronizar(r);setAviso('Cotización guardada. Los totales en pesos se actualizaron.');});}
 async function mostrarLista(lista){await ejecutar(async()=>{const r=await api(`/api/supermercado/listas/${lista.id}`);sincronizar(r);setPeriodo(lista.periodo);setEditando(null);setForm(formVacio);});}
 async function abrirMes(){await ejecutar(async()=>{const r=await api('/api/supermercado/listas','POST',{periodo});sincronizar(r);await fetchListas();setEditando(null);setForm(formVacio);setAviso('Lista mensual abierta.');});}
 async function guardarProducto(e){e.preventDefault();await ejecutar(async()=>{
  const url=`/api/supermercado/listas/${id}/items`+(editando?`/${editando}`:'');
  const r=await api(url,editando?'PUT':'POST',form);sincronizar(r);setForm(formVacio);setEditando(null);setAviso(editando?'Producto actualizado.':'Producto agregado.');
 });}
 function iniciarEdicion(item){setEditando(item.id);setForm({nombre:item.nombre,cantidad:String(item.cantidad).replace('.',','),unidad:item.unidad,precio_brl:item.precio_brl===null?'':String(item.precio_brl).replace('.',',')});}
 async function cambiarEstado(item){await ejecutar(async()=>{const r=await api(`/api/supermercado/listas/${id}/items/${item.id}/recogido`,'PATCH',{recogido:!item.recogido});sincronizar(r);});}
 async function quitar(item){if(!window.confirm(`¿Archivar «${item.nombre}»? No se elimina físicamente de SQLite.`))return;
  await ejecutar(async()=>{const r=await api(`/api/supermercado/listas/${id}/items/${item.id}`,'DELETE');sincronizar(r);setAviso('Producto archivado.');});}
 async function finalizar(){const {recogidos,pendientes,recogido_brl_centavos,recogido_uyu_centavos}=t;
  if(!window.confirm(`¿Finalizar esta compra?\n\n${recogidos} recogidos · ${pendientes} pendientes\n${dinero(recogido_brl_centavos,'BRL')} = ${dinero(recogido_uyu_centavos,'UYU')}\n\nSe registrará UN gasto en Finanzas. Los pendientes no se cobrarán. No podrás editar esta lista después.`))return;
  await ejecutar(async()=>{const r=await api(`/api/supermercado/listas/${id}/finalizar`,'POST',{confirmar:true});sincronizar(r);await fetchListas();setAviso(r.ya_finalizada?'La compra ya estaba finalizada; no se duplicó el gasto.':'Compra finalizada. El gasto quedó registrado en Finanzas.');});}
 const grupo=(items,titulo,icono)=><section className="sm-group"><h3>{icono} {titulo} <small>({items.length})</small></h3>{items.length===0?<p className="sm-muted">No hay productos en este grupo.</p>:items.map(item=><article className="sm-item" key={item.id}>
   <label className="sm-check"><input aria-label={`Marcar ${item.nombre} como ${item.recogido?'pendiente':'recogido'}`} type="checkbox" checked={Boolean(item.recogido)} disabled={busy||cerrado} onChange={()=>cambiarEstado(item)}/><span className="sm-item-name">{item.nombre}</span></label>
   <span className="sm-muted">{item.cantidad} {item.unidad} × {item.precio_brl_centavos===null?'precio pendiente':dinero(item.precio_brl_centavos,'BRL')}</span>
   <strong>{item.total_brl_centavos===null?'—':dinero(item.total_brl_centavos,'BRL')}</strong>
   {!cerrado&&<div className="sm-actions"><button disabled={busy} onClick={()=>iniciarEdicion(item)}>Editar</button><button disabled={busy} onClick={()=>quitar(item)}>Archivar</button></div>}
  </article>)}</section>;
 return <div className="sm-overlay" role="dialog" aria-modal="true" aria-label="Supermercado de EMMA"><section className="sm-panel">
  <header className="sm-head"><div><h2>🛒 Supermercado</h2><p>Listas mensuales · R$ → pesos uruguayos</p></div><button className="sm-close" aria-label="Cerrar supermercado" onClick={onClose}>✕</button></header>
  {error&&<div role="alert" className="sm-error">{error}</div>}{aviso&&<div role="status" className="sm-info">{aviso}</div>}
  <div className="sm-month"><label>Mes <input type="month" value={periodo} onChange={e=>setPeriodo(e.target.value)}/></label><button disabled={busy||!periodo} onClick={abrirMes}>Crear / abrir mes</button></div>
  {listas.length>0&&<div className="sm-months"><span>Listas:</span>{listas.map(l=><button key={l.id} className={l.id===id?'sm-selected':''} onClick={()=>mostrarLista(l)} disabled={busy}>{l.periodo} {l.estado==='finalizada'?'✓':''}</button>)}</div>}
  {loading?<p>Cargando…</p>:!actual?<p className="sm-muted">Elegí el mes y pulsá «Crear / abrir mes» para empezar.</p>:<>
   <div className="sm-subtitle"><h3>Lista {actual.lista.periodo}</h3><span>{cerrado?'Finalizada · solo lectura':'En curso'}</span></div>
   {!cerrado&&<form className="sm-rate" onSubmit={guardarCambio}><label><strong>Cotización de tu compra</strong><small>¿Cuántos pesos uruguayos cuesta 1 real (R$)?</small><input type="text" inputMode="decimal" placeholder="Ej. 8,15" value={cambio} onChange={e=>setCambio(e.target.value)} required /></label><button disabled={busy||!cambio.trim()} type="submit">Guardar cambio</button></form>}
   {cerrado&&<p className="sm-muted">Cotización utilizada: 1 R$ = {actual.lista.cambio_uyu_por_brl} UYU · Movimiento financiero #{actual.lista.movimiento_id}</p>}
   <div className="sm-totals"><div><small>Gastado hasta ahora · recogidos</small><strong>{dinero(t.recogido_uyu_centavos,'UYU')}</strong><span>{dinero(t.recogido_brl_centavos,'BRL')}</span></div><div><small>Estimación · productos con precio</small><strong>{dinero(t.presupuestado_uyu_centavos,'UYU')}</strong><span>{dinero(t.presupuestado_brl_centavos,'BRL')}</span></div></div>
   <div className="sm-counts"><span>{t.recogidos} recogidos</span><span>{t.pendientes} pendientes</span><span>{t.sin_precio} sin precio</span></div>
   {!cerrado&&<form className="sm-add" onSubmit={guardarProducto}><h3>{editando?'Editar producto':'Agregar producto'}</h3><label>Producto<input required maxLength="160" value={form.nombre} onChange={e=>setForm({...form,nombre:e.target.value})} placeholder="Ej. arroz"/></label><div className="sm-fields"><label>Cantidad<input required type="text" inputMode="decimal" value={form.cantidad} onChange={e=>setForm({...form,cantidad:e.target.value})}/></label><label>Unidad<select value={form.unidad} onChange={e=>setForm({...form,unidad:e.target.value})}>{UNIDADES.map(([v,n])=><option value={v} key={v}>{n}</option>)}</select></label><label>Precio unitario R$<input type="text" inputMode="decimal" value={form.precio_brl} onChange={e=>setForm({...form,precio_brl:e.target.value})} placeholder="Opcional al crear"/></label></div><div className="sm-actions"><button disabled={busy} type="submit">{editando?'Guardar cambios':'+ Agregar producto'}</button>{editando&&<button type="button" onClick={()=>{setEditando(null);setForm(formVacio)}}>Cancelar edición</button>}</div></form>}
   {grupo(pendientes,'Pendientes','○')}{grupo(recogidos,'Recogidos','✓')}
   {!cerrado&&<div className="sm-finish"><p>Al finalizar se registrará en Finanzas un único gasto en UYU, tomando solo productos recogidos. La operación no puede deshacerse desde este panel.</p><button disabled={busy||!t.recogidos||!t.recogido_uyu_centavos} onClick={finalizar}>Finalizar compra y registrar gasto</button></div>}
   {cerrado&&<p className="sm-finished">✓ Esta compra quedó registrada en Finanzas. El total histórico no cambia.</p>}
  </>}
  <div className="sm-footer"><button onClick={onClose}>Cerrar</button></div>
 </section></div>;
}
