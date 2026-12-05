"use strict";

const { candidatos: referenciasImporte } = require("./money-words.cjs");

// Acciones evidentes: evita una llamada lenta al modelo y conserva siempre
// el diálogo de confirmación, incluso ante verbos ligeramente truncados por STT.
function normalizar(texto) {
  return String(texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[¿?¡!.,;:]/g, " ").replace(/\s+/g, " ").trim();
}

function quitarVocativo(texto) {
  return texto.replace(/^(?:hola\s+)?emma\s+/, "").trim();
}

function detectarMovimientoDirecto(mensaje, _origen = "text") {
  const s = quitarVocativo(normalizar(mensaje));
  // Jamás convertir consultas, negaciones ni hipótesis en una operación.
  if (/^(?:no|nunca|ni|si|quizas|tal vez|capaz|cuanto|cuantos|que|cual|cuales|dime|decime|mostrame|mostra|mostrame|puedo|podria|quiero saber|me conviene|sera)\b/.test(s)) return null;
  if (/\b(no gaste|no pague|no compre|no cobre|no recibi|no ingrese|si gaste|si pague|habria gastado)\b/.test(s)) return null;
  if (/\b(?:identificaste|detectaste|solo identifica|solo analiza|hipoteticamente|supongamos)\b/.test(s)) return null;

  // Verbo claro de primera persona, con 0-3 indicaciones temporales al comienzo.
  const m = s.match(/^(?:(?:yo|hoy|ayer|recien|ahora)\s+){0,3}(gaste|pague|compre|cobre|recibi|ingrese|gast|pag|compr|cobr|recib|ingres|gasto)\b/);
  if (m) {
    const verbo = m[1];
    const incierto = /^(?:gast|pag|compr|cobr|recib|ingres|gasto)$/.test(verbo);
    if (incierto) {
      // Texto y audio siguen la misma regla: una orden truncada («gast»)
      // requiere un importe para evitar registrar frases ambiguas.
      const resto = s.slice(m[0].length).trim();
      if (!referenciasImporte(resto, () => 1).length) return null;
    }
    return {tipo: /^(?:cobre|recibi|ingrese|cobr|recib|ingres)$/.test(verbo) ? "ingreso" : "gasto", confianza: incierto ? "verbo_parcial" : "directa"};
  }

  // Orden explícita para registrar un movimiento; no para consultar una lista.
  const solicitud = s.match(/^(?:quiero\s+)?(?:anota|anotar|registra|registrar|agrega|agregar|guarda|guardar|apunta|apuntar)\s+(?:(?:un|el|mi)\s+)?(gasto|ingreso)\b/);
  if (solicitud) return { tipo: solicitud[1], confianza: "orden_explicita" };
  return null;
}

function detectarConsultaMovimientosDirecta(mensaje) {
  const s = quitarVocativo(normalizar(mensaje));
  // Preguntas/listados explícitos; nunca un mensaje que pide crear un movimiento.
  if (!/\b(movimientos|gastos|ingresos|egresos)\b/.test(s)) return false;
  if (!/^(?:(?:dime|decime|decime|mostra|mostrame|muestra|muestrame|listame|lista|listar|pasame|dame|ver|consulta|consultar|que|cual|cuales|cuanto|cuantos|mis ultimos|ultimos|mis movimientos)\b)/.test(s)) return false;
  if (/\b(?:registrar|registra|anotar|anota|guardar|guarda|crear|crea|corregir|corrige|eliminar|elimina)\b/.test(s)) return false;
  return true;
}

module.exports = { detectarMovimientoDirecto, detectarConsultaMovimientosDirecta, normalizar, quitarVocativo };
