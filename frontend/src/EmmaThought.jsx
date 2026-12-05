import {useEffect,useLayoutEffect,useRef,useState} from 'react';
import './emma-thought.css';
import {guideLayout} from './guide-layout.mjs';
const KEY='emma-thought-size';
export default function EmmaThought({anchor,onClose,children,open=true,sectionKey,onLayout}){
 const [viewport,setViewport]=useState(()=>({w:innerWidth,h:innerHeight}));
 const [size,setSize]=useState(()=>{try{return JSON.parse(localStorage.getItem(KEY))||{w:350,h:480};}catch{return {w:440,h:540};}});
 const [controls,setControls]=useState(false),drag=useRef(null),panel=useRef(null),close=useRef(null);
 const scroll=useRef(null);
 const layout=guideLayout({viewport,anchor,size});
 const {x,y,w,h}=layout.panel;
 useLayoutEffect(()=>{onLayout?.(open?layout:null);},[open,layout.mode,x,y,w,h,layout.reserveWidth,layout.reserveHeight]);
 useEffect(()=>{const update=()=>setViewport({w:innerWidth,h:innerHeight});window.addEventListener('resize',update);return()=>window.removeEventListener('resize',update);},[]);
 useEffect(()=>{if(scroll.current)scroll.current.scrollTop=0;},[sectionKey]);
 useEffect(()=>{if(!open)return;close.current?.focus({preventScroll:true});function escape(e){if(e.key==='Escape'){e.stopPropagation();onClose();}}const p=panel.current;p?.addEventListener('keydown',escape);return()=>p?.removeEventListener('keydown',escape);},[open]);
 function resize(next){setSize(next);try{localStorage.setItem(KEY,JSON.stringify(next));}catch{}}
 function down(e){e.preventDefault();drag.current={id:e.pointerId,x:e.clientX,y:e.clientY,w,h};e.currentTarget.setPointerCapture(e.pointerId);}
 function move(e){const d=drag.current;if(!d||d.id!==e.pointerId)return;resize({w:Math.min(viewport.w-16,Math.max(280,d.w+e.clientX-d.x)),h:Math.min(viewport.h-96,Math.max(240,d.h+e.clientY-d.y))});}
 return <><aside ref={panel} className={"emma-thought guide-"+layout.mode} role="dialog" aria-modal="false" aria-label="Guía de EMMA" aria-hidden={!open} style={{display:open?undefined:'none',left:x,top:y,width:w,height:h}}>
 <header className="thought-heading"><div><small>TE ACOMPAÑO</small><strong>EMMA te acompaña</strong></div><button aria-label="Ajustar tamaño de la guía" aria-expanded={controls} onClick={()=>setControls(v=>!v)}>↔</button><button ref={close} aria-label="Minimizar guía" onClick={onClose}>−</button></header>
 {controls&&<div className="thought-size"><label>Ancho<input type="range" min="280" max={Math.max(280,viewport.w-16)} value={w} onChange={e=>resize({...size,w:Number(e.target.value)})}/></label><label>Alto<input type="range" min="240" max={Math.max(240,viewport.h-96)} value={h} onChange={e=>resize({...size,h:Number(e.target.value)})}/></label></div>}
 <div ref={scroll} className="thought-scroll" tabIndex="0">{children}</div>
 <button className="thought-resize" aria-label="Arrastrar para cambiar tamaño" onPointerDown={down} onPointerMove={move} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}>◢</button>
 </aside></>;
}
