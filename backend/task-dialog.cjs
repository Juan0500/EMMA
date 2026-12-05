"use strict";
const { corregirEtiquetas } = require("./correction-spelling.cjs");
const { confirmacionNatural, extraerCampos } = require("./intent-flex.cjs");
const { randomUUID } = require("node:crypto");
const EXPIRACION_MS = 5 * 60 * 1000;
const normalizar = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const regexFecha = /\b(hoy|ma[ñn]ana|pasado ma[ñn]ana|\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2})\b/i;
const regexHora = /\b(?:a\s+las?\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/i;
const regexHoraSimple = /\b(?:a\s+las?|hora)\s+([01]?\d|2[0-3])\b/i;
const regexHoraHs = /\b(?:a\s+las?\s+)?([01]?\d|2[0-3])\s*(?:h|hs|hora|horas)\b/i;
const regexHoraAmPm = /\b(?:a\s+las?\s+)?(0?[1-9]|1[0-2])(?:[:.]([0-5]\d))?\s*([ap])\.?\s*m\.?\b/i;
function extraerHora(texto){
 const raw=String(texto||'');let match=raw.match(regexHora);
 if(match)return {match,hora:`${match[1].padStart(2,'0')}:${match[2]}`};
 match=raw.match(regexHoraAmPm);if(match){let hour=Number(match[1]);if(match[3].toLowerCase()==='p'&&hour<12)hour+=12;if(match[3].toLowerCase()==='a'&&hour===12)hour=0;return {match,hora:String(hour).padStart(2,'0')+':'+(match[2]||'00')};}
 match=raw.match(regexHoraHs)||raw.match(regexHoraSimple);return match?{match,hora:`${match[1].padStart(2,'0')}:00`}:null;
}
const tareaExplicita=()=>/\b(?:crear|cre[aá](?:me|la|lo)?|crees|cree|creen|registrar|registr[aá](?:me|la|lo)?|registres|registre|anotar|anot[aá](?:me|la|lo)?|anotes|anote|agregar|agreg[aá](?:me|la|lo)?|agregues|agregue|guardar|guard[aá](?:me|la|lo)?|guardes|guarde)\s+(?:(?:una|la|nueva)\s+)?tarea\b/i;
function alcanceDeTarea(texto){
 const original=String(texto||''),match=tareaExplicita().exec(original);
 if(!match)return original;
 return original.slice(match.index+match[0].length).replace(/^\s*(?:para\s+m[ií])?\s*(?:[,;:–—-]\s*)?(?:(?:sobre|para|de|que\s+diga)\s+)?/i,'');
}

// La descripción se obtiene del propio texto, nunca de una actividad sugerida
// por el modelo. Se omiten solo órdenes de creación, fecha y hora expresas.
function actividadDelTexto(texto) {
  const original = String(texto || "").trim();
  const explicit=tareaExplicita().exec(original);
  let t = (explicit?alcanceDeTarea(original):original).replace(/^(?:emma[,:]?\s*)?/i, "")
    .replace(/^(?:(?:quiero|necesito|me gustar[ií]a)\s+)?(?:crear|cre[aá]|registrar|registr[aá]|anotar|anot[aá]|agregar|agreg[aá]|guardar|guard[aá])\s+(?:(?:una|la|nueva)\s+)?tarea\b\s*(?:para|de|que diga)?\s*/i, "")
    .replace(/^(?:recordame|recu[eé]rdame|tengo que|debo)\s+/i, "")
    .replace(/\b(?:a\s+las?\s+)?(?:[01]?\d|2[0-3]):[0-5]\d\b/ig, "")
    .replace(/\b(?:a\s+las?\s+)?(?:0?[1-9]|1[0-2])(?:[:.][0-5]\d)?\s*[ap]\.?\s*m\.?\b/ig, "")
    .replace(/\b(?:a\s+las?\s+)?(?:[01]?\d|2[0-3])\s*(?:h|hs|hora|horas)\b/ig, "")
    .replace(/\b(?:a\s+las?|hora)\s+(?:[01]?\d|2[0-3])\b/ig, "")
    .replace(/\b(?:hoy|ma[ñn]ana|pasado ma[ñn]ana|\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2})\b/ig, "")
    .replace(/[,:;.!?\s]+$/g, "").replace(/^[,:;.!?\s]+/g, "").trim();
  if (/^(?:(?:quiero|necesito|me gustar[ií]a)\s+)?(?:crear|cre[aá]|registrar|registr[aá]|anotar|anot[aá]|agregar|agreg[aá]|guardar|guard[aá])\s+una?\s+tarea$/i.test(original)) return "";
  if (/^(?:la\s+)?(?:fecha|hora)\b/i.test(t) || /^(?:sin fecha|sin hora)$/i.test(t)) return "";
  return t.slice(0,200);
}

