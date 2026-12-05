import {useEffect,useState} from "react";
export default function LocalStatus(){
 const [state,setState]=useState({kind:'checking',detail:'Comprobando el servicio local…'});
 useEffect(()=>{
  let disposed=false,busy=false,timer,controller;
  async function refresh(){
   if(disposed||busy)return;
   clearTimeout(timer);busy=true;controller=new AbortController();
   const timeout=setTimeout(()=>controller.abort(),8000);
   let ready=false;
   try{
    const response=await fetch('/api/model/status',{signal:controller.signal,cache:'no-store'});
    if(!response.ok)throw Error('EMMA no pudo comprobar el modelo (HTTP '+response.status+').');
    const result=await response.json();ready=result.available===true;
    if(!disposed)setState({kind:ready?'ready':result.reason==='model_missing'?'missing':'offline',detail:result.detail||(ready?'Modelo local disponible; se carga al necesitarlo.':'El servicio del modelo no responde.')});
   }catch(error){if(!disposed)setState({kind:'backend',detail:error.name==='AbortError'?'La comprobación tardó demasiado. Se volverá a intentar.':error.message});}
   finally{clearTimeout(timeout);busy=false;if(!disposed)timer=setTimeout(refresh,ready?15000:3000);}
  }
  function onVisible(){if(document.visibilityState==='visible')void refresh();}
  void refresh();window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',onVisible);
  return ()=>{disposed=true;clearTimeout(timer);controller?.abort();window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',onVisible);};
 },[]);
 const label=state.kind==='checking'?'Comprobando…':state.kind==='ready'?'Modelo disponible':state.kind==='missing'?'Modelo sin instalar':state.kind==='backend'?'EMMA sin conexión':'Modelo desconectado';
 return <span className={'model-status model-'+(['missing','backend'].includes(state.kind)?'offline':state.kind)} role="status" title={state.detail}><span className="status-dot"/>{label}</span>;
}
