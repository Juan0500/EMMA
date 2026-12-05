import {useState} from 'react';
import catalog from '../../backend/skill-catalog.json';
export default function SkillsMenu({onCommand,disabled}){
 const [search,setSearch]=useState('');
 const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 return <section className="thought-skills"><h3>¿Qué hacemos?</h3><input type="search" aria-label="Buscar habilidad" placeholder="Buscar habilidad…" value={search} onChange={e=>setSearch(e.target.value)}/>
 {catalog.filter(g=>g.id!=='interfaz').map(g=>{const actions=g.actions.filter(a=>a.availability==='Implementada'&&!String(a.command||'').startsWith('/interfaz ')&&norm(g.title+' '+a.title).includes(norm(search)));return actions.length?<details key={g.id} open={search?true:undefined}><summary>{g.title}<small>{actions.length}</small></summary><div className="skill-actions">{actions.map(a=><button disabled={disabled} key={a.id} onClick={()=>onCommand('/accion '+a.id)}>{a.title}{a.fields?.length?<small>Te pediré: {a.fields.join(', ')}</small>:null}</button>)}</div></details>:null;})}</section>;
}
