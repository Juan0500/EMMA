"use strict";

// Sprint 6A: historial local (no se envía a Ollama).
// Se abre una conexión SQLite independiente, sobre el mismo archivo en modo WAL.
const Database = require("./sqlite-android.cjs");
const { dbPath } = require("./db.cjs");
const db = new Database(dbPath);
const normalizarBusqueda = valor => String(valor ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, " ").replace(/\s+/g, " ").trim();
db.pragma("busy_timeout = 5000");
db.pragma("journal_mode = WAL");
db.exec(`
  CREATE TABLE IF NOT EXISTS chat_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    role TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    view_json TEXT,
    created_ms INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_chat_messages_created ON chat_messages(created_ms DESC, id DESC);
`);
// Migración aditiva: el historial antiguo conserva todas sus filas.
if (!db.pragma("table_info(chat_messages)").some(col => col.name === "source")) {
  db.exec("ALTER TABLE chat_messages ADD COLUMN source TEXT NOT NULL DEFAULT 'text'");
}
if (!db.pragma("table_info(chat_messages)").some(col => col.name === "search_text")) {
  db.exec("ALTER TABLE chat_messages ADD COLUMN search_text TEXT NOT NULL DEFAULT ''");
}
// Migración aditiva de registros anteriores, sin modificar sus textos visibles.
const sinIndice = db.prepare("SELECT id, content FROM chat_messages WHERE search_text = ''").all();
const actualizarIndice = db.prepare("UPDATE chat_messages SET search_text = ? WHERE id = ?");
db.transaction(() => { for (const r of sinIndice) actualizarIndice.run(normalizarBusqueda(r.content), r.id); })();
const add = db.prepare(`INSERT INTO chat_messages (role, content, view_json, created_ms, source, search_text) VALUES (?, ?, ?, ?, ?, ?)`);
const addExchange = db.transaction((userMessage, assistantMessage, view, source = "text") => {
  const now = Date.now();
  add.run("user", userMessage, null, now, source === "voice" ? "voice" : "text", normalizarBusqueda(userMessage));
  add.run("assistant", assistantMessage, view ? JSON.stringify(view) : null, now + 1, "text", normalizarBusqueda(assistantMessage));
});
const addOperation = db.transaction((action, assistantMessage, view) => {
  const now = Date.now();
  add.run("user", action, null, now, "text", normalizarBusqueda(action));
  add.run("assistant", assistantMessage, view ? JSON.stringify(view) : null, now + 1, "text", normalizarBusqueda(assistantMessage));
});

// Contexto corto para resolver referencias conversacionales ("eso", "lo anterior",
// etc.). No se entrega el historial completo al modelo ni se usa como autorización.
function recentConversation(limit = 5) {
  const safeLimit = Math.min(5, Math.max(1, Number(limit) || 5));
  return db.prepare("SELECT role, content FROM chat_messages ORDER BY id DESC LIMIT ?")
    .all(safeLimit).reverse().map(row => ({
      role: row.role,
      content: String(row.content || "").slice(0, 800)
    }));
}

