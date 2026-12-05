"use strict";

const { randomUUID } = require("node:crypto");
const { candidatos: referenciasImporte } = require("./money-words.cjs");
const { corregirEtiquetas } = require("./correction-spelling.cjs");
const { confirmacionNatural, extraerCampos } = require("./intent-flex.cjs");

// Solo maneja una sesión financiera (MVP de usuario único). Los borradores pueden persistirse en SQLite.
// Ninguna operación modifica SQLite sin una confirmación explícita.
const EXPIRA_MS = 15 * 60 * 1000;
const MAX_CENTAVOS = 100_000_000_000;

function normalizar(texto) {
  return String(texto ?? "").normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}

function centavosImporte(valor, admiteCero = false) {
  let v = String(valor ?? "").trim().replace(/[$\s]/g, "");
  if (!v) return null;
  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(v)) v = v.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(v)) return null; // ambiguo en UYU
  else if (/^\d+(,\d{1,2})?$/.test(v)) v = v.replace(",", ".");
  else if (!/^\d+(\.\d{1,2})?$/.test(v)) return null;
  const [entero, decimales = ""] = v.split(".");
  const monto = BigInt(entero) * 100n + BigInt(decimales.padEnd(2, "0"));
  if (monto > BigInt(MAX_CENTAVOS) || (monto === 0n && !admiteCero)) return null;
  return Number(monto);
}

function referenciasMonetarias(texto, admiteCero = false) {
  return referenciasImporte(texto, (raw) => centavosImporte(raw, admiteCero));
}

function numerosEn(texto) {
  return referenciasMonetarias(texto).map(r => r.texto);
}

function importeEn(texto, admiteCero = false) {
  const referencias = referenciasMonetarias(texto, admiteCero);
  // Si hay dos montos posibles, nunca adivinar.
  return referencias.length === 1 ? referencias[0].centavos : null;
}

function categoriaPorConcepto(tipo, texto) {
  const t = normalizar(texto);
  if (!t) return "";
  const categorias = tipo === "ingreso"
    ? [
        ["Salario", /\b(sueldo|salario|nomina|jornal|paga mensual)\b/],
        ["Ventas", /\b(venta|vendi|vendido)\b/],
        ["Regalos", /\b(regalo|obsequio)\b/],
      ]
    : [
        ["Alimentación", /\b(comida|alimentacion|supermercado|almuerzo|cena|desayuno|restaurante|mercado|cafe|pizza)\b/],
        ["Transporte", /\b(transporte|omnibus|bus|taxi|uber|nafta|gasolina|boleto)\b/],
        ["Servicios", /\b(luz|electricidad|agua|internet|telefono|servicios|factura)\b/],
        ["Ropa", /\b(ropa|remera|camisa|pantalon|zapatos|campera)\b/],
        ["Salud", /\b(salud|medicina|farmacia|medico|consulta medica)\b/],
        ["Educación", /\b(educacion|curso|libro|universidad|colegio)\b/],
        ["Vivienda", /\b(alquiler|vivienda|renta|expensas)\b/],
        ["Entretenimiento", /\b(cine|juego|entretenimiento|concierto)\b/],
      ];
  for (const [nombre, patron] of categorias) if (patron.test(t)) return nombre;
  if (/\botros? (ingresos|gastos)\b/.test(t)) return tipo === "ingreso" ? "Otros ingresos" : "Otros gastos";
  return ""; // No inventar categoría por defecto.
}

function limpiarConcepto(texto) {
  return String(texto ?? "").trim()
    .replace(/^(?:(?:en|de|del|por|para|sobre|a|al|fue|eran|era)\s+)+/i, "")
    .replace(/\s*(?:[¿?!.]+|\s+¿?que (?:informacion|datos) identificaste\??)$/i, "")
    .trim()
    .slice(0, 120);
}

