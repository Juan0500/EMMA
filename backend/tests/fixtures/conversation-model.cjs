const realFetch=global.fetch;
global.fetch=async(url,options)=>{
 if(String(url)==='http://127.0.0.1:11434/api/chat'){
  const body=JSON.parse(options.body);let result;
  if(body.format?.properties?.kind){const input=JSON.parse(body.messages.at(-1).content);result=input.contexto.pending?{kind:'datos',value:'mañana'}:{kind:'dato',value:input.contexto.campoEsperado==='monto'?'100.50':input.contexto.campoEsperado==='id'?'1':input.contexto.campoEsperado==='fecha'?'mañana':input.contexto.campoEsperado==='hora'?'19:00':'kg'};}
  else if(body.format?.properties?.skill)result={skill:'tareas'};
  else if(body.format?.properties?.action){const input=JSON.parse(body.messages.at(-1).content);result=/nueva tarea estudiar/.test(input.original)?{action:'crear_tarea',values:{descripcion:'estudiar',fecha:'mañana',hora:'19:00'}}:{action:'crear_tarea'};}
  else result={tipo:'general',respuesta:'Explicación de prueba'};
  return new Response(JSON.stringify({message:{content:JSON.stringify(result)}}),{headers:{'Content-Type':'application/json'}});
 }
 return realFetch(url,options);
};
