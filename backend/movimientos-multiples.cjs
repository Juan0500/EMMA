"use strict";

// Divide SOLO operaciones financieras explícitas enlazadas en una misma frase.
// Si faltan datos, no intenta adivinarlos ni ejecuta escrituras.
const { importeEn } = require('./finance-dialog.cjs');

const VERBO = String.raw`(?:gast[eé]|pagu[eé]|compr[eé]|cobr[eé]|recib[ií]|ingres[eé]|vend[ií]|me\s+(?:pagaron|depositaron))`;
const INICIO = String.raw`(?:yo\s+|hoy\s+|ayer\s+|reci[eé]n\s+|tambi[eé]n\s+|ahora\s+)*`;
const CORTE = new RegExp(String.raw`(?:\s+(?:y|e|adem[aá]s)\s+|\s*[,;]\s*)(?=${INICIO}${VERBO}(?![\p{L}]))`, 'giu');
const ACCION = new RegExp(String.raw`\b${VERBO}(?![\p{L}])`, 'iu');
const INGRESO = /^(?:cobr[eé]|recib[ií]|ingres[eé]|vend[ií]|me\s+(?:pagaron|depositaron))$/i;

function tipoPorVerbo(verbo) { return INGRESO.test(verbo) ? 'ingreso' : 'gasto'; }

function detectarMovimientosMultiples(mensaje) {
  const texto = String(mensaje ?? '').trim();
  if (!texto) return null;
  const fragmentos = texto.split(CORTE).map(x => x.trim()).filter(Boolean);
  if (fragmentos.length < 2) return null;
  const verbos = fragmentos.map(x => x.match(ACCION)?.[0] || '');
  if (verbos.some(v => !v)) return null;
  // No convertir negaciones o supuestos en operaciones registrables.
  const noRegistrable = fragmentos.some(x => /\b(?:no|nunca)\s+(?:gast[eé]|pagu[eé]|compr[eé]|cobr[eé]|recib[ií]|ingres[eé]|vend[ií])(?![\p{L}])/iu.test(x) ||
    /^(?:si|supongamos|hipot[eé]ticamente|quiz[aá]s|tal vez)\b/i.test(x));
  if (fragmentos.length > 3 || noRegistrable || fragmentos.some(x => importeEn(x) === null)) {
    return { valido: false, cantidad: fragmentos.length };
  }
  return { valido: true, movimientos: fragmentos.map((texto, i) => ({ texto, tipo: tipoPorVerbo(verbos[i]) })) };
}

function crearSecuenciaFinanciera(finanzas) {
  let restantes = [];
  let idActivo = null;

  function iniciar(movimientos) {
    if (!Array.isArray(movimientos) || movimientos.length < 2) throw new Error('Secuencia inválida');
    restantes = movimientos.slice(1);
    const primero = movimientos[0];
    const reply = finanzas.proponerMovimiento({ tipo: primero.tipo }, primero.texto);
    idActivo = finanzas.publico()?.id || null;
    return `Detecté ${movimientos.length} movimientos. Los revisaremos de a uno, con confirmación individual.\n\nPrimero: ${reply}`;
  }

  function despuesDeCerrar(reply, idCerrado) {
    const texto = String(reply || '');
    // Una sesión antigua o caducada no puede reactivar movimientos posteriores.
    if (!idActivo || idActivo !== idCerrado) {
      restantes = [];
      idActivo = null;
      return texto;
    }
    if (/^Operaci[oó]n cancelada\b/i.test(texto)) {
      const sinTramitar = restantes.length;
      restantes = [];
      idActivo = null;
      return sinTramitar ? `${texto}\nTambién descarté ${sinTramitar} movimiento(s) de la secuencia.` : texto;
    }
    // No avanzar salvo después de una confirmación exitosa; una corrección
    // o un error nunca consumen el siguiente movimiento.
    if (!/^Registr[eé] el (?:gasto|ingreso)\b/i.test(texto)) return texto;
    if (restantes.length === 0) { idActivo = null; return texto; }
    const proximo = restantes.shift();
    const siguiente = finanzas.proponerMovimiento({ tipo: proximo.tipo }, proximo.texto);
    idActivo = finanzas.publico()?.id || null;
    return `${texto}\n\nSiguiente movimiento: ${siguiente}`;
  }

  return { iniciar, despuesDeCerrar, pendientes: () => restantes.length };
}

module.exports = { detectarMovimientosMultiples, crearSecuenciaFinanciera };
