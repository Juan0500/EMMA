'use strict';
const actualFetch=global.fetch;
global.fetch=async(url,options)=>{
 if(String(url)==='http://127.0.0.1:11434/api/chat'){
  const body=JSON.parse(options.body),action=body.format?.properties?.action;
  return new Response(JSON.stringify({message:{content:action?JSON.stringify({action:'completar_tarea'}):'Esta es una explicación del modelo local de prueba; no ejecuté acciones.'}}),{headers:{'Content-Type':'application/json'}});
 }
 return actualFetch(url,options);
};