const TIME_ZONE = "America/Montevideo";
const dateParts = new Intl.DateTimeFormat("en-US", {
  timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
});
function parts(ms) {
  const obj = Object.fromEntries(dateParts.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { y: +obj.year, m: +obj.month, d: +obj.day,
    h: +obj.hour, min: +obj.minute, s: +obj.second };
}
function uruguayMidnightUtc(y, m, d) {
  const base = Date.UTC(y, m - 1, d);
  // Asegura medianoche local incluso si algún día cambia la zona horaria.
  let candidate = base;
  for (let i = 0; i < 3; i++) {
    const p = parts(candidate);
    const actualAsUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
    candidate += base - actualAsUtc;
  }
  return candidate;
}
function bounds(period, now = Date.now()) {
  if (period === "todo") return [null, null];
  const p = parts(now);
  const midnight = Date.UTC(p.y, p.m - 1, p.d);
  let start;
  let end;
  if (period === "hoy") {
    start = [p.y, p.m, p.d];
    const tomorrow = new Date(midnight + 86400000);
    end = [tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate()];
  } else if (period === "semana") {
    const dow = new Date(midnight).getUTCDay();
    const monday = new Date(midnight - ((dow + 6) % 7) * 86400000);
    const nextMonday = new Date(monday.getTime() + 7 * 86400000);
    start = [monday.getUTCFullYear(), monday.getUTCMonth() + 1, monday.getUTCDate()];
    end = [nextMonday.getUTCFullYear(), nextMonday.getUTCMonth() + 1, nextMonday.getUTCDate()];
  } else if (period === "mes") {
    start = [p.y, p.m, 1];
    end = p.m === 12 ? [p.y + 1, 1, 1] : [p.y, p.m + 1, 1];
  } else {
    throw new Error("Período inválido");
  }
  return [uruguayMidnightUtc(...start), uruguayMidnightUtc(...end)];
}
function listHistory({ period = "hoy", before = null, limit = 60, q = "" } = {}) {
  const [start, end] = bounds(period);
  const where = [];
  const args = [];
  if (start !== null) { where.push("created_ms >= ? AND created_ms < ?"); args.push(start, end); }
  if (before !== null) { where.push("id < ?"); args.push(before); }
  const palabras = normalizarBusqueda(q).split(" ").filter(Boolean).slice(0, 12);
  if (palabras.length) {
    // Los términos pueden aparecer en cualquier orden, sin tildes ni distinción
    // de mayúsculas. Mostrar ambos mensajes del intercambio relacionado.
    const condicion = palabras.map(() => "s.search_text LIKE ? ESCAPE '\\'").join(" AND ");
    const subconsulta = `EXISTS (SELECT 1 FROM chat_messages s WHERE (${condicion}) AND (` +
      `s.id = chat_messages.id OR ` +
      `(s.role = 'user' AND chat_messages.role = 'assistant' AND s.id + 1 = chat_messages.id AND chat_messages.created_ms - s.created_ms BETWEEN 0 AND 1000) OR ` +
      `(s.role = 'assistant' AND chat_messages.role = 'user' AND s.id - 1 = chat_messages.id AND s.created_ms - chat_messages.created_ms BETWEEN 0 AND 1000)))`;
    where.push(subconsulta);
    args.push(...palabras.map(p => `%${p.replace(/[\\%_]/g, "\\$&")}%`));
  }
  const sql = `SELECT id, role, content, view_json, created_ms, source FROM chat_messages ` +
    (where.length ? `WHERE ${where.join(" AND ")} ` : "") +
    `ORDER BY id DESC LIMIT ?`;
  const rows = db.prepare(sql).all(...args, limit + 1);
  const hasMore = rows.length > limit;
  const slice = rows.slice(0, limit);
  const nextBefore = hasMore && slice.length ? slice[slice.length - 1].id : null;
  return {
    messages: slice.reverse().map(row => ({
      id: row.id, role: row.role, content: row.content, source: row.source,
      view: row.view_json ? JSON.parse(row.view_json) : null,
      createdAt: new Date(row.created_ms).toISOString()
    })),
    nextBefore
  };
}

function clearTodayHistory() {
  const [start, end] = bounds("hoy");
  // Solo mensajes: NO borra tareas, finanzas, preferencias ni operaciones.
  return db.prepare("DELETE FROM chat_messages WHERE created_ms >= ? AND created_ms < ?")
    .run(start, end).changes;
}

function registerHistoryRoutes(app) {
  app.delete("/api/history/today", (_req, res) => {
    try {
      const deleted = clearTodayHistory();
      res.set("Cache-Control", "no-store");
      return res.json({ ok: true, deleted, scope: "hoy" });
    } catch (error) {
      console.error("EMMA: error al limpiar historial:", error.message);
      return res.status(500).json({ error: "No se pudieron eliminar los mensajes de hoy." });
    }
  });

  // Captura las respuestas de los endpoints EXISTENTES sin alterar el manejo de
  // confirmaciones, clasificaciones ni operaciones financieras.
  app.use((req, res, next) => {
    if (req.method !== "POST" || !["/api/chat", "/api/chat/stream", "/api/operation"].includes(req.path)) return next();
    const sendJson = res.json.bind(res);
    res.json = function(payload) {
        // La guía es auxiliar; las acciones y formularios sí pertenecen al chat.
        if(payload?.view?.kind==='tour_chat')return sendJson(payload);
      // Chat temporal: no guardar los intercambios en chat_messages.
      // Las operaciones confirmadas siguen modificando las tablas funcionales.
      if (req.body?.temporary === true) return sendJson(payload);
      if ((res.statusCode >= 200 && res.statusCode < 300 || res.statusCode === 409) && payload?.reply) {
        try {
          if (["/api/chat", "/api/chat/stream"].includes(req.path) && typeof req.body?.message === "string") {
            const message = req.body.message.trim();
            if (message && message.length <= 2000) addExchange(message, String(payload.reply), payload.view || null, req.body.source);
          } else if (req.path === "/api/operation") {
            const action = { confirmar: "Confirmar", corregir: "Corregir", cancelar: "Cancelar" }[req.body?.action];
            if (action) addOperation(action, String(payload.reply), payload.view || null);
          }
        } catch (error) {
          // Un fallo del historial nunca debe impedir confirmar una operación.
          console.error("EMMA: no se pudo guardar el historial:", error.message);
        }
      }
      return sendJson(payload);
    };
    next();
  });

  app.get("/api/history", (req, res) => {
    const period = String(req.query.period || "hoy");
    if (!["hoy", "semana", "mes", "todo"].includes(period)) {
      return res.status(400).json({ error: "Período inválido" });
    }
    const beforeRaw = req.query.before;
    const before = beforeRaw === undefined ? null : Number(beforeRaw);
    if (before !== null && (!Number.isSafeInteger(before) || before <= 0)) {
      return res.status(400).json({ error: "Cursor inválido" });
    }
    const requestedLimit = Number(req.query.limit);
    const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
      ? Math.min(100, Math.max(1, Math.trunc(requestedLimit))) : 60;
    const q = String(req.query.q || "").trim().slice(0, 100);
    try {
      return res.json(listHistory({ period, before, limit, q }));
    } catch (error) {
      console.error("EMMA: error de historial:", error.message);
      return res.status(500).json({ error: "No se pudo leer el historial" });
    }
  });
}

module.exports = { registerHistoryRoutes, bounds, listHistory, clearTodayHistory, recentConversation };
