"use strict";
// Contexto conversacional mínimo y deliberadamente seguro: resultados de cálculos
// aritméticos explícitos, no cifras supuestas en respuestas generales de un LLM.
const normalizar = s => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const numero = v => Number(String(v).replace(",", "."));
function crearContextoBreve({ now = () => Date.now() } = {}) {
  let ultimo = null;
  let turno = 0;
  function calcular(texto) {
    const s = normalizar(texto).replace(/^(?:emma|ema)[,.:;!\s]*/, "").trim()
      .replace(/^[¿¡\s]+/, "")
      .replace(/^(?:(?:decime|dime)\s+)?(?:cuanto\s+(?:es|da)|calcula|calculame|resuelve|resolvem[e]?|hace|haz)\s*/i, "")
      .replace(/[¿?=]+$/g, "").trim();
    // Los símbolos de operaciones o palabras los valida el parser: sin eval ni ejecución.
    const m = s.match(/^(\d{1,9}(?:[.,]\d{1,2})?)\s*(\+|\-|\*|\/|mas|menos|por|multiplicado\s+por|dividido\s+(?:entre|por))\s*(\d{1,9}(?:[.,]\d{1,2})?)$/);
    if (!m) return null;
    const a = numero(m[1]); const b = numero(m[3]);
    if (!Number.isFinite(a) || !Number.isFinite(b) || (m[2].startsWith("dividido") || m[2] === "/") && b === 0) return { reply: "No puedo dividir entre cero. Probá con otro cálculo." };
    const op = m[2];
    const value = op === "+" || op === "mas" ? a+b : op === "-" || op === "menos" ? a-b : op === "*" || op === "por" || op.startsWith("multiplicado") ? a*b : a/b;
    if (!Number.isFinite(value) || Math.abs(value)>1e9) return { reply: "Ese resultado supera el límite de esta calculadora local." };
    const redondeado = Math.round((value+Number.EPSILON)*100)/100;
    ultimo = { valor: redondeado, expires: now()+10*60*1000, turno: turno };
    return { reply: `El resultado es ${new Intl.NumberFormat("es-UY", { maximumFractionDigits: 2 }).format(redondeado)}.`, valor: redondeado };
  }
  function referencia(texto) {
    const s = normalizar(texto).replace(/^(?:(?:emma|ema)[,.:;!\s]*|bien[,!\s]+|ok[,!\s]+)+/, "").trim();
    if (!/^(?:(?:quiero\s+)?(?:crea|crear|registra|registrar|anota|anotar|agrega|agregar)\s+(?:(?:un|el)\s+)?gasto\s+con\s+(?:ese|el|dicho)\s+valor|(?:crea|registra|anota)\s+(?:un\s+)?gasto\s+por\s+(?:ese|el)\s+valor)\b/.test(s)) return null;
    const valid = ultimo && ultimo.expires>now() && ultimo.turno===turno-1;
    if (!valid) return { error: "No tengo un cálculo reciente y claro al que referirme. Decime el importe exacto para preparar el gasto." };
    if (ultimo.valor<=0 || !Number.isSafeInteger(Math.round(ultimo.valor*100))) return { error: "El resultado anterior no es un importe positivo válido. Indicame el importe del gasto." };
    return { valor: ultimo.valor };
  }
  function avanzar() { turno++; }
  function limpiar() { ultimo = null; }
  return { calcular, referencia, avanzar, limpiar };
}
module.exports = { crearContextoBreve };
