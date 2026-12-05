"use strict";

const { extraerCampos } = require("./intent-flex.cjs");

function normalizar(texto) {
  return String(texto || "").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

// Si se perdió el estado anterior, jamás interpretar «cambiá la categoría»
// como un ingreso independiente. No almacena ni reconstruye nada de forma insegura.
function detectarCorreccionSinBorrador(texto) {
  const s = normalizar(texto);
  if (/^\s*no\s+(?:cambies|corrijas|modifiques)\b/.test(s)) return null;
  const { campos } = extraerCampos(texto, ["monto", "categoria", "descripcion"]);
  const nombres = Object.keys(campos).filter(k => Boolean(campos[k]?.trim()));
  const accion = /\b(?:cambia|cambiar|cambiale|corrige|corregi|corregir|modifica|modificar|ajusta|ajustar|edita|editar|actualiza|actualizar)\b/.test(s);
  if (!nombres.length || (!accion && nombres.length < 2)) return null;
  const legibles = nombres.map(x => x === "monto" ? "importe" : x === "categoria" ? "categoría" : "descripción");
  return `Entendí que querés ajustar ${legibles.join(", ")}, pero ahora no encuentro un gasto pendiente. ` +
    "No registré ni modifiqué nada. ¿Querés crear un gasto nuevo o editar un movimiento ya guardado?";
}

module.exports = { detectarCorreccionSinBorrador };
