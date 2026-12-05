"use strict";
// Horarios declarados, separados del texto libre. No se infiere disponibilidad del silencio.
const Database = require("./sqlite-android.cjs");
const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const TIPOS = ["trabajo", "estudio", "traslado", "descanso", "compromiso", "libre"];
const MINUTOS = /^([01]\d|2[0-3]):([0-5]\d)$/;
function minutos(hora) {
  const m = typeof hora === "string" && MINUTOS.exec(hora);
  if (!m) throw new Error("Ingresá horas válidas en formato HH:MM (24 horas).");
  return Number(m[1]) * 60 + Number(m[2]);
}
function validarAgenda(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload) || !Array.isArray(payload.bloques)) {
    throw new Error("La rutina debe contener una lista de bloques.");
  }
  if (payload.bloques.length > 90) throw new Error("La rutina admite hasta 90 bloques semanales.");
  const bloques = payload.bloques.map((b, i) => {
    if (!b || typeof b !== "object" || Array.isArray(b)) throw new Error(`Bloque ${i+1} inválido.`);
    if (!Number.isInteger(b.dia) || b.dia < 0 || b.dia > 6) throw new Error(`El bloque ${i+1} necesita un día.`);
    if (!TIPOS.includes(b.tipo)) throw new Error(`Tipo de actividad incorrecto en el bloque ${i+1}.`);
    if (typeof b.descripcion !== "string" || b.descripcion.length > 90 || /[\u0000-\u001f]/.test(b.descripcion)) {
      throw new Error(`La descripción del bloque ${i+1} debe tener hasta 90 caracteres.`);
    }
    const ini = minutos(b.inicio), fin = minutos(b.fin);
    if (fin <= ini) throw new Error(`En el bloque ${i+1}, el fin debe ser posterior al inicio. Dividí los turnos nocturnos en dos días.`);
    const descripcion = b.descripcion.trim();
    return { dia:b.dia, tipo:b.tipo, descripcion, inicio:b.inicio, fin:b.fin };
  });
  bloques.sort((a,b) => a.dia - b.dia || a.inicio.localeCompare(b.inicio) || a.fin.localeCompare(b.fin));
  for (let i = 1; i < bloques.length; i++) {
    const a = bloques[i-1], b = bloques[i];
    if (a.dia === b.dia && minutos(a.fin) > minutos(b.inicio)) {
      throw new Error(`Se superponen dos bloques del ${DIAS[b.dia]} (${a.inicio}–${a.fin} y ${b.inicio}–${b.fin}). Corregí los horarios antes de guardar.`);
    }
  }
  return { bloques };
}
function textoAgenda(bloques, limite=2600) {
  const filas = bloques.map(b=>`${DIAS[b.dia]} ${b.inicio}-${b.fin}: ${b.tipo}${b.descripcion ? ` (${b.descripcion})` : ""}`);
  let texto = filas.join("; ");
  if (texto.length > limite) texto = filas.slice(0,25).join("; ").slice(0,limite) + "… [agenda incompleta; pedir datos]";
  return texto;
}
function libresValidos(bloques, minutosMinimos=30) {
  return bloques.filter(b => b.tipo === "libre" && minutos(b.fin)-minutos(b.inicio)>=minutosMinimos);
}
function sumarMinutos(hora, n) {
  const total = minutos(hora) + n;
  return `${String(Math.floor(total/60)).padStart(2,"0")}:${String(total%60).padStart(2,"0")}`;
}
function sugerenciaSegura(bloques, objetivo="") {
  const fijos = bloques.filter(b=>b.tipo!=="libre");
  const resumen = fijos.length ? `Tengo registrados tus compromisos: ${textoAgenda(fijos,660)}.` : "Todavía no tengo compromisos fijos definidos para tu semana.";
  const libres = libresValidos(bloques).slice(0,2);
  if (!libres.length) return `${resumen} Para proponerte horas concretas sin pisar trabajo, estudio ni traslados, agregá en Conocernos mejor al menos un bloque de «Tiempo libre confirmado» de 30 minutos o más. No voy a asumir que todo horario vacío está disponible.`;
  const sugerencias = libres.map(b => `${DIAS[b.dia]} de ${b.inicio} a ${sumarMinutos(b.inicio, Math.min(40,minutos(b.fin)-minutos(b.inicio)))}`).join(" y ");
  const accion = objetivo ? ` para avanzar con «${objetivo}»` : " para una actividad prioritaria";
  return `${resumen} Como me confirmaste estos espacios libres, te propongo reservar ${sugerencias}${accion}. Reservamos solo esos bloques, no los horarios ocupados. ¿Qué actividad concreta querés priorizar primero?`;
}
// Guard de rangos propuestos: todo bloque nuevo explícito tiene que estar dentro de un tiempo libre confirmado.
function respetaDisponibilidad(texto,bloques) {
  const propuestas = [...String(texto||"").matchAll(/\b(?:de|desde|entre)\s+(\d{1,2}):([0-5]\d)\s*(?:a|hasta|y|-)\s*(\d{1,2}):([0-5]\d)/gi)];
  const libres = libresValidos(bloques);
  for (const m of propuestas) {
    const ini = Number(m[1])*60 + Number(m[2]), fin = Number(m[3])*60 + Number(m[4]);
    // Respetar también el día mencionado inmediatamente antes de la franja.
    const previo = String(texto).slice(Math.max(0,m.index - 35),m.index).toLowerCase();
    const diasMencionados = [...previo.matchAll(/\b(lunes|martes|miércoles|miercoles|jueves|viernes|sábado|sabado|domingo)\b/g)];
    const ultimoDia = diasMencionados.length ? diasMencionados[diasMencionados.length-1][1].normalize("NFD").replace(/[\u0300-\u036f]/g, "") : null;
    if (fin <= ini || !libres.some(b =>
      (!ultimoDia || DIAS[b.dia].normalize("NFD").replace(/[\u0300-\u036f]/g, "") === ultimoDia) &&
      minutos(b.inicio)<=ini && minutos(b.fin)>=fin)) return false;
  }
  // Si inventa horas con dos puntos que no aparecen en el calendario, también se descarta.
  const horasPermitidas = new Set(bloques.flatMap(b=>[b.inicio,b.fin]));
  for (const m of String(texto||"").matchAll(/\b([01]?\d|2[0-3]):([0-5]\d)\b/g)) {
    const h = `${m[1].padStart(2,"0")}:${m[2]}`;
    if (!horasPermitidas.has(h) && !libres.some(b=>minutos(b.inicio)<=minutos(h) && minutos(h)<=minutos(b.fin))) return false;
  }
  return true;
}
function crearRutinaSemanal({ dbPath }) {
  if (!dbPath) throw new Error("Falta la ruta de la base de datos.");
  const db = new Database(dbPath, {timeout:3000});
  db.pragma("journal_mode = WAL");
  db.exec("CREATE TABLE IF NOT EXISTS emma_rutina_semanal (id INTEGER PRIMARY KEY CHECK (id=1), datos TEXT NOT NULL, actualizado_en TEXT NOT NULL)");
  const leer = db.prepare("SELECT datos, actualizado_en FROM emma_rutina_semanal WHERE id=1");
  const grabar = db.prepare("INSERT INTO emma_rutina_semanal (id,datos,actualizado_en) VALUES (1,?,?) ON CONFLICT(id) DO UPDATE SET datos=excluded.datos, actualizado_en=excluded.actualizado_en");
  const borrar = db.prepare("DELETE FROM emma_rutina_semanal WHERE id=1");
  function obtener() {
    const fila = leer.get();
    return fila ? {...validarAgenda(JSON.parse(fila.datos)), actualizado_en:fila.actualizado_en} : {bloques:[], actualizado_en:null};
  }
  function establecer(datos) {
    const valido = validarAgenda(datos);
    const ahora = new Date().toISOString();
    grabar.run(JSON.stringify(valido),ahora);
    return {...valido, actualizado_en:ahora};
  }
  function eliminar() {borrar.run();return {eliminado:true};}
  function contexto() {
    const bloques=obtener().bloques;
    return bloques.length ? `\nAGENDA ESTRUCTURADA DECLARADA (prioridad sobre horarios antiguos de texto libre): ${textoAgenda(bloques)}. `+
      `Solo los bloques «libre» son disponibilidad CONFIRMADA; los otros están ocupados. Nunca inventes franjas ni coloques actividades encima de compromisos. `+
      `Si no hay bloques libres, pedí disponibilidad antes de proponer horas exactas.` :
      "\nNo hay agenda semanal estructurada; no supongas disponibilidad.";
  }
  return {obtener,establecer,eliminar,contexto,cerrar:()=>db.close()};
}
function registrarRutasRutina(app,rutina) {
  app.get("/api/routine",(_req,res)=>{try{res.set("Cache-Control","no-store").json(rutina.obtener());}catch(e){res.status(500).json({error:"No se pudo leer la rutina."});}});
  app.put("/api/routine",(req,res)=>{try{res.set("Cache-Control","no-store").json(rutina.establecer(req.body));}
    catch(e){if(/bloque|rutina|horas|superponen|turnos|descripción|Tipo|día|lista|HH:MM/i.test(e.message)) return res.status(400).json({error:e.message});
      console.error("Rutina:",e.message);res.status(500).json({error:"No se pudo guardar la rutina."});}});
  app.delete("/api/routine",(_req,res)=>{try{res.json(rutina.eliminar());}catch(e){res.status(500).json({error:"No se pudo borrar la rutina."});}});
}
module.exports = {DIAS,TIPOS,minutos,validarAgenda,textoAgenda,libresValidos,sugerenciaSegura,respetaDisponibilidad,crearRutinaSemanal,registrarRutasRutina};
