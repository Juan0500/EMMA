import { useState } from 'react';
import './guia-acciones.css';
const TITULOS = { consultar_tareas:'ver las tareas pendientes', consultar_tareas_completadas:'ver las tareas completadas',
  completar_tarea:'completar una tarea', crear_tarea:'crear una tarea', consultar_saldo:'consultar tu saldo',
  consultar_movimientos:'ver movimientos', gasto:'registrar un gasto', ingreso:'registrar un ingreso' };

export default function GuiaAcciones({ view, onElegir, disabled = false }) {
  const [id, setId] = useState('');
  const [descripcion, setDescripcion] = useState('');
  const [monto, setMonto] = useState('');
  const [frase, setFrase] = useState(view?.frase || '');
  if (!view || view.kind !== 'guia') return null;
  const enviar = (op, tipo, datos, expresion) => onElegir?.({ id:view.id, op, tipo, datos, ...(expresion !== undefined ? {frase:expresion} : {}) });
  const opcion = (view.opciones || []).find(x => x.id === view.accion);
  return <section className="emma-guia" aria-label="Aclaración dentro del chat">
    <div className="emma-guia-encabezado"><strong>{view.etapa === 'oferta' ? '¿Qué palabras querés enseñarme?' : view.etapa === 'datos' ? 'Me falta un dato' : view.etapa === 'lista' ? 'Elegí lo que querés hacer' : '¿A qué te referías?'}</strong>
    <small>Primero te pregunto, no voy a adivinar acciones.</small></div>
    {view.etapa === 'destino' && <div className="emma-guia-grid"><button type="button" disabled={disabled} onClick={() => enviar('local')}>Usar una habilidad de EMMA</button><button type="button" disabled={disabled} onClick={() => enviar('modelo')}>Consultar a Qwen</button></div>}
    {view.etapa === 'lista' && <div className="emma-guia-grid">{(view.opciones || []).map(a => <button type="button" key={a.id} disabled={disabled} onClick={() => enviar('accion', a.id)}>{a.titulo}</button>)}</div>}
    {view.etapa === 'datos' && <form className="emma-guia-form" onSubmit={e => {e.preventDefault();enviar('ejecutar',view.accion,{id,descripcion,monto});}}>
      <strong>{opcion?.titulo}</strong>
      {opcion?.campo === 'id' && <label>Número de tarea<input type="number" min="1" max="9999999" step="1" value={id} onChange={e => setId(e.target.value)} required /></label>}
      {opcion?.campo === 'descripcion' && <label>¿Qué tarea querés crear?<input maxLength={130} value={descripcion} onChange={e => setDescripcion(e.target.value)} required /></label>}
      {opcion?.campo === 'movimiento' && <><label>Importe en pesos<input inputMode="decimal" value={monto} onChange={e => setMonto(e.target.value)} required /></label><label>Descripción<input maxLength={100} value={descripcion} onChange={e => setDescripcion(e.target.value)} required /></label></>}
      <button type="submit" disabled={disabled}>Continuar y revisar</button>
    </form>}
    {view.etapa === 'oferta' && <div className="emma-guia-oferta">
      <p>Acabamos de usar la habilidad <strong>{TITULOS[view.accion] || opcion?.titulo || 'elegida'}</strong>.</p>
      <p>¿Querés enseñarme que estas palabras significan esa acción? No se guardarán los datos concretos que completaste.</p>
      <label>Expresión que querés enseñarme<input maxLength={140} value={frase} onChange={e => setFrase(e.target.value)} placeholder="Ej.: nueva task" autoComplete="off" /></label>
      <small>Podés corregirla: «neva task» → «nueva task». Guardaré solo la expresión y la habilidad, nunca la descripción, monto o fecha.</small>
      <div className="emma-guia-grid"><button type="button" disabled={disabled || !frase.trim()} onClick={() => enviar('aprender', undefined, undefined, frase)}>Sí, aprender esta expresión</button><button type="button" disabled={disabled} onClick={() => enviar('omitir')}>No aprender</button></div>
    </div>}
    {view.etapa !== 'oferta' && <button type="button" className="emma-guia-cancelar" disabled={disabled} onClick={() => enviar('cancelar')}>Cancelar aclaración</button>}
  </section>;
}
