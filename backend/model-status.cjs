async function modelStatus({fetchApi=fetch,platform=process.platform,model='qwen2.5:1.5b'}={}){
 const windows=platform==='win32',provider=windows?'Ollama':'llama-server';
 const url=windows?'http://127.0.0.1:11434/api/tags':'http://127.0.0.1:8080/props';
 try{
  const response=await fetchApi(url,{signal:AbortSignal.timeout(6000)});
  if(!response.ok)return {available:false,reason:'service_error',provider,model,detail:provider+' devolvió HTTP '+response.status};
  const data=await response.json();
  if(windows){
   if(!Array.isArray(data.models))return {available:false,reason:'invalid_response',provider,model,detail:'Ollama devolvió una respuesta de modelos inválida.'};
   if(!data.models.some(item=>item.name===model||item.model===model))return {available:false,reason:'model_missing',provider,model,detail:'Ollama responde, pero no está instalado '+model+'.'};
  }
  return {available:true,provider,model,sleeping:data.is_sleeping===true};
 }catch(error){return {available:false,reason:error.name==='TimeoutError'?'timeout':'unreachable',provider,model,detail:provider+(error.name==='TimeoutError'?' tarda en responder. Se volverá a comprobar.':' no responde. Iniciá EMMA con iniciar-emma.cmd.')};}
}
module.exports={modelStatus};
