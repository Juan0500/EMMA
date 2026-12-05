import {conversationResult} from '../../backend/conversation-result.mjs';
import {normalizeUserMessage} from '../../backend/message-normalization.mjs';
import {confirmationIntent} from '../../backend/text-match.mjs';
import { Fragment, useEffect, useRef, useState } from "react";
import AppTools from "./AppTools.jsx";
import {EMMA_GUIDE_STEPS,guideSteps,guideMatches,guideSucceeded} from "./guided-tour.mjs";
import SkillsMenu from "./SkillsMenu.jsx";
import DocumentsPanel from "./DocumentsPanel.jsx";
import {isInteractionView,isNavigationCommand,conversationOnly} from "./chat-presentation.mjs";
import LocalStatus from "./LocalStatus.jsx";
import foxIcon from "./assets/emma-fox-icon.svg";
import foxStatic from "./assets/emma-bienvenida-adulto.png";
import "./index.css";
import "./response-mode.css";
import "./personal-memory.css";
import AprendizajeChat from "./AprendizajeChat.jsx";
import ZorroAnimado from "./ZorroAnimado.jsx";
import ChatSkillsCard from "./ChatSkillsCard.jsx";
import {parseHelpTourCommand} from "./emma-tour-entry.mjs";
import {EMMA_TOUR_CATEGORIES,findTourCategory} from './emma-tour-data.mjs';
import TourChatCard from './TourChatCard.jsx';
import SkillActionCard, {SkillLearning} from './SkillActionCard.jsx';
import skillCatalog from '../../backend/skill-catalog.json';
import {startDemoStorage,endDemoStorage} from './demo-storage.js';
import MusicLibrary from './MusicLibrary.jsx';
import DiagramDesigner from './DiagramDesigner.jsx';
import GuiaAcciones from "./GuiaAcciones.jsx";
import "./emma-chat-extras.css";
import { textoParaVoz, narracionNatural } from "./speech-narration.js";
import "./app-tools.css";
import {readNdjsonStream,isAbortError} from './ndjson-stream.mjs';
import {chatSuggestions} from './chat-autocomplete.mjs';

const saludo = {
  id: "bienvenida",
  role: "assistant",
  content: "¡Hola! Soy EMMA. Pedime lo que necesites con tus palabras. Si querés descubrir todo lo que puedo hacer, escribí /ayuda."
};
const REQUEST_STAGE_LABELS={
 local_search:'Buscando habilidad local…',local:'Buscando habilidad local…',
 local_interpretation:'Interpretando posible habilidad local…',skill_interpretation:'Interpretando posible habilidad local…',
 possible_skill:'Interpretando posible habilidad local…',local_found:'Habilidad local encontrada.',
 context:'Recuperando el contexto necesario…',extracting:'Capturando los datos del mensaje…',
 model:'Preguntando al modelo…',model_query:'Preguntando al modelo…',qwen:'Preguntando al modelo…',
 validating:'Validando la respuesta…',validation:'Validando la respuesta…',
 simulating:'Comprobando la propuesta…',proposal:'Comprobando la propuesta…',
 saving:'Preparando el resultado…'
};
function requestStageLabel(stage,label){
 const supplied=typeof label==='string'?label.trim().slice(0,100):'';
 return supplied||REQUEST_STAGE_LABELS[stage]||'Procesando la solicitud…';
}
function visibleCommand(raw){
 const match=String(raw||'').match(/^\/(accion|formulario)\s+([a-z_]+)(?:\s+([\s\S]+))?$/);
 if(!match)return raw;
 const action=skillCatalog.flatMap(g=>g.actions).find(a=>a.id===match[2]);if(!action)return raw;
 try{const values=match[3]?JSON.parse(match[3]):null;
  if(match[1]==='formulario')return action.title+(values?.id?' #'+values.id:'');
  return values&&!action.command.startsWith('/interfaz')?action.command.replace(/\{(\w+)\}/g,(_,k)=>values[k]||''):action.title;
 }catch{return action.title;}
}

const periodos = [
  { id: "hoy", label: "Hoy" },
  { id: "semana", label: "Semana" },
  { id: "mes", label: "Mes" },
  { id: "todo", label: "Historial" }
];
const localeFecha = new Intl.DateTimeFormat("es-UY", {
  timeZone: "America/Montevideo", day: "numeric", month: "long", year: "numeric"
});
function fechaDelMensaje(fecha) {
  if (!fecha) return "";
  return localeFecha.format(new Date(fecha));
}

function Icon({ name, size = 21 }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
  if (name === "chat") return <svg {...common}><path d="M20 11.5a7.7 7.7 0 0 1-8 8 9.5 9.5 0 0 1-4.2-.9L3 20l1.6-4.2A7.9 7.9 0 0 1 4 12a8 8 0 0 1 16-.5Z"/><path d="M8 12h8"/></svg>;
  if (name === "tasks") return <svg {...common}><rect x="5" y="4" width="14" height="17" rx="2"/><path d="m8 11 2 2 3.5-4M8 17h7"/></svg>;
  if (name === "wallet") return <svg {...common}><rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 9V6a2 2 0 0 1 2-2h13M15 14h6M15.5 14h.01"/></svg>;
  if (name === "send") return <svg {...common}><path d="m21 3-7 18-3.5-7.5L3 10l18-7ZM10.5 13.5 21 3"/></svg>;
  if (name === "mic") return <svg {...common}><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3m-4 0h8"/></svg>;
  if (name === "speaker") return <svg {...common}><path d="M11 5 6 9H3v6h3l5 4V5ZM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12"/></svg>;
  if (name === "settings") return <svg {...common}><path d="M12 15.6a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2Z"/><path d="m19 13.6 1.4 1.2-1.7 2.9-1.8-.5a8 8 0 0 1-1.5.9l-.4 1.9h-3.4l-.4-1.9a8 8 0 0 1-1.5-.9l-1.8.5-1.7-2.9L7.6 13.6a8 8 0 0 1 0-1.6l-1.4-1.2 1.7-2.9 1.8.5a8 8 0 0 1 1.5-.9l.4-1.9H15l.4 1.9a8 8 0 0 1 1.5.9l1.8-.5 1.7 2.9L19 12a8 8 0 0 1 0 1.6Z"/></svg>;
  if (name === "close") return <svg {...common}><path d="M5 5 19 19M19 5 5 19"/></svg>;
  if (name === "trash") return <svg {...common}><path d="M4 7h16M10 4h4M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>;
  if (name === "stop") return <svg {...common}><rect x="6" y="6" width="12" height="12" rx="3" fill="currentColor" stroke="none"/></svg>;
  if (name === "spark") return <svg {...common}><path d="m12 2 2.3 7.7L22 12l-7.7 2.3L12 22l-2.3-7.7L2 12l7.7-2.3L12 2Z"/></svg>;
  return null;
}


const dineroUYU = (centavos) => new Intl.NumberFormat("es-UY", {
  style: "currency", currency: "UYU", minimumFractionDigits: 2, maximumFractionDigits: 2
}).format(Number(centavos || 0) / 100);

