// A rejected demo request is retried only after a new isolated demo is confirmed.
// Never drop a stale cookie and replay an operation against personal data.
export function createSessionFetch(rawFetch,{origin='http://emma.local',onRecovered=()=>{}}={}){
 let recovery=null,generation=0;
 async function recover(version){
  if(version!==generation)return;
  if(!recovery)recovery=(async()=>{
   const response=await rawFetch(new URL('/api/demo/start',origin).href,{method:'POST',credentials:'same-origin'});
   const result=await response.json();
   if(!response.ok||result.active!==true)throw Error(result.error||'No pude recuperar la práctica. No se ejecutó la solicitud.');
   generation++;onRecovered();
  })().finally(()=>{recovery=null;});
  await recovery;
 }
 return async function sessionFetch(input,init){
  const url=new URL(typeof input==='string'||input instanceof URL?input:input.url,origin);
  if(url.origin!==new URL(origin).origin||!url.pathname.startsWith('/api/')||url.pathname.startsWith('/api/demo/')&&url.pathname!=='/api/demo/status')return rawFetch(input,init);
  const version=generation;
  const replay=typeof Request!=='undefined'&&input instanceof Request?input.clone():input;
  const response=await rawFetch(input,init);
  if(response.status!==409&&url.pathname!=='/api/demo/status')return response;
  let data;try{data=await response.clone().json();}catch{return response;}
  if(!(response.status===409&&data.code==='DEMO_EXPIRED')&&!(url.pathname==='/api/demo/status'&&data.expired===true))return response;
  await recover(version);
  return rawFetch(replay,init);
 };
}