function crearDialogoTareas({ db, validarFecha }) {
  let pendiente = null;
  function vigente() {
    if (pendiente && Date.now() > pendiente.venceEn) pendiente = null;
    return pendiente;
  }
  function faltantes(op) {
    if (op.accion !== "crear_tarea") return [];
    const lista = [];
    if (!op.descripcion.trim()) lista.push("descripción");
    if (!op.fechaDecidida) lista.push("fecha o indicación 'sin fecha'");
    if (op.fechaDecidida && op.fecha && !op.horaDecidida) lista.push("hora o indicación 'sin hora'");
    return lista;
  }
  function resumen(op) {
    if (op.accion === "completar_tarea") return `Completar tarea #${op.tareaId}: ${op.descripcion}`;
    const fecha = op.fechaDecidida ? (op.fecha || "sin fecha") : "por definir";
    const hora = op.horaDecidida ? (op.hora || "sin hora") : "por definir";
    return `Tarea: ${op.descripcion || "sin indicar"} · Fecha: ${fecha} · Hora: ${hora}`;
  }
  function publico() {
    const op = vigente();
    if (!op) return null;
    return { id: op.id, tipo: "tarea", etapa: op.etapa, resumen: resumen(op),
      faltantes: faltantes(op), permiteCorregir: op.accion === "crear_tarea" };
  }
  function pedirOConfirmar(op) {
    if (op.accion === "completar_tarea") {
      op.etapa = "confirmar";
      return `¿Querés marcar esta tarea como completada?\n${resumen(op)}\nElegí Confirmar o Cancelar.`;
    }
    const falta = faltantes(op);
    if (falta.length) {
      op.etapa = "completar";
      if (!op.descripcion) return "¿Qué actividad querés registrar? Describila en pocas palabras.";
      if (!op.fechaDecidida) return "¿Tiene una fecha límite o es una tarea flexible? Podés indicar 'mañana', DD/MM/AAAA, o 'sin fecha' para dejarla pendiente de planificación.";
      return "¿Tiene una hora fija? Decime, por ejemplo, '19:00', o 'sin hora' para planificarla más adelante.";
    }
    const validada = validarFecha(op.fecha, op.hora);
    if (!validada.ok) { op.etapa = "completar"; return validada.error; }
    op.etapa = "confirmar";
    return `Estos son los datos de la tarea:\n${resumen(op)}\n¿Está correcto? Elegí Confirmar, Corregir o Cancelar.`;
  }
  function crear(datos, mensaje = "") {
    const raw = String(mensaje);
    const scope=alcanceDeTarea(raw),n = normalizar(scope);
    // Solo considerar fecha/hora si el usuario las mencionó; nunca valores inventados por el LLM.
    const fechaMencionada = (!raw && Boolean(datos.fecha)) || !!n.match(/\b(?:hoy|manana|pasado manana)\b|\b\d{1,2}\/\d{1,2}\/\d{4}\b|\b\d{4}-\d{2}-\d{2}\b/);
    const horaDetectada=extraerHora(scope);
    const horaMencionada = (!raw && Boolean(datos.hora)) || !!horaDetectada;
    const sinFecha = /\b(sin fecha|sin vencimiento|sin dia)\b/.test(n);
    const sinHora = /\b(sin hora|cualquier hora)\b/.test(n);
    let hora = horaDetectada ? horaDetectada.hora : horaMencionada ? String(datos.hora || "").trim() : "";
    const fechaLocal=scope.match(regexFecha);
    let fecha = fechaLocal ? fechaLocal[1] : fechaMencionada ? String(datos.fecha || "").trim() : "";
    // "Registrá una tarea" sin actividad concreta no admite una descripción inventada.
    const comandoSinActividad = /^(?:emma[,:]?\s*)?(?:(?:registra|registra|registrar|crea|crear|anota|anotar|agrega|agregar|guarda|guardar|agenda|agendar)\s+(?:una?\s+)?tarea)\s*[.!?]*$/.test(n);
    pendiente = {
      id: randomUUID(), accion: "crear_tarea", venceEn: Date.now() + EXPIRACION_MS,
      etapa: "completar", descripcion: comandoSinActividad ? "" : (raw ? actividadDelTexto(raw) : String(datos.descripcion || "").trim().slice(0,200)),
      fecha: sinFecha ? "" : fecha, hora: sinHora || sinFecha ? "" : hora,
      fechaDecidida: sinFecha || !!fecha, horaDecidida: sinHora || sinFecha || !!hora
    };
    return pedirOConfirmar(pendiente);
  }
  function crearEstructurada(datos) {
    const descripcion=String(datos.descripcion||'').trim();
    if(!descripcion||descripcion.length>200)throw Error('La descripción debe tener entre 1 y 200 caracteres.');
    const fecha=/^sin fecha$/i.test(datos.fecha)?'':String(datos.fecha||'').trim();
    const hora=!fecha||/^sin hora$/i.test(datos.hora)?'':String(datos.hora||'').trim().replace(/^a las?\s+/, '');
    const validada=validarFecha(fecha,hora);if(!validada.ok)throw Error(validada.error);
    pendiente={id:randomUUID(),accion:'crear_tarea',venceEn:Date.now()+EXPIRACION_MS,etapa:'confirmar',descripcion,fecha,hora,fechaDecidida:true,horaDecidida:true};
    return pedirOConfirmar(pendiente);
  }
  function completar(id) {
    const actual = db.buscarTarea(id);
    if (!actual) return `No encontré una tarea con el número #${id}.`;
    if (actual.estado === "completada") return `La tarea #${id} ya estaba completada.`;
    pendiente = { id: randomUUID(), accion: "completar_tarea", venceEn: Date.now() + EXPIRACION_MS,
      etapa: "confirmar", tareaId: id, descripcion: actual.descripcion };
    return pedirOConfirmar(pendiente);
  }
  function corregirTexto(op, texto) {
    if (op.accion !== "crear_tarea") return "Para completar una tarea, usá Confirmar o Cancelar.";
    const valor = corregirEtiquetas(String(texto).trim());
    const n = normalizar(valor);
    const lote = extraerCampos(valor, ["descripcion", "fecha", "hora"]);
    if (lote.duplicados.length) return "Mencionaste dos valores para el mismo campo. ¿Cuál es el correcto? Todavía no cambié nada.";
    if (Object.keys(lote.campos).length >= 2) {
      const copia = { ...op };
      for (const [campo, contenido] of Object.entries(lote.campos)) {
        const dato = contenido.trim();
        if (campo === "descripcion") {
          if (!dato || dato.length > 200) return "No pude identificar una descripción válida. La tarea sigue igual.";
          copia.descripcion = dato;
        } else if (campo === "fecha") {
          const v = normalizar(dato);
          if (/^(sin fecha|sin vencimiento|sin dia)$/.test(v)) {
            copia.fecha = ""; copia.hora = ""; copia.fechaDecidida = true; copia.horaDecidida = true;
          } else {
            const m = dato.match(regexFecha);
            if (!m || m[0].length !== dato.length) return "No reconocí la fecha nueva; no cambié ningún dato. Probá con 'mañana' o DD/MM/AAAA.";
            copia.fecha = m[0]; copia.fechaDecidida = true;
          }
        } else if (campo === "hora") {
          const v = normalizar(dato);
          if (/^(sin hora|cualquier hora)$/.test(v)) { copia.hora = ""; copia.horaDecidida = true; }
          else {
            const m = dato.match(regexHora) || dato.match(regexHoraSimple) || dato.match(/^([01]?\d|2[0-3])$/);
            if (!m) return "No entendí la hora nueva; no cambié nada. Decime, por ejemplo, '19:00'.";
            copia.hora = `${m[1].padStart(2,"0")}:${m[2] || "00"}`; copia.horaDecidida = true;
          }
        }
      }
      if (copia.fechaDecidida && (copia.horaDecidida || !copia.fecha)) {
        const comprobacion = validarFecha(copia.fecha, copia.hora);
        if (!comprobacion.ok) return `${comprobacion.error} No cambié ningún dato.`;
      }
      Object.assign(op, {descripcion:copia.descripcion, fecha:copia.fecha, hora:copia.hora,
        fechaDecidida:copia.fechaDecidida,horaDecidida:copia.horaDecidida});
      return `Perfecto, actualicé ${Object.keys(lote.campos).join(", ")}. ${pedirOConfirmar(op)}`;
    }
    let cambio = false;
    if (/\b(sin fecha|no tiene fecha|quita la fecha|sin vencimiento)\b/.test(n)) {
      op.fecha = ""; op.hora = ""; op.fechaDecidida = true; op.horaDecidida = true; cambio = true;
    } else {
      const fecha = valor.match(regexFecha);
      if (fecha) { op.fecha = fecha[1]; op.fechaDecidida = true; cambio = true; }
      if (/\b(sin hora|no tiene hora|quita la hora|cualquier hora)\b/.test(n)) {
        op.hora = ""; op.horaDecidida = true; cambio = true;
      } else {
        const h = valor.match(regexHora) || valor.match(regexHoraSimple);
        if (h) { op.hora = `${h[1].padStart(2,"0")}:${h[2] || "00"}`;
          op.horaDecidida = true; cambio = true;
        }
      }
    }
    const descripcion = valor.match(/\b(?:descripci[oó]n|actividad|nombre de la tarea|texto|tarea)\s*(?:correcta\s+)?(?::|es|=|ser[ií]a|por|a)\s+(.+)/i);
    if (descripcion) {
      const textoNuevo = descripcion[1].trim().replace(/[.!?]+$/, "");
      if (textoNuevo.length > 200) return "La descripción debe tener como máximo 200 caracteres.";
      if (textoNuevo) { op.descripcion = textoNuevo; cambio = true; }
    } else if (!cambio && op.etapa === "completar" && !op.descripcion && valor.length <= 200) {
      op.descripcion = valor; cambio = true;
    }
    // Si el borrador aún no tiene actividad y llegó una frase completa con
    // fecha/hora («Leer matemáticas mañana a las 19:00»), conservar la actividad
    // además de esos datos. No inventar descripciones ni tomar "fecha/hora" como tarea.
    if (!op.descripcion && op.etapa === "completar") {
      const actividad = actividadDelTexto(valor);
      if (actividad && actividad.length <= 200) { op.descripcion = actividad; cambio = true; }
    }
    if (!cambio) return "No entendí qué querés cambiar de la tarea. ¿Es la descripción, la fecha o la hora?";
    return pedirOConfirmar(op);
  }
  function confirmar(id) {
    const op = vigente();
    if (!op || op.id !== id) return "La operación expiró o ya fue confirmada.";
    if (op.etapa !== "confirmar" || faltantes(op).length) return pedirOConfirmar(op);
    if (op.accion === "crear_tarea") {
      const valida = validarFecha(op.fecha, op.hora);
      if (!valida.ok) { op.etapa = "completar"; return valida.error; }
      pendiente = null;
      const idTarea = db.crearTarea(op.descripcion, valida.valor);
      return `Registré la tarea #${idTarea}: ${op.descripcion}.${valida.texto ? ` Fecha: ${valida.texto}.` : " Quedó sin fecha fija, pendiente de planificación."}`;
    }
    pendiente = null;
    const actual = db.buscarTarea(op.tareaId);
    if (!actual) return "La tarea ya no existe. No se realizó ningún cambio.";
    if (actual.estado === "completada") return `La tarea #${op.tareaId} ya estaba completada.`;
    return db.completarTarea(op.tareaId)
      ? `Marqué como completada la tarea #${op.tareaId}: ${actual.descripcion}.`
      : "No pude completar la tarea.";
  }
  function accion(id, tipo) {
    const op = vigente();
    if (!op || op.id !== id) return { error: true, reply: "La operación ya no está pendiente o expiró." };
    if (tipo === "cancelar") { pendiente = null; return { reply: "Operación cancelada. No modifiqué tareas." }; }
    if (tipo === "corregir") {
      if (op.accion !== "crear_tarea") return { reply: "Para completar otra tarea, cancelá y elegí su número." };
      op.etapa = "corregir";
      return { reply: "¿Qué querés cambiar? Podés decirme descripción, fecha y hora en una misma frase." };
    }
    if (tipo === "confirmar") return { reply: confirmar(id) };
    return { error: true, reply: "Acción desconocida." };
  }
  function respuestaMensaje(texto) {
    const op = vigente();
    if (!op) return { manejado: false };
    const n = normalizar(texto).replace(/[.!?¿¡]+$/g, "").trim();
    if (/^(cancelar|cancela|rechazo)$/.test(n)) { pendiente = null;
      return { manejado: true, reply: "Operación cancelada. No modifiqué tareas." }; }
    if (/^(corregir|esta mal|hay un error|no)$/.test(n)) {
      return { manejado: true, reply: accion(op.id, "corregir").reply };
    }
    if (/^(si|confirmo|confirmar|acepto|ok)$/.test(n) || confirmacionNatural(texto)) return { manejado: true, reply: confirmar(op.id) };
    return { manejado: true, reply: corregirTexto(op, texto) };
  }
  return { vigente, publico, crear, crearEstructurada, completar, accion, respuestaMensaje };
}
module.exports = { crearDialogoTareas };