function ResultCard({ view, onCommand, onProposeDiagram, disabled = false }) {
  const richViews=new Set(['tasks','balance','movements']);
  const summary=richViews.has(view?.kind)?null:conversationResult(view);if(summary!==null)return <p className="conversation-summary" style={{whiteSpace:'pre-wrap'}}>{summary}</p>;
  if(view?.kind==='skill_interface')return <button disabled={disabled} onClick={()=>onCommand(view.command)}>{view.title}</button>;
  if(['skill_form','skill_picker'].includes(view?.kind))return null;
  if (view?.kind==='tour_chat') return <TourChatCard view={view} onCommand={onCommand} disabled={disabled}/>;
  if (view?.kind==='music_library') return <MusicLibrary playlists={view.playlists||[]}/>;
  if (view?.kind==='diagram_designer') return <DiagramDesigner onPropose={onProposeDiagram} disabled={disabled}/>;
  if (view?.kind==='context_rules')return <section className="emma-skill-chat"><strong>Acciones de {view.place}</strong>{(view.items||[]).map((r,i)=><p key={i}>{r.accion} · {r.modo}{r.prioridad?' · preferida':''}</p>)}</section>;
  if (["supermercado_chat","modulos_chat","registros_chat","lugares_chat"].includes(view?.kind)) return <ChatSkillsCard view={view} onCommand={onCommand} disabled={disabled}/>;
  if (view?.kind === "aprendizaje") return null;
  if (view && typeof view === "object" && view.kind === "perfil") {
    return <section className="emma-skill-chat" aria-label="Perfil personal de EMMA">
      <h3>{view.titulo || "Tu perfil personal"}</h3>
      <div className="emma-skill-chat-grid">{(view.items || []).map(item =>
        <article className="emma-skill-chat-item" key={item.id}>
          <strong>{item.titulo}</strong><p>{item.valor}</p>
        </article>)}</div>
    </section>;
  }
  if (view && typeof view === "object" && view.kind === "skills") {
    const items = view.actuales?.length ? view.actuales : (view.futuras || []);
    return <section className="emma-skill-chat" aria-label="Habilidades de EMMA">
      <h3>{view.titulo || "Habilidades"}</h3>
      <div className="emma-skill-chat-grid">{items.map(h=><article className="emma-skill-chat-item" key={h.id}>
        <strong>{h.titulo}</strong><small>{h.categoria || (h.estado === "implementada" ? "Marcada implementada" : "Por implementar")}</small>
        {h.descripcion && <p>{h.descripcion}</p>}
      </article>)}</div>
      {!items.length && <p>No hay habilidades en este filtro.</p>}
      {view.total > items.length && <small>Mostrando {items.length} de {view.total}. Consultá Configuración para verlas todas.</small>}
    </section>;
  }


  if (!view || typeof view !== "object") return null;
  if (view.kind === "tasks") {
    const completed = view.status === "completadas";
    return (
      <div className="result-card task-results" aria-label={view.title}>
        <div className="result-heading"><span className="result-symbol">{completed ? "✓" : "▣"}</span>
          <div><strong>{view.title}</strong><small>{view.items?.length || 0} resultados · SQLite</small></div>
        </div>
        {view.items?.length ? <div className="task-list">
          {view.items.map((item) => <div className="task-result-row" key={item.id}>
            <span className={`task-status ${completed ? "done" : ""}`}>{completed ? "✓" : "○"}</span>
            <div className="task-copy"><strong>{item.descripcion}</strong><small>{item.fecha || "Sin fecha"}</small></div>
            <span className="record-number">#{item.id}</span>
          </div>)}
        </div> : <p className="result-empty">{completed ? "Todavía no completaste tareas." : "No hay tareas pendientes. ¡Buen trabajo!"}</p>}
      </div>
    );
  }
  if (view.kind === "balance") {
    return (
      <div className="result-card balance-results" aria-label="Resumen financiero">
        <div className="result-heading"><span className="result-symbol">$</span><div><strong>Mi saldo registrado</strong><small>Valores en pesos uruguayos · SQLite</small></div></div>
        <div className="balance-main">{dineroUYU(view.saldo)}</div>
        <div className="balance-breakdown">
          <div><span>Saldo inicial</span><strong>{dineroUYU(view.inicial)}</strong></div>
          <div><span>Ingresos</span><strong className="positive">+{dineroUYU(view.ingresos)}</strong></div>
          <div><span>Gastos</span><strong className="negative">−{dineroUYU(view.gastos)}</strong></div>
        </div>
        <p className="result-footnote">Este saldo corresponde a tus registros de EMMA, no a una cuenta bancaria verificada.</p>
      </div>
    );
  }
  if (view.kind === "movements") {
    return (
      <div className="result-card movement-results" aria-label={view.title}>
        <div className="result-heading"><span className="result-symbol">↕</span><div><strong>{view.title}</strong><small>Últimos {view.items?.length || 0} registros · SQLite</small></div></div>
        {view.items?.length ? <div className="movement-list">{view.items.map((m) =>
          <div className="movement-row" key={m.id}>
            <span className={`movement-direction ${m.tipo}`}>{m.tipo === "ingreso" ? "↗" : "↘"}</span>
            <div className="movement-copy"><strong>{m.categoria || m.descripcion}</strong><small>#{m.id} · {m.descripcion} · {m.fecha}</small></div>
            <strong className={`movement-amount ${m.tipo}`}>{m.tipo === "ingreso" ? "+" : "−"}{dineroUYU(m.monto)}</strong>
          </div>)}</div> : <p className="result-empty">No hay movimientos para esta consulta.</p>}
      </div>
    );
  }
  return null;
}

