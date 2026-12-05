const realFetch=global.fetch;
global.fetch=async(url,options)=>{
 if(String(url)==='http://127.0.0.1:11434/api/chat'){
  const body=JSON.parse(options.body);if(body.stream===true){const q=String(body.messages?.at(-1)?.content||'');if(/respuesta muy lenta/i.test(q))await new Promise((resolve,reject)=>{const timer=setTimeout(resolve,30000);options.signal?.addEventListener('abort',()=>{clearTimeout(timer);reject(Object.assign(Error('cancelled'),{name:'AbortError'}));},{once:true});});const parts=['Este es ','un mensaje ','progresivo.'];return new Response(parts.map((content,index)=>JSON.stringify({message:{role:'assistant',content},done:index===parts.length-1})+'\n').join(''),{headers:{'Content-Type':'application/x-ndjson'}});}if(body.format?.properties?.skills){if(process.env.EMMA_TEST_FORBID_RESOURCE_CLASSIFIER==='1')throw Error('El enrutamiento por reglas no debe invocar el clasificador de recursos');const input=JSON.parse(body.messages.at(-1).content),q=input.request||'';const skills=/estudiar|tareas|tarea/i.test(q)?['tareas']:/voz/i.test(q)?['voz']:/hola/i.test(q)?['conversacion']:['supermercado'];return new Response(JSON.stringify({message:{content:JSON.stringify({skills})}}),{headers:{'Content-Type':'application/json'}});}if(body.format?.properties?.decision){return new Response(JSON.stringify({message:{content:JSON.stringify({decision:'corregir'})}}),{headers:{'Content-Type':'application/json'}});}if(body.format==='json'||body.format?.properties?.statements){
   const input=JSON.parse(body.messages.at(-1).content),request=input.solicitud,month=input.contexto.mesActual;
   let plan;
   if(/tareas pendientes/i.test(request))plan={summary:'Consultar las tareas pendientes',question:'',statements:[{sql:"SELECT id,descripcion,fecha_limite,estado FROM tareas WHERE estado='pendiente'",params:[]}]};
   else if(/estudiar/i.test(request)){
    const next=new Date(input.contexto.fechaActual+'T12:00:00Z');next.setUTCDate(next.getUTCDate()+1);const date=next.toISOString().slice(0,10)+'T19:00:00';
    plan={summary:'Crear una tarea para estudiar mañana a las 19:00',question:'',statements:[{sql:'INSERT INTO tareas(descripcion,fecha_limite) VALUES (?,?)',params:['estudiar',date]}]};
   }else if(/configurar.*voz|voz.*configura/i.test(request))plan={summary:'Abrir la configuración de voz',question:'',statements:[],tool:{action:'voz_configurar',params:{}}};
   else if(/hola/i.test(request)&&!/carrito/i.test(request))plan={summary:'',question:'',response:'Hola, soy EMMA. ¿En qué te ayudo?',statements:[]};
   else if(/3 de 5/.test(request)&&!/1.*3.*5/.test(request.split('Aclaración del usuario:')[1]||''))plan={summary:'',question:'¿Cuáles tres productos querés borrar? Decime sus números o nombres.',statements:[]};
   else if(/Aclaración del usuario/.test(request))plan={summary:'Borrar solo los productos 1, 3 y 5 del carrito de este mes',question:'',statements:[{sql:'DELETE FROM supermercado_items WHERE lista_id IN (SELECT id FROM supermercado_listas WHERE periodo=?) AND id IN (?,?,?)',params:[month,1,3,5]}]};
   else plan={summary:'Vaciar los productos del carrito del mes actual',question:'',statements:[{sql:'DELETE FROM supermercado_items WHERE lista_id IN (SELECT id FROM supermercado_listas WHERE periodo=?)',params:[month]}]};
   return new Response(JSON.stringify({message:{content:JSON.stringify(plan)}}),{headers:{'Content-Type':'application/json'}});
  }
 }
 return realFetch(url,options);
};
