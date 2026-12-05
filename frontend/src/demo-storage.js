const SNAPSHOT='emma-demo-preferences';
export function startDemoStorage(){
 if(!sessionStorage.getItem(SNAPSHOT)){
  const values=Object.fromEntries(Object.keys(localStorage).filter(k=>/^emma/i.test(k)).map(k=>[k,localStorage.getItem(k)]));
  sessionStorage.setItem(SNAPSHOT,JSON.stringify(values));
 }
 sessionStorage.setItem('emma-demo-active','yes');
}
export async function endDemoStorage(){
 const saved=sessionStorage.getItem(SNAPSHOT);
 if(saved){for(const k of Object.keys(localStorage).filter(k=>/^emma/i.test(k)))localStorage.removeItem(k);for(const [k,v] of Object.entries(JSON.parse(saved)))localStorage.setItem(k,v);}
 await new Promise((resolve,reject)=>{const r=indexedDB.deleteDatabase('emma-musica-demo-v1');r.onsuccess=resolve;r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('Cerrá la reproducción de audio temporal y volvé a finalizar la demostración.'));});
 sessionStorage.removeItem(SNAPSHOT);sessionStorage.removeItem('emma-demo-active');
}