export default function App() {
  const [messages, setMessages] = useState([saludo]);
  const [input, setInput] = useState("");
  const [guiaActual,setGuiaActual] = useState(null);
  const [thoughtOpen,setThoughtOpen]=useState(false),[thoughtVisited,setThoughtVisited]=useState(false);
  const [thoughtTab,setThoughtTab]=useState('tour'),[tourView,setTourView]=useState(null),[interactionView,setInteractionView]=useState(null),[thoughtNote,setThoughtNote]=useState('');
  function openThought(tab){
    if(tab!=='tour'){setThoughtOpen(false);if(tab==='skills'||tab==='documents')agregarMensaje('assistant',tab==='skills'?'Elegí una habilidad para empezar:':'Consultá tus documentos:',{kind:tab==='skills'?'inline_skills':'inline_documents'});return;}
    setThoughtVisited(true);setThoughtOpen(true);setThoughtTab('tour');setThoughtNote('');
  }
  function presentInteraction(view,note=''){setThoughtVisited(true);setThoughtOpen(true);setThoughtNote(note);if(view.kind==='tour_chat')setTourView(view);else{setInteractionView(view);setThoughtTab('action');}}

  const tourRef=useRef({category:'',index:0});
  const guideRef=useRef({active:false,index:0,skipped:0,mode:'intro',finished:false});
  const [guidePlacement,setGuidePlacement]=useState(null);
  function refreshGuide(){const g=guideRef.current,steps=guideSteps(g.mode);setTourView({kind:'tour_chat',guide:{step:steps[g.index],index:g.index,total:steps.length,skipped:g.skipped,mode:g.mode}});openThought('tour');}
  function advanceGuide(){const g=guideRef.current;g.index++;if(g.index>=guideSteps(g.mode).length){g.active=false;g.finished=true;}refreshGuide();}

  const demoRef=useRef(false);
  const [demo,setDemo]=useState(false);
  const [demoRecovery,setDemoRecovery]=useState('');
  const [skillLearning,setSkillLearning]=useState(null);
  const [confirmHistory,setConfirmHistory]=useState(false);
  const [learnHint,setLearnHint]=useState(null);
  useEffect(()=>{
    function recovered(){demoRef.current=true;setDemo(true);setTemporary(true);startDemoStorage();setPending(null);setGuiaActual(null);setSkillLearning(null);setHistorialError('');guideRef.current={active:false,index:0,skipped:0,mode:'intro',finished:false};setTourView(null);setThoughtOpen(false);setDemoRecovery('La sesión anterior de práctica venció al reiniciar EMMA. Inicié una práctica nueva y aislada; podés seguir conversando. Tus datos personales se conservaron.');}
    window.addEventListener('emma-demo-recovered',recovered);
    fetch('/api/demo/status').then(r=>r.json()).then(d=>{demoRef.current=d.active;setDemo(d.active);if(d.active){startDemoStorage();setTemporary(true);}}).catch(error=>setHistorialError(error.message));
    return ()=>window.removeEventListener('emma-demo-recovered',recovered);
  },[]);
  const [temporary,setTemporary]=useState(false);
  const [loading, setLoading] = useState(false);
  const [chatRequestActive,setChatRequestActive]=useState(false);
  const [requestStages,setRequestStages]=useState([]);
  const [autocompleteIndex,setAutocompleteIndex]=useState(0);
  const [autocompleteHidden,setAutocompleteHidden]=useState(false);
  const [pending, setPending] = useState(null);
  const [periodo, setPeriodo] = useState("hoy");
  const [busqueda, setBusqueda] = useState("");
  const [historialCargando, setHistorialCargando] = useState(true);
  const [historialError, setHistorialError] = useState("");
  const [limpiandoChat, setLimpiandoChat] = useState(false);
  const [historialAnterior, setHistorialAnterior] = useState(null);
  const historialRequest = useRef(0);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const sendingRef = useRef(false);
  const activeChatRequestRef=useRef(null);
  const messageHistoryCursor=useRef(-1);
  const messageHistoryDraft=useRef('');
  const nextId = useRef(1);

  useEffect(()=>()=>activeChatRequestRef.current?.controller.abort(),[]);
  useEffect(()=>{
    if(!confirmHistory)return undefined;
    const close=event=>{if(event.key==='Escape')setConfirmHistory(false);};
    document.addEventListener('keydown',close);return()=>document.removeEventListener('keydown',close);
  },[confirmHistory]);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [enlaceSugerido,setEnlaceSugerido] = useState(null);
  const [avatarUsuario,setAvatarUsuario]=useState(()=>{try{return localStorage.getItem('emma-avatar-usuario')||''}catch{return ''}});
  const [avatarError,setAvatarError]=useState('');
  const [intentPreview,setIntentPreview]=useState(null);
  function seleccionarAvatar(event){
    const archivo=event.target.files?.[0];if(!archivo)return;
    if(!archivo.type.startsWith('image/')||archivo.size>2*1024*1024){setAvatarError('Seleccioná una imagen de hasta 2 MB.');return;}
    const url=URL.createObjectURL(archivo);const img=new Image();
    img.onload=()=>{
      try{const c=document.createElement('canvas');c.width=128;c.height=128;
      const g=c.getContext('2d');const lado=Math.min(img.width,img.height);
      g.drawImage(img,(img.width-lado)/2,(img.height-lado)/2,lado,lado,0,0,128,128);
      const data=c.toDataURL('image/jpeg',.75);
      localStorage.setItem('emma-avatar-usuario',data);setAvatarUsuario(data);setAvatarError('');
      }catch{setAvatarError('No se pudo guardar la imagen en este navegador.');}
      URL.revokeObjectURL(url);
    };
    img.onerror=()=>{URL.revokeObjectURL(url);setAvatarError('No pude abrir la imagen.');};
    img.src=url;
  }
  function quitarAvatar(){try{localStorage.removeItem('emma-avatar-usuario')}catch{}setAvatarUsuario('');setAvatarError('');}
  useEffect(()=>{
    if(!input.trim()||periodo!=='hoy'){setIntentPreview(null);return;}
    setIntentPreview(null);
    const controller=new AbortController();
    const timer=setTimeout(async()=>{
      try{const r=await fetch('/api/intencion/preview?texto='+encodeURIComponent(input.slice(0,240)),{cache:'no-store',signal:controller.signal});
        if(!r.ok)throw Error('preview');setIntentPreview(await r.json());
      }catch(e){if(e.name!=='AbortError')setIntentPreview({destino:'error',etiqueta:'No se pudo estimar la habilidad'});}
    },330);
    return ()=>{clearTimeout(timer);controller.abort()};
  },[input,periodo,pending]);
  const [responseMode, setResponseMode] = useState(() => {
    try { return localStorage.getItem("emma-response-mode") === "detallada" ? "detallada" : "rapida"; }
    catch { return "rapida"; }
  });
  const [lastPerformance, setLastPerformance] = useState(null);
  const [memoriaItems, setMemoriaItems] = useState([]);
  const [memoriaCargando, setMemoriaCargando] = useState(false);
  const [memoriaError, setMemoriaError] = useState("");
  const [autoSpeak, setAutoSpeak] = useState(() => {
    try { return localStorage.getItem("emma-auto-speak") === "yes"; }
    catch { return false; }
  });
  const voiceStyle = "jugueton";
  const [voiceState, setVoiceState] = useState("idle");
  const [voiceError, setVoiceError] = useState("");
  const [voicePlayerUrl, setVoicePlayerUrl] = useState(null);
  const voiceAudioRef = useRef(null);
  const voiceUrlRef = useRef(null);
  const voiceRequestRef = useRef(null);
  const voiceSeqRef = useRef(0);
  const [showWelcome, setShowWelcome] = useState(() => {
    try { return localStorage.getItem("emma-show-welcome") !== "no"; }
    catch { return true; }
  });
  const [reduceMotion, setReduceMotion] = useState(() => {
    try { return localStorage.getItem("emma-reduce-motion") === "yes"; }
    catch { return false; }
  });
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const transcribingRef = useRef(false);
  const [voiceInfo, setVoiceInfo] = useState("");
  const [audioPreview, setAudioPreview] = useState(null);
  const [audioCandidate, setAudioCandidate] = useState(null);
  // Opcional: comparar la captura natural con el procesamiento predeterminado del navegador.
  const [audioCaptureMode, setAudioCaptureMode] = useState(() => {
    try { return localStorage.getItem("emma-audio-capture-mode") === "procesado" ? "procesado" : "natural"; }
    catch { return "natural"; }
  });
  const [lastAudioCapture, setLastAudioCapture] = useState(null);
  const holdTimerRef = useRef(null);
  const pressActiveRef = useRef(false);
  const recorderRef = useRef(null);
  const audioStreamRef = useRef(null);
  const previewUrlRef = useRef(null);
  const audiosLocalesRef = useRef([]); // Audio reproducible solo durante esta sesión de navegador.

  useEffect(() => {
    try {
      localStorage.setItem("emma-show-welcome", showWelcome ? "yes" : "no");
      localStorage.setItem("emma-reduce-motion", reduceMotion ? "yes" : "no");
    } catch { /* Configuración disponible solo durante esta sesión. */ }
  }, [showWelcome, reduceMotion]);

  useEffect(() => {
    try { localStorage.setItem("emma-response-mode", responseMode); }
    catch { /* Preferencia local opcional */ }
  }, [responseMode]);

  useEffect(() => {
    try { localStorage.setItem("emma-audio-capture-mode", audioCaptureMode); }
    catch { /* El navegador puede deshabilitar preferencias persistentes. */ }
  }, [audioCaptureMode]);

  useEffect(() => {
    try { localStorage.setItem("emma-auto-speak", autoSpeak ? "yes" : "no"); }
    catch { /* Preferencias no persistentes si el navegador bloquea almacenamiento. */ }
  }, [autoSpeak]);

  useEffect(() => () => {
    voiceSeqRef.current += 1;
    voiceRequestRef.current?.abort();
    voiceAudioRef.current?.pause();
    if (voiceUrlRef.current) URL.revokeObjectURL(voiceUrlRef.current);
  }, []);

  function stopVoice() {
    voiceSeqRef.current += 1;
    voiceRequestRef.current?.abort();
    voiceRequestRef.current = null;
    if (voiceAudioRef.current) {
      voiceAudioRef.current.pause();
      voiceAudioRef.current.currentTime = 0;
      voiceAudioRef.current = null;
    }
    if (voiceUrlRef.current) URL.revokeObjectURL(voiceUrlRef.current);
    voiceUrlRef.current = null;
    setVoicePlayerUrl(null);
    setVoiceState("idle");
  }

  async function speakText(content) {
    const text = narracionNatural(content);
    if (!text) return;
    if (text.length > 900) {
      setVoiceError("La respuesta es muy larga para esta prueba de voz. Probá una respuesta más breve.");
      return;
    }
    stopVoice();
    const seq = voiceSeqRef.current;
    const abort = new AbortController();
    voiceRequestRef.current = abort;
    setVoiceError("");
    setVoiceState("generating");
    try {
      const response = await fetch("/api/voice/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, style: voiceStyle }),
        signal: abort.signal,
      });
      if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        throw new Error(detail.error || `TTS HTTP ${response.status}`);
      }
      const blob = await response.blob();
      if (seq !== voiceSeqRef.current) return;
      const url = URL.createObjectURL(blob);
      voiceUrlRef.current = url;
      const audio = new Audio(url);
      voiceAudioRef.current = audio;
      audio.onended = () => { if (seq === voiceSeqRef.current) stopVoice(); };
      audio.onerror = () => {
        if (seq === voiceSeqRef.current) {
          stopVoice();
          setVoiceError("No se pudo reproducir el audio generado.");
        }
      };
      try {
        await audio.play();
        if (seq === voiceSeqRef.current) setVoiceState("speaking");
      } catch (playError) {
        if (seq !== voiceSeqRef.current) return;
        // Android puede requerir otro toque después de generar el WAV.
        setVoiceState("idle");
        setVoicePlayerUrl(url);
        setVoiceError("Si tu navegador no reproduce automáticamente, tocá Reproducir en el control de audio.");
      }
    } catch (error) {
      if (seq !== voiceSeqRef.current || error.name === "AbortError") return;
      stopVoice();
      setVoiceError(error.message || "No se pudo generar la voz.");
    } finally {
      if (seq === voiceSeqRef.current) voiceRequestRef.current = null;
    }
  }

  async function cargarMemoria() {
    setMemoriaCargando(true);
    setMemoriaError("");
    try {
      const response = await fetch("/api/memory", { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      setMemoriaItems(Array.isArray(data.entries) ? data.entries : []);
    } catch (error) {
      setMemoriaError(`No pude consultar la memoria: ${error.message}`);
    } finally {
      setMemoriaCargando(false);
    }
  }

  async function olvidarRecuerdo(item) {
    if(sendingRef.current||pending){setMemoriaError('Confirmá o cancelá primero la operación pendiente.');return;}
    setSettingsOpen(false);setPeriodo('hoy');sendingRef.current=true;setLoading(true);
    setMemoriaError("");
    try {
      const message='Olvidá «'+item.termino+'»';agregarMensaje('user',message);
      await enviarSolicitud('/api/chat',{message});
    } catch (error) {
      agregarMensaje('error',`No pude preparar el olvido: ${error.message}`);
    }finally{sendingRef.current=false;setLoading(false);}
  }

  useEffect(() => { if (settingsOpen) void cargarMemoria(); }, [settingsOpen]);

  useEffect(() => {
    function escapeToClose(e) { if (e.key === "Escape") setSettingsOpen(false); }
    window.addEventListener("keydown", escapeToClose);
    return () => window.removeEventListener("keydown", escapeToClose);
  }, []);

  useEffect(() => () => {
    clearTimeout(holdTimerRef.current);
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
    audioStreamRef.current?.getTracks().forEach((track) => track.stop());
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    audiosLocalesRef.current.forEach((v) => URL.revokeObjectURL(v.url));
    audiosLocalesRef.current = [];
  }, []);

  function cleanPreview() {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = null;
    setAudioPreview(null);
  }

  // Audio -> Whisper local -> el mismo flujo de chat que los mensajes escritos.
  // La transcripción se ve en el historial DESPUÉS de enviarse, pero no se pide
  // editarla previamente. Toda operación sigue pasando por Confirmar/Corregir/Cancelar.
  async function procesarAudioGrabado(blob, idAudio, urlAudio, forzar = false) {
    if (!blob || transcribingRef.current || sendingRef.current) return;
    transcribingRef.current = true;
    setTranscribing(true);
    setVoiceInfo("");
    try {
      const respuesta = await fetch("/api/voice/transcribe", {
        method: "POST",
        headers: { "Content-Type": blob.type || "audio/webm", ...(forzar ? { "X-EMMA-Force-Transcription": "1" } : {}) },
        body: blob,
      });
      const data = await respuesta.json().catch(() => ({}));
      if (!respuesta.ok) throw new Error(data.error || `Error HTTP ${respuesta.status}`);
      const texto = String(data.text || "").trim();
      if (data.candidate === true && !forzar) {
        setAudioCandidate({ idAudio, blob, urlAudio, text: String(data.text || "").trim() });
        setMessages((actual) => actual.map((m) => m.id === idAudio
          ? { ...m, content: "Transcripción posible: " + String(data.text || ""), audioStatus: "pendiente" } : m));
        setVoiceInfo("¿Dijiste eso? Confirmalo o usá Whisper para escuchar de nuevo.");
        return;
      }
      setAudioCandidate(null);
      if (!texto || texto.length > 2000) throw new Error("No reconocí una frase válida. Volvé a grabarla.");
      const audioGuardado = audiosLocalesRef.current.find((item) => item.id === idAudio);
      if (audioGuardado) audioGuardado.texto = texto;
      setMessages((actual) => actual.map((m) => m.id === idAudio ? { ...m, content: texto, audioStatus: "formulando" } : m));
      await enviarTexto(texto, "voice", { idAudio }); // Confirmaciones intactas.
      const diag = data.audioMemory?.diagnostico;
      const detalle = diag?.score ? ' Mejor similitud anterior: ' + Math.round(diag.score * 100) + '%.' : '';
      setVoiceInfo(data.audioMemory?.guardada ? "Audio guardado para futuras coincidencias." + detalle : data.audioMemory?.activa ? "Audio no guardado (consulta no elegible)." + detalle : "");
    } catch (error) {
      setMessages((actual) => actual.map((m) => m.id === idAudio
        ? { ...m, content: `No se pudo transcribir: ${error.message}`, audioStatus: "error" } : m));
      setVoiceInfo(`No pude procesar el audio: ${error.message}`);
    } finally {
      transcribingRef.current = false;
      setTranscribing(false);
    }
  }

  async function resolverAudioCandidato(confirmar) {
    const candidato = audioCandidate;
    if (!candidato || transcribingRef.current || sendingRef.current) return;
    setAudioCandidate(null);
    if (!confirmar) {
      void procesarAudioGrabado(candidato.blob, candidato.idAudio, candidato.urlAudio, true);
      return;
    }
    const texto = candidato.text.trim();
    if (!texto) { setVoiceInfo("La coincidencia estaba vacía; volvés a Whisper."); return; }
    setMessages((actual) => actual.map((m) => m.id === candidato.idAudio
      ? { ...m, content: texto, audioStatus: "formulando" } : m));
    setVoiceInfo("");
    await enviarTexto(texto, "voice", { idAudio: candidato.idAudio });
  }

  async function startVoiceRecording() {
    if (!pressActiveRef.current || recording || loading || transcribingRef.current || audioCandidate) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setVoiceInfo("Para usar el micrófono desde Android necesitás abrir EMMA mediante HTTPS. En localhost de la laptop sí se puede probar.");
      return;
    }
    if (typeof MediaRecorder === "undefined") {
      setVoiceInfo("Este navegador no permite grabar audio mediante MediaRecorder.");
      return;
    }

    let stream;
    try {
      // Natural: no pedir a Chrome supresión de ruido/eco ni control automático de ganancia.
      // El navegador o Android aún pueden aplicar procesamiento a nivel de sistema.
      const audioConstraints = {
        echoCancellation: audioCaptureMode === "procesado",
        noiseSuppression: audioCaptureMode === "procesado",
        autoGainControl: audioCaptureMode === "procesado",
        channelCount: { ideal: 1 },
        sampleRate: { ideal: 48000 },
      };
      stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      const realSettings = stream.getAudioTracks()[0]?.getSettings?.() || {};
      setLastAudioCapture({
        echoCancellation: realSettings.echoCancellation,
        noiseSuppression: realSettings.noiseSuppression,
        autoGainControl: realSettings.autoGainControl,
      });
      if (!pressActiveRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        setVoiceInfo("Soltaste antes de iniciar la grabación. Volvé a mantener pulsado.");
        return;
      }
      cleanPreview();
      const mimeType = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"]
        .find((candidate) => MediaRecorder.isTypeSupported(candidate));
      // Opus a ~128 kb/s conserva margen suficiente para voz sin guardar WAV enormes.
      const recorderOptions = { audioBitsPerSecond: 128000, ...(mimeType ? { mimeType } : {}) };
      const recorder = new MediaRecorder(stream, recorderOptions);
      recorderRef.current = recorder;
      audioStreamRef.current = stream;
      const chunks = [];
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        audioStreamRef.current = null;
        recorderRef.current = null;
        setRecording(false);
        if (!chunks.length) {
          setVoiceInfo("La grabación quedó vacía. Probá mantener presionado durante más tiempo.");
          return;
        }
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        const idAudio = `audio-local-${nextId.current++}`;
        const urlAudio = URL.createObjectURL(blob);
        audiosLocalesRef.current.push({ id: idAudio, url: urlAudio, texto: null });
        if (audiosLocalesRef.current.length > 8) URL.revokeObjectURL(audiosLocalesRef.current.shift().url);
    setMessages((actual) => [...actual, { id: idAudio, role: "user", content: "", source: "voice",
          audioUrl: urlAudio, audioStatus: "transcribiendo" }]);
        void procesarAudioGrabado(blob, idAudio, urlAudio);
      };
      recorder.start();
      setRecording(true);
      setVoiceInfo(`Grabando (${audioCaptureMode === "natural" ? "audio natural" : "audio procesado"})... soltá para detener.`);
    } catch (error) {
      if (stream) stream.getTracks().forEach((track) => track.stop());
      setRecording(false);
      setVoiceInfo(error?.name === "NotAllowedError"
        ? "Permiso de micrófono denegado. Revisá los permisos del navegador."
        : `No se pudo grabar audio: ${error?.message || "error desconocido"}`);
    }
  }

  function voicePointerDown(event) {
    if (input.trim() || loading || transcribingRef.current) return;
    if (event.button !== undefined && event.button !== 0) return;
    pressActiveRef.current = true;
    clearTimeout(holdTimerRef.current);
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch {}
    holdTimerRef.current = setTimeout(() => {
      holdTimerRef.current = null;
      startVoiceRecording();
    }, 650);
  }

  function voicePointerUp() {
    if (!pressActiveRef.current) return;
    pressActiveRef.current = false;
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
      setVoiceInfo("Mantené presionado el botón de micrófono durante un momento para grabar.");
    }
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  async function limpiarChatDeHoy(confirmed=false) {
    if (periodo !== "hoy" || sendingRef.current || loading || recording || transcribing || limpiandoChat || pending) return;
    if(confirmed!==true){setConfirmHistory(true);return;}
    setConfirmHistory(false);
    setLimpiandoChat(true);
    setHistorialError("");
    // Evita que un GET anterior vuelva a mostrar mensajes eliminados.
    historialRequest.current++;
    try {
      const response = await fetch("/api/history/today", { method: "DELETE", cache: "no-store" });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || `HTTP ${response.status}`);
      stopVoice();
      setVoiceInfo("");
      setMessages([saludo]);
      setHistorialAnterior(null);
      // Actualiza la vista tras la operación, incluyendo si había otro dispositivo conectado.
      await cargarHistorial();
    } catch (error) {
      await cargarHistorial();
      setHistorialError(`No se pudo limpiar el chat: ${error.message}`);
    } finally {
      setLimpiandoChat(false);
    }
  }

  // La vista puede cambiar, pero no se eliminan mensajes al ocultarlos.
  function volverAHoy() {
    setPeriodo("hoy");
    setSettingsOpen(false);
  }


  async function cargarHistorial({ anterior = null, agregar = false } = {}) {
    const numero = ++historialRequest.current;
    setHistorialCargando(true);
    setHistorialError("");
    const params = new URLSearchParams({ period: periodo, limit: "60" });
    if (anterior) params.set("before", String(anterior));
    if (periodo === "todo" && busqueda.trim()) params.set("q", busqueda.trim());
    try {
      const response = await fetch(`/api/history?${params}`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (numero !== historialRequest.current) return;
      setHistorialAnterior(data.nextBefore ?? null);
      setMessages((actual) => {
        if (agregar) {
          const identificadores = new Set(actual.map((m) => m.id));
          return conversationOnly([...data.messages.filter((m) => !identificadores.has(m.id)), ...actual]);
        }
        // Las grabaciones no se guardan en SQLite: solo se conserva su transcripción
        // y el origen «voice». En esta pestaña se pueden volver a reproducir.
        return data.messages.length ? conversationOnly(data.messages).map((m) => {
          if (m.source !== "voice") return m;
          const audio = [...audiosLocalesRef.current].reverse().find((a) => a.texto === m.content);
          return { ...m, audioUrl: audio?.url || null };
        }) : periodo === "hoy" ? [saludo] : [];
      });
    } catch (error) {
      if (numero === historialRequest.current) setHistorialError(`No pude consultar el historial: ${error.message}`);
    } finally {
      if (numero === historialRequest.current) setHistorialCargando(false);
    }
  }

  useEffect(() => {
    if(temporary&&periodo==='hoy'){setHistorialCargando(false);return;}
    const timer = setTimeout(() => { void cargarHistorial(); }, periodo === "todo" ? 180 : 0);
    return () => { clearTimeout(timer); historialRequest.current++; };
  }, [periodo, busqueda,temporary]);

  // En PC, escribirle a EMMA debe ser inmediato. No enfocar en móviles
  // (abriría el teclado) ni robar el foco de búsqueda o Configuración.
  useEffect(() => {
    if (typeof window === "undefined" ||
        !window.matchMedia("(min-width: 768px) and (pointer: fine)").matches ||
        periodo !== "hoy" || settingsOpen || loading || recording || transcribing) return;
    const frame = window.requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active?.matches?.('input, textarea, select, [contenteditable="true"]') &&
          active !== inputRef.current) return;
      inputRef.current?.focus({ preventScroll: true });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [periodo, settingsOpen, loading, recording, transcribing]);

  // Si el foco quedó en un botón u otra zona del chat, la primera letra
  // también inicia el mensaje (sin requerir otro clic). No interceptar
  // atajos del navegador, controles, búsquedas ni lectores de pantalla.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const desktop = window.matchMedia("(min-width: 768px) and (pointer: fine)");
    function escribirDirectamente(event) {
      if (!desktop.matches || periodo !== "hoy" || settingsOpen || loading ||
          recording || transcribing || event.defaultPrevented || event.isComposing ||
          event.ctrlKey || event.metaKey || event.altKey || event.key.length !== 1 ||
          event.key === " ") return;
      const target = event.target;
      if (target?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      if (document.activeElement?.closest?.('[role="dialog"]')) return;
      event.preventDefault();
      inputRef.current?.focus({ preventScroll: true });
      setInput((actual) => actual + event.key);
    }
    document.addEventListener("keydown", escribirDirectamente);
    return () => document.removeEventListener("keydown", escribirDirectamente);
  }, [periodo, settingsOpen, loading, recording, transcribing]);

  useEffect(() => {
    // Mantenemos el contrato existente de confirmación de tareas/finanzas.
    fetch("/api/pending")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => { if (data) setPending(data.pending ?? null); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (periodo === "hoy" && !historialCargando) {
      bottomRef.current?.scrollIntoView({ behavior: chatRequestActive ? "auto" : "smooth", block: "end" });
    }
  }, [messages, loading, pending, periodo, historialCargando,chatRequestActive]);

  function agregarMensaje(role, content, view = null) {
    const id=`local-${nextId.current++}`;
    setMessages((actual) => [...actual, { id, role, content, view }]);
    if (role === "assistant" && autoSpeak) {
      const narracion = textoParaVoz({ content, view });
      if (narracion) void speakText(narracion);
    }
    return id;
  }

  function actualizarMensaje(id,patch){
    setMessages(actual=>actual.some(message=>message.id===id)
      ?actual.map(message=>message.id===id?{...message,...patch}:message)
      :[...actual,{id,role:'assistant',content:'',view:null,...patch}]);
  }

  async function aplicarResultado(data,{messageId=null,streamText=''}={}){
    if (data.pending !== undefined){setPending(data.pending);if(!data.pending&&!isInteractionView(data.view))setInteractionView(null);}
    if(data.clientAction?.command?.startsWith('/interfaz '))interfaceAction(data.clientAction.command);
    if (data.link?.url?.startsWith("https://")) setEnlaceSugerido(data.link);
    else setEnlaceSugerido(null);
    if (data.guia?.kind === 'guia') setGuiaActual(['datos','oferta'].includes(data.guia.etapa)?data.guia:null);
    else if (data.source === 'aclaracion' || data.source === 'aprendizaje_guiado' || data.source === 'aprendizaje') setGuiaActual(null);

    if(data.view?.learnHint)setLearnHint(data.view.learnHint);
    if (data.performance?.totalMs) setLastPerformance(data.performance);
    const content=data.reply||streamText||(data.view?'Estos son tus resultados:':'');
    if(content||data.view){
      if(messageId){
        actualizarMensaje(messageId,{content,view:data.view||null,streaming:false});
        if(autoSpeak){const narracion=textoParaVoz({content,view:data.view||null});if(narracion)void speakText(narracion);}
      }else agregarMensaje("assistant",content,data.view||null);
    }else if(messageId)setMessages(actual=>actual.filter(message=>message.id!==messageId));
    // Relee el historial persistente después de guardar el intercambio.
    if(!temporary&&!demoRef.current)await cargarHistorial();
    if(data.view?.suggested)setSkillLearning(null);
    if(data.skillLearning)setSkillLearning(data.skillLearning);
  }

  async function enviarSolicitud(url, payload) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({...payload,conversation:true,agent:true,temporary:demoRef.current||temporary})
    });
    let data;
    try { data = await response.json(); }
    catch { throw new Error(`Respuesta HTTP ${response.status} no válida`); }
    if (!response.ok && (response.status !== 409 || !data.reply)) {
      throw new Error(data.error || `Error HTTP ${response.status}`);
    }
    await aplicarResultado(data);
    return data;
  }

  function registrarEtapa(stage,label){
    const id=String(stage||'processing');
    const text=requestStageLabel(id,label);
    setRequestStages(actual=>{
      const index=actual.findIndex(item=>item.id===id);
      if(index<0)return [...actual.map(item=>({...item,status:'complete'})),{id,label:text,status:'active'}];
      return actual.map((item,i)=>({...item,label:i===index?text:item.label,status:i===index?'active':'complete'}));
    });
  }

  function cancelarSolicitudActiva(){
    const request=activeChatRequestRef.current;if(!request)return;
    request.cancelled=true;
    void fetch('/api/chat/cancel',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({requestId:request.requestId}),keepalive:true}).catch(()=>{});
    request.controller.abort();
  }

  async function enviarSolicitudStream(payload){
    const controller=new AbortController();
    const requestId=globalThis.crypto?.randomUUID?.()||`emma-request-${nextId.current++}`;
    const messageId=`stream-${requestId}`;
    const request={requestId,controller,cancelled:false,messageId};
    activeChatRequestRef.current=request;setChatRequestActive(true);setRequestStages([]);registrarEtapa('local_search');
    let finalData=null,streamText='',pendingDelta='',flushTimer=null;
    const flush=()=>{
      if(flushTimer!==null){clearTimeout(flushTimer);flushTimer=null;}
      if(!pendingDelta)return;
      streamText+=pendingDelta;pendingDelta='';actualizarMensaje(messageId,{content:streamText,streaming:true});
    };
    const scheduleFlush=()=>{if(flushTimer===null)flushTimer=setTimeout(flush,40);};
    try{
      const response=await fetch('/api/chat/stream',{
        method:'POST',headers:{'Content-Type':'application/json','Accept':'application/x-ndjson','X-Emma-Request-ID':requestId},signal:controller.signal,
        body:JSON.stringify({...payload,requestId,conversation:true,agent:true,temporary:demoRef.current||temporary})
      });
      await readNdjsonStream(response,event=>{
        if(!event||typeof event!=='object')return;
        if(event.type==='stage'){registrarEtapa(event.stage||event.name,event.label);return;}
        if(event.type==='delta'){
          const text=typeof event.text==='string'?event.text:typeof event.delta==='string'?event.delta:'';
          if(event.replace===true){pendingDelta='';streamText=text;actualizarMensaje(messageId,{content:streamText,streaming:true});}
          else if(text){pendingDelta+=text;scheduleFlush();}
          return;
        }
        if(event.type==='result'){finalData=event.data||event.result||event.payload||null;return;}
        if(event.type==='error')throw new Error(event.error||event.message||'No pude completar la solicitud.');
        if(event.type==='done')setRequestStages(actual=>actual.map(item=>({...item,status:'complete'})));
      });
      flush();
      if(!finalData)throw new Error('EMMA cerró la respuesta sin entregar un resultado.');
      await aplicarResultado(finalData,{messageId,streamText});
      return finalData;
    }catch(error){
      flush();
      if(isAbortError(error)||request.cancelled){
        actualizarMensaje(messageId,{content:'Solicitud cancelada. No se aplicó ningún cambio.',view:null,streaming:false,cancelled:true});
        throw new DOMException('Solicitud cancelada','AbortError');
      }
      setMessages(actual=>actual.filter(message=>message.id!==messageId));
      throw error;
    }finally{
      if(flushTimer!==null)clearTimeout(flushTimer);
      if(activeChatRequestRef.current===request)activeChatRequestRef.current=null;
      setChatRequestActive(false);setRequestStages([]);
    }
  }

  function contextoReciente(){
    return messages
      .filter(message=>['user','assistant'].includes(message.role)&&!message.streaming&&String(message.content||'').trim())
      .slice(-5)
      .map(message=>({role:message.role,content:String(message.content).slice(0,800)}));
  }

  async function learnSkill(action,phrase){
    try{const r=await fetch('/api/skills/learn',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,phrase})});const d=await r.json();if(!r.ok)throw Error(d.error);agregarMensaje('assistant',d.reply);setSkillLearning(null);return true;}catch(e){agregarMensaje('error',e.message);return false;}
  }

  async function setDemoMode(active){
    stopVoice();setDemoRecovery('');
    const r=await fetch('/api/demo/'+(active?'start':'end'),{method:'POST'});const d=await r.json();if(!r.ok)throw Error(d.error);
    if(active)startDemoStorage();else{
      await endDemoStorage();
      setAvatarUsuario(localStorage.getItem('emma-avatar-usuario')||'');setResponseMode(localStorage.getItem('emma-response-mode')==='detallada'?'detallada':'rapida');setAutoSpeak(localStorage.getItem('emma-auto-speak')==='yes');setShowWelcome(localStorage.getItem('emma-show-welcome')!=='no');setReduceMotion(localStorage.getItem('emma-reduce-motion')==='yes');setAudioCaptureMode(localStorage.getItem('emma-audio-capture-mode')==='procesado'?'procesado':'natural');
    }
    demoRef.current=active;setDemo(active);setTemporary(active);setPeriodo('hoy');setPending(null);setGuiaActual(null);setSkillLearning(null);setConfirmHistory(false);setInteractionView(null);setMessages([]);historialRequest.current++;
  }

  function interfaceAction(command){
    const action=command.replace(/^\/interfaz\s+/, '');
    if(action==='configuracion'){setSettingsOpen(true);return;}
    if(action==='documentos'){openThought('documents');return;}
    if(action==='historial'){setPeriodo('todo');agregarMensaje('assistant','Elegí el período y buscá en el historial. Durante la demostración solo aparecen conversaciones de la base temporal.');return;}
    if(action==='temporal'){if(!demoRef.current)setTemporary(true);agregarMensaje('assistant','Chat temporal activo. En la demostración también son temporales todos los datos de las habilidades.');return;}
    agregarMensaje('assistant',action==='microfono'?'Usá el botón de micrófono para dictar un mensaje real. El audio se transcribe localmente y se procesa como texto.':'Tocá Escuchar debajo de esta respuesta para probar la voz local.');
  }

  async function accionGuia(opcion){
    if(sendingRef.current || periodo!=='hoy')return;
    sendingRef.current=true;setLoading(true);
    try {
      const data=await enviarSolicitud('/api/guia/accion',opcion);
      if(data.modeloSolicitado){
        setGuiaActual(null);
        await enviarSolicitud('/api/chat',{message:data.modeloSolicitado,consultaSoloModelo:true,responseMode});
      }
    }catch(error){agregarMensaje('error','No pude procesar la aclaración: '+error.message);}
    finally{sendingRef.current=false;setLoading(false);}
  }

  async function enviarTexto(texto, source = "text", { idAudio = null } = {}) {
    const message = normalizeUserMessage(texto).text;
    if (!message || sendingRef.current || (periodo !== "hoy"&&message!=='/ayuda finalizar')) return;
    const uiQuick=message.match(/^\/accion\s+([a-z_]+)\s+\{/);
    const uiAction=uiQuick&&skillCatalog.flatMap(g=>g.actions).find(a=>a.id===uiQuick[1]);
    if(uiAction?.command.startsWith('/interfaz ')&&!['perfil_conocer','rutina_ensenar','prioridades'].includes(uiAction.id)){interfaceAction(uiAction.command);return;}
    if(message.startsWith('/interfaz ')){interfaceAction(message);return;}
    const tour = parseHelpTourCommand(message);
    if(tour.open&&!message.startsWith('/')){
      openThought('tour');setThoughtNote('');
      if(guideRef.current.active||guideRef.current.finished)refreshGuide();else setTourView(null);
    }
    if(tour.open&&message.startsWith('/')){
      setInput('');openThought('tour');setThoughtNote('');
      const command=(tour.category||'').trim().toLowerCase();
      if(command==='pausar'){guideRef.current.active=false;setThoughtOpen(false);agregarMensaje('assistant','Guía pausada. Podés seguir conversando. Si estás en demostración, /ayuda finalizar termina la práctica y limpia sus datos temporales.');return;}
      if(command==='finalizar'){
        sendingRef.current=true;setLoading(true);
        try{await setDemoMode(false);guideRef.current={active:false,index:0,skipped:0,mode:'intro',finished:false};setTourView(null);agregarMensaje('assistant','Demostración finalizada. Eliminé sus datos temporales. Tus registros personales se conservaron.');}
        catch(e){agregarMensaje('error',e.message);}finally{sendingRef.current=false;setLoading(false);}return;
      }
      if(command==='continuar'){
        const g=guideRef.current;
        if(g.finished&&g.mode==='intro'&&demoRef.current){guideRef.current={active:true,index:0,skipped:g.skipped,mode:'advanced',finished:false};refreshGuide();}
        else setThoughtNote('Primero completá el recorrido esencial de 10 pasos.');
        return;
      }
      if(['comenzar','demo','reiniciar','completo'].includes(command)){
        sendingRef.current=true;setLoading(true);
        try{if(demoRef.current)await setDemoMode(false);await setDemoMode(true);guideRef.current={active:true,index:0,skipped:0,mode:command==='completo'?'full':'intro',finished:false};refreshGuide();agregarMensaje('assistant','La práctica está lista en una base separada. Escribí en el chat lo que te sugiera; te acompaño paso a paso.');}
        catch(e){agregarMensaje('error',e.message);}finally{sendingRef.current=false;setLoading(false);}return;
      }
      if(command==='omitir'){
        const step=guideSteps(guideRef.current.mode)[guideRef.current.index];
        if(guideRef.current.active&&step&&!pending){guideRef.current.skipped++;advanceGuide();}
        else setThoughtNote(pending?'Primero confirmá o cancelá la propuesta abierta.':'No hay un paso activo para omitir.');
        return;
      }
      if(guideRef.current.active||guideRef.current.finished)refreshGuide();else setTourView(null);
      if(command)setThoughtNote('El recorrido avanza solo cuando completás el paso. Escribí la sugerencia en el chat.');
      return;
    }
    sendingRef.current = true;
    setLoading(true);
    setGuiaActual(null);
    setInput("");
    if (!idAudio&&!isNavigationCommand(message)) agregarMensaje("user", message);
    const guided=guideRef.current.active&&demoRef.current?guideSteps(guideRef.current.mode)[guideRef.current.index]:null;
    const matches=guideMatches(guided,message);
    try {
      if(matches&&guided.kind==='manual'){
        agregarMensaje('assistant','Seguimos con la siguiente explicación.');advanceGuide();
      }else{
        const decision=pending?confirmationIntent(message):null;
        const data=decision==='confirmar'||decision==='cancelar'
          ?await enviarSolicitud('/api/operation',{id:pending.id,action:decision})
          :await enviarSolicitudStream({message,source,responseMode,context:contextoReciente()});
        if(guided&&guideSucceeded(guided,message,data))advanceGuide();
        else if(guided&&confirmationIntent(message)==='cancelar'&&!data.pending&&['confirm','save','verify'].includes(guided.kind)){guideRef.current.index=Math.max(0,guideRef.current.index-1);refreshGuide();}
      }
    } catch (error) {
      if(!isAbortError(error))agregarMensaje("error", `No pude procesar el mensaje: ${error.message}`);
    } finally {
      sendingRef.current = false;
      setLoading(false);
    }
  }

  function prepareGuideMessage(text){
    setInput(text);
    requestAnimationFrame(()=>{const field=inputRef.current;field?.focus({preventScroll:true});field?.setSelectionRange(text.length,text.length);});
  }

  function enviarFormulario(event) {
    event?.preventDefault();
    enviarTexto(input);
  }

  async function accionPendiente(action) {
    if (!pending?.id || sendingRef.current || periodo !== "hoy") return;
    const id = pending.id;
    sendingRef.current = true;
    setLoading(true);
    try {
      const data=await enviarSolicitud('/api/operation',{id,action});
      const g=guideRef.current,step=g.active?guideSteps(g.mode)[g.index]:null;
      if(step&&action==='confirmar'&&guideSucceeded(step,'Confirmar',data))advanceGuide();
      if(step&&action==='cancelar'&&!data.pending&&['confirm','save','verify'].includes(step.kind)){g.index=Math.max(0,g.index-1);refreshGuide();}
    } catch (error) {
      agregarMensaje("error", `No pude procesar la acción: ${error.message}`);
    } finally {
      sendingRef.current = false;
      setLoading(false);
    }
  }

  const autocompleteItems=autocompleteHidden?[]:chatSuggestions(input);
  const activeAutocompleteIndex=Math.min(autocompleteIndex,Math.max(0,autocompleteItems.length-1));
  function chooseAutocomplete(item){
    if(!item)return;setInput(item.value);setAutocompleteHidden(true);setAutocompleteIndex(0);
    messageHistoryCursor.current=-1;messageHistoryDraft.current='';
    requestAnimationFrame(()=>{inputRef.current?.focus();inputRef.current?.setSelectionRange(item.value.length,item.value.length);});
  }
  function changeInput(value){
    setInput(value);setAutocompleteHidden(false);setAutocompleteIndex(0);
    messageHistoryCursor.current=-1;messageHistoryDraft.current='';
  }
  function onKeyDown(event) {
    if(autocompleteItems.length){
      if(event.key==='ArrowDown'){event.preventDefault();setAutocompleteIndex((activeAutocompleteIndex+1)%autocompleteItems.length);return;}
      if(event.key==='ArrowUp'){event.preventDefault();setAutocompleteIndex((activeAutocompleteIndex-1+autocompleteItems.length)%autocompleteItems.length);return;}
      if(event.key==='Tab'){event.preventDefault();chooseAutocomplete(autocompleteItems[activeAutocompleteIndex]);return;}
      if(event.key==='Escape'){event.preventDefault();setAutocompleteHidden(true);return;}
    }
    if((event.key==='ArrowUp'||event.key==='ArrowDown')&&!event.shiftKey&&!input.includes('\n')&&event.currentTarget.selectionStart===event.currentTarget.selectionEnd){
      const sent=messages.filter(item=>item.role==='user'&&String(item.content||'').trim()).map(item=>String(item.content));
      if(sent.length){
        const direction=event.key==='ArrowUp'?-1:1;
        if(messageHistoryCursor.current<0){
          if(direction>0)return;
          messageHistoryDraft.current=input;messageHistoryCursor.current=sent.length-1;
        }else{
          messageHistoryCursor.current+=direction;
          if(messageHistoryCursor.current>=sent.length){messageHistoryCursor.current=-1;setInput(messageHistoryDraft.current);setAutocompleteHidden(true);event.preventDefault();return;}
          messageHistoryCursor.current=Math.max(0,messageHistoryCursor.current);
        }
        const previous=sent[messageHistoryCursor.current];setInput(previous);setAutocompleteHidden(true);
        requestAnimationFrame(()=>inputRef.current?.setSelectionRange(previous.length,previous.length));event.preventDefault();return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      enviarFormulario(event);
    }
  }

  const hayChat = messages.some((msg) => msg.role === "user") || Boolean(pending);

  return (
    <div className={`app-shell ${reduceMotion?"reduced-motion":""} ${thoughtOpen&&guidePlacement?.mode==='dock'?'guide-docked':thoughtOpen&&guidePlacement?.mode==='stack'?'guide-stacked':''}`} style={{'--guide-reserve-width':(guidePlacement?.reserveWidth||0)+'px','--guide-reserve-height':(guidePlacement?.reserveHeight||0)+'px'}}>
      <header className="app-header">
        <div className="brand" aria-label="EMMA, tu asistente personal">
          <img src={foxIcon} alt="Ícono del zorro EMMA" className="brand-fox" />
          <div className="brand-text"><strong>EMMA</strong><span>Tu asistente personal</span></div>
        </div>
        <div className="header-meta">
          <LocalStatus />
          <button type="button" className={`emma-temporary-toggle ${temporary?'active':''}`} disabled={demo||loading||Boolean(pending)||periodo!=='hoy'}
            onClick={()=>{setTemporary(v=>!v);setMessages([saludo]);setGuiaActual(null);setHistorialAnterior(null);setHistorialError('');}}
            title="En chat temporal no se guarda historial. Las tareas o finanzas que confirmes sí se registran.">
            {temporary?'Temporal ✓':'Chat temporal'}</button>
          <button type="button" className="settings-trigger" aria-label="Abrir configuración" onClick={() => setSettingsOpen(true)}><Icon name="settings" size={21}/></button>
        </div>
      </header>

      <main className="main-content">
        <nav className="history-tabs" aria-label="Período de conversación">
          {periodos.map((item) => <button key={item.id} type="button"
            className={`history-tab ${periodo === item.id ? "active" : ""}`}
            aria-current={periodo === item.id ? "page" : undefined}
            disabled={loading || transcribing || recording}
            onClick={() => setPeriodo(item.id)}>{item.label}</button>)}
        </nav>
        {demo?<div className="demo-banner"><strong>Demostración · datos aislados</strong><button disabled={loading} onClick={()=>void enviarTexto('/ayuda finalizar')}>Finalizar y limpiar</button></div>:temporary&&periodo==='hoy'&&<p className="emma-temporary-banner">Chat temporal: estas conversaciones no se guardan. Las tareas, gastos y recuerdos que confirmes sí permanecen.</p>}
        {periodo === "hoy" && !temporary && <div className="history-actions">
          <button type="button" className="clear-chat-button"
            disabled={loading || transcribing || recording || limpiandoChat || Boolean(pending) || historialCargando || !messages.some((msg) => msg.role === "user")}
            title={pending ? "Terminá o cancelá la operación pendiente antes de limpiar el chat" : "Eliminar mensajes de hoy (no borra tareas ni finanzas)"}
            onClick={limpiarChatDeHoy}>
            <Icon name="trash" size={15}/> {limpiandoChat ? "Limpiando…" : "Limpiar hoy"}
          </button>
        </div>}
        {periodo === "todo" && <div className="history-search">
          <input type="search" value={busqueda} onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar en todas las conversaciones..." maxLength={100}
            aria-label="Buscar en el historial de EMMA" />
        </div>}
        {periodo === "hoy" && showWelcome && !hayChat && !thoughtVisited && <section className="welcome-panel" aria-label="Bienvenida de EMMA">
          <div className="welcome-inner">
            <span className="eyebrow"><Icon name="spark" size={15}/> BIENVENIDO A EMMA</span>
            <h1>¿Qué organizamos hoy?</h1>
            <p>Escribí tu pedido o explorá las habilidades debajo del chat.</p>
          </div>
          <div className="hero-fox"><ZorroAnimado reducirMovimiento={reduceMotion} estado={loading || transcribing ? "pensando" : recording ? "saludando" : voiceState === "speaking" ? "hablando" : "reposo"}/></div>
        </section>}

        {(hayChat||thoughtVisited)&&<ZorroAnimado compacto reducirMovimiento={reduceMotion} estado={loading||transcribing?'pensando':recording?'saludando':voiceState==='speaking'?'hablando':'reposo'} thoughtOpen={thoughtOpen} onGuideLayout={setGuidePlacement} guidePlacement={guidePlacement} thoughtSection={[thoughtTab,tourView?.title,tourView?.index,interactionView?.action?.id,pending?.id,guiaActual?.etapa].join(':')} onToggleThought={()=>{setThoughtVisited(true);setThoughtOpen(v=>!v);}}>
 <nav className="thought-tabs" aria-label="Herramientas de EMMA">{[['tour','Recorrido']].map(([id,label])=><button key={id} role="tab" aria-selected={thoughtTab===id} onClick={()=>{setThoughtTab(id);setThoughtNote('');}}>{label}</button>)}</nav>
 {thoughtNote&&<p className="thought-note" role="status">{thoughtNote}</p>}
 {thoughtTab==='tour'&&<TourChatCard view={tourView||{kind:'tour_chat'}} onPrepare={prepareGuideMessage} onCommand={enviarTexto} pending={pending} disabled={loading||transcribing||periodo!=='hoy'}/>}

 </ZorroAnimado>}
        <section className="chat-stream" aria-label="Conversación con EMMA" aria-live="polite" aria-busy={chatRequestActive||transcribing}>
          {demoRecovery&&<p className="thought-note demo-recovery" role="status">{demoRecovery}</p>}
          {historialError && <p className="history-error" role="status">{historialError}</p>}
          {historialAnterior && <button type="button" className="history-more"
            disabled={historialCargando} onClick={() => cargarHistorial({ anterior: historialAnterior, agregar: true })}>
            Cargar mensajes anteriores
          </button>}
          {messages.length === 0 && !historialCargando && <p className="history-empty">No hay mensajes para este período.</p>}
          {messages.map((msg, index) => (
            <Fragment key={msg.id}>
              {periodo !== "hoy" && msg.createdAt &&
                (index === 0 || fechaDelMensaje(messages[index - 1]?.createdAt) !== fechaDelMensaje(msg.createdAt)) &&
                <div className="chat-day-heading">{fechaDelMensaje(msg.createdAt)}</div>}
              <div className={`message-row ${msg.role}`}>
                <span className={`message-avatar ${msg.role === "user" ? "you" : "emma"}`}>{msg.role === "user" ? (avatarUsuario ? <img className="emma-chat-avatar-image" src={avatarUsuario} alt="" /> : "T") : <img className="emma-chat-avatar-image" src={foxIcon} alt="" />}</span>
                <div className="message-content">
                  {msg.source === "voice" ? (
                    <div className="message-bubble voice-message-bubble">
                      <div className="voice-message-label"><Icon name="mic" size={15}/> Mensaje de voz</div>
                      {msg.audioUrl && <audio controls preload="none" src={msg.audioUrl} aria-label="Reproducir el audio enviado"/>}
                      <div className="voice-transcript">{msg.audioStatus === "transcribiendo" ? "Transcripción en curso…" : msg.content}</div>
                    </div>
                  ) : <div className={`message-bubble ${msg.streaming?'streaming':''} ${msg.cancelled?'cancelled':''}`} aria-live={msg.streaming?'off':undefined}>{msg.role==='user'?visibleCommand(msg.content):msg.content}</div>}
                  {msg.view?.kind==='inline_skills'&&<SkillsMenu onCommand={enviarTexto} disabled={loading||transcribing||periodo!=='hoy'}/>}
                  {msg.view?.kind==='inline_documents'&&<DocumentsPanel onAsk={enviarTexto} disabled={loading||transcribing||periodo!=='hoy'}/>}
                  {msg.view && <ResultCard view={msg.view} onCommand={(texto)=>void enviarTexto(texto)} onProposeDiagram={async graph=>{
                    const response=await fetch('/api/diagrams/propose',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(graph)});
                    const data=await response.json();if(!response.ok)throw Error(data.error||'No se pudo proponer el diagrama');
                    if(data.pending)setPending(data.pending);agregarMensaje('assistant',data.reply);
                  }} disabled={loading || transcribing || periodo!=="hoy"}/>}
                  {msg.role === "assistant" && msg.content && !msg.streaming && !msg.cancelled && (
                    <button type="button" className="speak-message" onClick={() => speakText(textoParaVoz(msg))}
                      disabled={voiceState === "generating"}
                      aria-label="Escuchar respuesta con la voz de EMMA">
                      <Icon name="speaker" size={16}/> Escuchar
                    </button>
                  )}
                </div>
              </div>
            </Fragment>
          ))}
          {historialCargando && <div className="history-loading">Cargando conversaciones…</div>}
          {periodo === "hoy" && (chatRequestActive || transcribing || (loading&&!chatRequestActive)) && (
            <div className="message-row assistant" role="status" aria-live="polite">
              <span className="message-avatar emma"><img className="emma-chat-avatar-image" src={foxIcon} alt="" /></span>
              {chatRequestActive?<div className="message-bubble emma-request-progress">
                <strong>{requestStages.find(stage=>stage.status==='active')?.label||'Procesando la solicitud…'}</strong>
                <ol aria-label="Progreso de la solicitud">{requestStages.map(stage=><li key={stage.id} data-status={stage.status}><span aria-hidden="true">{stage.status==='complete'?'✓':'●'}</span>{stage.label}</li>)}</ol>
                <button type="button" className="cancel-request-inline" onClick={cancelarSolicitudActiva}>Cancelar solicitud</button>
              </div>:<div className="message-bubble typing">{transcribing && !loading
                ? "EMMA está transcribiendo tu audio…" : "EMMA está formulando una respuesta…"}</div>}
            </div>
          )}
          <div ref={bottomRef} />
        </section>

        <div className="chat-footer">
          <AppTools onAsk={enviarTexto} onOpen={openThought} disabled={loading || transcribing || recording || periodo !== "hoy"} />
          {enlaceSugerido && periodo === 'hoy' && <div className="emma-action-link">
            <span>Acción sugerida (solo se abre si vos tocás el enlace)</span>
            <a href={enlaceSugerido.url} target="_blank" rel="noopener noreferrer">{enlaceSugerido.label||'Abrir enlace'}</a>
            <button type="button" onClick={()=>setEnlaceSugerido(null)}>Cerrar</button>
          </div>}
          {periodo !== "hoy" && <div className="history-readonly">Estás viendo conversaciones anteriores. <button type="button" onClick={volverAHoy}>Volver a Hoy</button> para escribirle a EMMA.</div>}
          <div className="footer-context"><Icon name="spark" size={16}/><span>Qwen2.5 local · Mantené pulsado para enviar audio</span></div>
          {input.trim() && intentPreview && <div className="emma-intent-preview" data-status={intentPreview.destino} role="status">
            <span>Al enviar:</span><strong>{intentPreview.destino==='modelo'?'Qwen':intentPreview.destino==='local'?'Habilidad local':'Sin determinar'}</strong><span>{intentPreview.etiqueta}</span>
          </div>}
          {autocompleteItems.length>0&&<div className="chat-autocomplete" role="listbox" aria-label="Sugerencias para completar el mensaje">
            {autocompleteItems.map((item,index)=><button key={item.id} type="button" role="option" aria-selected={index===activeAutocompleteIndex}
              className={index===activeAutocompleteIndex?'active':''} onMouseDown={event=>event.preventDefault()} onClick={()=>chooseAutocomplete(item)}>
              <span><strong>{item.value}</strong><small>{item.label} · {item.group}{item.hint?' · '+item.hint:''}</small></span><kbd>Tab</kbd>
            </button>)}
          </div>}
          <form className="message-form" onSubmit={enviarFormulario}>
            <textarea ref={inputRef} value={input} onChange={(e) => changeInput(e.target.value)} onKeyDown={onKeyDown}
              rows={1} maxLength={2000} disabled={loading || recording || transcribing || periodo !== "hoy"}
              placeholder={periodo !== "hoy" ? "Volvé a Hoy para escribir..." : pending?.etapa === "corregir" ? "Indicá qué querés corregir..." : pending?.etapa === "completar" ? "Escribí el dato que falta..." : "Escribile a EMMA..."}
              aria-label="Mensaje para EMMA"/>
            <button
              className={`send-button ${recording ? "is-recording" : ""} ${chatRequestActive?'cancel-request':''}`}
              type={chatRequestActive?"button":input.trim() ? "submit" : "button"}
              disabled={!chatRequestActive&&(loading || transcribing || periodo !== "hoy")}
              onPointerDown={chatRequestActive?undefined:voicePointerDown}
              onPointerUp={chatRequestActive?undefined:voicePointerUp}
              onPointerCancel={chatRequestActive?undefined:voicePointerUp}
              onContextMenu={(e) => e.preventDefault()}
              onClick={(event) => {if(chatRequestActive){cancelarSolicitudActiva();return;}if (!input.trim() && event.detail === 0) { if (recording) voicePointerUp(); else { pressActiveRef.current = true; startVoiceRecording(); } } }}
              title={chatRequestActive?'Cancelar la solicitud':input.trim() ? "Enviar mensaje" : recording ? "Soltá para enviar el audio" : transcribing ? "EMMA está transcribiendo" : "Mantené pulsado para enviar un audio"}
              aria-label={chatRequestActive?'Cancelar solicitud activa':input.trim() ? "Enviar mensaje" : "Mantener pulsado para grabar audio"}
            >
              <Icon name={chatRequestActive?'stop':input.trim() ? "send" : recording ? "stop" : "mic"} size={20}/>
              <span>{chatRequestActive?'Cancelar':input.trim() ? "Enviar" : recording ? "Grabando" : transcribing ? "Transcribiendo" : "Audio"}</span>
            </button>
          </form>
          {audioCandidate && <section className="emma-audio-candidato" aria-label="Confirmar texto del audio">
            <strong>¿Dijiste esto?</strong><p>{audioCandidate.text}</p>
            <div className="emma-audio-botones">
              <button type="button" onClick={() => void resolverAudioCandidato(true)}>Sí, es correcto</button>
              <button type="button" onClick={() => void resolverAudioCandidato(false)}>Escuchar de nuevo con Whisper</button>
            </div>
          </section>}
          {voiceInfo && <div className="voice-info" role="status">{voiceInfo}</div>}
          {(voiceState !== "idle" || voiceError) && <div className="voice-info" role="status">
            {voiceState === "generating" ? "EMMA está generando la voz localmente... " : voiceState === "speaking" ? "EMMA está hablando. " : ""}
            {voiceState !== "idle" && <button type="button" className="stop-speaking" onClick={stopVoice}>Detener voz</button>}
            {voiceError && <span>{voiceError}</span>}
          </div>}
          {voicePlayerUrl && <div className="audio-preview">
            <audio controls src={voicePlayerUrl} aria-label="Reproducir voz de EMMA" onEnded={stopVoice} />
            <button className="stop-speaking" type="button" onClick={stopVoice}>Cerrar reproductor</button>
          </div>}

        </div>
      </main>

      {confirmHistory&&<div className="confirm-dialog-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)setConfirmHistory(false);}}>
        <section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="clear-chat-title" aria-describedby="clear-chat-description">
          <div className="confirm-dialog-icon"><Icon name="trash" size={24}/></div>
          <h2 id="clear-chat-title">¿Eliminar los mensajes de hoy?</h2>
          <p id="clear-chat-description">Esta acción borra únicamente la conversación de hoy. Tus tareas, movimientos, recuerdos y preferencias se conservan.</p>
          <div className="confirm-dialog-actions">
            <button type="button" className="danger" disabled={loading||Boolean(pending)||limpiandoChat} onClick={()=>void limpiarChatDeHoy(true)}>Sí, eliminar chat</button>
            <button type="button" onClick={()=>setConfirmHistory(false)}>Cancelar</button>
          </div>
        </section>
      </div>}

      {settingsOpen && <div className="settings-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSettingsOpen(false); }}>
        <section className="settings-panel" role="dialog" aria-modal="true" aria-label="Configuración de EMMA">
          <div className="settings-heading"><h2>Configuración</h2><button type="button" className="settings-close" onClick={() => setSettingsOpen(false)} aria-label="Cerrar ajustes"><Icon name="close"/></button></div>
          <p>Personalizá cómo se muestra EMMA en este dispositivo.</p>
          <div className="setting-row emma-response-setting">
            <span><strong>Tipo de respuesta</strong><small>Rápida prioriza mensajes cortos. Detallada permite explicaciones más extensas; ambas usan Qwen local.</small></span>
            <select aria-label="Tipo de respuesta" value={responseMode} onChange={e => setResponseMode(e.target.value)}>
              <option value="rapida">Rápida</option>
              <option value="detallada">Detallada</option>
            </select>
          </div>
          <div className="emma-avatar-config">
            <label htmlFor="emma-cargar-avatar">Tu foto en los mensajes</label>
            <input id="emma-cargar-avatar" type="file" accept="image/*" onChange={seleccionarAvatar}/>
            {avatarUsuario && <button type="button" onClick={quitarAvatar}>Quitar mi foto</button>}
            <small>Se guarda únicamente en este navegador. No se envía al servidor.</small>
            {avatarError && <small role="alert">{avatarError}</small>}
          </div>
          <label className="setting-row"><span><strong>Mostrar bienvenida</strong><small>Panel inicial con el zorro</small></span><input type="checkbox" checked={showWelcome} onChange={(event) => setShowWelcome(event.target.checked)} /></label>
          <label className="setting-row"><span><strong>Reducir animaciones</strong><small>Reduce los movimientos de la interfaz</small></span><input type="checkbox" checked={reduceMotion} onChange={(event) => setReduceMotion(event.target.checked)} /></label>
          <label className="setting-row"><span><strong>Leer respuestas automáticamente</strong><small>Voz local seleccionada; desactivada inicialmente</small></span><input type="checkbox" checked={autoSpeak} onChange={(event) => { setAutoSpeak(event.target.checked); if (!event.target.checked) stopVoice(); }} /></label>
          <div className="setting-row emma-response-setting">
            <span><strong>Voz de EMMA</strong></span><span>EMMA ligera</span>
          </div>
          <div className="setting-row emma-response-setting">
            <span><strong>Escuchar muestra</strong></span>
            <button type="button" className="memory-refresh" disabled={voiceState === "generating"}
              onClick={() => void speakText("¡Hola! Soy EMMA. Me alegra verte. ¿Qué te gustaría hacer hoy?")}>
              {voiceState === "generating" ? "Generando…" : "Probar voz"}
            </button>
          </div>
          <div className="setting-row emma-response-setting">
            <span><strong>Calidad de captura del micrófono</strong><small>Natural evita solicitar filtros de eco, ruido y ganancia a Chrome. Procesado usa la captura anterior. Probá ambos con la misma frase y escuchá el audio en el chat.</small></span>
            <select aria-label="Calidad del micrófono" value={audioCaptureMode} disabled={recording || transcribing} onChange={(event) => setAudioCaptureMode(event.target.value)}>
              <option value="natural">Natural (recomendada para probar)</option>
              <option value="procesado">Procesado (anterior)</option>
            </select>
          </div>
          {lastAudioCapture && <div className="setting-row muted">
            <span><strong>Filtros informados por Chrome</strong><small>
              Eco: {lastAudioCapture.echoCancellation === undefined ? "no informado" : lastAudioCapture.echoCancellation ? "activo" : "inactivo"} ·
              Ruido: {lastAudioCapture.noiseSuppression === undefined ? "no informado" : lastAudioCapture.noiseSuppression ? "activo" : "inactivo"} ·
              Ganancia: {lastAudioCapture.autoGainControl === undefined ? "no informado" : lastAudioCapture.autoGainControl ? "activo" : "inactivo"}.
              Android puede aplicar otros filtros no visibles para el navegador.
            </small></span>
          </div>}
          {lastPerformance && <div className="setting-row muted"><span><strong>Última respuesta de Qwen</strong><small>Tiempo total: {(lastPerformance.totalMs / 1000).toFixed(1)} s · Carga: {(lastPerformance.loadMs / 1000).toFixed(1)} s · Generación: {(lastPerformance.generateMs / 1000).toFixed(1)} s · {lastPerformance.generatedTokens} tokens</small></span></div>}
          <div className="setting-row muted"><span><strong>Enviar audio al chat</strong><small>Mantené pulsado el botón Audio y soltalo: Whisper transcribe y EMMA interpreta. Se conserva la confirmación de cambios.</small></span><span>Android con HTTPS</span></div>
          <button type="button" className="reset-chat" onClick={volverAHoy}>Volver al chat de hoy</button>
          <small className="settings-note">El historial se guarda en SQLite local del dispositivo donde ejecutás EMMA. El historial anterior a esta actualización no puede recuperarse si no estaba guardado. Las preferencias de visualización se guardan en este navegador.</small>
        </section>
      </div>}
    </div>
  );
}
