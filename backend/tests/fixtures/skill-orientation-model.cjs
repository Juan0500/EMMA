const realFetch=global.fetch;
global.fetch=async(url,options)=>{
 if(String(url)==='http://127.0.0.1:11434/api/chat'){
  if(process.env.EMMA_TEST_MODEL_DISABLED==='1')throw Error('No debe consultar Qwen después de aprender');
  const body=JSON.parse(options.body),key=body.format?.properties?.skill?'skill':'action';
  return new Response(JSON.stringify({message:{content:JSON.stringify({[key]:key==='skill'?'tareas':'crear_tarea'})}}),{headers:{'Content-Type':'application/json'}});
 }
 return realFetch(url,options);
};
