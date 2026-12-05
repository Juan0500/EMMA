'use strict';
// Tour conversacional: todas las elecciones vuelven a /api/chat. No se escriben datos.
const GRUPOS=Object.freeze(require('./skill-catalog.json').map(g=>({id:g.id,titulo:g.title,resumen:g.title,funcionamiento:g.description,acciones:g.actions.flatMap(a=>a.examples.map((example,i)=>[a.title+(i?' · otro ejemplo':''),'/accion '+a.id,example]))})));
const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[¿?¡!.,;:]/g,' ').replace(/\s+/g,' ').trim().replace(/^emma\s+/,'');
const alias={tarea:'tareas',pendientes:'tareas',gastos:'finanzas',ingresos:'finanzas',saldo:'finanzas',compra:'supermercado',carrito:'supermercado',recuerdos:'memoria',perfil:'memoria',rutina:'memoria',funciones:'habilidades',habilidad:'habilidades',ensenar:'aprendizaje',aprender:'aprendizaje',sinonimos:'aprendizaje',frases:'aprendizaje',estudio:'modulos',modulo:'modulos',registros:'modulos',ubicacion:'lugares',playlist:'lugares',qwen:'conversacion',hablar:'conversacion',audio:'voz',microfono:'voz'};
let ultimoPaso=-1; // Solo navegación de la ayuda: no afecta la base ni otras operaciones.
function esPedidoDeGuia(input){
 const s=normalize(input);
 if(/^\/?(?:ayuda|help|manual|guia|comandos|instrucciones)(?:\s+.*)?$/.test(s))return true;
 if(/^(?:que (?:podes|puedes|sabes) hacer|en que me (?:podes|puedes) ayudar|que (?:funciones|habilidades|comandos) (?:tenes|tienes|tiene)|cuales son tus (?:funciones|habilidades|capacidades)|mostrame (?:tus |las )?(?:funciones|habilidades) disponibles|que te puedo pedir|que puedo pedirte)(?:\s+.*)?$/.test(s))return true;
 if(/^(?:como|de que manera) (?:te pido|puedo pedirte|uso|utilizo|se usa|funciona|se hace|registro|agrego|creo)\b/.test(s)&&/\b(emma|tarea|supermercado|finanzas|habilidad|modulo|gasto|ingreso|funcion|compra|recuerdo|lista)\b/.test(s))return true;
 if(/^(?:dame|mostrame|decime) (?:una )?(?:guia|ejemplos|instrucciones)\b/.test(s))return true;
 return false;
}
function obtenerGuia(texto,{modulos=[]}={}){
 if(!esPedidoDeGuia(texto))return null;
 const s=normalize(texto).replace(/^\//,'');
 const list=GRUPOS.map(g=>({...g,acciones:g.acciones.map(([titulo,mensaje,ejemplo])=>({titulo,mensaje,ejemplo}))}));
 const propios=Array.isArray(modulos)?modulos.slice(0,25).map(x=>String(x?.nombre||'').slice(0,80).trim()).filter(Boolean):[];
 if(propios.length)list.push({id:'mis-modulos',titulo:'Tus módulos creados',resumen:'Los módulos que vos creaste en EMMA.',funcionamiento:'Podés consultar los registros y agregarlos indicando el nombre exacto del módulo.',acciones:propios.map(n=>({titulo:'Ver '+n,mensaje:'Mostrame registros del módulo '+n}))});
 let p;
 const args=s.replace(/^(?:ayuda|help|manual|guia|comandos|instrucciones)\b/,'').trim();
 const selector=alias[args]||args;
 if(/^(siguiente|proximo|proxima|avanzar|next)$/.test(args))p=Math.min(ultimoPaso+1,list.length-1);
 else if(/^(anterior|atras|previo|volver)$/.test(args))p=Math.max(ultimoPaso-1,0);
 else if(/^\d+$/.test(args))p=Math.min(Math.max(1,Number(args)),list.length)-1;
 else if(/^(indice|menu|inicio|todo|todos|completa|general|)$/.test(args)||/^(?:que|en que|cuales|mostrame|que te puedo pedir)/.test(s)){p=null;ultimoPaso=-1;}
 else {
   const found=list.findIndex(g=>g.id===selector||normalize(g.titulo)===selector||normalize(g.titulo).includes(selector));
   p=found<0?null:found;
 }
 if(p!==null)ultimoPaso=p;
 const g=p!==null?list[p]:null;
 const reply=g?`**${g.titulo} (${p+1}/${list.length})**\n${g.resumen}\n\n${g.funcionamiento}\n\nEscribí "/ayuda siguiente" para continuar, "/ayuda anterior" para volver o "/ayuda" para ver el índice.`:
  `Ayuda interactiva de EMMA. Bienvenido al recorrido. Tengo ${list.length} temas. Elegí uno con "/ayuda 1" o "/ayuda tareas" y seguí con "/ayuda siguiente". En cada paso vas a ver qué hace la habilidad y cómo pedírmela. También podés escribir con tus propias palabras.`;
 return {reply,view:{kind:'guia_chat',modo:g?'paso':'indice',grupos:g?[g]:list.map(x=>({id:x.id,titulo:x.titulo,resumen:x.resumen})),paso:g?p+1:null,total:list.length},source:'guia_emma',interpretacion:{tipo:'guia'}};
}
module.exports={GRUPOS,normalize,esPedidoDeGuia,obtenerGuia};
