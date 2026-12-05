"use strict";

const fs = require("node:fs");
const path = require("node:path");
const Database = require("./sqlite-android.cjs");

// La base se guarda fuera de OneDrive; se sincronizará de forma segura en futuras etapas.
const dataDir = process.env.EMMA_DATA_DIR || (process.platform === "win32" && process.env.LOCALAPPDATA
  ? path.join(process.env.LOCALAPPDATA, "EMMA")
  : path.join(__dirname, "data"));
fs.mkdirSync(dataDir, { recursive: true });

const dbPath = path.join(dataDir, "emma.sqlite");
const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS tareas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  descripcion TEXT NOT NULL CHECK(length(descripcion) BETWEEN 1 AND 200),
  fecha_limite TEXT,
  estado TEXT NOT NULL DEFAULT 'pendiente'
    CHECK(estado IN ('pendiente', 'completada')),
  creada_en TEXT NOT NULL DEFAULT (datetime('now')),
  completada_en TEXT
);
CREATE INDEX IF NOT EXISTS idx_tareas_estado_fecha
ON tareas(estado, fecha_limite);
`);

const insertTask = db.prepare(`
  INSERT INTO tareas (descripcion, fecha_limite)
  VALUES (?, ?)
`);
const listPendingTasks = db.prepare(`
  SELECT id, descripcion, fecha_limite
  FROM tareas
  WHERE estado = 'pendiente'
  ORDER BY (fecha_limite IS NULL), fecha_limite, id
  LIMIT 10
`);
const listCompletedTasks = db.prepare(`
  SELECT id, descripcion, fecha_limite, completada_en
  FROM tareas
  WHERE estado = 'completada'
  ORDER BY completada_en DESC, id DESC
  LIMIT 10
`);
const completeTask = db.prepare(`
  UPDATE tareas
  SET estado = 'completada', completada_en = datetime('now')
  WHERE id = ? AND estado = 'pendiente'
`);
const getTask = db.prepare(`SELECT id, descripcion, estado FROM tareas WHERE id = ?`);

function crearTarea(descripcion, fechaLimite) {
  const result = insertTask.run(descripcion, fechaLimite);
  return Number(result.lastInsertRowid);
}
function listarPendientes() {
  return listPendingTasks.all();
}
function listarCompletadas() {
  return listCompletedTasks.all();
}
function completarTarea(id) {
  return completeTask.run(id).changes === 1;
}
function buscarTarea(id) {
  return getTask.get(id);
}

module.exports = { dbPath, crearTarea, listarPendientes, listarCompletadas, completarTarea, buscarTarea };

// FINANZAS DEL MVP: nuevos objetos sin modificar los registros de tareas existentes.
db.exec(`
CREATE TABLE IF NOT EXISTS movimientos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo TEXT NOT NULL CHECK(tipo IN ('ingreso', 'gasto')),
  monto_centavos INTEGER NOT NULL CHECK(monto_centavos > 0),
  categoria TEXT NOT NULL,
  descripcion TEXT NOT NULL,
  fecha TEXT NOT NULL,
  operacion_id TEXT NOT NULL UNIQUE,
  creado_en TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_movimientos_fecha ON movimientos(fecha DESC, id DESC);
CREATE TABLE IF NOT EXISTS configuracion_finanzas (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  saldo_inicial_centavos INTEGER NOT NULL DEFAULT 0 CHECK(saldo_inicial_centavos >= 0),
  actualizada_en TEXT NOT NULL DEFAULT (datetime('now'))
);
INSERT OR IGNORE INTO configuracion_finanzas (id, saldo_inicial_centavos) VALUES (1, 0);
`);

const insertarMovimiento = db.prepare(`
  INSERT OR IGNORE INTO movimientos (
    tipo, monto_centavos, categoria, descripcion, fecha, operacion_id
  ) VALUES (?, ?, ?, ?, ?, ?)
`);
const consultarMovimientoPorOperacion = db.prepare(`
  SELECT id FROM movimientos WHERE operacion_id = ?
`);
const consultarSaldoInicial = db.prepare(`
  SELECT saldo_inicial_centavos FROM configuracion_finanzas WHERE id = 1
`);
const actualizarSaldoInicial = db.prepare(`
  UPDATE configuracion_finanzas SET saldo_inicial_centavos = ?, actualizada_en = datetime('now') WHERE id = 1
`);
const resumenMovimientos = db.prepare(`
  SELECT
    COALESCE(SUM(CASE WHEN tipo = 'ingreso' THEN monto_centavos ELSE 0 END), 0) AS ingresos_centavos,
    COALESCE(SUM(CASE WHEN tipo = 'gasto' THEN monto_centavos ELSE 0 END), 0) AS gastos_centavos,
    COUNT(*) AS cantidad
  FROM movimientos
`);
const ultimosMovimientos = db.prepare(`
  SELECT id, tipo, monto_centavos, categoria, descripcion, fecha
  FROM movimientos
  ORDER BY fecha DESC, id DESC
  LIMIT 10
`);
const ultimosIngresos = db.prepare(`
  SELECT id, tipo, monto_centavos, categoria, descripcion, fecha
  FROM movimientos WHERE tipo = 'ingreso'
  ORDER BY fecha DESC, id DESC LIMIT 10
