import { useEffect, useState } from "react";
export default function DocumentsPanel({ onAsk, disabled }) {
  const [status,setStatus]=useState(null);
  const [question,setQuestion]=useState("");
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  async function refresh(signal) {
    const response=await fetch("/api/documents/status",{signal});
    if(!response.ok)throw Error("No pude comprobar la conexión.");
    setStatus(await response.json());
  }
  useEffect(()=>{
    const controller=new AbortController();
    refresh(controller.signal).catch(error=>{if(error.name!=="AbortError")setError(error.message);});
    return ()=>controller.abort();
  },[]);
  async function upload(event) {
    const file=event.target.files?.[0];
    if(!file)return;
    setError("");setMessage("");
    if(file.size>10*1024*1024||!/\.(pdf|docx|txt|md)$/i.test(file.name)){
      setError("Elegí un PDF, DOCX, TXT o Markdown de hasta 10 MB.");event.target.value="";return;
    }
    setBusy(true);
    try {
      const response=await fetch("/api/documents/upload?name="+encodeURIComponent(file.name),{
        method:"POST",headers:{"Content-Type":"application/octet-stream"},body:file,
        signal:AbortSignal.timeout(180000)
      });
      const result=await response.json();
      if(!response.ok)throw Error(result.error||"No pude procesar el documento.");
      setMessage("Documento procesado. Ya podés hacer una pregunta.");
      await refresh();
    }catch(error){setError(error.name==="TimeoutError"?"El procesamiento tardó demasiado. Actualizá la lista antes de volver a subirlo.":error.message);}
    finally{setBusy(false);event.target.value="";}
  }
  return <section className="documents-panel" aria-label="Consultar documentos">
    <div className="tools-heading"><h2>Documentos</h2>
      <button type="button" disabled={busy} onClick={()=>refresh().catch(error=>setError(error.message))}>Actualizar</button></div>
    <p className="tools-caption">{status?.connected?status.workspace:status?.detail||"Comprobando conexión…"}</p>
    <label className="document-upload"><strong>{busy?"Procesando documento…":"Agregar un documento"}</strong>
      <span>PDF, Word, texto o Markdown · Hasta 10 MB</span>
      <input type="file" accept=".pdf,.docx,.txt,.md" onChange={upload} disabled={disabled||busy||!status?.connected}/></label>
    <p className="tools-caption">El archivo se procesa en el servicio local de documentos configurado en EMMA.</p>
    {message&&<p className="tools-success" role="status">{message}</p>}
    {error&&<p className="tools-error" role="alert">{error}</p>}
    {status?.connected&&<div className="document-list"><h3>En este espacio</h3>
      {status.documents?.length?<ul>{status.documents.map((name,index)=><li key={name+index}>{name}</li>)}</ul>:<p>Agregá tu primer documento para empezar.</p>}</div>}
    <form onSubmit={event=>{event.preventDefault();if(question.trim())onAsk("/documentos "+question.trim());}}>
      <label>¿Qué querés saber?<textarea value={question} onChange={event=>setQuestion(event.target.value)}
        maxLength={1900} rows={2} required placeholder="¿Qué temas principales aparecen?"/></label>
      <button className="tools-primary" type="submit" disabled={disabled||busy||!status?.connected||!question.trim()}>Preguntar en el chat</button>
    </form>
  </section>;
}
