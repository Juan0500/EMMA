import { useEffect, useState } from "react";
import "./perfil-panel.css";
import RutinaPanel from "./RutinaPanel.jsx";
const CAMPOS = [
  {id:"ocupacion", pregunta:"¿En qué trabajás o estudiás?", ejemplo:"Trabajo en... y estudio...", max:140},
  {id:"horarios", pregunta:"¿Alguna aclaración sobre tus horarios? (opcional)", ejemplo:"Registrá horas exactas en Mi semana, por horarios (abajo).", max:200},
  {id:"rutina", pregunta:"¿Qué hábitos o detalles de tu rutina querés agregar? (opcional)", ejemplo:"Agregá aquí lo que no se expresa con horarios.", max:260},
  {id:"actividades", pregunta:"¿Qué actividades querés organizar?", ejemplo:"Estudio, ejercicio, compras, tareas del hogar...", max:220},
  {id:"objetivos", pregunta:"¿Qué metas querés alcanzar?", ejemplo:"Dormir mejor, terminar cursos, ahorrar...", max:240},
  {id:"intereses", pregunta:"¿Qué hobbies e intereses tenés?", ejemplo:"Música, videojuegos, dibujo, tecnología...", max:200},
  {id:"preferencias", pregunta:"¿Cómo preferís que EMMA te acompañe?", ejemplo:"Recordatorios breves, propuestas flexibles, fines de semana libres...", max:200}
];
const VACIO = Object.fromEntries(CAMPOS.map(c=>[c.id,""]));
export default function PerfilPanel({active}) {
  const [valores,setValores] = useState(VACIO);
  const [cargando,setCargando] = useState(false);
  const [guardando,setGuardando] = useState(false);
  const [error,setError] = useState("");
  const [estado,setEstado] = useState("");
  const [paso,setPaso] = useState(0);
  const [editado,setEditado] = useState(false);
  useEffect(()=>{
    if(!active) return;
    let cancelar = false;
    setCargando(true);setError("");setEstado("");
    fetch("/api/profile",{cache:"no-store"}).then(r=>r.ok?r.json():Promise.reject(new Error(`HTTP ${r.status}`)))
      .then(d=>{if(!cancelar){setValores({...VACIO,...d.datos});setEditado(false);}})
      .catch(e=>{if(!cancelar)setError(`No pude leer el perfil: ${e.message}`);})
      .finally(()=>{if(!cancelar)setCargando(false);});
    return ()=>{cancelar=true;};
  },[active]);
  const campo=CAMPOS[paso];
  const respondidas= CAMPOS.filter(c=>valores[c.id]?.trim()).length;
  async function guardar() {
    setGuardando(true);setError("");setEstado("");
    try {
      const r=await fetch("/api/profile",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(valores)});
      const d=await r.json().catch(()=>({}));
      if(!r.ok) throw new Error(d.error||`HTTP ${r.status}`);
      setValores({...VACIO,...d.datos});setEditado(false);setEstado("Perfil guardado en SQLite local. EMMA utilizará estos datos como contexto cuando intervenga el modelo.");
    } catch(e) {setError(`No se guardó el perfil: ${e.message}`);}
    finally {setGuardando(false);}
  }
  async function eliminar() {
    if(!window.confirm("¿Borrar el perfil personal completo? No elimina tareas ni finanzas.")) return;
    setGuardando(true);setError("");setEstado("");
    try {
      const r=await fetch("/api/profile",{method:"DELETE"});
      if(!r.ok) throw new Error(`HTTP ${r.status}`);
      setValores(VACIO);setEditado(false);setPaso(0);setEstado("Perfil eliminado. EMMA ya no lo enviará como contexto al modelo.");
    } catch(e) {setError(`No pude eliminarlo: ${e.message}`);}
    finally {setGuardando(false);}
  }
  return <section className="emma-perfil-panel" aria-label="Perfil personal para EMMA">
    <div className="emma-perfil-heading"><h3>Conocernos mejor</h3><p>Tu información personal y tu semana, con horarios claros y editables.</p></div>
    <div className="emma-perfil-progress"><strong>Pregunta {paso+1} de {CAMPOS.length}</strong><span>{respondidas} respondidas</span></div>
    {cargando ? <p>Cargando perfil…</p> : <>
      <label className="emma-perfil-question" htmlFor="emma-perfil-respuesta">{campo.pregunta}</label>
      <textarea id="emma-perfil-respuesta" rows={3} maxLength={campo.max} placeholder={campo.ejemplo}
        value={valores[campo.id]} onChange={e=>{setValores(v=>({...v,[campo.id]:e.target.value}));setEditado(true);setEstado("");}} />
      <div className="emma-perfil-nav">
        <button type="button" disabled={paso===0} onClick={()=>setPaso(s=>s-1)}>Anterior</button>
        <button type="button" disabled={paso===CAMPOS.length-1} onClick={()=>setPaso(s=>s+1)}>Siguiente / Omitir</button>
      </div>
      <div className="emma-perfil-actions">
        <button type="button" disabled={guardando} onClick={()=>void guardar()}>{guardando?"Guardando…":"Guardar perfil"}</button>
        <button type="button" disabled={guardando} className="secondary" onClick={()=>void eliminar()}>Borrar mi perfil</button>
      </div>
      <small>Los datos se guardan en la base local de EMMA y se envían solo al Qwen local para personalizar respuestas. No se crean tareas ni horarios automáticamente.</small>
    </>}
    <RutinaPanel active={active} />
    {editado && <p className="emma-perfil-warn">Hay cambios sin guardar.</p>}
    {error && <p className="emma-perfil-error" role="alert">{error}</p>}
    {estado && <p className="emma-perfil-ok" role="status">{estado}</p>}
  </section>;
}
