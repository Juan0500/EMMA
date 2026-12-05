import {useEffect, useState} from "react";
import "./rutina-panel.css";

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const TIPOS = [
  ["trabajo", "Trabajo"], ["estudio", "Estudio"], ["traslado", "Traslado"],
  ["descanso", "Descanso / sueño"], ["compromiso", "Otro compromiso"],
  ["libre", "Tiempo libre confirmado"]
];
const VACIO={tipo:"trabajo",descripcion:"",inicio:"08:00",fin:"09:00"};
function tiempo(t){const x=/^(\d{2}):(\d{2})$/.exec(t||"");return x?Number(x[1])*60+Number(x[2]):NaN;}
const orden=(a,b)=>a.dia-b.dia||a.inicio.localeCompare(b.inicio);
function verificar(bloques) {
  const lista=[...bloques].sort(orden);
  for(let i=1;i<lista.length;i++){
    const a=lista[i-1],b=lista[i];
    if(a.dia===b.dia&&tiempo(a.fin)>tiempo(b.inicio))return `Hay horarios superpuestos el ${DIAS[a.dia]} (${a.inicio}–${a.fin} y ${b.inicio}–${b.fin}).`;
  }
  return "";
}
export default function RutinaPanel({active}) {
  const [bloques,setBloques]=useState([]);
  const [dias,setDias]=useState([0,1,2,3,4]);
  const [nuevo,setNuevo]=useState(VACIO);
  const [cargando,setCargando]=useState(false);
  const [guardando,setGuardando]=useState(false);
  const [editado,setEditado]=useState(false);
  const [error,setError]=useState("");
  const [estado,setEstado]=useState("");
  useEffect(()=>{
    if(!active)return;
    let vivo=true;
    setCargando(true);setError("");setEstado("");
    fetch("/api/routine",{cache:"no-store"}).then(r=>r.ok?r.json():Promise.reject(new Error(`HTTP ${r.status}`)))
      .then(data=>{if(vivo){setBloques(Array.isArray(data.bloques)?data.bloques:[]);setEditado(false);}})
      .catch(err=>{if(vivo)setError(`No se pudo cargar la agenda: ${err.message}`);})
      .finally(()=>{if(vivo)setCargando(false);});
    return()=>{vivo=false;};
  },[active]);
  const disponibles=bloques.filter(b=>b.tipo==="libre").length;
  function agregar(){
    setError("");setEstado("");
    if(!dias.length){setError("Elegí al menos un día.");return;}
    if(!nuevo.inicio||!nuevo.fin||tiempo(nuevo.fin)<=tiempo(nuevo.inicio)){
      setError("La hora de fin debe ser posterior a la de inicio. Para horarios nocturnos, dividí el bloque en dos días.");return;
    }
    const adicionales=dias.map(dia=>({dia,...nuevo,descripcion:nuevo.descripcion.trim()}));
    if(bloques.length+adicionales.length>90){setError("La agenda admite hasta 90 bloques.");return;}
    const siguiente=[...bloques,...adicionales].sort(orden), fallo=verificar(siguiente);
    if(fallo){setError(fallo);return;}
    setBloques(siguiente);setEditado(true);setEstado("");
    setNuevo(v=>({...v,descripcion:""}));
  }
  async function guardar(){
    setError("");setEstado("");
    const fallo=verificar(bloques);if(fallo){setError(fallo);return;}
    setGuardando(true);
    try {
      const r=await fetch("/api/routine",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({bloques})});
      const data=await r.json().catch(()=>({}));
      if(!r.ok)throw new Error(data.error||`HTTP ${r.status}`);
      setBloques(data.bloques||[]);setEditado(false);
      setEstado("Rutina guardada. EMMA usará estos bloques para conocer tus compromisos y tu disponibilidad real.");
    }catch(e){setError(`No se guardó la rutina: ${e.message}`);}
    finally{setGuardando(false);}
  }
  return <div className="emma-rutina" aria-label="Rutina semanal estructurada">
    <div className="emma-rutina-title">
      <h4>Mi semana, por horarios</h4>
      <p>Primero registrá lo que ocupa tu tiempo. Agregá tus espacios realmente libres por separado: EMMA no supondrá que una franja vacía está disponible.</p>
    </div>
    <div className="emma-rutina-editor">
      <label>Actividad<select value={nuevo.tipo} onChange={e=>setNuevo(v=>({...v,tipo:e.target.value}))}>
        {TIPOS.map(([id,nombre])=><option key={id} value={id}>{nombre}</option>)}
      </select></label>
      <label>Detalle (opcional)<input maxLength={90} value={nuevo.descripcion} onChange={e=>setNuevo(v=>({...v,descripcion:e.target.value}))} placeholder="Ej.: facultad, oficina, ómnibus" /></label>
      <fieldset className="emma-rutina-dias"><legend>Días de la semana</legend><div>
        {DIAS.map((nombre,i)=><label key={nombre} className={dias.includes(i)?"selected":""}><input type="checkbox" checked={dias.includes(i)} onChange={e=>setDias(d=>e.target.checked?[...d,i].sort():d.filter(n=>n!==i))} />{nombre}</label>)}
      </div></fieldset>
      <div className="emma-rutina-hours"><label>Desde<input type="time" value={nuevo.inicio} onChange={e=>setNuevo(v=>({...v,inicio:e.target.value}))} /></label>
        <label>Hasta<input type="time" value={nuevo.fin} onChange={e=>setNuevo(v=>({...v,fin:e.target.value}))} /></label></div>
      <button type="button" onClick={agregar} disabled={cargando||guardando}>Añadir a mi semana</button>
    </div>
    <div className="emma-rutina-list">
      <strong>Agenda semanal ({bloques.length} bloques)</strong>
      {cargando?<p>Cargando horarios…</p>:bloques.length===0?<p>No hay horarios registrados todavía.</p>:
        <div className="emma-rutina-items">{bloques.map((b,i)=><div className="emma-rutina-item" key={`${b.dia}-${b.inicio}-${b.fin}-${i}`}>
          <div><strong>{DIAS[b.dia]} · {b.inicio}–{b.fin}</strong><small>{TIPOS.find(t=>t[0]===b.tipo)?.[1]||b.tipo}{b.descripcion?` · ${b.descripcion}`:""}</small></div>
          <button type="button" className="emma-rutina-remove" onClick={()=>{setBloques(v=>v.filter((_,j)=>j!==i));setEditado(true);setEstado("");}} disabled={guardando} aria-label={`Quitar bloque ${DIAS[b.dia]} de ${b.inicio} a ${b.fin}`}>Quitar</button>
        </div>)}</div>}
      {!disponibles&&bloques.length>0&&<small className="emma-rutina-hint">Falta registrar tiempo libre confirmado si querés que EMMA proponga horarios concretos.</small>}
    </div>
    <button type="button" onClick={()=>void guardar()} disabled={cargando||guardando}>{guardando?"Guardando…":"Guardar mi semana"}</button>
    {editado&&<p className="emma-rutina-alert">Tenés cambios de la semana sin guardar.</p>}
    {error&&<p className="emma-rutina-error" role="alert">{error}</p>}
    {estado&&<p className="emma-rutina-ok" role="status">{estado}</p>}
    <small>Los horarios se guardan solo en tu SQLite local. El formulario no crea tareas, recordatorios ni eventos del calendario. Tus respuestas libres anteriores se conservan.</small>
  </div>;
}