`);
const ultimosGastos = db.prepare(`
  SELECT id, tipo, monto_centavos, categoria, descripcion, fecha
  FROM movimientos WHERE tipo = 'gasto'
  ORDER BY fecha DESC, id DESC LIMIT 10
`);

function registrarMovimiento({tipo, montoCentavos, categoria, descripcion, fecha, operacionId}) {
  if (!['gasto', 'ingreso'].includes(tipo) ||
      !Number.isSafeInteger(montoCentavos) || montoCentavos <= 0 ||
      !operacionId || !fecha) {
    throw new Error('Movimiento inválido');
  }
  const result = insertarMovimiento.run(
    tipo, montoCentavos, categoria, descripcion, fecha, operacionId
  );
  // Si la confirmación se recibe dos veces con el mismo ID, la DB no duplica el asiento.
  return result.changes === 1
    ? Number(result.lastInsertRowid)
    : consultarMovimientoPorOperacion.get(operacionId)?.id;
}
function establecerSaldoInicial(montoCentavos) {
  if (!Number.isSafeInteger(montoCentavos) || montoCentavos < 0) {
    throw new Error('Saldo inicial inválido');
  }
  actualizarSaldoInicial.run(montoCentavos);
}
function obtenerResumenFinanciero() {
  const saldoInicial = consultarSaldoInicial.get().saldo_inicial_centavos;
  const resumen = resumenMovimientos.get();
  return {
    saldoInicialCentavos: saldoInicial,
    ingresosCentavos: resumen.ingresos_centavos,
    gastosCentavos: resumen.gastos_centavos,
    saldoCentavos: saldoInicial + resumen.ingresos_centavos - resumen.gastos_centavos,
    cantidad: resumen.cantidad
  };
}
function listarMovimientos(tipo) {
  if (tipo === 'ingreso') return ultimosIngresos.all();
  if (tipo === 'gasto') return ultimosGastos.all();
  return ultimosMovimientos.all();
}

Object.assign(module.exports, {
  registrarMovimiento,
  establecerSaldoInicial,
  obtenerResumenFinanciero,
  listarMovimientos
});

// Historial de cambios posteriores al registro. No modifica los movimientos existentes.
db.exec(`
CREATE TABLE IF NOT EXISTS historial_correcciones_movimientos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  movimiento_id INTEGER NOT NULL,
  monto_anterior_centavos INTEGER NOT NULL,
  monto_nuevo_centavos INTEGER NOT NULL,
  categoria_anterior TEXT NOT NULL,
  categoria_nueva TEXT NOT NULL,
  descripcion_anterior TEXT NOT NULL,
  descripcion_nueva TEXT NOT NULL,
  corregido_en TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY(movimiento_id) REFERENCES movimientos(id)
);
CREATE INDEX IF NOT EXISTS idx_historial_movimiento
ON historial_correcciones_movimientos(movimiento_id);
`);

const buscarMovimientoStmt = db.prepare(`
  SELECT id, tipo, monto_centavos, categoria, descripcion, fecha
  FROM movimientos WHERE id = ?
`);
const cambiarMovimientoStmt = db.prepare(`
  UPDATE movimientos SET monto_centavos = ?, categoria = ?, descripcion = ?
  WHERE id = ? AND tipo = ? AND monto_centavos = ?
    AND categoria = ? AND descripcion = ?
`);
const insertarCorreccionStmt = db.prepare(`
  INSERT INTO historial_correcciones_movimientos (
    movimiento_id, monto_anterior_centavos, monto_nuevo_centavos,
    categoria_anterior, categoria_nueva, descripcion_anterior, descripcion_nueva
  ) VALUES (?, ?, ?, ?, ?, ?, ?)
`);
function buscarMovimiento(id) {
  if (!Number.isSafeInteger(id) || id <= 0) return undefined;
  return buscarMovimientoStmt.get(id);
}
const actualizarMovimientoTransaccion = db.transaction(({ id, original, montoCentavos, categoria, descripcion }) => {
  if (!Number.isSafeInteger(id) || id <= 0 ||
      !Number.isSafeInteger(montoCentavos) || montoCentavos <= 0 ||
      !Number.isSafeInteger(original?.monto_centavos) ||
      typeof categoria !== "string" || !categoria.trim() || categoria.length > 40 ||
      typeof descripcion !== "string" || !descripcion.trim() || descripcion.length > 120) {
    throw new Error("Datos inválidos para corregir movimiento");
  }
  const result = cambiarMovimientoStmt.run(
    montoCentavos, categoria.trim(), descripcion.trim(), id,
    original.tipo, original.monto_centavos, original.categoria, original.descripcion
  );
  if (result.changes !== 1) return false;
  insertarCorreccionStmt.run(id, original.monto_centavos, montoCentavos,
    original.categoria, categoria.trim(), original.descripcion, descripcion.trim());
  return true;
});
function actualizarMovimiento(datos) {
  return actualizarMovimientoTransaccion(datos);
}
Object.assign(module.exports, { buscarMovimiento, actualizarMovimiento });
