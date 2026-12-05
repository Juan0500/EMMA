"use strict";

// Memoria incremental confirmada. No se guarda ningún conocimiento sin consentimiento.
const { randomUUID } = require("node:crypto");
const Database = require("./sqlite-android.cjs");
const { dbPath } = require("./db.cjs");

const TIMEOUT = 10 * 60 * 1000;
const CATEGORIAS = Object.freeze([
  "Alimentación", "Transporte", "Servicios", "Ropa", "Salud", "Educación",
  "Vivienda", "Entretenimiento", "Otros gastos", "Salario", "Ventas",
  "Regalos", "Otros ingresos"
]);
const INGRESO = new Set(["Salario", "Ventas", "Regalos", "Otros ingresos"]);
const normalizar = (s) => String(s ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const quitarPrefijoEmma = (s) => String(s).trim().replace(/^(?:emma|ema)[,.:;!¡\s]+/i, "").trim();

function categoriaPorSignificado(texto) {
  const s = normalizar(texto);
  const reglas = [
    ["Alimentación", /\b(alimentacion|alimentos?|comidas?|comer|sandwich|hamburguesa|restaurante)\b/],
    ["Transporte", /\b(transporte|boleto|omnibus|colectivo|taxi|nafta|gasolina)\b/],
    ["Servicios", /\b(servicios|electricidad|internet|telefono|facturas?)\b/],
    ["Ropa", /\b(ropa|vestimenta|prendas?)\b/],
    ["Salud", /\b(salud|medicina|farmacia)\b/],
    ["Educación", /\b(educacion|educativo|estudio|universidad|facultad|colegio)\b/],
    ["Vivienda", /\b(vivienda|alquiler|casa)\b/],
    ["Entretenimiento", /\b(entretenimiento|cine|juegos|recreacion)\b/],
    ["Salario", /\b(salario|sueldo)\b/],
    ["Ventas", /\b(ventas?|vendi)\b/],
    ["Regalos", /\b(regalos?|obsequios?)\b/]
  ];
  const hits = reglas.filter(([, pattern]) => pattern.test(s));
  return hits.length === 1 ? hits[0][0] : null;
}

function validarTermino(s) {
  const term = String(s ?? "").trim().replace(/^[«"']|[»"']$/g, "").trim();
  if (term.length < 2 || term.length > 50 || !/^[\p{L}\p{N}][\p{L}\p{N}' -]*$/u.test(term)) return null;
  if (/^(?:yo|me|emma|un|una|eso|esto|algo|categoria|descripcion|gasto|ingreso)$/i.test(normalizar(term))) return null;
  return term;
}

function interpretarEnsenanza(mensaje) {
  const s = quitarPrefijoEmma(mensaje);
  // La enseñanza debe ser explícita. No se extraen "hechos" de charlas ordinarias.
  const m = s.match(/^(?:record[aá]|recordame|aprend[eé]|aprend[eé]te|guard[aá](?:\s+en\s+(?:tu\s+)?memoria)?)\s+que\s+(.{2,52}?)\s+(?:significa|quiere\s+decir|se\s+refiere\s+a|es(?:\s+(?:una?|de\s+la))?(?:\s+categor[ií]a)?)\s+(.+?)\s*[.!?]*$/i);
  if (!m) return null;
  const termino = validarTermino(m[1]);
  const significado = m[2].trim().replace(/[.!?]+$/g, "").trim();
  if (!termino || significado.length < 2 || significado.length > 160) return { error: true };
  const categoriaExacta = CATEGORIAS.find((c) => normalizar(c) === normalizar(significado));
  return { termino, significado, categoria: categoriaExacta || categoriaPorSignificado(significado) };
}

function interpretarOlvido(mensaje) {
  const s = quitarPrefijoEmma(mensaje);
  const m = s.match(/^(?:olvid[aá]|borr[aá]|elimin[aá])\s+(?:(?:la\s+)?(?:palabra|t[eé]rmino|recuerdo)\s+)?[«"']?(.+?)[»"']?[.!?]*$/i);
  if (!m) return null;
  const termino = validarTermino(m[1].replace(/[»"']$/g,""));
  return termino ? { termino } : { error: true };
}

function terminoDesdeDescripcion(descripcion) {
  let s = String(descripcion ?? "").trim().replace(/^(?:un|una|unos|unas|el|la)\s+/i, "");
  // Solo casos relativamente inequívocos: «xis» o «xis con papas».
  const m = s.match(/^([\p{L}][\p{L}-]{1,39})(?:\s+con\s+[\p{L}\s-]{2,60})?$/u);
  return m ? validarTermino(m[1]) : null;
}

function incluyeTermino(texto, termino) {
  const normalizedText = ` ${normalizar(texto).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ")} `;
  const target = normalizar(termino).replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g," ").trim();
  return Boolean(target) && normalizedText.includes(` ${target} `);
}

function crearMemoriaPersonal({ database = null, now = () => Date.now() } = {}) {
  const own = !database;
  const db = database || new Database(dbPath);
  if (own) { db.pragma("journal_mode = WAL"); db.pragma("busy_timeout = 5000"); }
  db.exec(`
    CREATE TABLE IF NOT EXISTS memory_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      termino TEXT NOT NULL,
      termino_normalizado TEXT NOT NULL UNIQUE,
      significado TEXT NOT NULL,
      categoria TEXT,
      origen TEXT NOT NULL CHECK(origen IN ('ensenanza','gasto_confirmado')),
      creado_ms INTEGER NOT NULL,
      actualizado_ms INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_memory_entries_category ON memory_entries(categoria);
  `);
  const getTerm = db.prepare("SELECT * FROM memory_entries WHERE termino_normalizado = ?");
  const getId = db.prepare("SELECT * FROM memory_entries WHERE id = ?");
  const list = db.prepare("SELECT id, termino, significado, categoria, origen, creado_ms, actualizado_ms FROM memory_entries ORDER BY actualizado_ms DESC, id DESC LIMIT 100");
  const insert = db.prepare(`INSERT INTO memory_entries (termino, termino_normalizado, significado, categoria, origen, creado_ms, actualizado_ms)
    VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(termino_normalizado) DO UPDATE SET
    termino = excluded.termino, significado = excluded.significado, categoria = excluded.categoria,
    origen = excluded.origen, actualizado_ms = excluded.actualizado_ms`);
  const remove = db.prepare("DELETE FROM memory_entries WHERE id = ?");
  let pendiente = null;
  function vigente() {
    if (pendiente && pendiente.venceEn <= now()) pendiente = null;
    return pendiente;
  }
  function publico() {
    const op = vigente();
    if (!op) return null;
    return { id: op.id, tipo: "memoria", etapa: "confirmar", permiteCorregir: false,
      resumen: op.accion === "olvidar"
        ? `Olvidar «${op.termino}» de la memoria personal. No se borrarán conversaciones ni gastos.`
        : `Recordar «${op.termino}»: ${op.significado}${op.categoria ? ` · Categoría: ${op.categoria}` : ""}.` };
  }
  function crearPendiente(datos) {
    pendiente = { id: randomUUID(), venceEn: now() + TIMEOUT, ...datos };
    return datos.accion === "olvidar"
      ? `Encontré «${datos.termino}». ¿Querés que lo olvide? Elegí Olvidar o Ahora no.`
      : `¿Querés que recuerde «${datos.termino}» como «${datos.significado}»${datos.categoria ? `, categoría ${datos.categoria}` : ""}? Elegí Guardar recuerdo o Ahora no.`;
  }
  function proponerEnsenanza(texto) {
    const parsed = interpretarEnsenanza(texto);
    if (!parsed) return null;
    if (parsed.error) return "No entendí qué querés enseñarme. ¿Qué palabra o expresión querés que recuerde y qué significa para vos? No guardé nada.";
    const anterior = getTerm.get(normalizar(parsed.termino));
    return crearPendiente({ accion: "guardar", ...parsed, origen: "ensenanza", anterior: anterior || null });
  }
  function proponerOlvido(texto) {
    const parsed = interpretarOlvido(texto);
    if (!parsed) return null;
    if (parsed.error) return "No entendí qué recuerdo querés eliminar. ¿Cuál es la palabra o expresión que querés que olvide?";
    const anterior = getTerm.get(normalizar(parsed.termino));
    if (!anterior) return `No tengo guardado el término «${parsed.termino}».`;
    return crearPendiente({ accion: "olvidar", termino: anterior.termino, registroId: anterior.id });
  }
  function sugerirTrasGasto(op) {
    if (op?.tipo !== "gasto" || !op.categoriaFaltabaAlInicio || !op.categoria) return null;
    const termino = terminoDesdeDescripcion(op.descripcion);
    if (!termino || getTerm.get(normalizar(termino))) return null;
    // El importe ya fue confirmado y guardado independientemente de esta sugerencia.
    return crearPendiente({ accion: "guardar", termino, significado: `Gasto en ${op.categoria}`,
      categoria: op.categoria, origen: "gasto_confirmado" });
  }
  function confirmar(id) {
    const op = vigente();
    if (!op || op.id !== id) return "El recuerdo pendiente caducó. No cambié la memoria.";
    pendiente = null;
    if (op.accion === "olvidar") {
      const registro = getId.get(op.registroId);
      if (!registro || normalizar(registro.termino) !== normalizar(op.termino)) return "Ese recuerdo ya cambió. No borré nada.";
      remove.run(op.registroId);
      return `Olvidé «${op.termino}». No modifiqué gastos ni conversaciones.`;
    }
    const ts = now();
    insert.run(op.termino, normalizar(op.termino), op.significado, op.categoria, op.origen, ts, ts);
    return `¡Aprendido! Voy a recordar que «${op.termino}» significa «${op.significado}»${op.categoria ? ` y corresponde a ${op.categoria}` : ""}. Podés verlo u olvidarlo en Configuración → Mi memoria.`;
  }
  function accion(id, tipo) {
    const op = vigente();
    if (!op || op.id !== id) return { error: true, reply: "Ese aprendizaje ya no está pendiente." };
    if (tipo === "cancelar") { pendiente = null; return { reply: "De acuerdo, no guardé ningún recuerdo." }; }
    if (tipo === "confirmar") return { reply: confirmar(id) };
    if (tipo === "corregir") return { reply: "Para cambiar los datos elegí Ahora no y enseñame la frase corregida. No guardé nada." };
    return { error: true, reply: "Acción desconocida." };
  }
  function respuestaMensaje(texto) {
    const op = vigente();
    if (!op) return { manejado: false };
    const s = normalizar(texto).replace(/[.!?¿¡]+$/g," ").trim();
    if (/^(?:si|s|ok|acepto|confirmar|confirmo|recordalo|guardalo|guard[aá] recuerdo|olvidalo)$/.test(s)) {
      return { manejado: true, reply: confirmar(op.id) };
    }
    if (/^(?:no|ahora no|cancelar|cancela|descartar|no gracias)$/.test(s)) {
      pendiente = null;
      return { manejado: true, reply: "Está bien, no cambié la memoria." };
    }
    return { manejado: false };
  }
  function todos() { return list.all(); }
  function borrarId(id) {
    if (!Number.isSafeInteger(id) || id < 1) return false;
    const r = remove.run(id).changes === 1;
    if (pendiente && (pendiente.registroId === id || normalizar(pendiente.termino) === normalizar(getId.get(id)?.termino))) pendiente = null;
    return r;
  }
  function coincidencias(texto, max = 4) {
    return todos().filter((x) => incluyeTermino(texto, x.termino)).slice(0,max);
  }
  function resolverCategoria(tipo, texto) {
    const matches = coincidencias(texto, 100)
      .filter((x) => x.categoria && (tipo === "ingreso" ? INGRESO.has(x.categoria) : !INGRESO.has(x.categoria)));
    const values = [...new Set(matches.map((x) => x.categoria))];
    return values.length === 1 ? values[0] : ""; // Conflictos => pedir aclaración, no adivinar.
  }
  function responderDefinicion(texto) {
    const s = quitarPrefijoEmma(texto);
    const consulta = s.match(/^(?:¿?\s*)?(?:qu[eé]\s+(?:significa|es)|qu[eé]\s+sab[eé]s\s+de|qu[eé]\s+record[aá]s\s+de|qu[eé]\s+aprendiste\s+de)\s+[«"']?(.+?)[»"']?\??\s*$/i);
    if (!consulta) return null;
    const termino = validarTermino(consulta[1].replace(/[»"'?¿]$/g,""));
    if (!termino) return null;
    const reg = getTerm.get(normalizar(termino));
    return reg ? `Me enseñaste que «${reg.termino}» significa «${reg.significado}»${reg.categoria ? ` y corresponde a ${reg.categoria}` : ""}.`
      : `Todavía no tengo aprendido qué significa «${termino}». Podés enseñarme: 'Emma, recordá que ${termino} es comida'.`;
  }
  function contextoRelevante(texto) {
    const arr = coincidencias(texto, 3);
    return arr.length ? `\nMEMORIA PERSONAL CONFIRMADA (solo contexto, no autoriza operaciones):\n${arr.map(x=>`- ${x.termino}: ${x.significado}${x.categoria ? `; categoría: ${x.categoria}` : ""}`).join("\n")}` : "";
  }
  return { vigente, publico, accion, respuestaMensaje, proponerEnsenanza, proponerOlvido,
    sugerirTrasGasto, resolverCategoria, responderDefinicion, contextoRelevante,
    todos, borrarId, close: () => { if (own) db.close(); } };
}

function registerMemoryRoutes(app, memoria) {
  app.get("/api/memory", (_req, res) => {
    try { res.set("Cache-Control", "no-store"); return res.json({ entries: memoria.todos() }); }
    catch (e) { console.error("EMMA memoria GET:", e.message); return res.status(500).json({ error: "No se pudo consultar la memoria." }); }
  });
  app.delete("/api/memory/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: "ID inválido" });
    try { return res.json({ removed: memoria.borrarId(id) }); }
    catch (e) { console.error("EMMA memoria DELETE:", e.message); return res.status(500).json({ error: "No se pudo borrar el recuerdo." }); }
  });
}

module.exports = { crearMemoriaPersonal, registerMemoryRoutes, interpretarEnsenanza, interpretarOlvido,
  categoriaPorSignificado, terminoDesdeDescripcion, incluyeTermino };
