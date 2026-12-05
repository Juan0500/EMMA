function messageFromPayload(payload,status){
 if(payload&&typeof payload==='object')return String(payload.error||payload.reply||payload.message||`Error HTTP ${status}`);
 return String(payload||`Error HTTP ${status}`);
}

async function responseError(response){
 const raw=await response.text().catch(()=>"");
 try{return new Error(messageFromPayload(JSON.parse(raw),response.status));}
 catch{return new Error(messageFromPayload(raw,response.status));}
}

function parseLine(line){
 const clean=line.trim().replace(/^data:\s*/,"");
 if(!clean||clean==='[DONE]')return null;
 try{return JSON.parse(clean);}
 catch{throw new Error('EMMA envió un evento de progreso inválido.');}
}

export async function readNdjsonStream(response,onEvent){
 if(!response?.ok)throw await responseError(response);
 if(!response.body?.getReader)throw new Error('Este navegador no permite recibir la respuesta en tiempo real.');
 const reader=response.body.getReader();
 const decoder=new TextDecoder();
 let buffer='';
 try{
  while(true){
   const {done,value}=await reader.read();
   buffer+=decoder.decode(value||new Uint8Array(),{stream:!done});
   let newline;
   while((newline=buffer.indexOf('\n'))>=0){
    const line=buffer.slice(0,newline);buffer=buffer.slice(newline+1);
    const event=parseLine(line);if(event)await onEvent(event);
   }
   if(done)break;
  }
  const tail=parseLine(buffer);if(tail)await onEvent(tail);
 }finally{reader.releaseLock?.();}
}

export function isAbortError(error){
 return error?.name==='AbortError'||/\babort(?:ed)?\b/i.test(String(error?.message||''));
}

