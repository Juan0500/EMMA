"use strict";
// Entrada al aprendizaje estructurado desde el chat. No guarda sugerencias sin confirmacion.
const TIPOS = ["trabajo", "estudio", "traslado", "descanso", "compromiso", "libre"];
const DIAS = ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"];
function normal(texto) { return String(texto||"").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[¿?¡!.,;]+/g," ").replace(/\s+/g," ").trim(); }
function diasDesde(frase) {
  const s=normal(frase);
  if (/todos los dias|toda la semana/.test(s)) return [0,1,2,3,4,5,6];
  if (/lunes\s+a\s+viernes|lunes\s+(?:hasta|al)\s+viernes|dias habiles/.test(s)) return [0,1,2,3,4];
  if (/fin de semana/.test(s)) return [5,6];
  const encontrados=[];
  DIAS.forEach((d,i)=>{if(new RegExp(`\\b${d}(?:s|es)?\\b`).test(s)) encontrados.push(i);});
  return encontrados;
}
function sugerenciaDeHorario(frase) {
  const s=normal(frase);
  const tipo = /\b(trabaj\w*|oficina|empleo)\b/.test(s) ? "trabajo" :
    /\b(curs\w*|facultad|universidad|estudi\w*|clases)\b/.test(s) ? "estudio" :
    /\b(viaj\w*|traslad\w*|omnibus)\b/.test(s) ? "traslado" :
    /\b(libres?|disponible|hueco)\b/.test(s) ? "libre" : null;
  if (!tipo) return null;
  const h = /(?:de|desde|entre)\s+(\d{1,2})(?::([0-5]\d))?\s*(?:a|hasta|y)\s+(?:las\s+)?(\d{1,2})(?::([0-5]\d))?\b/.exec(s);
  if (!h) return null;
  const hh1=Number(h[1]), mm1=Number(h[2]||0), hh2=Number(h[3]), mm2=Number(h[4]||0);
  const dias=diasDesde(s);
  if (!dias.length || hh1>23 || hh2>23 || hh1*60+mm1 >= hh2*60+mm2) return null;
  return {dias,tipo,inicio:`${String(hh1).padStart(2,"0")}:${String(mm1).padStart(2,"0")}`,
    fin:`${String(hh2).padStart(2,"0")}:${String(mm2).padStart(2,"0")}`,descripcion:""};
}
function responderAprendizaje(mensaje, {ocupado=false}={}) {
  const s=normal(mensaje).replace(/^(?:emma|ema)\s+/, "");
  const pedido=/(?:^(?:quiero|necesito|podes|podrias|ayudame|vamos|ensename)\b.*\b(?:conocerme|conocerme mejor|mi rutina|mis horarios|mi perfil|mi semana|mis prioridades|mi disponibilidad|sobre mi|registrar mis actividades)|\b(?:editar|modificar|corregir|actualiz\w*|registrar|cambiar|completar|ensenar|aprender|cargar)\b.*\b(?:mi rutina|mis horarios|mi perfil|mi semana|mis prioridades|mis actividades|mi disponibilidad)|^(?:conoceme mejor|aprende sobre mi|quiero que me conozcas|abrir formulario de rutina|configurar mi rutina|armemos mi rutina))/.test(s);
  const propuesta=sugerenciaDeHorario(mensaje);
  if (!pedido && !propuesta) return null;
  if (ocupado) return {reply:"Primero confirmá o cancelá la operación pendiente; después te ayudo a actualizar lo que sé de vos.",source:"aprendizaje"};
  const modo=/prioridad|pendiente/.test(s)?"prioridades":/perfil|conocerme|conoceme|conozcas|sobre mi/.test(s)?"perfil":"semana";
  return {
    reply: propuesta ? `Entendí un posible horario de ${propuesta.tipo}. Te lo muestro para que revises los días y horas antes de guardarlo.` :
      "Vamos a organizar lo que sé de vos. Completá o corregí los datos en el formulario del chat; nada se guarda hasta que lo confirmes.",
    view:{kind:"aprendizaje",modo, sugerencia:propuesta||null},source:"aprendizaje",
    interpretacion:{tipo:"aprendizaje"}
  };
}
function validarPrioridades(items) {
  if (!Array.isArray(items) || items.length>25) throw new Error("Podés registrar hasta 25 prioridades.");
  return items.map((it,i)=>{
    const titulo=typeof it?.titulo==="string"?it.titulo.trim():"";
    if (!titulo || titulo.length>120 || /[\u0000-\u001f]/.test(titulo)) throw new Error(`La prioridad ${i+1} necesita un título de hasta 120 caracteres.`);
    if (!["alta","media","baja"].includes(it.nivel)) throw new Error("Elegí un nivel válido.");
    if (typeof it.completada!=="boolean") throw new Error("Estado de prioridad inválido.");
    return {titulo,nivel:it.nivel,completada:it.completada};
  });
}
function crearPrioridades({dbPath}) {
  const Database=require("./sqlite-android.cjs");
  const db=new Database(dbPath,{timeout:3000}); db.pragma("journal_mode = WAL");
  db.exec("CREATE TABLE IF NOT EXISTS emma_prioridades_personales (id INTEGER PRIMARY KEY CHECK(id=1), datos TEXT NOT NULL, actualizado_en TEXT NOT NULL)");
  const leer=db.prepare("SELECT datos, actualizado_en FROM emma_prioridades_personales WHERE id=1");
  const grabar=db.prepare("INSERT INTO emma_prioridades_personales(id,datos,actualizado_en) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET datos=excluded.datos, actualizado_en=excluded.actualizado_en");
  const obtener=()=>{const fila=leer.get();return fila?{items:validarPrioridades(JSON.parse(fila.datos)),actualizado_en:fila.actualizado_en}:{items:[],actualizado_en:null};};
  const guardar=(payload)=>{const items=validarPrioridades(payload?.items); const actualizado_en=new Date().toISOString();grabar.run(JSON.stringify(items),actualizado_en);return {items,actualizado_en};};
  return {obtener,guardar,cerrar:()=>db.close()};
}
function contextoPrioridades(gestor) {
  const activas=gestor.obtener().items.filter(p=>!p.completada).slice(0,8);
  return activas.length ? "\nPRIORIDADES CONFIRMADAS (no son tareas creadas): " + JSON.stringify(activas).slice(0,950)+". Nunca supongas sus horas o plazos." : "";
}
function registrarRutasPrioridades(app,gestor) {
  app.get("/api/learning/priorities",(_req,res)=>{try{res.set("Cache-Control","no-store").json(gestor.obtener());}catch(e){res.status(500).json({error:"No pude leer las prioridades."});}});
  app.put("/api/learning/priorities",(req,res)=>{try{res.set("Cache-Control","no-store").json(gestor.guardar(req.body));}
    catch(e){res.status(400).json({error:e.message});}});
}
module.exports={responderAprendizaje,sugerenciaDeHorario,validarPrioridades,crearPrioridades,registrarRutasPrioridades,contextoPrioridades};