// Extraemos concepto de lo que dijo el usuario, nunca de una categoría inventada por el LLM.
function conceptoDesdeMensaje(texto) {
  const referencias = referenciasMonetarias(texto);
  if (referencias.length !== 1) return "";
  const ref = referencias[0];
  // Las etiquetas tienen precedencia sobre el texto libre tras el importe.
  // Evita guardar «categoría Ventas, descripción venta de libros» como concepto.
  const etiquetas = extraerCampos(texto, ["categoria", "descripcion"]);
  if (etiquetas.campos.descripcion) return limpiarConcepto(etiquetas.campos.descripcion);
  if (etiquetas.campos.categoria) return ""; // Falta descripción explícita.
  let despues = texto.slice(ref.fin).trim();
  despues = despues.replace(/^(?:pesos uruguayos|pesos|peso|uyu|uruguayos)\b/i, "").trim();
  const conceptoDespues = limpiarConcepto(despues);
  if (conceptoDespues && !/^(?:que (?:informacion|datos) identificaste|que (?:gasto|ingreso) detectaste)$/i.test(conceptoDespues)) {
    return conceptoDespues;
  }
  const antes = texto.slice(0, ref.inicio).trim();
  const match = antes.match(/(?:gast[eé]|pagu[eé]|compr[eé]|cobr[eé]|recib[ií]|vend[ií])\s+(.+?)(?:\s+(?:por|en|de))?$/i);
  if (match) return limpiarConcepto(match[1].replace(/\s+(?:por|de|en)$/i, ""));
  return "";
}

function extraerCampoExplicito(texto, campo) {
  // El adjetivo «correcta» pertenece a la instrucción, NO al valor guardado.
  const nombres = campo === "descripcion"
    ? "descripci[oó]n|concepto|detalle|motivo"
    : "categor[ií]a|rubro";
  const patron = new RegExp(
    String.raw`\b(?:${nombres})\s*(?:(?:correct[oa]|nuev[oa]|actualizad[oa]|real)\s*)?` +
    String.raw`(?:(?:debe|deber[ií]a|tiene que)\s+ser\s+|(?:es|sea|ser[ií]a|era|queda|quedar[ií]a|a|por|como)\s+|[:=]\s*)?(.+)`, "i"
  );
  const match = String(texto ?? "").match(patron);
  if (!match) return "";
  return String(match[1]).trim().replace(/[.!?]+$/, "").trim();
}

function categoriaExplicita(texto, tipo) {
  const multi = extraerCampos(texto, ["categoria", "descripcion"]);
  const nombre = (multi.campos.categoria || extraerCampoExplicito(texto, "categoria")).slice(0, 40);
  if (!/^[\p{L}\s-]{2,40}$/u.test(nombre)) return "";
  return categoriaPorConcepto(tipo, nombre) || nombre[0].toUpperCase() + nombre.slice(1);
}

