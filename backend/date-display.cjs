"use strict";

const ZONA = "America/Montevideo";
const DIA_MS = 86400000;

function diaUruguay(now = new Date()) {
  const p = new Intl.DateTimeFormat("en-GB", {
    timeZone: ZONA, year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(now);
  const obj = Object.fromEntries(p.filter(x => x.type !== "literal").map(x => [x.type, x.value]));
  return `${obj.year}-${obj.month}-${obj.day}`;
}

function analizarFecha(valor) {
  const m = String(valor ?? "").match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/);
  if (!m) return null;
  const [y, mo, d] = m.slice(1).map(Number);
  const utc = Date.UTC(y, mo - 1, d);
  const fecha = new Date(utc);
  if (fecha.getUTCFullYear() !== y || fecha.getUTCMonth() + 1 !== mo || fecha.getUTCDate() !== d) return null;
  return { y, mo, d, utc, fecha };
}

// Solo la presentación cambia: SQLite conserva YYYY-MM-DD para ordenar y consultar.
function fechaLegible(valor, ahora = new Date()) {
  const f = analizarFecha(valor);
  if (!f) return String(valor ?? "");
  const actual = analizarFecha(diaUruguay(ahora));
  const dias = Math.round((f.utc - actual.utc) / DIA_MS);
  const fechaBreve = `${String(f.d).padStart(2, "0")}/${String(f.mo).padStart(2, "0")}`;
  const fechaExacta = f.y === actual.y ? fechaBreve : `${fechaBreve}/${f.y}`;
  if (dias === 0) return `hoy (${fechaExacta})`;
  if (dias === -1) return `ayer (${fechaExacta})`;
  if (dias === 1) return `mañana (${fechaExacta})`;
  const diaSemana = new Intl.DateTimeFormat("es-UY", { timeZone: "UTC", weekday: "long" }).format(f.fecha);
  if (dias <= -2 && dias >= -6) return `${diaSemana} pasado (${fechaExacta})`;
  if (dias >= 2 && dias <= 6) return `próximo ${diaSemana} (${fechaExacta})`;
  return fechaExacta;
}

module.exports = { fechaLegible, diaUruguay };
