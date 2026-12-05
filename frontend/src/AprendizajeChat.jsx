import { useEffect, useState } from "react";
import "./aprendizaje-chat.css";

const DIAS = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const TIPOS = [["trabajo","Trabajo"],["estudio","Estudio"],["traslado","Traslado"],["descanso","Descanso"],["compromiso","Otro compromiso"],["libre","Libre confirmado"]];
const CAMPOS = [
  ["ocupacion","¿En qué trabajás o qué estudiás?","Trabajo en... y estudio...",140],
  ["actividades","¿Qué otras actividades forman parte de tu semana?","Deporte, responsabilidades del hogar...",220],
  ["objetivos","¿Qué querés lograr próximamente?","Aprobar materias, descansar mejor...",240],
  ["intereses","¿Qué te gusta hacer en tu tiempo libre?","Hobbies y temas de interés",200],
  ["preferencias","¿Cómo preferís organizarte?","Dejar fines de semana libres, bloques cortos...",200]
];
const PERFIL_VACIO = Object.fromEntries(["ocupacion","horarios","rutina","actividades","objetivos","intereses","preferencias"].map(k=>[k,""]));
const NUEVO={tipo:"trabajo",descripcion:"",inicio:"08:00",fin:"09:00"};
const hora=a=>/^\d{2}:\d{2}$/.test(a||"")?Number(a.slice(0,2))*60+Number(a.slice(3)):NaN;
const orden=(a,b)=>a.dia-b.dia||a.inicio.localeCompare(b.inicio);
function conflicto(bloques) {
  const sorted=[...bloques].sort(orden);
  for(let i=1;i<sorted.length;i++) {
    const anterior=sorted[i-1], actual=sorted[i];
    if(anterior.dia===actual.dia && hora(anterior.fin)>hora(actual.inicio)) return `Se cruzan dos actividades del ${DIAS[actual.dia]}: ${anterior.inicio}–${anterior.fin} y ${actual.inicio}–${actual.fin}. Ajustá antes de guardar.`;
  }
  return "";
}
async function peticion(url, method, body) {
  const r=await fetch(url,{method,cache:"no-store",headers:{"Content-Type":"application/json"},...(body!==undefined?{body:JSON.stringify(body)}:{})});
  const data=await r.json().catch(()=>({}));
  if(!r.ok) throw new Error(data.error||`HTTP ${r.status}`);
  return data;
}
export default function AprendizajeChat({view}) {
  const [pestana,setPestana]=useState(view?.modo||"semana");
  const [cargando,setCargando]=useState(true),[guardando,setGuardando]=useState(false),[lecturaOK,setLecturaOK]=useState(false);
  const [error,setError]=useState(""),[aviso,setAviso]=useState("");
  const [limpiarTextos,setLimpiarTextos]=useState(false);
  const [perfil,setPerfil]=useState(PERFIL_VACIO);
  const [bloques,setBloques]=useState([]),[prioridades,setPrioridades]=useState([]);
  const [dias,setDias]=useState(view?.sugerencia?.dias||[0,1,2,3,4]);
  const [nuevo,setNuevo]=useState(view?.sugerencia?{...NUEVO,...view.sugerencia, dias:undefined}:NUEVO);
  const [nuevaPrioridad,setNuevaPrioridad]=useState(""),[nivel,setNivel]=useState("alta");
  useEffect(()=>{
    let vivo=true;
    Promise.all([
      peticion("/api/profile","GET"), peticion("/api/routine","GET"),peticion("/api/learning/priorities","GET")
    ]).then(([p,r,pr])=>{
      if(!vivo)return;
      setPerfil({...PERFIL_VACIO,...p.datos});
      setBloques(Array.isArray(r.bloques)?r.bloques:[]);
      setPrioridades(Array.isArray(pr.items)?pr.items:[]);
      setLecturaOK(true);
    }).catch(e=>{if(vivo)setError(`No pude leer tus datos: ${e.message}`);})
      .finally(()=>{if(vivo)setCargando(false);});
    return()=>{vivo=false;};
  },[]);
  function modificar(fn) {setError("");setAviso("");fn();}
  async function guardar(url,body,ok,actualizar) {
    setGuardando(true);setError("");setAviso("");
    try {const data=await peticion(url,"PUT",body);actualizar?.(data);setAviso(ok);}
    catch(e){setError(e.message);}finally{setGuardando(false);}
  }
  function agregarBloques(){
    modificar(()=>{
      if(!dias.length){setError("Elegí al menos un día.");return;}
      if(nuevo.descripcion.length>90 || !Number.isFinite(hora(nuevo.inicio)) || hora(nuevo.fin)<=hora(nuevo.inicio)){
        setError("Comprobá las horas y el detalle. Para turnos nocturnos usá dos bloques.");return;
      }
      if(bloques.length+dias.length>90){setError("Se admiten hasta 90 bloques.");return;}
      const candidatos=dias.map(dia=>({dia,tipo:nuevo.tipo,descripcion:nuevo.descripcion.trim(),inicio:nuevo.inicio,fin:nuevo.fin}));
      const siguientes=[...bloques,...candidatos].sort(orden),fallo=conflicto(siguientes);
      if(fallo){setError(fallo);return;}
      setBloques(siguientes);setNuevo(v=>({...v,descripcion:""}));setAviso("Bloques preparados. Tocá «Guardar mi semana» para confirmar.");
    });
  }
  const deshabilitado=guardando||cargando||!lecturaOK;
  return <section className="emma-chat-learn" aria-label="Aprender sobre vos desde el chat">
    <div className="emma-chat-learn-title"><strong>EMMA aprende sobre vos</strong><span>Todo se confirma antes de guardar</span></div>
    {view?.demoExample&&<div className="emma-chat-learn-example"><p>Ejemplo temporal para la exposición. Cargalo, revisalo y usá Guardar para confirmar.</p><button type="button" disabled={deshabilitado} onClick={()=>modificar(()=>{
      if(pestana==='perfil')setPerfil({...PERFIL_VACIO,ocupacion:'Estudiante universitario',objetivos:'Preparar la exposición de EMMA',intereses:'Programación',preferencias:'Bloques breves con descansos'});
      else if(pestana==='semana')setBloques([{dia:0,tipo:'estudio',descripcion:'Clases',inicio:'08:00',fin:'10:00'},{dia:0,tipo:'libre',descripcion:'Disponibilidad confirmada',inicio:'15:00',fin:'17:00'}]);
      else setPrioridades([{titulo:'Preparar la exposición de EMMA',nivel:'alta',completada:false}]);
      setAviso('Ejemplo preparado; todavía no se guardó. Revisalo y confirmá con Guardar.');
    })}>Cargar ejemplo temporal</button></div>}
    <div className="emma-chat-learn-tabs" role="group" aria-label="Qué querés enseñarle a EMMA">
      {[["semana","Mi semana"],["perfil","Sobre mí"],["prioridades","Prioridades"]].map(([id,t])=><button key={id} type="button" className={pestana===id?"active":""} onClick={()=>{setPestana(id);setError("");setAviso("");}}>{t}</button>)}
    </div>
    {cargando?<p>Cargando lo que ya me enseñaste…</p>:pestana==="semana"?<>
      <p>Primero registrá compromisos fijos. Agregá aparte los momentos realmente libres: no voy a suponer que los huecos están disponibles.</p>
      <div className="emma-chat-learn-fields">
        <label>Actividad<select value={nuevo.tipo} onChange={e=>setNuevo(v=>({...v,tipo:e.target.value}))}>{TIPOS.map(([id,t])=><option key={id} value={id}>{t}</option>)}</select></label>
        <label>Detalle<input maxLength={90} placeholder="Facultad, oficina, ómnibus…" value={nuevo.descripcion} onChange={e=>setNuevo(v=>({...v,descripcion:e.target.value}))}/></label>
      </div>
      <fieldset><legend>¿Qué días?</legend><div className="emma-chat-learn-days">{DIAS.map((d,i)=><label key={d}><input type="checkbox" checked={dias.includes(i)} onChange={e=>setDias(ds=>e.target.checked?[...ds,i].sort():ds.filter(x=>x!==i))}/>{d}</label>)}</div></fieldset>
      <div className="emma-chat-learn-fields"><label>Desde<input type="time" value={nuevo.inicio} onChange={e=>setNuevo(v=>({...v,inicio:e.target.value}))}/></label><label>Hasta<input type="time" value={nuevo.fin} onChange={e=>setNuevo(v=>({...v,fin:e.target.value}))}/></label></div>
      <button type="button" className="emma-chat-learn-secondary" disabled={deshabilitado} onClick={agregarBloques}>Añadir bloque</button>
      <div className="emma-chat-learn-list"><strong>Mi semana ({bloques.length} bloques)</strong>{bloques.length===0?<p>Todavía no registraste horarios.</p>:bloques.map((b,i)=><article key={`${b.dia}-${b.inicio}-${b.fin}-${i}`}><span><b>{DIAS[b.dia]} {b.inicio}–{b.fin}</b><small>{TIPOS.find(t=>t[0]===b.tipo)?.[1]||b.tipo}{b.descripcion?` · ${b.descripcion}`:""}</small></span><button type="button" disabled={deshabilitado} onClick={()=>modificar(()=>setBloques(v=>v.filter((_,j)=>i!==j)))}>Quitar</button></article>)}</div>
      <button type="button" disabled={deshabilitado} onClick={()=>{const fallo=conflicto(bloques);if(fallo){setError(fallo);return;}void guardar("/api/routine",{bloques},"Semana confirmada y guardada. Ahora puedo respetar estos compromisos.",d=>setBloques(d.bloques));}}>Guardar mi semana</button>
    </>:pestana==="perfil"?<>
      <p>Respondé solo lo que quieras compartir. Los horarios concretos se registran en «Mi semana».</p>
      {CAMPOS.map(([id,pregunta,ejemplo,max])=><label className="emma-chat-learn-question" key={id}>{pregunta}<textarea rows={2} maxLength={max} placeholder={ejemplo} value={perfil[id]||""} onChange={e=>modificar(()=>setPerfil(p=>({...p,[id]:e.target.value})))} /></label>)}
      <button type="button" disabled={deshabilitado} onClick={()=>void guardar("/api/profile",perfil,"Listo, guardé tus respuestas para personalizar mis recomendaciones.",d=>setPerfil({...PERFIL_VACIO,...d.datos}))}>Guardar lo que sé de vos</button>
      {(perfil.horarios || perfil.rutina) && <div className="emma-chat-learn-legacy">
        <small>Hay descripciones antiguas de horarios. No se usan para planificar si ya tenés agenda estructurada.</small>
        <button className="emma-chat-learn-secondary" type="button" disabled={deshabilitado}
          onClick={()=>setLimpiarTextos(true)}>Vaciar textos de horarios antiguos</button>
        {limpiarTextos&&<div><p>¿Quitar esos textos del borrador? La agenda por bloques se conserva. Después deberás guardar el perfil.</p><button type="button" onClick={()=>{modificar(()=>setPerfil(p=>({...p,horarios:'',rutina:''})));setLimpiarTextos(false);}}>Confirmar en el borrador</button><button type="button" onClick={()=>setLimpiarTextos(false)}>Cancelar</button></div>}
      </div>}
    </>:<>
      <p>Decime qué es importante para vos. Las prioridades no crean tareas ni recordatorios automáticamente.</p>
      <label className="emma-chat-learn-question">¿Qué querés priorizar?<input maxLength={120} placeholder="Ej.: preparar el examen de matemática" value={nuevaPrioridad} onChange={e=>setNuevaPrioridad(e.target.value)} /></label>
      <label>Nivel<select value={nivel} onChange={e=>setNivel(e.target.value)}><option value="alta">Alta</option><option value="media">Media</option><option value="baja">Baja</option></select></label>
      <button type="button" className="emma-chat-learn-secondary" disabled={deshabilitado} onClick={()=>modificar(()=>{if(!nuevaPrioridad.trim()){setError("Escribí una prioridad.");return;}if(prioridades.length>=25){setError("Máximo de 25 prioridades.");return;}setPrioridades(p=>[...p,{titulo:nuevaPrioridad.trim(),nivel,completada:false}]);setNuevaPrioridad("");})}>Añadir prioridad</button>
      <div className="emma-chat-learn-list">{prioridades.map((p,i)=><article key={i}><span><b>{p.titulo}</b><small>{p.nivel} · {p.completada?"completada":"pendiente"}</small></span><button type="button" disabled={deshabilitado} onClick={()=>modificar(()=>setPrioridades(a=>a.map((x,j)=>j===i?{...x,completada:!x.completada}:x)))}>{p.completada?"Reabrir":"Completar"}</button><button type="button" disabled={deshabilitado} onClick={()=>modificar(()=>setPrioridades(a=>a.filter((_,j)=>j!==i)))}>Quitar</button></article>)}</div>
      <button type="button" disabled={deshabilitado} onClick={()=>void guardar("/api/learning/priorities",{items:prioridades},"Prioridades guardadas. Las usaré como referencia, sin inventar plazos.",d=>setPrioridades(d.items))}>Guardar prioridades</button>
    </>}
    {error&&<p className="emma-chat-learn-error" role="alert">{error}</p>}
    {aviso&&<p className="emma-chat-learn-ok" role="status">{aviso}</p>}
  </section>;
}
