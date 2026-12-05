"use strict";

// EMMA 10: catálogo de habilidades actuales y lista de futuras habilidades.
// Ninguna solicitud ejecuta código, instala módulos ni concede permisos.
const { randomUUID } = require("node:crypto");
const Database = require("./sqlite-android.cjs");

const ZONA = "America/Montevideo";
const CADUCIDAD_MS = 30 * 60 * 1000;
const CATALOGO=Object.freeze(require('./skill-catalog.json').map(g=>({id:g.id,titulo:g.title,categoria:g.title,descripcion:g.actions.map(a=>a.title).join(' · '),acciones:g.actions})));

function normalizar(texto) {
  return String(texto || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}
function clave(titulo) {
  return normalizar(titulo).replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
}
function fechaLocal(fecha) {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(fecha);
  const v = (tipo) => p.find(x => x.type === tipo).value;
  return `${v("year")}-${v("month")}-${v("day")}`;
}
function sumarDias(diaISO, numero) {
  const d = new Date(`${diaISO}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + numero);
  return d.toISOString().slice(0, 10);
}
function inicioSemana(diaISO) {
  const d = new Date(`${diaISO}T12:00:00Z`);
  return sumarDias(diaISO, -(d.getUTCDay() + 6) % 7);
}
function fechaExplicita(s) {
  const m = s.match(/(?:\b(?:el|dia|fecha|del|de)\s+)(\d{1,2})\/(\d{1,2})\/(\d{4})\b/) ||
    s.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (!m) return null;
  const iso = m[0].includes("/") ? `${m[3]}-${m[2].padStart(2,"0")}-${m[1].padStart(2,"0")}` : `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(`${iso}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : "invalid";
}
function interpretarPeriodo(texto, ahora) {
  const s = normalizar(texto);
  const dia = fechaLocal(ahora);
  const iso = fechaExplicita(s);
  if (iso === "invalid") return { error: "No reconocí esa fecha. Usá DD/MM/AAAA." };
  if (iso) return { inicio: iso, fin: sumarDias(iso, 1), nombre: `del ${iso}` };
  if (/\b(semana pasada|semana anterior)\b/.test(s)) {
    const ini = sumarDias(inicioSemana(dia), -7);
    return { inicio: ini, fin: sumarDias(ini, 7), nombre: "de la semana pasada" };
  }
  if (/\b(esta semana|de la semana|en la semana|semanales|ultima semana)\b/.test(s)) {
    const ini = inicioSemana(dia);
    return { inicio: ini, fin: sumarDias(ini, 7), nombre: "de esta semana" };
  }
  if (/\bayer\b/.test(s)) {
    const ini = sumarDias(dia, -1);
    return { inicio: ini, fin: dia, nombre: "de ayer" };
  }
  if (/\bhoy\b/.test(s)) return { inicio: dia, fin: sumarDias(dia, 1), nombre: "de hoy" };
  return { inicio: null, fin: null, nombre: "registradas" };
}

function crearGestorHabilidades({ dbPath, ahora = () => new Date() }) {
  if (!dbPath) throw new Error("Falta ruta de la base SQLite");
  const db = new Database(dbPath, { timeout: 3000 });
  db.pragma("journal_mode = WAL");
  db.exec(`CREATE TABLE IF NOT EXISTS solicitudes_habilidades (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    titulo TEXT NOT NULL CHECK(length(titulo) BETWEEN 4 AND 160),
    clave TEXT NOT NULL UNIQUE,
    estado TEXT NOT NULL DEFAULT 'pendiente' CHECK(estado IN ('pendiente','implementada')),
    creado_en TEXT NOT NULL,
    implementado_en TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_solicitudes_habilidades_estado
  ON solicitudes_habilidades(estado, creado_en);`);
  const insertar = db.prepare("INSERT OR IGNORE INTO solicitudes_habilidades (titulo, clave, creado_en) VALUES (?, ?, ?)");
  const porClave = db.prepare("SELECT * FROM solicitudes_habilidades WHERE clave = ?");
  const porId = db.prepare("SELECT * FROM solicitudes_habilidades WHERE id = ?");
  const listado = db.prepare("SELECT * FROM solicitudes_habilidades ORDER BY id DESC LIMIT 2000");
  const cambiar = db.prepare("UPDATE solicitudes_habilidades SET estado = ?, implementado_en = ? WHERE id = ?");
  let pendiente = null;

  function vigente() {
    if (pendiente && pendiente.venceEn < ahora().getTime()) pendiente = null;
    return pendiente;
  }
  function publico() {
    const p = vigente();
    return p ? { id: p.id, tipo: "habilidad", etapa: "confirmar", permiteCorregir: false,
      resumen: `Anotar habilidad para el futuro: ${p.titulo}. No se instalará ni activará automáticamente.` } : null;
  }
  function accion(id, opcion) {
    const p = vigente();
    if (!p || p.id !== id) return { error: true, reply: "La propuesta venció o ya fue atendida." };
    if (opcion === "cancelar") { pendiente = null; return { reply: "Perfecto, no anoté esa habilidad." }; }
    if (opcion !== "confirmar") return { error: true, reply: "Elegí Confirmar o Cancelar." };
    pendiente = null;
    insertar.run(p.titulo, clave(p.titulo), ahora().toISOString());
    const fila = porClave.get(clave(p.titulo));
    return { reply: `Anoté la habilidad #${fila.id}: «${fila.titulo}» (${fila.estado}). Aún no está disponible; la podremos implementar más adelante.` };
  }
  function proponer(titulo, ocupado) {
    if (ocupado) return "Primero terminá o cancelá la operación que está en curso. No registré la habilidad.";
    const limpio = String(titulo || "").trim().replace(/[.!?¿¡\s]+$/g, "").trim();
    if (limpio.length < 4 || limpio.length > 160 || !/[\p{L}]/u.test(limpio))
      return "Describime una habilidad concreta (entre 4 y 160 caracteres). No guardé nada.";
    const anterior = porClave.get(clave(limpio));
    if (anterior) return `Ya está registrada como habilidad #${anterior.id}: «${anterior.titulo}», estado: ${anterior.estado}.`;
    pendiente = { id: randomUUID(), titulo: limpio, venceEn: ahora().getTime() + CADUCIDAD_MS };
    return `Todavía no tengo esa habilidad integrada: «${limpio}». ¿Querés anotarla para desarrollarla más adelante? Elegí Confirmar o Cancelar. No voy a ejecutarla ahora.`;
  }
  function esConsultaHabilidades(s) {
    return /\b(habilidades|capacidades|skills)\b/.test(s) &&
      /\b(cuales|que|lista|listar|mostra|mostrame|mostrar|resumen|resumi|pendientes|nuevas|registradas|implementadas|tenes|sabes|aprendiste|aprendidas|disponibles|hoy|ayer|semana|ver)\b/.test(s) || /^habilidades\b/.test(s);
  }
  function catalogo() {
    return CATALOGO.map(s => ({...s}));
  }
  function solicitudes() { return listado.all(); }
  function informe(texto) {
    const s = normalizar(texto);
    const instaladas = /\b(ya sabes|ya tenes|sabes hacer|habilidades actuales|habilidades disponibles|habilidades internas|que habilidades tenes|que habilidades sabes)\b/.test(s);
    if (instaladas) {
      return `Habilidades que ya tengo (${CATALOGO.length}):\n` + CATALOGO.map(h => `• ${h.titulo}`).join("\n") +
        "\nLas solicitudes futuras se guardan aparte.";
    }
    const periodo = interpretarPeriodo(s, ahora());
    if (periodo.error) return periodo.error;
    const filtroEstado = /\b(pendientes|por implementar|sin implementar)\b/.test(s) ? "pendiente" :
      /\b(implementadas|ya implementadas)\b/.test(s) ? "implementada" : null;
    const entradas = solicitudes().filter(h => {
      if (filtroEstado && h.estado !== filtroEstado) return false;
      if (!periodo.inicio) return true;
      const fecha = fechaLocal(new Date(h.creado_en));
      return fecha >= periodo.inicio && fecha < periodo.fin;
    });
    if (!entradas.length) return `No encontré solicitudes de habilidades ${periodo.nombre}${filtroEstado ? ` con estado ${filtroEstado}` : ""}.`;
    const pendientes = entradas.filter(e => e.estado === "pendiente").length;
    const implementadas = entradas.length - pendientes;
    return `Solicitudes de habilidades ${periodo.nombre}: ${entradas.length} (${pendientes} pendientes, ${implementadas} implementadas).\n` +
      entradas.slice(0, 20).map(h => `#${h.id} · ${h.titulo} · ${h.estado} · ${fechaLocal(new Date(h.creado_en))}`).join("\n") +
      (entradas.length > 20 ? `\n…y ${entradas.length - 20} más.` : "");
  }
  function cambiarEstado(id, estado) {
    const fila = porId.get(id);
    if (!fila) return `No encontré una solicitud de habilidad #${id}.`;
    if (fila.estado === estado) return `La habilidad #${id} ya estaba ${estado}.`;
    cambiar.run(estado, estado === "implementada" ? ahora().toISOString() : null, id);
    return `Actualicé la habilidad #${id} a «${estado}». Esto solo cambia el registro: no instala ni modifica funciones.`;
  }
  function procesarMensaje(texto, { ocupado = false } = {}) {
    const original = String(texto || "").trim();
    const s = normalizar(original).replace(/[¡¿]/g, "");
    const p = vigente();
    if (p) {
      if (/^(si|sí|confirmar|confirmo|anotala|anotalo|guardar|guardala|ok|dale)[.!\s]*$/.test(s))
        return accion(p.id, "confirmar").reply;
      if (/^(no|cancelar|cancela|dejalo|ahora no)[.!\s]*$/.test(s))
        return accion(p.id, "cancelar").reply;
      // No bloquear otros flujos: al cambiar de tema, se descarta la propuesta no confirmada.
      pendiente = null;
    }
    const actualizar = s.match(/\b(?:marca|marcar|marc[aá]|pone|poner|pasa|pasar|cambia|cambiar)\s+(?:la\s+)?habilidad\s*#?(\d+)\s+como\s+(implementada|pendiente)\b/) ||
      s.match(/\bhabilidad\s*#?(\d+)\s+(?:ya\s+)?(implementada|pendiente)\b/);
    if (actualizar) return ocupado ? "Primero terminá o cancelá tu operación pendiente." : cambiarEstado(Number(actualizar[1]), actualizar[2]);
    if (esConsultaHabilidades(s)) return ocupado ? "Primero terminá o cancelá la operación pendiente." : informe(original);
    // Sinónimos explícitos para pedidos de habilidad futura (sin tocar otras órdenes).
    const amplia = original.match(/^(?:emma[,;:\s]*)?(?:(?:anot[aá]|registr[aá]|guard[aá]|agreg[aá]|apunt[aá]|reserv[aá]|quiero guardar|quiero agregar)\s+(?:(?:una|la|nueva|otra)\s+)?(?:habilidad|funcionalidad|funci[oó]n|capacidad|feature)(?:\s+(?:nueva|pendiente|futura|para despu[eé]s))?\s*[:\-]\s*)(.+)$/i);
    if (amplia) return proponer(amplia[1], ocupado);
    const explicita = original.match(/^(?:emma[,;:\s]*)?(?:(?:anot[aá]|registr[aá]|guard[aá]|agreg[aá]|quiero (?:anotar|registrar|guardar))\s+(?:una\s+)?habilidad(?:\s+pendiente)?\s*[:\-]?\s*)(.+)$/i) ||
      original.match(/^(?:emma[,;:\s]*)?quiero\s+que\s+(?:aprendas|sepas)\s+(?:a\s+)?(.+)$/i);
    if (explicita) return proponer(explicita[1], ocupado);
    // Solo detectar preguntas explícitas de CAPACIDAD, no consultas generales de conocimiento.
    const posible = original.match(/^(?:emma[,;:\s]*)?[¿\s]*(?:pod[eé]s|puedes|sab[eé]s|sabes|ser[ií]as capaz de)\s+(.+?)[?!.\s]*$/i);
    if (posible) {
      const n = normalizar(posible[1]);
      if (/^(?:decirme|explicarme|contarme|ayudarme a entender|hablar|responder|calcular|hacer una cuenta)\b/.test(n)) return null;
      const necesitaServicioExterno = /\b(correo|email|e-mail|whatsapp|alarma|notificacion|clima|internet|excel|planilla|pdf|reunion|reserva|turno|spotify|youtube|musica|cancion|aplicacion)\b/.test(n);
      if (!necesitaServicioExterno && /\b(registrar|agregar|anotar|crear|listar|consultar|mostrar|completar|marcar|ver|corregir|escuchar|transcribir|leer)\b/.test(n) &&
        /\b(tarea|tareas|gasto|gastos|ingreso|ingresos|saldo|movimientos|recuerdo|historial|voz|mensaje|mensajes)\b/.test(n)) {
        return "Sí, ya tengo una función relacionada con eso. Pedime la acción concreta y te ayudo.";
      }
      return proponer(posible[1], ocupado);
    }
    // Acciones claramente externas y todavía no disponibles. No intercepta
    // tareas, finanzas ni otras operaciones existentes.
    const externa = /\b(correo|email|e-mail|whatsapp|alarma|notificacion|clima|internet|excel|planilla|pdf|reunion|reserva|turno|spotify|youtube|musica|cancion|aplicacion)\b/.test(s);
    const pedido = /^(?:emma[,;:\s]*)?(?:por favor\s+)?(?:manda|mandame|envia|enviame|pone|poneme|programa|programame|busca|buscame|abri|crea|creame|reserva|reservame|notificame|avisame|consulta|consultame)\b/.test(s);
    if (externa && pedido) return proponer(original, ocupado);
    return null;
  }
  return { publico, accion, proponer, procesarMensaje, catalogo, solicitudes, informe, cambiarEstado, cerrar: () => db.close() };
}
module.exports = { crearGestorHabilidades, CATALOGO, interpretarPeriodo, fechaLocal };
