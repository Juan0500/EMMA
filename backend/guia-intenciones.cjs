'use strict';
const crypto = require('node:crypto');
const ACCIONES = Object.freeze([
  {id:'consultar_tareas',titulo:'Ver tareas pendientes',campo:null},
  {id:'consultar_tareas_completadas',titulo:'Ver tareas terminadas',campo:null},
  {id:'completar_tarea',titulo:'Completar una tarea',campo:'id'},
  {id:'crear_tarea',titulo:'Crear una tarea',campo:'descripcion'},
  {id:'consultar_saldo',titulo:'Consultar mi saldo',campo:null},
  {id:'consultar_movimientos',titulo:'Ver movimientos financieros',campo:null},
  {id:'gasto',titulo:'Registrar un gasto',campo:'movimiento'},
  {id:'ingreso',titulo:'Registrar un ingreso',campo:'movimiento'}
]);
const normal = t => String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[¿?¡!.,;:«»"']/g,' ').replace(/\s+/g,' ').trim().replace(/^emma\s+/, '');
const insegura = s=> /\b(no|nunca|sin|jamas|ignora|omite|borra|elimina|cancelar|confirmar|aprende|guarda|guardes|supongamos|hipotetico|quiero que no)\b/.test(s);
function patronSeguro(frase,tipo,id){
  const s=normal(frase); if(!s||s.length>140||insegura(s)||s.split(/\s+/).length>24)return null;
  if(tipo==='completar_tarea'){
    const nums=[...s.matchAll(/\b\d+\b/g)].map(x=>Number(x[0]));
    if(nums.length===0 && s.length<=70)return s;
    if(nums.length!==1||nums[0]!==id||!Number.isSafeInteger(id)||id<=0)return null;
    return s.replace(/\b\d+\b/,'{id}');
  }
  if(!['consultar_tareas','consultar_tareas_completadas','consultar_saldo','consultar_movimientos', 'crear_tarea','gasto','ingreso'].includes(tipo))return null;
  if(/\d/.test(s))return null;
  return s;
}
function crearGuiaIntenciones({dbPath, Database, reloj=()=>Date.now()}){
  const DB=Database||require('./sqlite-android.cjs'); const db=new DB(dbPath);
  db.exec('CREATE TABLE IF NOT EXISTS emma_guia_frases (patron TEXT PRIMARY KEY, tipo TEXT NOT NULL, creado INTEGER NOT NULL)');
  let sesion=null;
  const nueva=(frase)=>({id:crypto.randomBytes(10).toString('hex'),frase:String(frase).slice(0,180),etapa:'destino',tipo:null,datos:null,fecha:reloj()});
  function vigente(id){if(!sesion||sesion.id!==id||reloj()-sesion.fecha>600000)return false;return true;}
  function vista(){if(!sesion)return null;return {kind:'guia',id:sesion.id,etapa:sesion.etapa,frase:sesion.frase,accion:sesion.tipo,opciones:ACCIONES};}
  function iniciar(frase){sesion=nueva(frase);return {reply:'No entendí con suficiente seguridad qué querés hacer. No ejecuté nada. ¿Buscabas una habilidad de EMMA o una respuesta del modelo?',guia:vista(),source:'aclaracion'};}
  function esAmbigua(frase){
    const s=normal(frase); if(!s||s.length>180)return false;
    if(/^(?:que|cual|quien|por que|como funciona|explicame|contame|hablame|podrias explicarme)\b/.test(s) && !/\b(tarea|tareas|saldo|movimiento|gasto|ingreso)\b/.test(s))return false;
    // Detecta posibles instrucciones operativas sin atribuir una habilidad por intuición.
    return /\b(tasks?|tareas?|pendientes?|complet\w*|finaliz\w*|termin\w*|exoner\w*|saldo|movimientos?|gastos?|pagos?|cobr\w*|ingresos?|registr\w*|anot\w*|crea\w*|borr\w*|elimin\w*|actualiz\w*|organiz\w*|agend\w*|recordatorio|recordame)\b/.test(s);
  }
  function aprender(texto,tipo,id){const p=patronSeguro(texto,tipo,Number(id)); if(!p)return false;db.prepare('INSERT OR REPLACE INTO emma_guia_frases(patron,tipo,creado) VALUES(?,?,?)').run(p,tipo,reloj());return true;}
  function resolver(frase){const s=normal(frase);if(!s||insegura(s))return null;
    for(const r of db.prepare('SELECT patron,tipo FROM emma_guia_frases ORDER BY creado DESC LIMIT 100').all()){
      if(r.tipo==='completar_tarea'){
        if(!r.patron.includes('{id}')){if(s===r.patron)return {tipo:r.tipo,id:null};const m=s.match(new RegExp('^'+r.patron.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?:\\s+(?:la\\s+)?tarea(?:\\s+numero)?\\s+)(\\d{1,7})$'));if(m&&Number(m[1])>0)return {tipo:r.tipo,id:Number(m[1])};continue;}
        const v=r.patron.split('{id}');if(v.length!==2||!s.startsWith(v[0])||!s.endsWith(v[1]))continue;
        const n=s.slice(v[0].length,s.length-v[1].length);if(/^\d{1,7}$/.test(n)&&Number(n)>0)return {tipo:r.tipo,id:Number(n)};
      }else if(s===r.patron) return {tipo:r.tipo};
    }return null;
  }
  function iniciarAprendida(frase,tipo){sesion=nueva(frase);sesion.tipo=tipo;sesion.etapa='datos';sesion.aprendida=true;return {reply:'Reconocí tu expresión aprendida. Completá los datos antes de ejecutar.',guia:vista(),source:'aprendida'};}
  function elegir(payload){
    if(!payload||!vigente(payload.id))return {reply:'La aclaración expiró. Volvé a enviar la solicitud.',source:'aclaracion'};
    const op=payload.op;
    if(op==='cancelar'){sesion=null;return {reply:'De acuerdo, no hice cambios.',source:'aclaracion'};}
    if(op==='local'){sesion.etapa='lista';return {reply:'Elegí la habilidad exacta. No voy a suponer qué quisiste decir.',guia:vista(),source:'aclaracion'};}
    if(op==='modelo'){const frase=sesion.frase;sesion=null;return {modelo:frase};}
    if(op==='accion' && sesion.etapa==='lista'){
      const item=ACCIONES.find(x=>x.id===payload.tipo);
      if(!item)return {reply:'Esa habilidad no está disponible.',guia:vista(),source:'aclaracion'};
      sesion.tipo=item.id;sesion.etapa=item.campo?'datos':'esperando';
      return item.campo ? {reply:'Indicame los datos de la acción elegida. Revisaré la operación antes de guardarla.',guia:vista(),source:'aclaracion'} : {ejecutar:{tipo:item.id,datos:{},frase:sesion.frase},source:'aclaracion'};
    }
    if(op==='ejecutar' && sesion.etapa==='datos'){
      const item=ACCIONES.find(x=>x.id===sesion.tipo);
      if(!item)return {reply:'La acción no está disponible.',source:'aclaracion'};
      const datos=payload.datos&&typeof payload.datos==='object'?payload.datos:{};
      const n=Number(datos.id);
      if(item.campo==='id' && (!Number.isSafeInteger(n)||n<=0||n>9999999))return {reply:'Necesito un número de tarea válido.',guia:vista(),source:'aclaracion'};
      if(item.campo==='descripcion' && (typeof datos.descripcion!=='string'||!datos.descripcion.trim()||datos.descripcion.length>130))return {reply:'Escribí una descripción de tarea válida.',guia:vista(),source:'aclaracion'};
      if(item.campo==='movimiento' && (!/^\d+(?:[.,]\d{1,2})?$/.test(String(datos.monto||''))||typeof datos.descripcion!=='string'||!datos.descripcion.trim()||datos.descripcion.length>100))return {reply:'Indicá un monto positivo y una descripción.',guia:vista(),source:'aclaracion'};
      sesion.datos=datos;sesion.etapa='esperando';return {ejecutar:{tipo:item.id,datos,frase:sesion.frase},source:'aclaracion'};
    }
    if(op==='aprender' && sesion.etapa==='oferta'){
      const expresion=typeof payload.frase==='string'?payload.frase.trim():sesion.frase;
      const ok=aprender(expresion,sesion.tipo,sesion.datos?.id);
      if(!ok)return {reply:'Esa expresión no es segura o incluye datos concretos. Probá con palabras que describan solo la acción.',guia:vista(),source:'aclaracion'};
      sesion=null;return {reply:'Aprendí esa forma de pedir la habilidad. La próxima vez te pediré los datos necesarios y confirmaré antes de modificar algo.',source:'aprendizaje'};
    }
    if(op==='omitir' && sesion.etapa==='oferta'){sesion=null;return {reply:'No guardé esa expresión.',source:'aprendizaje'};}
    return {reply:'Esa opción ya no está disponible. Volvé a elegir.',guia:vista(),source:'aclaracion'};
  }
  function resultado(tipo,datos){
    if(!sesion || sesion.tipo!==tipo)return null;
    if(sesion.aprendida){sesion=null;return null;}
    sesion.datos=datos;sesion.etapa='oferta';sesion.fecha=reloj();
    // No elegimos por el usuario qué parte de su frase memorizar.
    // El formulario permite escribir una expresión distinta y validarla al confirmar.
    return vista();
  }
  function cancelar(){sesion=null;}
  function vincularPendiente(id){if(sesion?.etapa==='esperando'&&typeof id==='string')sesion.pendienteId=id;}
  function alConfirmar(id){
    if(!sesion || sesion.etapa!=='esperando' || !sesion.pendienteId || sesion.pendienteId!==id)return null;
    return resultado(sesion.tipo,sesion.datos||{});
  }
  function listar(){return db.prepare('SELECT patron,tipo FROM emma_guia_frases ORDER BY creado DESC LIMIT 100').all();}
  function cerrar(){if(typeof db.close==='function' && db.open!==false)db.close();}
  return {iniciar,iniciarAprendida,esAmbigua,elegir,resultado,vincularPendiente,alConfirmar,resolver,cancelar,listar,vista,cerrar,acciones:ACCIONES};
}
module.exports={crearGuiaIntenciones,patronSeguro,normal};
