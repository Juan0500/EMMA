import {useRef,useState} from 'react';
import './diagram-designer.css';
const newNode=(i)=>({id:'entidad'+i,nombre:'Entidad '+i,descripcion:'',x:40+(i-1)*230,y:55+(i%2)*70,campos:[{nombre:'Nombre',tipo:'texto',obligatorio:true}]});
const initial=[{...newNode(1),nombre:'Proyecto'},{...newNode(2),nombre:'Actividad'}];
export default function DiagramDesigner({onPropose,disabled=false}){
 const [nombre,setNombre]=useState('Mi mini sistema'),[nodes,setNodes]=useState(initial),[edges,setEdges]=useState([{from:'entidad2',to:'entidad1',tipo:'relacion'}]),[chosen,setChosen]=useState('entidad1'),[error,setError]=useState(''),[submitting,setSubmitting]=useState(false);
 const svgRef=useRef(),drag=useRef(null);const selected=nodes.find(n=>n.id===chosen)||nodes[0];
 const update=(id,changes)=>setNodes(items=>items.map(n=>n.id===id?{...n,...changes}:n));
 function addEntity(){if(nodes.length>=6)return setError('Máximo 6 entidades por ahora.');const i=Math.max(...nodes.map(n=>Number(n.id.replace('entidad',''))||0),0)+1;const next=newNode(i);setNodes(a=>[...a,next]);setChosen(next.id);setError('');}
 function removeEntity(){if(nodes.length<2)return setError('Debe quedar al menos una entidad.');setNodes(x=>x.filter(n=>n.id!==chosen));setEdges(x=>x.filter(e=>e.from!==chosen&&e.to!==chosen));setChosen(nodes.find(n=>n.id!==chosen).id);}
 function move(event){if(!drag.current||!svgRef.current)return;const rect=svgRef.current.getBoundingClientRect(),p={x:(event.clientX-rect.left)*800/rect.width-80,y:(event.clientY-rect.top)*470/rect.height-25};update(drag.current,{x:Math.max(0,Math.min(620,p.x)),y:Math.max(0,Math.min(350,p.y))});}
 const addField=()=>update(chosen,{campos:[...selected.campos,{nombre:'Nuevo campo',tipo:'texto',obligatorio:false}]});
 const setField=(idx,partial)=>update(chosen,{campos:selected.campos.map((c,i)=>idx===i?{...c,...partial}:c)});
 async function guardar(){setError('');setSubmitting(true);try{await onPropose({nombre,nodes,edges});}catch(e){setError(e.message||'No se pudo proponer el diagrama.');}finally{setSubmitting(false);}}
 return <section className="emma-diagram" aria-label="Editor visual de entidades y flujo">
  <header><strong>Diseñador visual</strong><small>MER + flujo descriptivo · CRUD generado tras confirmación</small></header>
  <label>Nombre del sistema<input maxLength={80} value={nombre} onChange={e=>setNombre(e.target.value)} /></label>
  <svg ref={svgRef} className="emma-diagram-canvas" viewBox="0 0 800 470" role="img" aria-label="Arrastrá las entidades para ordenar el diagrama" onPointerMove={move} onPointerUp={()=>drag.current=null} onPointerCancel={()=>drag.current=null}>
   <defs><marker id="emmaArrow" markerWidth="9" markerHeight="9" refX="8" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8" fill="none" stroke="#5b9480" strokeWidth="1.5" /></marker></defs>
   {edges.map((e,i)=>{const a=nodes.find(n=>n.id===e.from),b=nodes.find(n=>n.id===e.to);if(!a||!b)return null;return <g key={i}><line x1={a.x+80} y1={a.y+26} x2={b.x+80} y2={b.y+26} stroke={e.tipo==='flujo'?'#8e8ea8':'#5b9480'} strokeWidth="3" strokeDasharray={e.tipo==='flujo'?'7 5':'none'} markerEnd="url(#emmaArrow)"/><text x={(a.x+b.x)/2+80} y={(a.y+b.y)/2+14} fontSize="12" textAnchor="middle" fill="#597264">{e.tipo==='flujo'?'flujo':'ref.'}</text></g>;})}
   {nodes.map(n=><g key={n.id} transform={`translate(${n.x},${n.y})`} onPointerDown={e=>{drag.current=n.id;e.currentTarget.setPointerCapture(e.pointerId);setChosen(n.id);}} style={{cursor:'grab',touchAction:'none'}}><rect width="164" height="64" rx="12" fill={chosen===n.id?'#d0f1df':'#f3f7f4'} stroke={chosen===n.id?'#35886c':'#7f9e8c'} strokeWidth="2"/><text x="82" y="25" fontSize="16" fontWeight="600" textAnchor="middle" fill="#203b2d">{n.nombre.slice(0,17)}</text><text x="82" y="47" fontSize="12" textAnchor="middle" fill="#52695b">{n.campos.length} campos</text></g>)}
  </svg>
  <div className="emma-diagram-actions"><button onClick={addEntity} disabled={disabled}>+ Entidad</button><button onClick={removeEntity} disabled={disabled||nodes.length===1}>Quitar seleccionada</button></div>
  <label>Entidad seleccionada<select value={chosen} onChange={e=>setChosen(e.target.value)}>{nodes.map(n=><option key={n.id} value={n.id}>{n.nombre}</option>)}</select></label>
  <label>Nombre de entidad<input value={selected.nombre} onChange={e=>update(chosen,{nombre:e.target.value})} maxLength={80}/></label>
  <strong>Campos del formulario</strong>
  {selected.campos.map((c,i)=><div className="emma-diagram-field" key={i}><input aria-label="Nombre de campo" value={c.nombre} maxLength={48} onChange={e=>setField(i,{nombre:e.target.value})}/><select aria-label="Tipo" value={c.tipo} onChange={e=>setField(i,{tipo:e.target.value})}><option value="texto">Texto</option><option value="numero">Número</option><option value="fecha">Fecha</option><option value="si_no">Sí/No</option></select><label><input type="checkbox" checked={c.obligatorio} onChange={e=>setField(i,{obligatorio:e.target.checked})}/> Oblig.</label><button type="button" onClick={()=>update(chosen,{campos:selected.campos.filter((_,k)=>k!==i)})}>×</button></div>)}
  <button onClick={addField} disabled={selected.campos.length>=8}>+ Campo</button>
  <strong>Relaciones y flujo</strong>
  {edges.map((e,i)=><div className="emma-diagram-edge" key={i}><select value={e.from} onChange={ev=>setEdges(a=>a.map((x,j)=>j===i?{...x,from:ev.target.value}:x))}>{nodes.map(n=><option key={n.id} value={n.id}>{n.nombre}</option>)}</select><span>→</span><select value={e.to} onChange={ev=>setEdges(a=>a.map((x,j)=>j===i?{...x,to:ev.target.value}:x))}>{nodes.map(n=><option key={n.id} value={n.id}>{n.nombre}</option>)}</select><select value={e.tipo} onChange={ev=>setEdges(a=>a.map((x,j)=>j===i?{...x,tipo:ev.target.value}:x))}><option value="relacion">MER</option><option value="flujo">Flujo</option></select><button type="button" onClick={()=>setEdges(x=>x.filter((_,k)=>k!==i))}>×</button></div>)}
  <button onClick={()=>setEdges(a=>[...a,{from:nodes[0].id,to:nodes.at(-1).id,tipo:'relacion'}])} disabled={nodes.length<2||edges.length>=12}>+ Conexión</button>
  <small>MER genera campos de referencia a registros existentes. Las conexiones de flujo dibujan un proceso, pero todavía no ejecutan lógica automáticamente.</small>
  <button className="emma-diagram-primary" disabled={disabled||submitting} onClick={guardar}>{submitting?'Validando…':'Proponer módulos CRUD'}</button>
  {error&&<p role="alert">{error}</p>}
 </section>;
}
