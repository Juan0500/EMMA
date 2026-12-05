import {useEffect,useRef,useState} from 'react';
import reposo from './assets/emma-zorro-reposo.webm';
import pensando from './assets/emma-zorro-pensando.webm';
import feliz from './assets/emma-zorro-feliz.webm';
import saludando from './assets/emma-zorro-saludando.webm';
import imagenZorro from './assets/emma-bienvenida-adulto.png';
import './zorro-animado.css';
import EmmaThought from './EmmaThought.jsx';
const VIDEO={reposo,pensando,feliz,saludando};
const KEY='emma-zorro-posicion-v23',SIZE='emma-zorro-tamano-v21';
const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
const read=(k,def)=>{try{return JSON.parse(localStorage.getItem(k))??def;}catch{return def;}};
export default function ZorroAnimado({compacto=false,reducirMovimiento=false,estado='reposo',thoughtOpen=false,onToggleThought,thoughtSection,onGuideLayout,guidePlacement,children}){
 const video=useRef(null),drag=useRef(null),moved=useRef(false),timeout=useRef(null);
 const [tamano,setTamano]=useState(()=>clamp(Number(read(SIZE,112))||112,72,210));
 const [pos,setPos]=useState(()=>read(KEY,null));
 const [controles,setControles]=useState(false),[fallo,setFallo]=useState(false),[animacion,setAnimacion]=useState('reposo');
 const t=clamp(tamano,72,typeof window!=='undefined'&&window.innerWidth<600?112:210);
 const safe=p=>({x:clamp(Number(p?.x??(window.innerWidth-t-20)),0,Math.max(0,window.innerWidth-t)),y:clamp(Number(p?.y??(window.innerHeight-t-130)),0,Math.max(0,window.innerHeight-t))});
 useEffect(()=>{if(compacto){setPos(p=>safe(p));const resize=()=>setPos(p=>safe(p));window.addEventListener('resize',resize);return()=>window.removeEventListener('resize',resize);}},[compacto,t]);
 // El zorro NO pasea solo. Pensando permanece en bucle mientras EMMA procesa;
 // al terminar, cambia a la animación de reposo/respiración.
 useEffect(()=>{clearTimeout(timeout.current);
  setAnimacion(reducirMovimiento?'reposo':estado==='pensando'?'pensando':estado==='hablando'||estado==='alegre'?'feliz':estado==='saludando'?'saludando':'reposo');
  return()=>clearTimeout(timeout.current);
 },[estado,reducirMovimiento]);
 useEffect(()=>{const v=video.current;if(!v||fallo)return;
  if(reducirMovimiento){v.pause();return;}
  v.muted=true;v.loop=animacion==='pensando'||animacion==='reposo';v.currentTime=0;
  void v.play().catch(()=>{});
 },[animacion,fallo,reducirMovimiento]);
 function down(e){if(!compacto||e.button!==0||(thoughtOpen&&guidePlacement?.mode!=='float'))return;drag.current={id:e.pointerId,startX:e.clientX,startY:e.clientY,start:safe(pos)};moved.current=false;try{e.currentTarget.setPointerCapture(e.pointerId);}catch{}}
 function move(e){const d=drag.current;if(!d||d.id!==e.pointerId)return;const dx=e.clientX-d.startX,dy=e.clientY-d.startY;if(Math.hypot(dx,dy)>7)moved.current=true;if(moved.current){e.preventDefault();setPos(safe({x:d.start.x+dx,y:d.start.y+dy}));}}
 function up(e){if(!drag.current||drag.current.id!==e.pointerId)return;const d=drag.current;drag.current=null;if(moved.current){const p=safe({x:d.start.x+e.clientX-d.startX,y:d.start.y+e.clientY-d.startY});setPos(p);try{localStorage.setItem(KEY,JSON.stringify(p))}catch{}}}
 function interactuar(){if(moved.current){moved.current=false;return;}if(compacto)onToggleThought?.();if(fallo||estado==='pensando'||reducirMovimiento)return;setAnimacion('feliz');clearTimeout(timeout.current);timeout.current=setTimeout(()=>setAnimacion('reposo'),4500);}
 const pet=thoughtOpen&&guidePlacement?guidePlacement.pet:{...safe(pos),size:t};
 return <div className={`emma-zorro-v21 ${compacto?'flotante':'bienvenida'} ${thoughtOpen?'thought-open':''}`} style={compacto?{width:pet.size,height:pet.size,left:pet.x,top:pet.y}:{}}>
   <button type="button" className="emma-zorro-tocar" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={interactuar} aria-label={compacto?'Arrastrar y soltar el zorro EMMA':'Interactuar con EMMA'} title={compacto?'Arrastrá para mover el zorro':'Tocá al zorro'}>
     {fallo?<img src={imagenZorro} alt="Zorro EMMA" draggable="false"/>:<video key={animacion} ref={video} src={VIDEO[animacion]} playsInline loop={animacion==='pensando'||animacion==='reposo'} preload="metadata" muted onError={()=>setFallo(true)} disablePictureInPicture aria-hidden="true"/>}
   </button>
   {compacto&&<div className="emma-zorro-v21-ajuste"><button onClick={()=>setControles(v=>!v)} aria-label="Ajustar zorro">⚙</button>{controles&&<label>Tamaño <input type="range" min="72" max="210" step="4" value={tamano} onChange={e=>{const v=Number(e.target.value);setTamano(v);try{localStorage.setItem(SIZE,JSON.stringify(v))}catch{}}}/></label>}</div>}
   {compacto&&<button className="emma-thought-toggle" aria-label="Abrir guía de EMMA" aria-expanded={thoughtOpen} onClick={onToggleThought}>···</button>}
   {compacto&&children&&<EmmaThought open={thoughtOpen} onLayout={onGuideLayout} sectionKey={thoughtSection} anchor={{...safe(pos),size:t}} onClose={onToggleThought}>{children}</EmmaThought>}
 </div>;
}
