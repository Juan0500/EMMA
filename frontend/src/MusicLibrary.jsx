import {useEffect,useState} from 'react';
import './music-library.css';
const DB_NAME='emma-musica-local-v1';
function abrir(){return new Promise((resolve,reject)=>{const q=indexedDB.open(sessionStorage.getItem('emma-demo-active')==='yes'?'emma-musica-demo-v1':DB_NAME,1);q.onupgradeneeded=()=>q.result.createObjectStore('audio',{keyPath:'id'});q.onerror=()=>reject(q.error);q.onsuccess=()=>resolve(q.result);});}
async function operar(tipo,arg){const db=await abrir();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('audio',tipo==='list'?'readonly':'readwrite'),store=tx.objectStore('audio');const r=tipo==='list'?store.getAll():tipo==='add'?store.put(arg):store.delete(arg);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}finally{db.close();}}
export default function MusicLibrary({playlists=[]}){
 const [songs,setSongs]=useState([]),[error,setError]=useState(''),[playing,setPlaying]=useState(null);
 useEffect(()=>{operar('list').then(setSongs).catch(()=>setError('Este navegador no permite almacenar audios locales.'));},[]);
 useEffect(()=>()=>{if(playing?.url)URL.revokeObjectURL(playing.url);},[playing]);
 async function importar(event){setError('');try{for(const file of Array.from(event.target.files||[]).slice(0,12)){
  if(!file.type.startsWith('audio/')||file.size>25*1024*1024){setError('Solo audios de hasta 25 MB cada uno.');continue;}
  await operar('add',{id:crypto.randomUUID(),name:file.name,file,creado:Date.now()});
 }setSongs(await operar('list'));}catch(e){setError('No pude guardar el audio: '+e.message);}event.target.value='';}
 async function quitar(id){try{if(playing?.id===id)setPlaying(null);await operar('delete',id);setSongs(await operar('list'));}catch(e){setError(e.message);}}
 function reproducir(item){setPlaying({id:item.id,url:URL.createObjectURL(item.file),name:item.name});}
 return <section className="emma-music-library" aria-label="Biblioteca musical local">
  <strong>Mi música</strong>
  <p>Playlists guardadas en EMMA</p>
  {playlists.length?<ul>{playlists.map(p=><li key={p.id}><span>{p.nombre}</span>{p.url?<a href={p.url} target="_blank" rel="noopener noreferrer">Abrir playlist</a>:<small>Enlace externo desactivado en la demostración</small>}</li>)}</ul>:<small>Todavía no hay playlists. Pedí «Guardá playlist Trabajo: https://…».</small>}
  <p>Archivos de audio de este teléfono</p>
  <label className="emma-music-import">Importar audio propio <input type="file" accept="audio/*" multiple onChange={importar}/></label>
  <small>Los audios se guardan en el almacenamiento del navegador de este celular, no en SQLite ni en YouTube. No se descargan canciones de plataformas.</small>
  {songs.length?<ul>{songs.map(s=><li key={s.id}><span>{s.name}</span><button onClick={()=>reproducir(s)}>Reproducir</button><button onClick={()=>quitar(s.id)}>Quitar</button></li>)}</ul>:<p>No importaste audios todavía.</p>}
  {playing&&<div><strong>{playing.name}</strong><audio controls autoPlay src={playing.url} /><button onClick={()=>setPlaying(null)}>Cerrar</button></div>}
  {error&&<p role="alert">{error}</p>}
 </section>;
}