// Comandos de confirmación cortos y explícitos. Solo se evalúan cuando
// existe un borrador financiero: nunca interpretamos una frase general como
// permiso para registrar un movimiento. El patrón exige TODA la frase,
// para no aceptar «sí, está bien, pero cambiá el importe».
function ordenBreve(texto) {
  return normalizar(texto)
    .replace(/[¿¡!?.,;:]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function esConfirmacionNatural(texto) {
  const n = ordenBreve(texto);
  return /^(?:si|s|ok|okay|vale|dale|listo|perfecto|exacto|correcto|confirmo|confirmar|confirmalo|confirmala|acepto|de acuerdo|esta bien|esta correcto|esta correcta|es correcto|es correcta|asi esta bien|asi esta correcto|asi esta correcta|esta perfecto|esta perfecta|si es correcto|si es correcta|si esta correcto|si esta correcta|si esta bien|si perfecto|si correcto|si exacto|si confirmo|si guardalo|si registralo|guardalo|guardar|guardalo por favor|registralo|registrar|registralo por favor|podes guardarlo|puedes guardarlo|si podes guardarlo|si puedes guardarlo|guardalo asi|registralo asi)$/.test(n);
}

function esVolverAlResumen(texto) {
  return /^(?:volver|volve|volvamos|atras|regresar|volver a confirmar|volver a la confirmacion|volver al resumen|deja lo como estaba|dejalo como estaba|dejarlo como estaba|no quiero corregir|no quiero cambiar nada|mejor no lo cambio|no cambies nada)$/.test(ordenBreve(texto));
}

function faltantes(op) {
  if (op.accion === "saldo_inicial") return op.montoCentavos === null ? ["monto"] : [];
  const falta = [];
  if (op.montoCentavos === null) falta.push("monto");
  if (!op.descripcion) falta.push("descripción");
  if (!op.categoria) falta.push("categoría");
  return falta;
}

function crearDialogoFinanciero({ db, moneda, mostrarSaldo, fechaActual, resolverCategoria = () => "", onConfirmed = () => null, almacenBorrador = null }) {
  // El borrador no debe desaparecer si Express reinicia entre dos mensajes.
  // La confirmación sigue siendo obligatoria: recuperar un borrador nunca lo registra.
  let pendiente = almacenBorrador?.cargar() || null;

  function persistir() {
    if (almacenBorrador) almacenBorrador.guardar(pendiente);
  }

  function vigente() {
    if (pendiente && pendiente.venceEn < Date.now()) {
      pendiente = null;
      persistir();
    }
    return pendiente;
  }

  function resumen(op) {
    if (op.accion === "saldo_inicial") {
      return `Saldo inicial: ${op.montoCentavos === null ? "sin indicar" : moneda(op.montoCentavos)}`;
    }
    return `${op.tipo === "ingreso" ? "Ingreso" : "Gasto"}: ${op.montoCentavos === null ? "importe pendiente" : moneda(op.montoCentavos)} · ` +
      `Categoría: ${op.categoria || "sin indicar"} · Descripción: ${op.descripcion || "sin indicar"}`;
  }

  function publico() {
    const op = vigente();
    if (!op) return null;
    return {
      id: op.id, tipo: "finanzas", etapa: op.etapa, resumen: resumen(op),
      faltantes: faltantes(op)
    };
  }

  function respuestaPreguntas(op) {
    const falta = faltantes(op);
    if (op.accion === "saldo_inicial") {
      if (!falta.length) { op.etapa = "confirmar"; return `Entendí que querés fijar el saldo inicial en ${moneda(op.montoCentavos)}. ¿Lo confirmamos?`; }
      op.etapa = "completar";
      return "Te ayudo con el saldo inicial. ¿Qué importe exacto en pesos uruguayos querés establecer?";
    }
    const verbo = op.tipo === "ingreso" ? "recibiste" : "gastaste";
    const monto = op.montoCentavos !== null ? `${moneda(op.montoCentavos)}` : "un importe que todavía no me dijiste";
    const descripcion = op.descripcion ? ` por «${op.descripcion}»` : "";
    const categoria = op.categoria ? `, en ${op.categoria}` : "";
    const entendido = `Entendí que ${verbo} ${monto}${descripcion}${categoria}.`;
    if (!falta.length) {
      op.etapa = "confirmar";
      return `${entendido} ¿Está bien así o querés corregir algo antes de guardarlo?`;
    }
    op.etapa = "completar";
    if (falta.includes("monto")) return `${entendido} ¿Cuántos pesos fueron exactamente?`;
    if (falta.includes("descripción")) return `${entendido} ¿En qué fue ese ${op.tipo === "ingreso" ? "ingreso" : "gasto"}?`;
    return `${entendido} Solo me falta la categoría. ¿Querés usar Alimentación, Transporte u otra?`;
  }

  function crearBorrador(op) {
    pendiente = {
      id: randomUUID(), operacionId: randomUUID(), venceEn: Date.now() + EXPIRA_MS,
      etapa: "completar", ...op
    };
    const respuesta = respuestaPreguntas(pendiente);
    persistir();
    return respuesta;
  }

  function proponerMovimiento(datos, mensaje, soloIdentificar = false) {
    const tipo = datos.tipo;
    const montoCentavos = importeEn(mensaje);
    const descripcion = conceptoDesdeMensaje(mensaje);
    // El modelo puede inventar una categoría. Solo aceptamos señales explícitas del usuario.
    const categoriaBase = categoriaExplicita(mensaje, tipo) || categoriaPorConcepto(tipo, descripcion);
    const categoria = categoriaBase || resolverCategoria(tipo, descripcion);
    const op = { accion: "movimiento", tipo, montoCentavos, descripcion, categoria,
      categoriaFaltabaAlInicio: !categoria };
    if (soloIdentificar) {
      const faltan = faltantes(op);
      return faltan.length
        ? `Identifiqué un posible ${tipo}, pero faltan datos: ${faltan.join(", ")}. No lo registré.`
        : `Identifiqué: ${resumen(op)}. No lo registré, porque solo pediste identificarlo.`;
    }
    return crearBorrador(op);
  }

  function proponerSaldoInicial(mensaje) {
    return crearBorrador({ accion: "saldo_inicial", montoCentavos: importeEn(mensaje, true) });
  }
  function proponerEstructurado({tipo,monto,descripcion,categoria}) {
    if(!['gasto','ingreso'].includes(tipo)||typeof descripcion!=='string'||!descripcion.trim()||descripcion.length>120)throw Error('Tipo o descripción de movimiento inválidos.');
    const montoCentavos=importeEn(String(monto)+' pesos');
    const categoriaValidada=categoriaExplicita('categoría: '+String(categoria),tipo);
    if(montoCentavos===null||montoCentavos<=0||!categoriaValidada)throw Error('Revisá el importe positivo y la categoría del movimiento.');
    return crearBorrador({accion:'movimiento',tipo,montoCentavos,descripcion:descripcion.trim(),categoria:categoriaValidada,categoriaFaltabaAlInicio:false});
  }

  function aplicarCorreccion(op, texto) {
    const t = corregirEtiquetas(String(texto ?? "").trim());
    const n = normalizar(t);
    if (!t) return "Decime qué dato querés corregir.";

    // Los campos explícitos tienen prioridad: «descripción correcta es 2 boletos»
    // no debe modificar el importe a 2 pesos ni borrar la categoría anterior.
    const indicaDescripcion = /\b(descripcion|concepto|detalle|motivo)\b/.test(n);
    const indicaCategoria = /\b(categoria|rubro)\b/.test(n);
    const indicaMonto = /\b(monto|importe|cantidad|valor|saldo|pesos|uyu)\b/.test(n);
    // Varias modificaciones en una frase: calcular y validar TODOS los campos
    // antes de alterar el borrador. Ninguna edicion incompleta se aplica a medias.
    const lote = extraerCampos(t, ["monto", "categoria", "descripcion"]);
    const etiquetas = Object.keys(lote.campos);
    if (lote.duplicados.length) {
      op.etapa = "corregir";
      return "Mencionaste el mismo dato más de una vez. ¿Cuál querés dejar? Conservo los valores anteriores.";
    }
    if (etiquetas.length >= 2) {
      const nuevos = {};
      // «Gasté 100 pesos, categoría Transporte y descripción un taxi»:
      // hay un importe ANTES de la primera etiqueta, aunque «monto» no se diga.
      // Nunca buscamos importes dentro de la descripción («dos boletos»).
      if (!Object.hasOwn(lote.campos, "monto") && op.accion !== "saldo_inicial") {
        const primeraEtiqueta = t.search(/\b(?:categor[ií]a|rubro|descripci[oó]n|concepto|detalle|motivo)\b/i);
        const prefijo = primeraEtiqueta > 0 ? t.slice(0, primeraEtiqueta) : "";
        const ordenDeMovimiento = /\b(?:gast[eé]?|gast|pagu[eé]?|compr[eé]?|cobr[eé]?|recib[ií]?|ingres[eé]?)\b/i.test(prefijo);
        const importeConMoneda = /(?:\b(?:pesos?|uyu)\b|\$)/i.test(prefijo);
        if (ordenDeMovimiento && importeConMoneda) {
          const numerosIniciales = referenciasMonetarias(prefijo);
          if (numerosIniciales.length !== 1 || numerosIniciales[0].centavos === null) {
            op.etapa = "corregir";
            return "No me quedó claro el importe del mensaje. Conservo lo anterior. ¿Cuántos pesos fueron?";
          }
          nuevos.montoCentavos = numerosIniciales[0].centavos;
        }
      }
      if (Object.hasOwn(lote.campos, "monto")) {
        const valor = importeEn(lote.campos.monto, op.accion === "saldo_inicial");
        if (valor === null) {
          op.etapa = "corregir";
          return "No me quedó claro el importe nuevo. No cambié nada. ¿Me decís cuánto fue?";
        }
        nuevos.montoCentavos = valor;
      }
      if (Object.hasOwn(lote.campos, "categoria")) {
        const valor = lote.campos.categoria.trim();
        if (!/^[\p{L}][\p{L}\s-]{1,39}$/u.test(valor)) {
          op.etapa = "corregir";
          return "No entendí la categoría nueva. Conservo todo como estaba; ¿cuál querés usar?";
        }
        nuevos.categoria = categoriaPorConcepto(op.tipo, valor) || valor[0].toUpperCase()+valor.slice(1);
      }
      if (Object.hasOwn(lote.campos, "descripcion")) {
        const valor = lote.campos.descripcion.trim();
        if (!valor || valor.length > 120) {
          op.etapa = "corregir";
          return "No pude identificar la descripción nueva. No cambié nada; decime cómo querés que figure.";
        }
        nuevos.descripcion = valor;
      }
      Object.assign(op, nuevos);
      return `Perfecto, actualicé ${etiquetas.map(x => x === "monto" ? "el importe" : x === "categoria" ? "la categoría" : "la descripción").join(", ")}. ${respuestaPreguntas(op)}`;
    }
    const valorDescripcion = indicaDescripcion ? limpiarConcepto(extraerCampoExplicito(t, "descripcion")) : "";
    const valorCategoria = indicaCategoria ? categoriaExplicita(t, op.tipo) : "";

    let cambio = false;
    if (indicaDescripcion && !valorDescripcion) {
      return "No llegué a entender cómo querés que quede la descripción. ¿Me la decís otra vez?";
    }
    if (indicaCategoria && !valorCategoria) {
      return "No me quedó clara la categoría que elegiste. ¿Cuál querés usar?";
    }

    // Nunca inferir importes a partir de números dentro de una descripción.
    const numeros = (indicaDescripcion || indicaCategoria) ? [] : referenciasMonetarias(t, op.accion === "saldo_inicial");
    if (numeros.length > 1) {
      return "Escuché más de un importe. Para no cambiar el equivocado, ¿cuál es el correcto?";
    }
    if (numeros.length === 1 && numeros[0].centavos === null) {
      return "No pude interpretar el importe. ¿Me lo repetís en pesos uruguayos?";
    }
    const rectifica = /\b(era|es|fue|fueron|me equivoque|corrige|corregi|cambia|en realidad|correcto|correcta)\b/.test(n);
    const soloNumero = /^[\s$\d.,]+$/.test(t);
    if (numeros.length === 1 &&
        (op.montoCentavos === null || indicaMonto || (!indicaDescripcion && !indicaCategoria && (rectifica || soloNumero || op.etapa === "corregir")))) {
      op.montoCentavos = numeros[0].centavos;
      cambio = true;
    }
    if (op.accion === "saldo_inicial") {
      return cambio ? respuestaPreguntas(op) : "¿Qué monto querés usar como saldo inicial?";
    }

    if (indicaDescripcion) {
      op.descripcion = valorDescripcion;
      // La categoría es un campo independiente. Nunca la borramos ni
      // reclasificamos solo porque el usuario corrigió la descripción.
      cambio = true;
    }
    if (indicaCategoria) {
      op.categoria = valorCategoria;
      // Asimismo, cambiar la categoría NO toca la descripción.
      cambio = true;
    }

    if (!indicaDescripcion && !indicaCategoria && numeros.length === 0) {
      // Rectificación informal inequívoca: "no era comida, era transporte".
      const rectificacion = t.match(/^\s*no\s+(?:era|fue|es)\s+[^,.;]+[,;.]\s*(?:era|fue|es)\s+(.+)$/i);
      if (rectificacion && op.etapa === "corregir") {
        const nuevo = limpiarConcepto(rectificacion[1]);
        if (nuevo && nuevo.length >= 2) {
          op.descripcion = nuevo;
          const nuevaCategoria = categoriaPorConcepto(op.tipo, nuevo);
          if (nuevaCategoria) op.categoria = nuevaCategoria;
          cambio = true;
        }
      } else {
        // Una respuesta de una palabra solo puede completar un dato faltante.
        // Nunca sobrescribe una descripción existente al estar en modo Corregir.
        const comentario = limpiarConcepto(t.replace(/^(?:es|era|fue|ser[ií]a|en|de|por)\s+/i,""));
        const conocido = categoriaPorConcepto(op.tipo, comentario);
        const valido = comentario.length>=2 && !/^(?:si|no|ok|correcto|confirmar|cancelar|corregir|esta mal)$/i.test(normalizar(comentario));
        if (valido && !op.categoria && conocido && op.descripcion) {
          op.categoria = conocido;
          cambio = true;
        } else if (valido && !op.descripcion && op.etapa === "completar") {
          op.descripcion = comentario;
          if (!op.categoria && conocido) op.categoria = conocido;
          cambio = true;
        }
      }
    }

    if (!cambio) {
      op.etapa = "corregir"; // El borrador se mantiene.
      return "No me quedó claro qué querés corregir. ¿Es el importe, la categoría o la descripción? Podés decirme varios cambios a la vez.";
    }
    return `${indicaDescripcion ? "Perfecto, actualicé la descripción. " : indicaCategoria ? "Perfecto, actualicé la categoría. " : "Perfecto, corregí el importe. "}${respuestaPreguntas(op)}`;
  }

  function respuestaMensaje(texto) {
    const op = vigente();
    if (!op) return { manejado: false };
    const n = ordenBreve(texto);
    if (/^(cancelar|cancela|cancelalo|rechazo|descartar|descarta|descartalo|no lo guardes|no quiero guardarlo)$/.test(n)) {
      pendiente = null;
      return { manejado: true, reply: "Operación cancelada. No guardé datos." };
    }
    // Siempre permitir regresar desde Corregir sin perder el borrador.
    if (esVolverAlResumen(texto)) {
      return { manejado: true, reply: respuestaPreguntas(op) };
    }
    if (/^(corregir|quiero corregir|esta mal|hay un error|no es correcto|no esta correcto|no esta bien|no)$/.test(n)) {
      op.etapa = "corregir";
      return { manejado: true, reply: "¿Qué querés ajustar? Podés cambiar importe, descripción y categoría juntos en un mensaje. Si preferís mantenerlo, decí 'volver'." };
    }
    if (esConfirmacionNatural(texto) || confirmacionNatural(texto)) {
      // El permiso de guardar es válido SOLO cuando no falta ningún dato.
      if (faltantes(op).length) return { manejado: true, reply: respuestaPreguntas(op) };
      return { manejado: true, reply: confirmar(op.id) };
    }
    // "Sí, el valor de 200" no es una confirmación segura ni una orden
    // inequívoca para cambiarlo: pedimos aclaración y mantenemos el borrador.
    if (/^(?:si|esta bien|es correcto)\b/.test(n) &&
        /(?:\d|\b(?:cien|ciento|doscientos|trescientos|quinientos|mil)\b)/.test(n) &&
        !/\b(?:pero|cambia|cambiar|corregi|corregir|modifica|modificar|ajusta|rectifica)\b/.test(n)) {
      return { manejado: true, reply: "Para estar seguro: ¿querés confirmar el importe del resumen o cambiarlo? Todavía no guardé nada." };
    }
    return { manejado: true, reply: aplicarCorreccion(op, texto) };
  }

  function confirmar(id) {
    const op = vigente();
    if (!op || op.id !== id) return "La operación ya no está pendiente o caducó. No se guardó nada.";
    if (faltantes(op).length) return "Todavía faltan datos; no puedo guardar esta operación.";
    // Invalidamos la confirmación antes de escribir, para que un doble clic no replique la acción.
    pendiente = null;
    if (op.accion === "saldo_inicial") {
      db.establecerSaldoInicial(op.montoCentavos);
      return `Saldo inicial actualizado a ${moneda(op.montoCentavos)}.\n${mostrarSaldo()}`;
    }
    const registro = db.registrarMovimiento({
      tipo: op.tipo, montoCentavos: op.montoCentavos, categoria: op.categoria,
      descripcion: op.descripcion, fecha: fechaActual(), operacionId: op.operacionId
    });
    const base = `Registré el ${op.tipo} #${registro} de ${moneda(op.montoCentavos)} en ${op.categoria}.\n${mostrarSaldo()}`;
    // Sugerir un aprendizaje NO altera el registro ya confirmado.
    try {
      const propuesta = onConfirmed(op);
      return propuesta ? `${base}\n${propuesta}` : base;
    } catch (error) {
      console.error("EMMA: no se pudo sugerir aprendizaje:", error.message);
      return base;
    }
  }

  function accion(id, tipo) {
    const op = vigente();
    if (!op || op.id !== id) return { error: true, reply: "La operación ya expiró o fue reemplazada. No se guardó nada." };
    if (tipo === "cancelar") {
      pendiente = null;
      return { reply: "Operación cancelada. No guardé datos." };
    }
    if (tipo === "corregir") {
      op.etapa = "corregir";
      return { reply: "¿Qué te gustaría cambiar: el importe, la categoría, la descripción o varios datos? Si preferís dejarlo como está, decí «volver»." };
    }
    if (tipo === "volver") return { reply: respuestaPreguntas(op) };
    if (tipo === "confirmar") return { reply: confirmar(id) };
    return { error: true, reply: "Acción desconocida." };
  }

  // Todas las mutaciones del diálogo pasan por estas envolturas. Conservan
  // un mismo ID de borrador incluso si se reinicia el servidor.
  function responderYGuardar(texto) {
    const resultado = respuestaMensaje(texto);
    persistir();
    return resultado;
  }
  function accionYGuardar(id, tipo) {
    const resultado = accion(id, tipo);
    persistir();
    return resultado;
  }
  return { publico, vigente, proponerMovimiento, proponerSaldoInicial, proponerEstructurado,
    respuestaMensaje: responderYGuardar, accion: accionYGuardar };
}

module.exports = { crearDialogoFinanciero, centavosImporte, importeEn, categoriaPorConcepto, conceptoDesdeMensaje };
