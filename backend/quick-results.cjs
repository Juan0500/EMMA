"use strict";

const { fechaLegible } = require("./date-display.cjs");

function norm(texto) {
  return String(texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().trim().replace(/[.!?¿¡]+$/g, "").trim();
}

// Solo consultas inequívocas. Las altas y cambios siguen el flujo de IA + confirmación.
function detectarConsultaTareas(texto) {
  const s = norm(texto);
  if (/\b(registra|registrar|crea|crear|agrega|agregar|anota|anotar|guarda|guardar|completa|completar|marca|marcar|edita|editar|cambia|cambiar|corrige|corregir|borra|borrar|elimina|eliminar|programa|programar)\b/.test(s)) return null;
  const mencionaTareas = /\b(tarea|tareas|pendiente|pendientes|actividades|quehaceres)\b/.test(s);
  const mencionaCompletadas = /\b(completad[ao]s?|terminad[ao]s?|finalizad[ao]s?|hechas?|realizad[ao]s?|cumplid[ao]s?)\b/.test(s);
  const preguntaYaHechas = /\b(que (ya )?(hice|termine|complete|finalice)|ya (termine|complete|hice|finalice))\b/.test(s);
  const solicitaListado = /\b(mostra|mostrame|mostrar|muestra|muestrame|pasame|lista|listame|listar|dame|ver|consulta|consultar|cuales|cual|que|tengo|hay|mis)\b/.test(s);
  const preguntaSolo = /^(tareas|pendientes|mis tareas|tareas pendientes|tareas completadas|tareas terminadas|mis pendientes|actividades pendientes)$/.test(s);
  if (!mencionaTareas && !preguntaYaHechas) return null;
  if (!solicitaListado && !preguntaSolo && !preguntaYaHechas) return null;
  if (/\b(saldo|dinero|gasto|ingreso|movimiento)\b/.test(s)) return null;
  return (mencionaCompletadas || preguntaYaHechas) ? "completadas" : "pendientes";
}

function formatearFechaTarea(fechaValor) {
  if (!fechaValor) return "Sin fecha";
  const base = fechaLegible(fechaValor);
  const hora = String(fechaValor).match(/T(\d{2}:\d{2})/);
  return hora ? `${base} · ${hora[1]}` : base;
}

function vistaTareas(db, estado) {
  const items = (estado === "completadas" ? db.listarCompletadas() : db.listarPendientes())
    .map((t) => ({
      id: t.id,
      descripcion: t.descripcion,
      estado: estado === "completadas" ? "completada" : "pendiente",
      fecha: formatearFechaTarea(t.fecha_limite),
    }));
  const texto = estado === "completadas" ? "completadas" : "pendientes";
  return {
    reply: items.length ? `Encontré ${items.length} ${items.length === 1 ? "tarea" : "tareas"} ${texto} (hasta 10).` : `No tenés tareas ${texto} registradas.`,
    view: { kind: "tasks", status: estado, items, title: estado === "completadas" ? "Tareas completadas" : "Tareas pendientes" },
  };
}

function vistaSaldo(db) {
  const r = db.obtenerResumenFinanciero();
  return { kind: "balance", currency: "UYU", saldo: r.saldoCentavos,
    inicial: r.saldoInicialCentavos, ingresos: r.ingresosCentavos, gastos: r.gastosCentavos };
}

function vistaMovimientos(db, texto) {
  const s = norm(texto);
  const tipo = /\b(gastos|egresos)\b/.test(s) && !/\bingresos\b/.test(s) ? "gasto"
    : /\bingresos\b/.test(s) && !/\bgastos\b/.test(s) ? "ingreso" : null;
  return { kind: "movements", title: tipo === "gasto" ? "Últimos gastos" : tipo === "ingreso" ? "Últimos ingresos" : "Últimos movimientos",
    currency: "UYU", items: db.listarMovimientos(tipo).map((m) => ({
      id: m.id, tipo: m.tipo, monto: m.monto_centavos,
      categoria: m.categoria, descripcion: m.descripcion, fecha: fechaLegible(m.fecha)
    })) };
}

module.exports = { detectarConsultaTareas, vistaTareas, vistaSaldo, vistaMovimientos };
