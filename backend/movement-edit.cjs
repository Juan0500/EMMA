"use strict";
const { corregirEtiquetas } = require("./correction-spelling.cjs");
const { confirmacionNatural, extraerCampos } = require("./intent-flex.cjs");

const { randomUUID } = require("node:crypto");
const { centavosImporte, categoriaPorConcepto, importeEn } = require("./finance-dialog.cjs");
const { fechaLegible } = require("./date-display.cjs");
const EXPIRA_MS = 15 * 60 * 1000;
const normalizar = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
const NUMERO = "(\\d[\\d.,]*)";

// La edición de un registro tiene prioridad sobre el clasificador de gastos nuevos.
function detectarEdicionMovimiento(texto) {
  const s = normalizar(texto);
  if (!/\b(corregi|corrige|corregir|editar|edita|modificar|modifica|cambiar|cambia|ajustar|ajusta|rectificar|rectifica)\b/.test(s)) return null;
  if (!/\b(gasto|ingreso|movimiento)\b/.test(s)) return null;
  const m = s.match(/\b(?:gasto|ingreso|movimiento)\s*(?:numero|nro\.?|n\.?|id\s*)?\s*#?\s*(\d+)\b/) || s.match(/#(\d+)\b/);
  return { id: m ? Number(m[1]) : null, tipo: /\bgasto\b/.test(s) ? "gasto" : /\bingreso\b/.test(s) ? "ingreso" : null };
}

// Un importe mencionado como INCORRECTO no es el valor NUEVO. Solo aceptamos
// afirmaciones de reemplazo, fórmulas inequívocas o una respuesta numérica sola.
function montoCorregido(texto) {
  const s = normalizar(texto).trim();
  const viejoNegado = /\b(?:no\s+(?:era|eran|fue|fueron|es|son)|(?:monto|importe|valor|cantidad)\s+no\s+(?:era|fue|es))\b/.test(s);
  const patrones = [
    new RegExp(`\\b(?:sino(?: que)?|en lugar de|en vez de)\\s+(?:eran?|fueron?|es|son|de)?\\s*\\$?\\s*${NUMERO}`),
    new RegExp(`\\b(?:en realidad|lo correcto)\\s+(?:es|era|fue|son|seria|fueron)\\s*\\$?\\s*${NUMERO}`),
    new RegExp(`\\b(?:monto|importe|valor|cantidad|precio)\\s*(?:correcto|correcta|nuevo|nueva)?\\s*(?:es|era|de|a|por|:|=)\\s*\\$?\\s*${NUMERO}`),
    new RegExp(`\\b(?:cambia|cambiar|corrige|corregir|modifica|modificar|ajusta|ajustar)\\s+(?:el\\s+)?(?:monto|importe|valor|cantidad)\\s+(?:a|por)\\s*\\$?\\s*${NUMERO}`),
  ];
  for (const p of patrones) {
    const m = s.match(p);
    if (m) return centavosImporte(m[1].replace(/[.,]+$/, ""));
  }
  // "No eran 100 pesos, eran 150" / "No era 100, son 150".
  if (viejoNegado) {
    const m = s.match(new RegExp(`[,;.]\\s*(?:(?:ahora|en realidad)\\s+)?(?:era|eran|fue|fueron|es|son)\\s*\\$?\\s*${NUMERO}`));
    if (m) return centavosImporte(m[1].replace(/[.,]+$/, ""));
    return undefined; // ¡No usar 100 como monto nuevo!
  }
  const afirmacion = s.match(new RegExp(`^(?:ahora\\s+)?(?:era|eran|es|son|fue|fueron)\\s*\\$?\\s*${NUMERO}\\s*(?:pesos|uyu)?[.!]?$`));
  if (afirmacion) return centavosImporte(afirmacion[1].replace(/[.,]+$/, ""));
  if (/^\$?\s*\d[\d.,]*\s*(?:pesos|uyu)?\s*$/.test(s)) {
    return centavosImporte(s.replace(/\b(?:pesos|uyu)\b/g, "").trim());
  }
  return undefined;
}

function montoNegado(texto) {
  const t = normalizar(texto);
  const m = t.match(new RegExp(`\\bno\\s+(?:era|eran|fue|fueron|es|son)\\s*\\$?\\s*${NUMERO}`)) ||
    t.match(new RegExp(`\\b(?:importe|monto|valor)\\s+no\\s+(?:era|fue|es)\\s*\\$?\\s*${NUMERO}`));
  return m ? centavosImporte(m[1].replace(/[.,]+$/, "")) : undefined;
}

function crearEdicionMovimientos({ db, moneda, mostrarSaldo }) {
  let pendiente = null;
  function vigente() {
    if (pendiente && Date.now() > pendiente.venceEn) pendiente = null;
    return pendiente;
  }
  function registro(op) {
    return `Movimiento #${op.movimientoId}: ${op.tipo} · ${moneda(op.original.monto_centavos)} · ${op.original.categoria} · ${op.original.descripcion} · ${fechaLegible(op.original.fecha)}.`;
  }
  function resumen(op) {
    if (op.etapa === "verificar") return registro(op);
    return `Modificar ${op.tipo} #${op.movimientoId}\n` +
      `Antes: ${moneda(op.original.monto_centavos)} · ${op.original.categoria} · ${op.original.descripcion}\n` +
      `Después: ${moneda(op.montoCentavos)} · ${op.categoria} · ${op.descripcion}`;
  }
  function publico() {
    const op = vigente();
    if (!op) return null;
    return { id: op.id, tipo: "finanzas", etapa: op.etapa, resumen: resumen(op),
      faltantes: [], permiteCorregir: op.etapa === "confirmar" };
  }
  function sinModificaciones(op) {
    return op.montoCentavos === op.original.monto_centavos &&
      op.categoria === op.original.categoria &&
      op.descripcion === op.original.descripcion;
  }
  function pedirConfirmacion(op) {
    // Un cambio idéntico no es una edición y no debe llegar a la pantalla de confirmación.
    if (sinModificaciones(op)) {
      op.etapa = "corregir";
      return `El movimiento #${op.movimientoId} ya tiene esos datos (${moneda(op.original.monto_centavos)} · ` +
        `${op.original.categoria} · ${op.original.descripcion}). No hay ningún cambio para guardar. ` +
        "¿Querés corregir otro dato o cancelar?";
    }
    op.etapa = "confirmar";
    return `${resumen(op)}\n¿Están correctos los nuevos datos? Elegí Confirmar, Corregir o Cancelar.`;
  }
  function pedirDato(op) {
    op.etapa = "corregir";
    return `¿Qué querés modificar del movimiento #${op.movimientoId}? Decime el valor correcto del importe, descripción o categoría. ` +
      `Por ejemplo: 'El importe correcto es 150'.`;
  }
  function aplicarCambios(op, texto) {
    const t = corregirEtiquetas(String(texto).trim());
    const n = normalizar(t);
    const lote = extraerCampos(t, ["monto", "categoria", "descripcion"]);
    if (lote.duplicados.length) return "Mencionaste dos veces el mismo campo. No cambié nada; decime cuál valor querés usar.";
    if (Object.keys(lote.campos).length >= 2) {
      const nuevos = {};
      for (const [campo, contenido] of Object.entries(lote.campos)) {
        const dato = contenido.trim();
        if (campo === "monto") {
          const valor = importeEn(dato);
          if (valor === null) return "No entendí el nuevo importe. No modifiqué ningún dato.";
          nuevos.montoCentavos = valor;
        } else if (campo === "categoria") {
          if (!/^[\p{L}][\p{L}\s-]{1,39}$/u.test(dato)) return "No entendí la nueva categoría. Todo sigue igual.";
          nuevos.categoria = categoriaPorConcepto(op.tipo,dato) || dato[0].toUpperCase()+dato.slice(1);
        } else if (campo === "descripcion") {
          if (!dato || dato.length > 120) return "La descripción no se entendió. Todavía no cambié nada.";
          nuevos.descripcion = dato;
        }
      }
      Object.assign(op,nuevos);
      return pedirConfirmacion(op);
    }
    let cambios = 0;
    const monto = montoCorregido(t);
    if (monto === null) return "No pude interpretar el importe nuevo. ¿Cuántos pesos querés que figuren?";
    if (monto !== undefined) { op.montoCentavos = monto; cambios++; }
    const descripcion = t.match(/\b(?:descripcion|descripci[oó]n|concepto|detalle|motivo)\s*(?:(?:correcta|nuevo|nueva)\s+)?(?:es|sera|seria|:|=|por|a)\s+(.+)/i);
    if (descripcion) {
      const valor = descripcion[1].trim().replace(/[.!?]+$/, "").slice(0, 120);
      if (!valor) return "La descripción no puede quedar vacía.";
      op.descripcion = valor; cambios++;
    }
    const categoria = t.match(/\b(?:categoria|categor[ií]a|rubro)\s*(?:(?:correcta|nuevo|nueva)\s+)?(?:es|sera|seria|:|=|por|a)\s+(.+)/i);
    if (categoria) {
      const valor = categoria[1].trim().replace(/[.!?]+$/, "").slice(0, 40);
      if (!/^[\p{L}][\p{L}\s-]{1,39}$/u.test(valor)) return "Categoría no válida. Indicá un nombre breve, como Transporte.";
      op.categoria = categoriaPorConcepto(op.tipo, valor) || valor[0].toUpperCase() + valor.slice(1);
      cambios++;
    }
    if (!cambios && !/\d/.test(n)) {
      const sustituir = t.match(/(?:no era|no fue)\s+[^,.;]+[,;.]\s*(?:era|fue|es)\s+(.+)/i);
      if (sustituir) {
        const concepto = sustituir[1].trim().replace(/[.!?]+$/, "").slice(0, 120);
        if (concepto) {
          op.descripcion = concepto;
          op.categoria = categoriaPorConcepto(op.tipo, concepto) || op.categoria;
          cambios++;
        }
      }
    }
    if (!cambios) {
      if (/\b(?:no\s+(?:era|eran|fue|fueron|es|son)|(?:monto|importe|valor)\s+no\s+(?:era|fue|es))\b/.test(n) && /\d/.test(n)) {
        const negado = montoNegado(t);
        if (negado !== undefined && negado !== null && negado !== op.original.monto_centavos) {
          return `El movimiento #${op.movimientoId} tiene registrado ${moneda(op.original.monto_centavos)}, ` +
            `no ${moneda(negado)}. ¿Cuál es el importe correcto? ` +
            "Si querés cambiar otro campo, decime cuál.";
        }
        return `El importe actualmente registrado es ${moneda(op.original.monto_centavos)}. ` +
          "Entendí que querés corregirlo. ¿Cuál es el importe correcto?";
      }
      return "No me quedó claro el cambio. ¿Querés ajustar el importe, la descripción o la categoría?";
    }
    return pedirConfirmacion(op);
  }
  function iniciar(id, tipoEsperado, mensaje = "") {
    if (!Number.isSafeInteger(id) || id <= 0) return "¿Cuál es el número del movimiento que querés corregir? Podés verlo en 'Mostrame mis movimientos'.";
    const original = db.buscarMovimiento(id);
    if (!original) return `No encontré el movimiento #${id}. Revisá el número en el historial.`;
    if (tipoEsperado && original.tipo !== tipoEsperado) return `El movimiento #${id} es un ${original.tipo}, no un ${tipoEsperado}. No modifiqué nada.`;
    const pretexto = String(mensaje).replace(/^.*?\b(?:gasto|ingreso|movimiento)\s*(?:n[uú]mero|nro\.?|#|id\s*)?\s*#?\s*\d+\b[\s,.:;-]*/i, "").trim();
    pendiente = {
      id: randomUUID(), venceEn: Date.now() + EXPIRA_MS, movimientoId: id,
      tipo: original.tipo, original, montoCentavos: original.monto_centavos,
      categoria: original.categoria, descripcion: original.descripcion,
      etapa: "verificar", propuestaInicial: pretexto
    };
    return `${registro(pendiente)}\n¿Es este el movimiento que querés ajustar? Elegí 'Sí, es este' o Cancelar.`;
  }
  function verificarSeleccion(op) {
    const actual = db.buscarMovimiento(op.movimientoId);
    if (!actual || actual.monto_centavos !== op.original.monto_centavos || actual.categoria !== op.original.categoria || actual.descripcion !== op.original.descripcion)
      { pendiente = null; return "El movimiento cambió o dejó de existir. Consultá el historial y volvé a intentarlo."; }
    const originalTexto = op.propuestaInicial;
    op.propuestaInicial = "";
    if (originalTexto && (montoCorregido(originalTexto) !== undefined ||
      (/\b(?:no\s+(?:era|eran|fue|fueron|es|son)|(?:importe|monto|valor)\s+no\s+(?:era|es|fue))\b/.test(normalizar(originalTexto)) && /\d/.test(originalTexto)))) {
      op.etapa = "corregir";
      return aplicarCambios(op, originalTexto);
    }
    return pedirDato(op);
  }
  function confirmar(id) {
    const op = vigente();
    if (!op || op.id !== id) return "La operación expiró o ya fue confirmada.";
    if (op.etapa === "verificar") return verificarSeleccion(op);
    if (op.etapa !== "confirmar") return "Primero indicame qué valor querés corregir.";
    if (sinModificaciones(op)) {
      op.etapa = "corregir";
      return "Los datos no cambiaron. Indicá un valor diferente o cancelá.";
    }
    pendiente = null;
    const actualizado = db.actualizarMovimiento({
      id: op.movimientoId, original: op.original, montoCentavos: op.montoCentavos,
      categoria: op.categoria, descripcion: op.descripcion
    });
    if (!actualizado) return "El movimiento cambió desde que comenzaste. No se aplicó la corrección.";
    return `Actualicé el ${op.tipo} #${op.movimientoId}.\n${resumen(op)}\n${mostrarSaldo()}`;
  }
  function accion(id, tipo) {
    const op = vigente();
    if (!op || op.id !== id) return { error: true, reply: "La edición ya no está pendiente o expiró." };
    if (tipo === "cancelar") { pendiente = null; return { reply: "Edición cancelada. No modifiqué movimientos." }; }
    if (tipo === "corregir") {
      if (op.etapa === "verificar") return { reply: "Confirmá primero si ese es el movimiento correcto, o cancelá." };
      return { reply: pedirDato(op) };
    }
    if (tipo === "confirmar") return { reply: confirmar(id) };
    return { error: true, reply: "Acción no reconocida." };
  }
  function respuestaMensaje(texto) {
    const op = vigente();
    if (!op) return { manejado: false };
    // Debemos aceptar exactamente las expresiones que mostramos en la interfaz:
    // "Sí, es este" y variantes naturales, sin confundirlas con correcciones.
    const n = normalizar(texto)
      .replace(/[¿¡!?.,;:]+/g, " ")
      .replace(/\s+/g, " ").trim();
    if (/^(cancelar|cancela|rechazo)$/.test(n) || (op.etapa === "verificar" && /^(no|no es este|no es ese|no no es este|no no es ese|no ese no|no este no|ese no|este no|no es el correcto)$/.test(n))) {
      pendiente = null;
      return { manejado: true, reply: "Edición cancelada. Sin cambios." };
    }
    if (/^(si|confirmar|confirmo|acepto|ok|correcto|exacto|es este|es ese|si es este|si es ese|si es el correcto|ese mismo|este mismo)$/.test(n) || (op.etapa !== "verificar" && confirmacionNatural(texto))) {
      return { manejado: true, reply: confirmar(op.id) };
    }
    if (op.etapa === "verificar") return { manejado: true, reply: "No estoy seguro de haber entendido. ¿Es este el movimiento correcto? Podés responder Sí, es este, o pulsar Cancelar." };
    if (n === "no" || n === "no es correcto") return { manejado: true, reply: pedirDato(op) };
    if (/^(corregir|esta mal|hay un error)$/.test(n)) return { manejado: true, reply: pedirDato(op) };
    return { manejado: true, reply: aplicarCambios(op, texto) };
  }
  return { publico, vigente, iniciar, accion, respuestaMensaje };
}

module.exports = { detectarEdicionMovimiento, crearEdicionMovimientos, montoCorregido };
