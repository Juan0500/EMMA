"use strict";

const Database = require("./sqlite-android.cjs");

// Borrador financiero persistente, separado de movimientos confirmados.
// MVP actual: un usuario. Todo permanece en la misma BD local de EMMA.
function crearAlmacenBorradorFinanciero(dbPath) {
  const db = new Database(dbPath);
  db.pragma("busy_timeout = 5000");
  db.exec(`
    CREATE TABLE IF NOT EXISTS emma_borrador_financiero (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      contenido TEXT NOT NULL,
      actualizado_en TEXT NOT NULL DEFAULT (datetime('now'))
    )
  `);
  const leer = db.prepare("SELECT contenido FROM emma_borrador_financiero WHERE id = 1");
  const quitar = db.prepare("DELETE FROM emma_borrador_financiero WHERE id = 1");
  const insertar = db.prepare(`
    INSERT INTO emma_borrador_financiero (id, contenido, actualizado_en)
    VALUES (1, ?, datetime('now'))
    ON CONFLICT(id) DO UPDATE SET contenido=excluded.contenido,
      actualizado_en=datetime('now')
  `);

  function guardar(op) {
    if (!op) { quitar.run(); return; }
    insertar.run(JSON.stringify(op));
  }

  function cargar() {
    const fila = leer.get();
    if (!fila) return null;
    try {
      const op = JSON.parse(fila.contenido);
      const valido = op && typeof op === "object" && typeof op.id === "string" &&
        typeof op.operacionId === "string" && Number.isFinite(op.venceEn) &&
        ["movimiento", "saldo_inicial"].includes(op.accion) &&
        ["completar", "corregir", "confirmar"].includes(op.etapa) &&
        (op.accion === "saldo_inicial" || ["gasto", "ingreso"].includes(op.tipo)) &&
        (op.montoCentavos === null || Number.isSafeInteger(op.montoCentavos)) &&
        (op.accion === "saldo_inicial" ||
          (typeof op.descripcion === "string" && typeof op.categoria === "string"));
      if (!valido || op.venceEn <= Date.now()) { quitar.run(); return null; }
      return op;
    } catch (e) {
      // Ante un archivo de estado inválido nunca se ejecuta una operación.
      console.warn("EMMA: se descartó un borrador inválido:", e.message);
      quitar.run();
      return null;
    }
  }

  return { guardar, cargar };
}

module.exports = { crearAlmacenBorradorFinanciero };
