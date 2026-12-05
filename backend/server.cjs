const {normalizeUserMessage,looksLikeSkillRequest}=require('./message-normalization.mjs');
const {parseCatalogMessage}=require('./catalog-parser.cjs');
"use strict";

const express = require("express");
const {closestAction,confirmationIntent,normalizeText}=require('./text-match.mjs');
const { crearDialogoFinanciero, conceptoDesdeMensaje, categoriaPorConcepto } = require("./finance-dialog.cjs");
const tareasDB = require("./db.cjs");
const { crearDialogoTareas } = require("./task-dialog.cjs");
const { detectarEdicionMovimiento, crearEdicionMovimientos } = require("./movement-edit.cjs");
const { fechaLegible } = require("./date-display.cjs");
const { detectarConsultaTareas, vistaTareas, vistaSaldo, vistaMovimientos } = require("./quick-results.cjs");
const { detectarMovimientoDirecto, detectarConsultaMovimientosDirecta } = require("./fast-intents.cjs");
const { detectarMovimientosMultiples, crearSecuenciaFinanciera } = require("./movimientos-multiples.cjs");
const { crearAlmacenBorradorFinanciero } = require("./finance-draft-store.cjs");
const { detectarCorreccionSinBorrador } = require("./correction-guard.cjs");
const { esInicioTarea, esDeclaracionHabito } = require("./chat-intent-guard.cjs");
const { crearMemoriaPersonal, registerMemoryRoutes } = require("./personal-memory.cjs");
const { crearContextoBreve } = require("./contexto-breve.cjs");
const { consultarRango } = require("./date-queries.cjs");
const { crearGestorHabilidades } = require("./habilidades.cjs");
const { crearPerfilUsuario, registrarRutasPerfil } = require("./perfil-usuario.cjs");
const { crearRutinaSemanal, registrarRutasRutina } = require("./rutina-semanal.cjs");
const { responderAprendizaje, crearPrioridades, registrarRutasPrioridades, contextoPrioridades } = require("./aprendizaje-chat.cjs");
const { crearMemoriaAudio, comandoMemoriaAudio } = require("./memoria-audio.cjs");
const { crearIntencionesAprendidas,idCompletar } = require("./intenciones-aprendidas.cjs");
const { crearAliasAcciones } = require("./alias-acciones.cjs");
const { predecir } = require("./preview-habilidades.cjs");
const { crearGuiaIntenciones } = require('./guia-intenciones.cjs');
const { validarRespuesta, intencionNoJustificada, respuestaSegura } = require("./recuperacion-segura.cjs");
const { deseaCapacidades, vistaHabilidades, instruccionesHabilidades } = require("./catalogo-consciente.cjs");
const { detectarConsultaPerfil, consultarResumenPersonal, detectarConsejoPersonal, consultarConsejoPersonal, contextoPersonalParaModelo } = require("./perfil-conversacional.cjs");
const { obtenerGuia } = require("./emma-guia-chat.cjs");
const { esCharlaGeneral, extraerJsonModelo, conversarLibre, conversarLibreStream, mensajeDeFallo } = require("./emma-modelo-local.cjs");
const {routeRequest}=require('./request-router.cjs');
const {crearContextoV5} = require("./emma-contexto-v5.cjs");
const {crearDiagramasV5}=require("./emma-diagramas-v5.cjs");
const {registerChatStreamTransport,cancelChatRequest}=require('./chat-stream.cjs');
const {candidatos:referenciasImporte}=require('./money-words.cjs');
const {extractNaturalValues}=require('./natural-values.cjs');

const app = express();
registerChatStreamTransport(app);
require('./demo-session.cjs').registerDemo(app);
const documents = require("./anythingllm.cjs").registerDocuments(app);
const PORT = Number(process.env.EMMA_PORT || 3002);
const MODEL = "qwen2.5:1.5b";
const OLLAMA_URL = "http://127.0.0.1:11434/api/chat";
// Dos perfiles de respuesta, el mismo modelo. Nunca alteran validaciones ni confirmaciones.
const INSTRUCCIONES_BREVES = `Sos EMMA, asistente personal en español uruguayo. Respondé SOLO un JSON válido con exactamente estas claves: tipo, descripcion, id_tarea, fecha, hora, monto, categoria, respuesta. Todos los valores son cadenas. tipo es una de: tarea, gasto, ingreso, consultar_tareas, consultar_tareas_completadas, consultar_saldo, consultar_movimientos, establecer_saldo_inicial, completar_tarea, multiple, registrar_habilidad, general. Para tarea, gasto o ingreso identificá solo datos explícitos, sin inventar. Para consultas elegí el tipo exacto. Para completar_tarea extraé id_tarea. Si pide guardar una funcionalidad futura, tipo registrar_habilidad y descripcion es su descripción. Si hay varias operaciones usá multiple. Para general escribí respuesta útil, breve, clara (máximo 2 frases). Cuando no exista un campo usá "". Nunca afirmes guardar dinero o tareas, ni inventes un saldo.`;
const PERFILES = Object.freeze({
  rapida: { system: INSTRUCCIONES_BREVES, num_ctx: 2048, num_predict: 200 },
  detallada: { system: null, num_ctx: 3072, num_predict: 350 }
});

app.use(express.json({ limit: "16kb" }));

// Sprint 6A: historial persistente. Se registra antes de las rutas de chat.
const chatHistory=require("./chat-history.cjs");
chatHistory.registerHistoryRoutes(app);
// La memoria se guarda en el SQLite local, separada del historial de mensajes.
const memoria = crearMemoriaPersonal();
const contextoBreve = crearContextoBreve();
registerMemoryRoutes(app, memoria);

app.get("/api/health", (_req, res) => {
  res.json({ status: "ok", app: "EMMA", model: MODEL, database: "SQLite local" });
});
app.post('/api/chat/cancel',(req,res)=>{
 const requestId=String(req.body?.requestId||'');
 if(!/^[a-zA-Z0-9_-]{8,80}$/.test(requestId))return res.status(400).json({error:'Identificador de petición inválido.'});
 return res.json({cancelled:cancelChatRequest(requestId)});
});

// Estado de inferencia local. /props no despierta el modelo dormido.
app.get('/api/model/status', async (_req,res)=>{
  res.set('Cache-Control','no-store');
  return res.json(await require('./model-status.cjs').modelStatus({model:MODEL}));
});

// El modelo clasifica e identifica datos; nunca guarda ni calcula saldos.
const schema = {
  type: "object",
  properties: {
    tipo: {
      type: "string",
      enum: [
        "tarea", "gasto", "ingreso", "consultar_tareas", "consultar_tareas_completadas",
        "consultar_saldo", "consultar_movimientos", "establecer_saldo_inicial", "completar_tarea", "multiple", "registrar_habilidad", "general"
      ]
    },
    descripcion: { type: "string" },
    id_tarea: { type: "string" },
    fecha: { type: "string" },
    hora: { type: "string" },
    monto: { type: "string" },
    categoria: { type: "string" },
    respuesta: { type: "string" }
  },
  required: ["tipo", "descripcion", "id_tarea", "fecha", "hora", "monto", "categoria", "respuesta"],
  additionalProperties: false
};

const INSTRUCCIONES = `
Sos EMMA, un asistente personal en español para tareas y finanzas en pesos uruguayos.
Sos un extractor de datos. Devolvé SOLO el JSON pedido, nunca texto fuera del JSON.

REGLAS DE CLASIFICACIÓN:
- tarea: menciona o solicita crear una tarea ("tengo que...", "recordame...", "registrá...").
- gasto: el usuario dice que gastó o pagó dinero.
- ingreso: el usuario recibió o cobró dinero.
- consultar_tareas: pide ver/listar tareas PENDIENTES.
- consultar_tareas_completadas: pide ver/listar tareas completadas, terminadas o hechas.
- completar_tarea: pide marcar una tarea existente como completada; extraer su número en id_tarea.
- consultar_saldo: pregunta su saldo o dinero disponible.
- consultar_movimientos: pide ver gastos o ingresos guardados.
- establecer_saldo_inicial: pide fijar o cambiar el saldo inicial; no es un ingreso.
- registrar_habilidad: pide anotar una nueva capacidad para desarrollar después, aunque diga función, feature o habilidad futura. Descripción literal sin inventar.
- multiple: solicita DOS O MÁS operaciones distintas en un mismo mensaje.
- general: saludo, presentación u otra consulta.

EXTRACCIÓN:
- descripcion: breve, fiel al mensaje; nunca inventar.
- id_tarea: número como texto únicamente para completar_tarea; si falta, "".
- fecha: si dice "mañana", poner "mañana"; si no hay fecha, "".
- hora: HH:mm si está presente; si no, "".
- monto: SOLO dígitos, sin separadores de miles: "15000" para 15.000 pesos.
- categoria: para gasto de comida/supermercado = "alimentacion";
  transporte = "transporte"; servicios = "servicios"; para sueldo = "salario";
  no confundir medio de pago (efectivo) con categoría.
- Si no conocés un campo, usá "". Nunca inventes fechas, importes o registros.
- respuesta: solo para "general". La gestión de tareas ya puede guardar y consultar registros.
- El backend guarda ingresos, gastos y tareas solo después de que el usuario confirme.
- No afirmes por tu cuenta haber registrado operaciones ni inventes un saldo.

EJEMPLOS:
Usuario: Mañana tengo que estudiar programación a las 19:00. ¿Qué tarea identificaste?
JSON: {"tipo":"tarea","descripcion":"Estudiar programación","id_tarea":"","fecha":"mañana","hora":"19:00","monto":"","categoria":"","respuesta":""}
Usuario: Gasté 450 pesos uruguayos en comida. ¿Qué identificaste?
JSON: {"tipo":"gasto","descripcion":"comida","id_tarea":"","fecha":"","hora":"","monto":"450","categoria":"alimentacion","respuesta":""}
Usuario: Hoy recibí 15.000 pesos de sueldo.
JSON: {"tipo":"ingreso","descripcion":"sueldo","id_tarea":"","fecha":"hoy","hora":"","monto":"15000","categoria":"salario","respuesta":""}
Usuario: Quiero establecer mi saldo inicial en 20000 pesos.
JSON: {"tipo":"establecer_saldo_inicial","descripcion":"","id_tarea":"","fecha":"","hora":"","monto":"20000","categoria":"","respuesta":""}
Usuario: ¿Cuál es mi saldo?
JSON: {"tipo":"consultar_saldo","descripcion":"","id_tarea":"","fecha":"","hora":"","monto":"","categoria":"","respuesta":""}
Usuario: Mostrame los últimos gastos.
JSON: {"tipo":"consultar_movimientos","descripcion":"","id_tarea":"","fecha":"","hora":"","monto":"","categoria":"","respuesta":""}
Usuario: Hola EMMA, ¿quién sos?
JSON: {"tipo":"general","descripcion":"","id_tarea":"","fecha":"","hora":"","monto":"","categoria":"","respuesta":"Soy EMMA, tu asistente personal para tareas y finanzas."}
Usuario: ¿Qué tareas tengo pendientes?
JSON: {"tipo":"consultar_tareas","descripcion":"","id_tarea":"","fecha":"","hora":"","monto":"","categoria":"","respuesta":""}
Usuario: Pasame las tareas completadas.
JSON: {"tipo":"consultar_tareas_completadas","descripcion":"","id_tarea":"","fecha":"","hora":"","monto":"","categoria":"","respuesta":""}
Usuario: Marcá como completada la tarea 3.
JSON: {"tipo":"completar_tarea","descripcion":"","id_tarea":"3","fecha":"","hora":"","monto":"","categoria":"","respuesta":""}
`;

function normalizar(texto) {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function obtenerCategoria(tipo, categoriaModelo, mensaje) {
  const texto = normalizar(mensaje);
  const sugerencia = normalizar(categoriaModelo).replace(/[_-]/g, " ");

  if (tipo === "ingreso") {
    if (/\b(sueldo|salario|nomina|jornal)\b/.test(texto) ||
        /\b(sueldo|salario|nomina)\b/.test(sugerencia)) return "Salario";
    if (/\b(venta|vendi|vendido)\b/.test(texto)) return "Ventas";
    return "Otros ingresos";
  }

  if (/\b(comida|alimentacion|supermercado|almuerzo|cena|desayuno|restaurante)\b/.test(texto) ||
      /\b(alimentacion|comida)\b/.test(sugerencia)) return "Alimentación";
  if (/\b(transporte|omnibus|bus|taxi|uber|nafta|gasolina)\b/.test(texto) ||
      /\btransporte\b/.test(sugerencia)) return "Transporte";
  if (/\b(luz|electricidad|agua|internet|telefono|servicios)\b/.test(texto) ||
      /\bservicios\b/.test(sugerencia)) return "Servicios";
  return "Otros gastos";
}

// Calculamos las fechas relativas con el reloj del servidor en Uruguay,
// sin permitir que el modelo invente días concretos.
function fechaUruguayConOffset(offsetDias) {
  const piezas = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Montevideo", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(new Date());
  const get = (tipo) => Number(piezas.find((p) => p.type === tipo).value);
  const fechaUTC = new Date(Date.UTC(get("year"), get("month") - 1, get("day") + offsetDias));
  return fechaUTC.toISOString().slice(0, 10);
}

function validarFecha(fechaModelo, horaModelo) {
  const fecha = String(fechaModelo ?? "").trim();
  const hora = String(horaModelo ?? "").trim();
  if (!fecha && !hora) return { ok: true, valor: null, texto: "" };
  if (!fecha && hora) return { ok: false, error: "¿Para qué día es la tarea?" };

  let fechaISO;
  const normal = normalizar(fecha);
  if (normal === "hoy") fechaISO = fechaUruguayConOffset(0);
  else if (normal === "manana") fechaISO = fechaUruguayConOffset(1);
  else if (normal === "pasado manana") fechaISO = fechaUruguayConOffset(2);
  else if (/^\d{4}-\d{2}-\d{2}$/.test(fecha)) fechaISO = fecha;
  else {
    const match = fecha.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!match) return { ok: false, error: "No pude interpretar la fecha. Decime 'hoy', 'mañana' o una fecha DD/MM/AAAA." };
    fechaISO = `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
  }

  const [anio, mes, dia] = fechaISO.split("-").map(Number);
  const prueba = new Date(Date.UTC(anio, mes - 1, dia));
  if (prueba.getUTCFullYear() !== anio || prueba.getUTCMonth() !== mes - 1 || prueba.getUTCDate() !== dia) {
    return { ok: false, error: "La fecha indicada no es válida. Por favor, corregila." };
  }
  if (hora && !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) {
    return { ok: false, error: "No entendí la hora. Indicámela en formato HH:mm." };
  }
  // Una tarea con fecha pero sin hora no debe convertirse artificialmente en medianoche.
  const valor = hora ? `${fechaISO}T${hora}:00` : fechaISO;
  const texto = `${fechaISO}${hora ? ` a las ${hora}` : ""}`;
  return { ok: true, valor, texto };
}

function usuarioQuiereGuardarTarea(mensaje) {
  const s = normalizar(mensaje);
  // Una pregunta sobre lo interpretado no debe crear una tarea accidentalmente.
  if (/que tarea (identificaste|detectaste|entendiste)|que (informacion|datos) identificaste/.test(s)) return false;
  return /\b(tengo que|debo|necesito|recordame|recuerdame|recordar|agrega|agregar|anota|anotar|registra|registrar|crea|crear|guarda|guardar|apunta|apuntar)\b/.test(s);
}

function extraerIdTarea(valorModelo, mensaje) {
  const v = String(valorModelo ?? "").trim();
  const s = normalizar(mensaje);
  const match = s.match(/(?:tarea\s*(?:numero|nro|n\.?|#)?\s*|#)(\d+)\b/);
  const n = Number(match?.[1] || v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

// Para una consulta explícita y de solo lectura, no necesitamos cargar el LLM.
// Se detecta el estado completado antes de pedir clasificación al modelo pequeño.
function pideTareasCompletadas(mensaje) {
  const s = normalizar(mensaje);
  const listaTareas = /\b(tareas|actividades)\b/.test(s);
  const estadoCompletado = /\b(completadas|completos|completas|terminadas|finalizadas|hechas|realizadas|cumplidas)\b/.test(s);
  const hechoPorUsuario = /\b(ya (termine|finalice|hice|complete)|que (termine|finalice|hice|complete))\b/.test(s);
  return listaTareas && (estadoCompletado || hechoPorUsuario);
}

function presentarTareasCompletadas() {
  const completadas = tareasDB.listarCompletadas();
  if (completadas.length === 0) return "No tenés tareas completadas registradas.";
  const lineas = completadas.map((t) => `#${t.id} · ${t.descripcion}`);
  return `Estas son tus tareas completadas (hasta 10):\n${lineas.join("\n")}`;
}

function presentarTareas() {
  const pendientes = tareasDB.listarPendientes();
  if (pendientes.length === 0) return "No tenés tareas pendientes registradas.";
  const lineas = pendientes.map(t =>
    `#${t.id} · ${t.descripcion}${t.fecha_limite ? ` · ${t.fecha_limite.replace("T", " ").slice(0, 16)}` : ""}`
  );
  return `Estas son tus tareas pendientes (hasta 10):\n${lineas.join("\n")}`;
}

// FINANZAS: usamos centavos enteros. Nunca floats para sumas o saldos.
// Aceptamos $15.000, $1.234,50, $1234,50 o $1234.50.
const MONTO_MAXIMO_CENTAVOS = 100_000_000_000; // 1.000 millones UYU por movimiento.
function parsearCentavos(valor, permiteCero = false) {
  let v = String(valor ?? "").trim().replace(/[$\s]/g, "");
  if (!v) return null;

  if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(v)) {
    v = v.replace(/\./g, "").replace(",", ".");
  } else if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(v)) {
    // Las comas de miles en importes expresados como inglés son ambiguas en Uruguay.
    return null;
  } else if (/^\d+(,\d{1,2})?$/.test(v)) {
    v = v.replace(",", ".");
  } else if (!/^\d+(\.\d{1,2})?$/.test(v)) {
    return null;
  }

  const [enteros, decimales = ""] = v.split(".");
  const centavos = BigInt(enteros) * 100n + BigInt(decimales.padEnd(2, "0"));
  if (centavos > BigInt(MONTO_MAXIMO_CENTAVOS)) return null;
  if (!permiteCero && centavos === 0n) return null;
  return Number(centavos);
}

function montoExpresadoPorUsuario(mensaje, permiteCero = false) {
  // No confiamos únicamente en el importe extraído por el LLM.
  // Si hay varios números, pedimos una instrucción financiera por mensaje.
  const encontrados = referenciasImporte(mensaje,raw=>parsearCentavos(String(raw).replace(/[.,]+$/, ""),permiteCero));
  if (encontrados.length !== 1) return null;
  const centavos=encontrados[0].centavos;
  return Number.isSafeInteger(centavos)&&centavos<=MONTO_MAXIMO_CENTAVOS&&(permiteCero||centavos>0)?centavos:null;
}

const moneda = (centavos) => new Intl.NumberFormat("es-UY", {
  style: "currency", currency: "UYU", minimumFractionDigits: 2,
  maximumFractionDigits: 2
}).format(centavos / 100);

function mostrarSaldo() {
  const r = tareasDB.obtenerResumenFinanciero();
  return `Saldo registrado: ${moneda(r.saldoCentavos)}.\n` +
    `Saldo inicial: ${moneda(r.saldoInicialCentavos)}.\n` +
    `Ingresos: ${moneda(r.ingresosCentavos)}.\n` +
    `Gastos: ${moneda(r.gastosCentavos)}.\n` +
    "Este es el saldo registrado en EMMA, no un saldo bancario verificado.";
}

function mostrarMovimientos(mensaje) {
  const s = normalizar(mensaje);
  const tipo = /\b(gastos|egresos)\b/.test(s) && !/\bingresos\b/.test(s) ? "gasto" :
    /\bingresos\b/.test(s) && !/\bgastos\b/.test(s) ? "ingreso" : null;
  const movimientos = tareasDB.listarMovimientos(tipo);
  if (!movimientos.length) return "No hay movimientos registrados para esa consulta.";
  return `Últimos ${movimientos.length} movimientos registrados:\n` + movimientos.map(m =>
    `#${m.id} · ${m.tipo === "ingreso" ? "Ingreso" : "Gasto"} · ${moneda(m.monto_centavos)} · ${m.categoria} · ${m.descripcion} · ${fechaLegible(m.fecha)}`
  ).join("\n");
}

// Diálogo de finanzas con borradores, recopilación de datos y 3 acciones.
// Mantiene el saldo en SQLite y los borradores temporales solo en memoria.
const finanzas = crearDialogoFinanciero({
  db: tareasDB,
  almacenBorrador: crearAlmacenBorradorFinanciero(tareasDB.dbPath),
  moneda,
  mostrarSaldo,
  fechaActual: () => fechaUruguayConOffset(0),
  resolverCategoria: (tipo, descripcion) => memoria.resolverCategoria(tipo, descripcion),
  onConfirmed: (op) => memoria.sugerirTrasGasto(op)
});
const secuenciaFinanciera = crearSecuenciaFinanciera(finanzas);
const habilidades = crearGestorHabilidades({ dbPath: tareasDB.dbPath });
const perfilUsuario = crearPerfilUsuario({ dbPath: tareasDB.dbPath });
registrarRutasPerfil(app, perfilUsuario);
const rutinaSemanal = crearRutinaSemanal({ dbPath: tareasDB.dbPath });
registrarRutasRutina(app, rutinaSemanal);
const prioridades = crearPrioridades({ dbPath: tareasDB.dbPath });
registrarRutasPrioridades(app, prioridades);
const memoriaAudio = crearMemoriaAudio({ dbPath: tareasDB.dbPath });
const sinonimos = crearIntencionesAprendidas({ dbPath: tareasDB.dbPath });
const aliasAcciones = crearAliasAcciones({dbPath:tareasDB.dbPath});
const guia = crearGuiaIntenciones({dbPath:tareasDB.dbPath});
const { crearStudio } = require("./emma-studio.cjs");
const studio = crearStudio({ dbPath: tareasDB.dbPath, skills: habilidades, taskDb: tareasDB, ocupado: () => Boolean(ediciones.publico() || tareas.publico() || finanzas.publico() || memoria.publico() || habilidades.publico() || aliasAcciones.publico()) });
studio.register(app);
// Módulo de compras mensual: una transacción SQLite al finalizar y registrar gasto.
const supermercado = require("./supermercado.cjs").registrarRutasSupermercado(app,{dbPath:tareasDB.dbPath});
const {crearChatHabilidades} = require("./chat-habilidades.cjs");
const chatHabilidades = crearChatHabilidades({supermercado,studio,tareasDB,ocupado:()=>Boolean(ediciones.publico()||tareas.publico()||finanzas.publico()||memoria.publico()||habilidades.publico()||aliasAcciones.publico()||studio.publico())});
const tareas = crearDialogoTareas({ db: tareasDB, validarFecha });
const ediciones = crearEdicionMovimientos({db: tareasDB, moneda, mostrarSaldo});
const contextoV5=crearContextoV5({
 dbPath:tareasDB.dbPath,skills:habilidades,
 tareasPendientes:()=>({...vistaTareas(tareasDB,'pendientes'),source:'contexto'}),
 consultaSaldo:()=>({reply:'Este es tu saldo registrado.',view:vistaSaldo(tareasDB),source:'contexto'}),
 consultaSupermercado:()=>chatHabilidades.interpretar('Mostrame la lista del supermercado')||{reply:'No hay una compra activa.',source:'contexto'}
});
const diagramasV5=crearDiagramasV5({dbPath:tareasDB.dbPath});
const sqlAgent=require('./sql-agent.cjs').createSqlAgent({dbPath:tareasDB.dbPath,compileAction:(id,params)=>{const compiled=skillRouter.compile(id,params);if(id==='crear_tarea'){const f=compiled.data.fecha==='sin fecha'?'':compiled.data.fecha,h=compiled.data.hora==='sin hora'?'':compiled.data.hora;const check=validarFecha(f,h);if(!check.ok)throw Error(check.error);if(check.valor)compiled.data.fecha=check.valor.slice(0,10);}return compiled;},executeAction:async(id,params)=>{
 const compiled=skillRouter.compile(id,params),data=await ejecutarSkill(compiled),pending=operacionPendiente();
 if(pending){const capture={statusCode:200,status(n){this.statusCode=n;return this;},json(d){return d;}};return await handleOperation({body:{id:pending.id,action:'confirmar'}},capture);}
 if(data.view?.kind==='skill_interface')return {reply:'Abro '+compiled.action.title.toLowerCase()+'.',clientAction:{command:data.view.command},pending:null};
 if(data.view?.kind==='aprendizaje')return {reply:'Contame los datos que querés guardar y prepararé la propuesta para que la confirmes.',pending:null};
 return {...data,pending:null};
}});
const operacionPendiente = () => sqlAgent.publico() || ediciones.publico() || tareas.publico() || finanzas.publico() || memoria.publico() || habilidades.publico() || aliasAcciones.publico() || studio.publico() || chatHabilidades.publico() || contextoV5.publico() || diagramasV5.publico();
const respuestaCapacidades=mensaje=>(/\b(?:bien|muy bien|todo bien)\b/.test(normalizeText(mensaje))?'Me alegro de que estés bien. ':'')+"Puedo organizar tareas, registrar y consultar finanzas, acompañar compras, guardar recuerdos, trabajar con tu perfil y rutina, gestionar módulos, música, documentos, voz y otras herramientas locales. En el panel lateral de mi pensamiento puedo guiarte paso a paso o ayudarte a elegir cómo pedírmelo.";
const skillRouter=require('./skill-router.cjs').createSkillRouter({db:studio.db});
async function ejecutarSkill({action:a,data:d,message}){
 const id=a.id;
 if(id==='crear_tarea')return {reply:tareas.crearEstructurada(d),source:'tareas'};
 if(id==='completar_tarea')return {reply:tareas.completar(Number(d.id)),source:'tareas'};
 if(id==='consultar_tareas'||id==='consultar_tareas_completadas')return {...vistaTareas(tareasDB,id==='consultar_tareas'?'pendientes':'completadas'),source:'tareas'};
 if(id==='editar_tarea')return chatHabilidades.interpretar(message);
 if(id==='tareas_periodo'||id==='finanzas_periodo'){
  const result=consultarRango(message,{dbPath:tareasDB.dbPath});if(!result)throw Error('No reconocí el período. Usá hoy, ayer, esta semana o este mes.');
  return {...result,source:id==='tareas_periodo'?'tareas':'finanzas'};
 }
 if(id==='saldo_inicial')return {reply:finanzas.proponerSaldoInicial(message),source:'finanzas'};
 if(id==='gasto'||id==='ingreso')return {reply:finanzas.proponerEstructurado({tipo:id,...d}),source:'finanzas'};
 if(id==='consultar_saldo')return {reply:'Este es tu saldo registrado.',view:vistaSaldo(tareasDB),source:'finanzas'};
 if(id==='consultar_movimientos')return {reply:'Estos son tus movimientos.',view:vistaMovimientos(tareasDB,''),source:'finanzas'};
 if(id==='editar_movimiento')return {reply:ediciones.iniciar(Number(d.id),null,message),source:'finanzas'};
 if(id.startsWith('compra_'))return chatHabilidades.ejecutar(id,d);
 if(id==='memoria_guardar')return {reply:memoria.proponerEnsenanza(message)||'Usá «palabra significa definición» para enseñar un recuerdo.',source:'memoria'};
 if(id==='memoria_consultar')return {reply:memoria.responderDefinicion(message)||'Todavía no conozco ese recuerdo.',source:'memoria'};
 if(id==='memoria_olvidar')return {reply:memoria.proponerOlvido(message)||'No encontré ese recuerdo.',source:'memoria'};
 if(id==='perfil_conocer'||id==='rutina_ensenar'||id==='prioridades')return {reply:'Revisá y completá los datos en el chat. Guardalos cuando estén correctos.',view:{kind:'aprendizaje',demoExample:process.env.EMMA_DEMO_CHILD==='1',modo:id==='perfil_conocer'?'perfil':id==='prioridades'?'prioridades':'semana'},source:'perfil'};
 if(id==='perfil_ver')return await consultarResumenPersonal({gestor:perfilUsuario,rutinaSemanal,mensaje:message,modo:'rapida',model:MODEL,url:OLLAMA_URL,keepAlive:'60s'});
 if(id==='rutina_ver')return {reply:'Esta es tu rutina declarada. Podés corregirla en este formulario.',view:{kind:'aprendizaje',modo:'semana'},source:'perfil'};
 if(id==='rutina_plan')return await consultarConsejoPersonal({gestor:perfilUsuario,rutinaSemanal,prioridades,mensaje:message,modo:'rapida',model:MODEL,url:OLLAMA_URL,keepAlive:'60s'});
 if(id==='habilidad_crear')return {reply:habilidades.proponer(d.descripcion,false),source:'habilidades'};
 if(id==='habilidad_listar'||id==='habilidad_todas')return {reply:habilidades.informe(message),view:vistaHabilidades(message,habilidades),source:'habilidades'};
 if(id==='habilidad_estado')return {reply:habilidades.cambiarEstado(Number(d.id),'implementada'),source:'habilidades'};
 if(id==='modulo_crear')return {...studio.proponerModulo(d.nombre,[{nombre:'Nombre',tipo:'texto',obligatorio:true},{nombre:'Notas',tipo:'texto',obligatorio:false}]),source:'modulos'};
 if(id==='diagrama')return {reply:'Diseñá las entidades y revisá la propuesta antes de confirmar.',view:{kind:'diagram_designer'},source:'modulos'};
 if(id.startsWith('modulo_')||id==='lugar_crear'||id==='lugar_listar'){
  const r=chatHabilidades.interpretar(message);if(!r||r.needsModel)throw Error('La acción no pudo preparar sus datos. Revisá el módulo o el lugar.');return r;
 }
 if(['playlist_guardar','playlist_listar','audio_importar','lugar_regla','lugar_llegar','lugar_reglas','alias_crear','alias_usar'].includes(id)){
  const r=contextoV5.interceptar(message,{ocupado:false});if(!r)throw Error('No encontré una expresión, regla o biblioteca para esa acción.');return r;
 }
 if(id==='qwen_pregunta')return await conversarLibre(d.pregunta);
 if(id==='documentos_preguntar'){
  if(process.env.EMMA_DEMO_CHILD==='1')return {reply:'AnythingLLM está desactivado en la demostración para proteger sus documentos e índice reales.',source:'documentos'};
  return {...await documents.query(d.pregunta),source:'documentos'};
 }
 if(a.command.startsWith('/interfaz '))return {reply:'Usá el control del chat para esta función.',view:{kind:'skill_interface',command:a.command,title:a.title},source:a.group};
 throw Error('Esta acción no tiene un adaptador implementado.');
}

const conversationSkills=require('./conversation-skills.cjs').createConversationSkills({router:skillRouter,execute:ejecutarSkill,pending:operacionPendiente,validateDate:validarFecha,extras:{profile:perfilUsuario,routine:rutinaSemanal,priorities:prioridades},applyPending:async proposal=>{
 if(operacionPendiente()?.id!==proposal.id)return {reply:'La operación ya no está pendiente.',pending:operacionPendiente()};
 const response={statusCode:200,status(code){this.statusCode=code;return this;},json(data){return data;}};
 return handleChat({body:{message:proposal.kind==='datos'?proposal.value:proposal.kind,conversation:false,temporary:true}},response);
}});

app.post('/api/sql/propose',async(q,r)=>{if(operacionPendiente())return r.status(409).json({reply:'Confirmá o cancelá primero la operación pendiente.',pending:operacionPendiente()});if(typeof q.body?.request!=='string'||!q.body.request.trim()||q.body.request.length>2000)return r.status(400).json({error:'Solicitud inválida.'});return r.json(await sqlAgent.propose(q.body.request,{active:skillRouter.active,force:true}));});

app.get('/api/skills/actions',(_q,r)=>r.json({groups:skillRouter.catalog}));
app.post('/api/skills/learn',(q,r)=>{try{r.json(skillRouter.learn(q.body?.action,q.body?.phrase));}catch(e){r.status(400).json({error:e.message});}});
app.use((q,r,next)=>{
 const original=r.json.bind(r);
 r.json=payload=>{
  if(q.body?.agent===true)return original(conversationSkills.format(payload));
  if(q.body?.conversation===true&&['/api/chat','/api/operation','/api/guia/accion'].includes(q.path)){
   return conversationSkills.adapt(payload,q.body?.message).then(data=>{skillRouter.observe(data,q);return original(conversationSkills.format(data));}).catch(error=>original({reply:'No pude completar ese paso: '+error.message,pending:operacionPendiente(),source:'conversation',error:true}));
  }
  if(payload&&typeof payload==='object')skillRouter.observe(payload,q);return original(payload);
 };next();
});
diagramasV5.registrar(app,()=>Boolean(operacionPendiente()));
// Aprendizaje de uso: contamos acciones sin guardar el texto del usuario.
// Cuando una consulta es sencilla, ofrecemos enseñar un alias; nunca lo registramos sin confirmar.
app.use((req,res,next)=>{
 if(req.method!=='POST'||!['/api/chat','/api/chat/stream'].includes(req.path))return next();
 const original=res.json.bind(res);
 res.json=function(payload){
  const kind=payload?.view?.kind;
  const map={tasks:'tareas',balance:'saldo',movements:'saldo',supermercado_chat:'supermercado',music_library:'musica',skills:'habilidades'};
  const action=map[kind];
  // No persistir siquiera contadores de uso en un chat temporal.
  if(action&&req.body?.temporary!==true){try{contextoV5.contarAccion(action);}catch(e){console.warn('Uso v5:',e.message);}}
  const phrase=String(req.body?.message||'').trim();
  // Solo un recordatorio discreto, sin nombres de personas, importes ni números.
  if(action&&phrase.length>=8&&phrase.length<=60&&!/\d|https?:|@|\b(olv[ií]da|no|nunca|gast[eé]|pag[ué]|cobr[eé]|record[aá] que)\b/i.test(phrase)
      &&!/^\/ayuda/.test(phrase)&&payload?.source!=='aprendida'){
    payload.view={...(payload.view||{}),learnHint:{phrase,goal:action==='saldo'?'consultar saldo':action==='tareas'?'consultar tareas':action==='supermercado'?'consultar supermercado':action==='musica'?'escuchar música':'consultar habilidades'}};
  }
  return original(payload);
 };next();
});

function esSolicitudDeSaldoInicial(mensaje) {
  const s = normalizar(mensaje);
  if (!/\bsaldo inicial\b/.test(s)) return false;
  return /\b(configura|configurar|establece|establecer|fija|fijar|pon|poner|cambia|cambiar|ajusta|ajustar)\b/.test(s) ||
    /\bmi saldo inicial (es|sera|de)\b/.test(s);
}

function quiereRegistrarMovimiento(mensaje) {
  // Mismo significado para mensajes escritos y transcritos.
  if (detectarMovimientoDirecto(mensaje, "text")) return true;
  const s = normalizar(mensaje);
  if (/que (informacion|datos) identificaste|que (gasto|ingreso) (identificaste|detectaste)|solo (identifica|analiza)/.test(s)) return false;
  if (/[?]/.test(mensaje) && /\b(puedo comprar|podria comprar|me conviene|me alcanza|puedo pagarlo)\b/.test(s)) return false;
  return /\b(gaste|pague|compre|cobre|recibi|ingrese|registra|registrar|guarda|guardar|anota|anotar|agrega|agregar|me pagaron|me depositaron)\b/.test(s);
}

function consultaFinancieraDirecta(mensaje) {
  const s = normalizar(mensaje);
  const pregunta = /^(?:[¿\s]*)(que|cual|cuanto|como|mostra|mostrame|mostrar|muestra|muestrame|listame|lista|pasame|dame|ver|consulta|consultar)\b/.test(s);
  if (!pregunta && !mensaje.includes("?")) return null;
  if (/\b(tareas|actividades)\b/.test(s) && /\b(movimientos|gastos|ingresos|saldo)\b/.test(s)) {
    return {tipo: "multiple", reply: "Pedime una operación o consulta por mensaje para evitar confusiones."};
  }
  if (/\b(saldo|dinero disponible|cuanto (?:dinero )?tengo|cuanto (?:dinero )?me queda|dinero tengo disponible|balance)\b/.test(s)) {
    return {tipo: "consultar_saldo", reply: mostrarSaldo()};
  }
  if (/\b(movimientos|gastos|ingresos|egresos)\b/.test(s)) {
    return {tipo: "consultar_movimientos", reply: mostrarMovimientos(mensaje)};
  }
  return null;
}

function construirRespuesta(datos, mensaje) {
  switch (datos.tipo) {
    case "tarea": {
      const descripcion = String(datos.descripcion ?? "").trim();
      if (!descripcion && !usuarioQuiereGuardarTarea(mensaje)) return "Parece que mencionaste una tarea. ¿Qué actividad querés realizar?";
      if (descripcion.length > 200) return "La descripción de la tarea es demasiado larga (máximo 200 caracteres).";
      if (!usuarioQuiereGuardarTarea(mensaje)) {
        const fecha = validarFecha(datos.fecha, datos.hora);
        if (!fecha.ok) return fecha.error;
        return `Identifiqué la tarea: ${descripcion}.${fecha.texto ? ` Fecha: ${fecha.texto}.` : ""} No la registré porque solo solicitaste identificarla.`;
      }
      return tareas.crear(datos, mensaje);
    }

    case "gasto":
    case "ingreso":
      return finanzas.proponerMovimiento(datos, mensaje, !quiereRegistrarMovimiento(mensaje));

    case "establecer_saldo_inicial":
      return finanzas.proponerSaldoInicial(mensaje);

    case "consultar_tareas":
      return presentarTareas();
    case "consultar_tareas_completadas":
      return presentarTareasCompletadas();
    case "completar_tarea": {
      const id = extraerIdTarea(datos.id_tarea, mensaje);
      if (!id) return "Indicame el número de la tarea que querés completar (por ejemplo: 'completá la tarea 3').";
      return tareas.completar(id);
    }
    case "consultar_saldo":
      return mostrarSaldo();
    case "consultar_movimientos":
      return mostrarMovimientos(mensaje);
    case "multiple":
      return "Detecté varias operaciones. Por ahora, pedime una por mensaje para evitar errores.";
    case "registrar_habilidad":
      return habilidades.proponer(String(datos.descripcion || '').trim(), Boolean(operacionPendiente()));
    case "general": {
      const normalizado = normalizar(mensaje);
      if (/quien sos|quien eres|que sos|que eres|que podes hacer|que puedes hacer/.test(normalizado)) {
        return "Soy EMMA, tu asistente personal. Puedo crear, consultar y completar tareas. También puedo registrar ingresos y gastos en UYU, consultar el saldo y listar movimientos.";
      }
      return String(datos.respuesta || "Hola, soy EMMA. ¿En qué puedo ayudarte?").trim();
    }
    default:
      throw new Error(`Tipo de intención no reconocido: ${datos.tipo}`);
  }
}

// Devuelve la operación temporal para recuperar los botones al recargar el navegador.
// Catálogo y pedidos de habilidades: solo lectura, sin activar funciones nuevas.
app.get("/api/skills", (_req, res) => {
  res.json({ actuales: habilidades.catalogo(), futuras: habilidades.solicitudes() });
});

app.get('/api/intencion/preview', (req,res)=>{
  res.set('Cache-Control','no-store');
  const texto=typeof req.query.texto==='string'?req.query.texto.slice(0,240):'';
  res.json(predecir(texto,{sinonimos,aliasAcciones,pendiente:operacionPendiente()}));
});
app.get("/api/pending", (_req, res) => {
  res.json({ pending: operacionPendiente() });
});

// Las opciones se procesan en el servidor. El ID impide confirmar un borrador viejo.
function handleOperation(req, res) {
  const { id, action } = req.body || {};
  if (typeof id !== "string" || typeof action !== "string" ||
      !["confirmar", "corregir", "cancelar", "volver"].includes(action)) {
    return res.status(400).json({ error: "Acción inválida" });
  }
  try {
    if(sqlAgent.publico()?.id===id)return Promise.resolve(sqlAgent.confirm(id,action)).then(data=>res.json(data));
    const borradorEdicion = ediciones.publico();
    const borradorTarea = tareas.publico();
    const borradorFinanciero = finanzas.publico();
    const borradorMemoria = memoria.publico();
    const borradorHabilidad = habilidades.publico();
    const borradorAlias = aliasAcciones.publico();
    const borradorStudio = studio.publico();
    const borradorChat = chatHabilidades.publico();
    const borradorContexto = contextoV5.publico();
    const borradorDiagrama = diagramasV5.publico();
    const dialogo = borradorEdicion?.id === id ? ediciones :
      borradorTarea?.id === id ? tareas :
      borradorFinanciero?.id === id ? finanzas :
      borradorMemoria?.id === id ? memoria :
      borradorHabilidad?.id === id ? habilidades :
      borradorAlias?.id === id ? aliasAcciones :
      borradorStudio?.id === id ? studio :
      borradorChat?.id === id ? chatHabilidades :
      borradorContexto?.id === id ? contextoV5 :
      borradorDiagrama?.id === id ? diagramasV5 : null;
    if (!dialogo) return res.status(409).json({ reply: "La operación expiró o ya se confirmó.", pending: operacionPendiente() });
    if (action === "volver" && dialogo !== finanzas) {
      return res.status(400).json({ error: "Volver no está disponible para esta operación." });
    }
    const resultado = (dialogo === contextoV5 || dialogo === diagramasV5) ? dialogo.confirmar(id, action) : dialogo.accion(id, action);
    let reply = dialogo === finanzas && !resultado.error && !finanzas.publico()
      ? secuenciaFinanciera.despuesDeCerrar(resultado.reply, id)
      : resultado.reply;
    if(dialogo===tareas && action==='cancelar')sinonimos.descartar();
    if(dialogo===tareas && action==='confirmar' && /completad|complet[eé]/i.test(reply) && !tareas.publico()) reply+=sinonimos.trasConfirmarTarea();
    if(['cancelar','corregir','volver'].includes(action))guia.cancelar();
    // V22: mantener el identificador del borrador hasta que se confirme.
    if(action==='confirmar' && !resultado.error && operacionPendiente()) guia.vincularPendiente(operacionPendiente().id);
    const guiaOferta=action==='confirmar' && !resultado.error && !operacionPendiente() ? guia.alConfirmar(id) : null;
    return res.status(resultado.error ? 409 : 200).json({
      reply, view: resultado.view || null, pending: operacionPendiente(), model: MODEL, guia:guiaOferta||null,
      source:guiaOferta?'aclaracion':undefined
    });
  } catch (error) {
    console.error("Error en confirmación:", error.message);
    return res.status(500).json({ error: "No se pudo ejecutar la operación. Verificá el registro." });
  }
}
app.post("/api/operation", handleOperation);

// V21: una aclaración elegida por el usuario, nunca una suposición del modelo.
app.post('/api/guia/accion',(req,res)=>{
  try{
    const op=req.body?.op;
    if(operacionPendiente() && !['cancelar','omitir'].includes(op))return res.status(409).json({reply:'Confirmá o cancelá primero la operación pendiente.',pending:operacionPendiente(),guia:guia.vista(),source:'aclaracion'});
    const decision=guia.elegir(req.body);
    if(decision.modelo)return res.json({reply:'Entendido, le consultaré a Qwen sin ejecutar ninguna acción.',modeloSolicitado:decision.modelo,source:'aclaracion',pending:null});
    if(!decision.ejecutar)return res.json({reply:decision.reply,guia:decision.guia||null,source:decision.source||'aclaracion',pending:operacionPendiente()});
    const {tipo,datos}=decision.ejecutar;
    if(['consultar_tareas','consultar_tareas_completadas'].includes(tipo)){
      const v=vistaTareas(tareasDB,tipo==='consultar_tareas'?'pendientes':'completadas');
      return res.json({...v,guia:guia.resultado(tipo,datos),source:'aclaracion',pending:null});
    }
    if(tipo==='consultar_saldo')return res.json({reply:'Este es tu saldo registrado.',view:vistaSaldo(tareasDB),guia:guia.resultado(tipo,datos),source:'aclaracion',pending:null});
    if(tipo==='consultar_movimientos')return res.json({reply:'Estos son tus movimientos.',view:vistaMovimientos(tareasDB,''),guia:guia.resultado(tipo,datos),source:'aclaracion',pending:null});
    let reply='No tengo esa habilidad disponible.';
    if(tipo==='completar_tarea')reply=tareas.completar(Number(datos.id));
    // Los datos vienen del formulario que completó el usuario. Un mensaje artificial
    // haría que task-dialog descarte la descripción estructurada por seguridad.
    else if(tipo==='crear_tarea')reply=tareas.crear({descripcion:String(datos.descripcion||''),fecha:'',hora:''},'');
    else if(tipo==='gasto'||tipo==='ingreso'){
      const d=String(datos.descripcion||'').trim();
      const m=String(datos.monto||'').replace(',','.');
      const linea=tipo==='gasto'?'Gasté '+m+' pesos en '+d:'Cobré '+m+' pesos por '+d;
      reply=finanzas.proponerMovimiento({tipo},linea);
    }
    const pendiente=operacionPendiente();
    if(!pendiente)guia.cancelar();
    else guia.vincularPendiente(pendiente.id);
    return res.json({reply,pending:pendiente,source:'aclaracion'});
  }catch(e){console.error('Aclaración:',e.message);return res.status(400).json({reply:'No pude completar esa opción. No guardé cambios.',error:e.message,source:'aclaracion'});}
});

async function handleChat(req, res) {
  const progress=(stage,label,meta)=>req.emmaProgress?.(stage,label,meta);
  const sqlOptions=extra=>({signal:req.emmaSignal,onProgress:(stage,label,meta)=>progress(stage,label,meta),...extra});
  const fallbackSkill=async(text,scope)=>{const result=await skillRouter.fallback(text,scope);return req.body?.conversation===true&&result.view?.kind==='skill_picker'&&looksLikeSkillRequest(text)?sqlAgent.propose(text,sqlOptions({active:scope||skillRouter.active,force:true})):result;};
  const suppliedContext=Array.isArray(req.body?.context)?req.body.context:[];
  const conversationContext=(suppliedContext.length?suppliedContext:(req.body?.temporary===true?[]:chatHistory.recentConversation(5)))
    .slice(-5).map(item=>({role:item?.role==='assistant'?'assistant':item?.role==='user'?'user':'',content:String(item?.content||'').trim().slice(0,800)}))
    .filter(item=>item.role&&item.content);
  let message = req.body?.message;
  const source = req.body?.source === "voice" ? "voice" : "text";
  const modo = req.body?.responseMode === "detallada" ? "detallada" : "rapida";
  const perfil = PERFILES[modo];
  if (typeof message !== "string" || !message.trim() || message.length > 2000) {
    return res.status(400).json({ error: "Mensaje inválido o demasiado largo" });
  }

  try {
    const normalizedMessage=normalizeUserMessage(message);
    message=normalizedMessage.text;
    if(!message)return res.status(400).json({error:'El mensaje no contiene texto.'});
    progress('local_search','Buscando habilidad local…');
    const capabilityRoute=deseaCapacidades(message)?routeRequest(message,{active:skillRouter.active}):null;
    if((capabilityRoute?.kind==='conversation'||capabilityRoute?.actionId==='habilidad_todas')&&!operacionPendiente()&&!(req.body?.agent===true&&conversationSkills.collecting)){
      progress('local_found','Catálogo local de habilidades encontrado.');
      return res.json({reply:respuestaCapacidades(message),view:req.body?.agent===true?null:vistaHabilidades(message,habilidades),pending:operacionPendiente(),source:'habilidades',model:MODEL,performance:{modelCalls:0}});
    }
    if(req.body?.conversation===true&&conversationSkills.hasRepair){progress('local_interpretation','Interpretando la respuesta para la habilidad activa…');const repaired=await conversationSkills.handle(message);if(repaired)return res.json(repaired);}
    if(req.body?.agent===true){
      if(sqlAgent.planning)return res.status(409).json({reply:'Estoy analizando tu solicitud anterior. Esperá un momento.',pending:operacionPendiente()});
      const p=operacionPendiente();
      if(!p||p.tipo==='sql'){
        const decision=confirmationIntent(message);
        if(p){
          progress('local_interpretation','Interpretando la respuesta para la propuesta pendiente…');
          if(decision==='confirmar'||decision==='cancelar')return res.json(await sqlAgent.confirm(p.id,decision));
          if(/^(ver detalle sql|detalle sql|ver sql)$/.test(normalizeUserMessage(message).intent))return res.json(sqlAgent.details());
          progress('model','Preguntando al modelo…');
          const interpretation=await sqlAgent.interpretDecision(message,{signal:req.emmaSignal});
          if(['confirmar','cancelar'].includes(interpretation.decision))return res.json(await sqlAgent.confirm(p.id,interpretation.decision));
          if(interpretation.decision==='desconocido')return res.json({reply:'¿Confirmás la propuesta, querés cambiar algún dato o preferís cancelarla?',pending:p,source:'agent'});
          // Una corrección pertenece a la propuesta activa aunque no repita el
          // verbo ni el nombre del recurso (por ejemplo: «mañana a las 20»).
          return res.json(await sqlAgent.propose(message,sqlOptions({active:skillRouter.active,force:true})));
        }
        if(conversationSkills.collecting&&!message.startsWith('/')){
          progress('local_interpretation','Continuando la habilidad local en curso…');
          const continued=await conversationSkills.handle(message);
          if(continued)return res.json(continued);
        }
        const quick=message.match(/^\/accion\s+([a-z_]+)(?:\s+([\s\S]+))?$/);
        if(quick){
          const a=skillRouter.find(quick[1]);if(!a)return res.status(400).json({error:'Acción desconocida.'});
          progress('local_found','Habilidad local encontrada: '+a.title+'.',{actionId:a.id,skill:a.skill});
          if(!quick[2])return res.json(await conversationSkills.adapt(skillRouter.choose(a.id),message));
          let compiled;
          try{compiled=skillRouter.compile(a.id,JSON.parse(quick[2]));}
          catch(error){return res.status(400).json({reply:error.message,error:error.message,pending:null,source:'validacion'});}
          try{
            const executed={...await ejecutarSkill(compiled),actionId:a.id};
            const adapted=await conversationSkills.adapt(executed,message);
            return res.json({...adapted,pending:operacionPendiente(),actionId:a.id,performance:{modelCalls:0}});
          }
          catch(error){return res.status(400).json({reply:error.message,error:error.message,pending:operacionPendiente(),source:'validacion'});}
        }
        if(sqlAgent.clarifying){progress('local_interpretation','Interpretando la aclaración…');return res.json(await sqlAgent.propose(message,sqlOptions({active:skillRouter.active,force:true})));}
        const route=capabilityRoute||routeRequest(message,{active:skillRouter.active});
        const matchedAction=route.actionId?skillRouter.find(route.actionId):null;
        if(matchedAction)progress('local_found','Habilidad local encontrada: '+matchedAction.title+'.',{actionId:matchedAction.id,skill:matchedAction.skill});
        if(route.kind==='local'){progress('local_found','Respuesta local encontrada.');return res.json({reply:route.reply,pending:null,source:'local',router:route.reason,performance:{modelCalls:0}});}
        if(route.kind==='clarify'){progress('local_interpretation','Interpretando posible habilidad local…');return res.json({reply:route.reply,pending:null,source:'router',router:route.reason,performance:{modelCalls:0}});}
        if(route.kind==='conversation'){
          progress('model','Preguntando al modelo…');
          try{const answer=req.emmaDelta?await conversarLibreStream(message,{signal:req.emmaSignal,onDelta:req.emmaDelta,context:conversationContext}):await conversarLibre(message,{context:conversationContext});return res.json({...answer,pending:null,router:route.reason,performance:{modelCalls:1,contextMessages:conversationContext.length}});}
          catch(error){if(req.emmaSignal?.aborted||error?.name==='AbortError')throw error;return res.json({reply:mensajeDeFallo(error),source:'qwen_error',pending:null,router:route.reason});}
        }
        if(!matchedAction)progress('local_interpretation','Interpretando posible habilidad local…');
        if(route.actionId==='crear_tarea'){
          progress('extracting','Capturando los datos de la tarea…');
          return res.json({reply:tareas.crear({},message),pending:operacionPendiente(),source:'tareas',actionId:'crear_tarea',router:route.reason,performance:{modelCalls:0}});
        }
        if(route.actionId==='completar_tarea'){
          progress('extracting','Identificando la tarea que querés completar…');
          const taskId=idCompletar(message)||extraerIdTarea('',message);
          if(!taskId)return res.json({reply:'¿Qué número de tarea querés completar? Por ejemplo: «completá la tarea 3».',pending:null,source:'tareas',actionId:'completar_tarea',router:route.reason,performance:{modelCalls:0}});
          return res.json({reply:tareas.completar(taskId),pending:operacionPendiente(),source:'tareas',actionId:'completar_tarea',router:route.reason,performance:{modelCalls:0}});
        }
        if(route.actionId==='editar_tarea'){
          progress('extracting','Identificando la tarea y la corrección…');
          const edited=chatHabilidades.interpretar(message);
          if(edited)return res.json({...edited,pending:operacionPendiente(),actionId:'editar_tarea',router:route.reason,performance:{modelCalls:0}});
          return res.json({reply:'Decime el número y el nuevo texto. Por ejemplo: «Editá la tarea 1: repasar la exposición».',pending:null,source:'tareas',actionId:'editar_tarea',performance:{modelCalls:0}});
        }
        if(route.actionId==='gasto'||route.actionId==='ingreso'){
          progress('extracting','Capturando importe y descripción…');
          return res.json({reply:finanzas.proponerMovimiento({tipo:route.actionId},message),pending:operacionPendiente(),source:'finanzas',actionId:route.actionId,router:route.reason,performance:{modelCalls:0}});
        }
        if(route.actionId==='habilidad_crear'){
          progress('extracting','Capturando la nueva habilidad…');
          const match=message.match(/(?:nueva\s+habilidad|habilidad|funcionalidad)\s*:?\s*(.+)$/i);
          const description=String(match?.[1]||'').trim();
          if(!description)return res.json({reply:'¿Qué nueva habilidad querés que anote?',pending:null,source:'habilidades',actionId:'habilidad_crear',performance:{modelCalls:0}});
          return res.json({reply:habilidades.proponer(description,false),pending:operacionPendiente(),source:'habilidades',actionId:'habilidad_crear',router:route.reason,performance:{modelCalls:0}});
        }
        if(route.actionId==='consultar_tareas'||route.actionId==='consultar_tareas_completadas')return res.json({...vistaTareas(tareasDB,route.actionId==='consultar_tareas'?'pendientes':'completadas'),source:'tareas',actionId:route.actionId,pending:null,performance:{modelCalls:0}});
        if(route.actionId==='consultar_saldo')return res.json({reply:'Este es tu saldo registrado.',view:vistaSaldo(tareasDB),source:'finanzas',actionId:route.actionId,pending:null,performance:{modelCalls:0}});
        if(route.actionId==='consultar_movimientos')return res.json({reply:'Estos son tus movimientos.',view:vistaMovimientos(tareasDB,''),source:'finanzas',actionId:route.actionId,pending:null,performance:{modelCalls:0}});
        if(matchedAction){
          progress('extracting','Extrayendo los datos que ya escribiste…',{actionId:matchedAction.id});
          const values=extractNaturalValues(matchedAction,message);
          try{
            const local=await conversationSkills.adapt(skillRouter.choose(matchedAction.id,values),message);
            return res.json({...local,pending:operacionPendiente(),actionId:matchedAction.id,router:route.reason,recognition:{confidence:route.confidence||1,fields:Object.keys(values)},performance:{modelCalls:0}});
          }catch(error){
            return res.json({reply:'Reconocí que querés «'+matchedAction.title.toLowerCase()+'», pero no pude preparar la acción: '+error.message+' No modifiqué ningún dato.',pending:operacionPendiente(),actionId:matchedAction.id,source:'validacion',performance:{modelCalls:0}});
          }
        }
        return res.json(await sqlAgent.propose(message,sqlOptions({active:route.skills[0]||skillRouter.active,force:true,route})));
      }else{
        const decision=confirmationIntent(message);
        if(decision==='confirmar'||decision==='cancelar')return handleOperation({...req,body:{id:p.id,action:decision}},res);
        // El borrador activo es el contexto principal. Una respuesta breve como
        // "mañana", "19:00" o "en transporte" completa ese borrador y nunca
        // vuelve al enrutador de habilidades ni abre una acción nueva.
        progress('local_interpretation','Continuando la '+(p.tipo==='tarea'?'tarea':'operación')+' en curso…',{pendingType:p.tipo,pendingStage:p.etapa});
        if(ediciones.vigente()){
          const followed=ediciones.respuestaMensaje(message);
          return res.json({reply:followed.reply,pending:operacionPendiente(),source:'contexto_activo',interpretacion:{tipo:'seguimiento_edicion_movimiento'},performance:{modelCalls:0}});
        }
        if(tareas.vigente()){
          const followed=tareas.respuestaMensaje(message);
          const reply=followed.reply+(!tareas.publico()&&/completad|complet[eé]/i.test(followed.reply)?sinonimos.trasConfirmarTarea():'');
          return res.json({reply,pending:operacionPendiente(),source:'contexto_activo',interpretacion:{tipo:'seguimiento_tarea'},performance:{modelCalls:0}});
        }
        const financial=finanzas.respuestaMensaje(message);
        if(financial.manejado)return res.json({reply:financial.reply,pending:operacionPendiente(),source:'contexto_activo',interpretacion:{tipo:'seguimiento_financiero'},performance:{modelCalls:0}});
        const remembered=memoria.respuestaMensaje(message);
        if(remembered.manejado)return res.json({reply:remembered.reply,pending:operacionPendiente(),source:'contexto_activo',interpretacion:{tipo:'seguimiento_memoria'},performance:{modelCalls:0}});
        const interpreted=await conversationSkills.interpretPending(message);
        return res.json(interpreted||{reply:'No pude entender esa respuesta para «'+p.resumen+'». ¿Me lo decís de otra forma?',pending:p,source:'agent'});
      }
    }
    const pendingDecision=operacionPendiente();
    const decision=pendingDecision?confirmationIntent(message):null;
    if(decision==='cancelar')return handleOperation({...req,body:{id:pendingDecision.id,action:'cancelar'}},res);
    if(decision==='confirmar')message='Confirmar';
    if(sqlAgent.publico()){
      if(decision==='confirmar')return res.json(sqlAgent.confirm(sqlAgent.publico().id,'confirmar'));
      if(/^(ver detalle sql|detalle sql|ver sql)$/i.test(normalizeUserMessage(message).intent))return res.json(sqlAgent.details());
      return res.json(await sqlAgent.propose(message,{active:skillRouter.active,force:true}));
    }
    if(req.body?.conversation===true&&!pendingDecision&&(sqlAgent.clarifying||sqlAgent.isRequest(message,skillRouter.active))&&!message.startsWith('/accion ')){
      conversationSkills.clear();return res.json(await sqlAgent.propose(message,{active:skillRouter.active,force:true}));
    }
    if(req.body?.conversation===true&&!pendingDecision){const conversational=await conversationSkills.handle(message);if(conversational)return res.json(conversational);}
    if(!pendingDecision&&skillRouter.hasSuggestion&&confirmationIntent(message)==='confirmar')return res.json({...skillRouter.confirmSuggestion(),pending:null});
    if(!pendingDecision&&skillRouter.hasSuggestion&&confirmationIntent(message)==='cancelar'){skillRouter.clear();return res.json({reply:'Descarté la sugerencia. No ejecuté ninguna acción ni aprendí la expresión.',pending:null,source:'skill_action'});}
    const optionsRequest=message.match(/^\/opciones(?:\s+([a-z_]+))?$/);
    if(optionsRequest)return res.json({...skillRouter.picker(optionsRequest[1]||skillRouter.active),pending:operacionPendiente()});
    const formRequest=message.match(/^\/formulario\s+([a-z_]+)\s+([\s\S]+)$/);
    if(formRequest){
      if(operacionPendiente())return res.status(409).json({reply:'Confirmá o cancelá primero la operación pendiente.',pending:operacionPendiente()});
      try{return res.json({...skillRouter.choose(formRequest[1],JSON.parse(formRequest[2])),pending:null});}catch(e){return res.status(400).json({error:e.message});}
    }
    const quick=message.match(/^\/accion\s+([a-z_]+)(?:\s+([\s\S]+))?$/);
    if(quick){
      if(operacionPendiente())return res.status(409).json({reply:'Confirmá o cancelá primero la operación pendiente.',pending:operacionPendiente()});
      if(!quick[2])return res.json({...skillRouter.choose(quick[1]),pending:null});
      let compiled;
      try{compiled=skillRouter.compile(quick[1],JSON.parse(quick[2]));}catch(e){return res.status(400).json({error:e.message});}
      chatHabilidades.cancelarEntrada();
      try{return res.json({...await ejecutarSkill(compiled),pending:operacionPendiente(),actionId:compiled.action.id});}
      catch(e){return res.status(400).json({error:e.message,pending:operacionPendiente()});}
    }
    if(!operacionPendiente()){
      const learned=skillRouter.learned(message);if(learned)return res.json({...learned,pending:null});
      const parsed=parseCatalogMessage(normalizedMessage.routingText);
      if(parsed){
        try{const compiled=skillRouter.compile(parsed.id,parsed.values);return res.json({...await ejecutarSkill(compiled),actionId:parsed.id,pending:operacionPendiente()});}
        catch(error){return res.json({reply:error.message,pending:operacionPendiente(),source:'validacion'});}
      }
      const local=skillRouter.local(message);if(local)return res.json({...local,pending:null});
    }
    if (/^\/documentos(?:\s|$)/i.test(message)) {
      if(process.env.EMMA_DEMO_CHILD==='1')return res.json({reply:'AnythingLLM está desactivado en la demostración. No se enviaron consultas ni archivos a su índice real.',source:'documentos',pending:operacionPendiente()});
      const question = message.replace(/^\/documentos\s*/i, "").trim();
      if (!question) return res.json({ reply: "Escribí /documentos seguido de tu pregunta.", source: "documentos", pending: operacionPendiente() });
      try { return res.json({ ...await documents.query(question), pending: operacionPendiente() }); }
      catch (error) { return res.json({ reply: error.message, source: "documentos", pending: operacionPendiente() }); }
    }
    if(!operacionPendiente()&&/^(?:explicame|que es|por que|como funciona|contame|cuentame)\b/.test(normalizeText(message))&&esCharlaGeneral(message)){
      try{return res.json({...await conversarLibre(message),actionId:'qwen_pregunta',pending:null});}
      catch(error){return res.json({reply:mensajeDeFallo(error),source:'qwen_error',pending:null});}
    }
    if(req.body?.consultaSoloModelo===true){
      try {return res.json({...await conversarLibre(message.trim()),pending:operacionPendiente()});}
      catch(e){console.error('EMMA Qwen libre:',e.message);return res.json({reply:mensajeDeFallo(e),source:'qwen_error',pending:operacionPendiente()});}
    }
    // Ayuda autoexplicativa desde el propio chat: lectura pura, sin usar Qwen.
    {
      const g=obtenerGuia(message,{modulos:studio.listarModulos()});
      if(g)return res.json({...g,pending:operacionPendiente(),model:MODEL});
    }
    contextoBreve.avanzar();
    if(diagramasV5.publico() && /^(confirmar|si|s[ií]|cancelar|no)$/i.test(message.trim())) {
      const pendiente=diagramasV5.publico();
      const accion=/^(confirmar|si|s[ií])$/i.test(message.trim())?'confirmar':'cancelar';
      const done=diagramasV5.confirmar(pendiente.id,accion);
      return res.json({...done,pending:operacionPendiente(),model:MODEL,source:'diagrama'});
    }
    // Editor MER/flujo siempre solicitado por el chat. No crea módulos hasta confirmar el esquema.
    if(/^(?:emma[,\s]*)?(?:quiero\s+)?(?:crear|dise[ñn]ar|armar|editar|abrir)\s+(?:(?:un|el|mi)\s+)?(?:diagrama|mer|editor visual)(?:\s+(?:de|para)\s+.+)?$/i.test(message.trim())) {
      return res.json({reply:'Armemos el mini sistema visual. Mové entidades, editá campos y conectalas. Después revisá la propuesta: no se guardará nada hasta que confirmes.',view:{kind:'diagram_designer'},source:'diagrama',pending:operacionPendiente()});
    }
    // Módulos v5: una habilidad futura NO es un módulo CRUD; música y contextos son independientes.
    if(contextoV5.publico() || !operacionPendiente()) {
      const mobile=contextoV5.interceptar(message,{ocupado:Boolean(operacionPendiente())});
      if(mobile)return res.json({...mobile,pending:operacionPendiente(),model:MODEL});
    }
    // El chat es la interfaz principal de Supermercado y los modulos CRUD.
    // Acciones estructuradas y validadas; no ejecutamos instrucciones de texto como codigo.
    if(chatHabilidades.publico() || !operacionPendiente()) {
      let respuestaChat;
      try{respuestaChat=chatHabilidades.interpretar(message);}catch(e){return res.json({...await fallbackSkill(message,skillRouter.active||'supermercado'),pending:operacionPendiente(),detail:e.message});}
      if(respuestaChat?.needsModel){const r=await fallbackSkill(message,respuestaChat.source||skillRouter.active);return res.json({...r,pending:operacionPendiente(),model:MODEL});}
      if(respuestaChat) return res.json({...respuestaChat,pending:operacionPendiente(),model:MODEL});
    }
    // Habilidades declarativas, lugares indicados y expresiones enseñadas.
    // Ningún resultado de Qwen ejecuta código ni dispara enlaces automáticamente.
    if (studio.publico() || !operacionPendiente()) {
      const s = studio.interpretarChat(message);
      if (s) {
        // Los alias aprendidos para habilidades nuevas vuelven al mismo orquestador seguro.
        if(s.redirect && /^(Mostrame la lista del supermercado|Agregá |Ya agarré |Mostrame mi supermercado|Finalizar compra del supermercado|Mostrame mis módulos|Agregá un registro al módulo|Mostrame mis lugares)/.test(s.redirect)) {
          const r=chatHabilidades.interpretar(s.redirect);
          if(r)return res.json({...r,pending:operacionPendiente(),model:MODEL});
        }
        if (s.redirect === 'Mostrame mis tareas pendientes') return res.json({...vistaTareas(tareasDB,'pendientes'), source:'aprendida',pending:operacionPendiente()});
        if (s.redirect === '¿Cuál es mi saldo?') return res.json({reply:'Este es tu saldo.',view:vistaSaldo(tareasDB),source:'aprendida',pending:operacionPendiente()});
        if (s.redirect === 'Mostrame mis movimientos') return res.json({reply:'Estos son tus movimientos.',view:vistaMovimientos(tareasDB,''),source:'aprendida',pending:operacionPendiente()});
        if (s.redirect === 'Crear una tarea') return res.json({reply:tareas.crear({descripcion:'',fecha:'',hora:''},'Crear una tarea'),source:'aprendida',pending:operacionPendiente()});
        return res.json({...s, pending:operacionPendiente()});
      }
    }

    // Aprendizaje de comandos: ANTES de memoria de vocabulario y ANTES de Qwen.
    // Una frase enseñada se convierte en la habilidad elegida, nunca saltea confirmaciones.
    if(!operacionPendiente()){
      const conocida=guia.resolver(message);
      if(conocida){
        if(conocida.tipo==='completar_tarea'&&conocida.id)return res.json({reply:tareas.completar(conocida.id),pending:operacionPendiente(),source:'aprendida',model:MODEL});
        if(['completar_tarea','crear_tarea','gasto','ingreso'].includes(conocida.tipo)){
          const r=guia.iniciarAprendida(message,conocida.tipo);
          return res.json({reply:r.reply,guia:r.guia,source:'aclaracion',pending:null});
        }
        if(conocida.tipo==='consultar_saldo')return res.json({reply:'Este es tu saldo.',view:vistaSaldo(tareasDB),source:'aprendida',pending:null});
        if(conocida.tipo==='consultar_movimientos')return res.json({reply:'Estos son tus movimientos.',view:vistaMovimientos(tareasDB,message),source:'aprendida',pending:null});
        if(['consultar_tareas','consultar_tareas_completadas'].includes(conocida.tipo))return res.json({...vistaTareas(tareasDB,conocida.tipo==='consultar_tareas'?'pendientes':'completadas'),source:'aprendida'});
      }
    }
    const respuestaAlias = aliasAcciones.respuestaTexto(message);
    if(respuestaAlias!==null)return res.json({reply:respuestaAlias,pending:operacionPendiente(),source:'aprendizaje_accion',model:MODEL});
    const ensenanzaAlias = aliasAcciones.proponer(message,{ocupado:Boolean(operacionPendiente())});
    if(ensenanzaAlias!==null)return res.json({reply:ensenanzaAlias,pending:operacionPendiente(),source:'aprendizaje_accion',model:MODEL});
    if(!operacionPendiente()){
      const resolucionAlias = aliasAcciones.resolver(message);
      if(resolucionAlias)return res.json({reply:tareas.completar(resolucionAlias.id),pending:operacionPendiente(),source:'aprendida',model:MODEL});
      const sinNumeroAlias = aliasAcciones.faltaNumero(message);
      if(sinNumeroAlias)return res.json({reply:sinNumeroAlias,pending:null,source:'aprendida',model:MODEL});
    }
    const asociacion=sinonimos.respuestaAsociacion(message);
    if(asociacion!==null)return res.json({reply:asociacion,pending:operacionPendiente(),source:'aprendizaje',model:MODEL});
    const correccion=sinonimos.iniciarCorreccion(message);
    if(correccion){
      if(operacionPendiente()) return res.json({reply:'Primero confirmá o cancelá la operación pendiente; luego repetí la corrección.',pending:operacionPendiente(),model:MODEL});
      return res.json({reply:tareas.completar(correccion.id),pending:operacionPendiente(),source:'correccion',model:MODEL});
    }
    if(!operacionPendiente()){
      const accion=sinonimos.resolver(message);
      if(accion?.tipo==='consultar_saldo')return res.json({reply:'Este es tu saldo registrado en EMMA.',view:vistaSaldo(tareasDB),pending:null,source:'aprendida',model:MODEL});
      if(accion?.tipo==='consultar_movimientos')return res.json({reply:'Estos son tus movimientos.',view:vistaMovimientos(tareasDB,message),pending:null,source:'aprendida',model:MODEL});
      if(accion?.tipo==='consultar_tareas'||accion?.tipo==='consultar_tareas_completadas')return res.json({...vistaTareas(tareasDB,accion.tipo==='consultar_tareas'?'pendientes':'completadas'),source:'aprendida',model:MODEL});
      const id=accion?.id || idCompletar(message);
      if(id){if(!accion)sinonimos.prepararResultado(message,'completar_tarea',id);
        return res.json({reply:tareas.completar(id),pending:operacionPendiente(),source:accion?'aprendida':'direct',model:MODEL});}
    }
    // EMMA 16: aprendizaje en el chat, sin guardar sin confirmacion.
    const controlAudio = comandoMemoriaAudio(message, memoriaAudio);
    if (controlAudio !== null) return res.json({ reply: controlAudio, pending: operacionPendiente(), source: "memoria_audio", model: MODEL });
    const aprendizaje = responderAprendizaje(message, { ocupado: Boolean(operacionPendiente()) });
    if (aprendizaje) return res.json({ ...aprendizaje, model: MODEL, pending: operacionPendiente() });
    // Consultas y propuestas de habilidades: registrarlas solo tras permiso explícito.
    // Una propuesta de habilidad no bloquea un cambio de tema.
    if (deseaCapacidades(message)&&routeRequest(message,{active:skillRouter.active}).kind==='conversation') return res.json({
      reply: respuestaCapacidades(message),
      view: vistaHabilidades(message, habilidades), pending: operacionPendiente(),
      source: "habilidades", model: MODEL, interpretacion: { tipo: "habilidades" }
    });
    const pendienteAjena = ediciones.publico() || tareas.publico() || finanzas.publico() || memoria.publico();
    const respuestaHabilidades = habilidades.procesarMensaje(message, { ocupado: Boolean(pendienteAjena) });
    if (respuestaHabilidades !== null) {
      const vista = vistaHabilidades(message, habilidades);
      return res.json({
        reply: vista ? `Encontré ${vista.actuales.length || vista.total || 0} habilidades en este listado. Mirá los paneles de abajo.` : respuestaHabilidades,
        view: vista, pending: operacionPendiente(), source: "habilidades", model: MODEL,
        interpretacion: { tipo: "habilidades" }
      });
    }
    // Identificar varias operaciones ANTES del atajo que solo detecta el primer
    // verbo (también funciona con audio transcrito). Nunca guardar en bloque.
    const movimientosMultiples = detectarMovimientosMultiples(message);
    if (movimientosMultiples) {
      if (operacionPendiente()) return res.json({
        reply: "Tenés una operación pendiente. Confirmala o cancelala antes de comenzar varios movimientos nuevos.",
        pending: operacionPendiente(), model: MODEL, source: "direct",
        interpretacion: { tipo: "multiple" }
      });
      if (!movimientosMultiples.valido) return res.json({
        reply: "Reconocí varias operaciones, pero algún importe es ambiguo o falta un dato. No guardé nada. Decime un movimiento por mensaje.",
        pending: null, model: MODEL, source: "direct",
        interpretacion: { tipo: "multiple" }
      });
      const reply = secuenciaFinanciera.iniciar(movimientosMultiples.movimientos);
      return res.json({ reply, pending: operacionPendiente(), model: MODEL,
        source: "direct", interpretacion: { tipo: "multiple" } });
    }
    // Una corrección de movimiento existente tiene prioridad sobre crear otro gasto.
    if (ediciones.vigente()) {
      const seguimientoEdicion = ediciones.respuestaMensaje(message);
      return res.json({ reply: seguimientoEdicion.reply, pending: operacionPendiente(), model: MODEL,
        interpretacion: {tipo: "seguimiento_edicion_movimiento"} });
    }
    // Respuestas a borradores activos van al gestor de tareas o finanzas,
    // sin volver a pedir clasificación al modelo.
    if (tareas.vigente()) {
      const seguimientoTarea = tareas.respuestaMensaje(message);
      const mensajeTarea=seguimientoTarea.reply+(!tareas.publico() && /completad|complet[eé]/i.test(seguimientoTarea.reply)?sinonimos.trasConfirmarTarea():'');
      return res.json({ reply: mensajeTarea, pending: operacionPendiente(), model: MODEL,
        interpretacion: { tipo: "seguimiento_tarea" } });
    }
    const previoFinanciero = finanzas.publico();
    const seguimiento = finanzas.respuestaMensaje(message);
    if (seguimiento.manejado) {
      const reply = previoFinanciero && !finanzas.publico()
        ? secuenciaFinanciera.despuesDeCerrar(seguimiento.reply, previoFinanciero.id)
        : seguimiento.reply;
      return res.json({ reply, pending: operacionPendiente(), model: MODEL,
        interpretacion: {tipo: "seguimiento_financiero"} });
    }
    // El aprendizaje y el olvido explícitos no requieren llamar a Qwen.
    const propuestaEnsenanza = memoria.proponerEnsenanza(message);
    if (propuestaEnsenanza !== null) return res.json({ reply: propuestaEnsenanza,
      pending: operacionPendiente(), source: "memory", model: MODEL,
      interpretacion: { tipo: "proponer_memoria" } });
    const propuestaOlvido = memoria.proponerOlvido(message);
    if (propuestaOlvido !== null) return res.json({ reply: propuestaOlvido,
      pending: operacionPendiente(), source: "memory", model: MODEL,
      interpretacion: { tipo: "olvidar_memoria" } });
    const seguimientoMemoria = memoria.respuestaMensaje(message);
    if (seguimientoMemoria.manejado) return res.json({ reply: seguimientoMemoria.reply,
      pending: operacionPendiente(), source: "memory", model: MODEL,
      interpretacion: { tipo: "confirmacion_memoria" } });
    // Antes del diccionario de palabras: la rutina y los horarios son parte del perfil personal.
    if (detectarConsultaPerfil(message)) {
      const resultadoPerfil = await consultarResumenPersonal({ gestor: perfilUsuario, rutinaSemanal,
        mensaje: message, modo, model: MODEL, url: OLLAMA_URL,
        keepAlive: process.env.EMMA_OLLAMA_KEEP_ALIVE || "5m" });
      return res.json({ ...resultadoPerfil, pending: operacionPendiente(), source: resultadoPerfil.source || "perfil",
        model: MODEL, interpretacion: { tipo: "perfil" } });
    }
    // Consultas de organizaciÃ³n: Qwen recibe primero los datos reales del perfil.
    // La llamada es de solo lectura y no crea tareas ni mueve dinero.
    if (detectarConsejoPersonal(message)) {
      const resultadoConsejo = await consultarConsejoPersonal({ gestor: perfilUsuario, rutinaSemanal, prioridades,
        mensaje: message, modo, model: MODEL, url: OLLAMA_URL,
        keepAlive: process.env.EMMA_OLLAMA_KEEP_ALIVE || "5m" });
      return res.json({ ...resultadoConsejo, pending: operacionPendiente(), model: MODEL });
    }
    const definicionAprendida = memoria.responderDefinicion(message);
    if (definicionAprendida !== null) return res.json({ reply: definicionAprendida,
      pending: operacionPendiente(), source: "memory", model: MODEL,
      interpretacion: { tipo: "consulta_memoria" } });
    const simple = normalizar(message).replace(/[.!?¿¡]+$/g, "").trim();
    if (/^(si|s|confirmar|confirmo|acepto|ok|no|cancelar|corregir)$/.test(simple)) {
      return res.json({ reply: "No hay ninguna operación pendiente.", pending: null,
        model: MODEL, interpretacion: {tipo: "general"} });
    }

    // Aritmética verificable: una referencia como «ese valor» nunca se resuelve
    // a partir de un número ambiguo generado por el modelo.
    const calculo = contextoBreve.calcular(message);
    if (calculo) return res.json({ reply: calculo.reply, pending: operacionPendiente(),
      source: "calculadora", model: MODEL, interpretacion: { tipo: "general" } });
    const referenciaAnterior = contextoBreve.referencia(message);
    if (referenciaAnterior) {
      if (referenciaAnterior.error) return res.json({ reply: referenciaAnterior.error, pending: operacionPendiente(),
        source: "contexto", model: MODEL, interpretacion: { tipo: "general" } });
      const frase = `Gasté ${referenciaAnterior.valor.toFixed(2).replace(".", ",")} pesos`;
      return res.json({ reply: finanzas.proponerMovimiento({ tipo: "gasto" }, frase), pending: operacionPendiente(),
        source: "contexto", model: MODEL, interpretacion: { tipo: "gasto", referencia: "calculo_anterior" } });
    }

    // Detectamos la edición sin LLM: "corregí el gasto #4, eran 150" NO es un nuevo gasto.
    const solicitudEdicion = detectarEdicionMovimiento(message);
    if (solicitudEdicion) {
      const reply = ediciones.iniciar(solicitudEdicion.id, solicitudEdicion.tipo, message);
      return res.json({reply, pending: operacionPendiente(), model: MODEL,
        interpretacion: { tipo: "editar_movimiento", id_movimiento: solicitudEdicion.id }});
    }
    if (esSolicitudDeSaldoInicial(message)) {
      return res.json({reply: finanzas.proponerSaldoInicial(message), pending: operacionPendiente(), model: MODEL,
        interpretacion: {tipo: "establecer_saldo_inicial"}});
    }
    // Las órdenes claras para crear movimientos van antes de detectar ediciones
    // huérfanas. «Gasté 100 pesos, categoría..., descripción...» es un gasto,
    // NO una solicitud para cambiar un registro anterior.
    // El reconocimiento de voz puede devolver "gast" en lugar de "gasté".
    // Una orden financiera inequívoca crea SIEMPRE un borrador pendiente,
    // aunque falten monto, descripción o categoría. Jamás guarda sin confirmar.
    // Este atajo también evita cargar Qwen en operaciones sencillas.
    const movimientoDirecto = detectarMovimientoDirecto(message, "text");
    if (movimientoDirecto) {
      const reply = finanzas.proponerMovimiento({ tipo: movimientoDirecto.tipo }, message);
      return res.json({ reply, pending: operacionPendiente(), source: "direct", model: MODEL,
        interpretacion: { tipo: movimientoDirecto.tipo, confianza: movimientoDirecto.confianza } });
    }

    // Solo cuando NO hay orden de alta, una edición sin borrador exige aclarar.
    const correccionSinBorrador = detectarCorreccionSinBorrador(message);
    if (correccionSinBorrador) {
      return res.json({ reply: correccionSinBorrador, pending: operacionPendiente(),
        source: "aclaracion", model: MODEL,
        interpretacion: { tipo: "correccion_sin_borrador" } });
    }
    // Las afirmaciones sobre rutinas no se convierten en tareas.
    // La memoria personal futura puede solicitar permiso para recordarlas.
    if (esDeclaracionHabito(message)) return res.json({
      reply: "Entiendo. Me estás contando cómo suele ser tu rutina, no pidiéndome crear una tarea. Si querés que lo recuerde, decímelo explícitamente.",
      pending: operacionPendiente(), source: "contexto", model: MODEL,
      interpretacion: { tipo: "general" }
    });
    // Inicio explícito y sin actividad: abrir tarea vacía de forma determinista.
    // No pedirle al modelo que imagine una actividad al crear el borrador.
    if (esInicioTarea(message)) return res.json({
      reply: tareas.crear({ descripcion: "", fecha: "", hora: "" }, message),
      pending: operacionPendiente(), source: "direct", model: MODEL,
      interpretacion: { tipo: "tarea" }
    });
    // Consultas específicas por día, semana, mes o intervalo.
    // Son de solo lectura y no se envían a Qwen.
    const consultaFechada = consultarRango(message, { dbPath: tareasDB.dbPath });
    if (consultaFechada) return res.json({ ...consultaFechada, pending: operacionPendiente(), model: MODEL });

    const consultaFinanciera = consultaFinancieraDirecta(message) ||
      (detectarConsultaMovimientosDirecta(message) ? { tipo: "consultar_movimientos" } : null);
    if (consultaFinanciera) {
      const view = consultaFinanciera.tipo === "consultar_saldo" ? vistaSaldo(tareasDB)
        : consultaFinanciera.tipo === "consultar_movimientos" ? vistaMovimientos(tareasDB, message)
        : null;
      const reply = consultaFinanciera.tipo === "consultar_saldo" ? "Este es tu saldo registrado en EMMA."
        : consultaFinanciera.tipo === "consultar_movimientos" ? "Estos son los movimientos que encontré."
        : consultaFinanciera.reply;
      sinonimos.prepararResultado(message,consultaFinanciera.tipo);
      return res.json({reply:reply+sinonimos.trasConsulta(), view, source: "sqlite", model: MODEL,
        interpretacion: {tipo: consultaFinanciera.tipo}});
    }
    // Las consultas claras de tareas pendientes O completadas van directo a SQLite.
    // No se llama al LLM ni se ejecuta ninguna modificación.
    const estadoTareas = detectarConsultaTareas(message);
    if (estadoTareas || pideTareasCompletadas(message)) {
      const estado = estadoTareas || "completadas";
      const resultado = vistaTareas(tareasDB, estado);
      sinonimos.prepararResultado(message,estado==='completadas'?'consultar_tareas_completadas':'consultar_tareas');
      resultado.reply+=sinonimos.trasConsulta();
      return res.json({...resultado, source: "sqlite", model: MODEL,
        interpretacion: { tipo: estado === "completadas" ? "consultar_tareas_completadas" : "consultar_tareas" }});
    }

    if(!operacionPendiente() && guia.esAmbigua(message))return res.json({...await fallbackSkill(message),pending:null,model:MODEL});
    // Conversación libre: no pedir JSON de funciones para una pregunta general.
    // No ejecutar operaciones con este resultado.
    if(!quick&&!operacionPendiente()&&skillRouter.active&&!/^(?:[¿\s]*)(hola|gracias|por qu[eé]|explicame|qu[eé] es)\b/i.test(message))return res.json({...await fallbackSkill(message),pending:null});
    if(!operacionPendiente()&&looksLikeSkillRequest(message))return res.json({...await fallbackSkill(message),pending:null,model:MODEL});
    if(!operacionPendiente() && esCharlaGeneral(message)){
      try {return res.json({...await conversarLibre(message.trim()),pending:null,model:MODEL});}
      catch(e){console.error('EMMA Qwen charla:',e.message);return res.json({reply:mensajeDeFallo(e),source:'qwen_error',pending:null,model:MODEL});}
    }
    sinonimos.recordar(message,'modelo');
    const response = await fetch(OLLAMA_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL,
        stream: false,
        format: schema,
        messages: [
          { role: "system", content: (perfil.system || INSTRUCCIONES_BREVES) +
            "\nClasificá solo el pedido explícito. Devolvé JSON completo con las 8 claves solicitadas. No inventes datos. Si no corresponde una acción, tipo general y escribí la respuesta en respuesta. Las operaciones requieren confirmación del backend." },
          { role: "user", content: message.trim() }
        ],
        options: { num_ctx: 2048, num_predict: Math.max(300, perfil.num_predict), temperature: 0 },
        keep_alive: process.env.EMMA_OLLAMA_KEEP_ALIVE || "5m"
      }),
      signal: AbortSignal.timeout(120000)
    });

    if (!response.ok) throw new Error(`Ollama HTTP ${response.status}`);
    const respuestaOllama = await response.json();
    if (!respuestaOllama.message?.content) {
      throw new Error("Ollama devolvió una respuesta vacía");
    }

    const interpretacion = extraerJsonModelo(respuestaOllama.message.content);
    if (!schema.properties.tipo.enum.includes(interpretacion.tipo)) {
      throw new Error("Intención no válida");
    }

    // Normalización en backend: el JSON devuelto también usa valores controlados.
    if (["gasto", "ingreso"].includes(interpretacion.tipo)) {
      const montoCentavos = montoExpresadoPorUsuario(message.trim());
      interpretacion.monto = montoCentavos === null ? "" : (montoCentavos / 100).toFixed(2);
      // Evitamos exponer categorías o descripciones supuestas por el modelo.
      interpretacion.descripcion = conceptoDesdeMensaje(message.trim());
      interpretacion.categoria = categoriaPorConcepto(
        interpretacion.tipo, interpretacion.descripcion
      );
    }

    if (intencionNoJustificada(interpretacion, message)) {
      if(!operacionPendiente()){
        const r=guia.iniciar(message);
        return res.json({reply:r.reply,guia:r.guia,source:'aclaracion',pending:null,model:MODEL});
      }
      return res.json({ reply:'La interpretación de Qwen no coincide con lo que pediste. No ejecuté ninguna acción. Podés aclarar la solicitud o pedirme «ayuda».',pending:operacionPendiente(),source:'validacion',model:MODEL,recoverable:true });
    }
    if(interpretacion.tipo==='completar_tarea' && /^\d{1,7}$/.test(interpretacion.id_tarea))sinonimos.prepararResultado(message,'completar_tarea',Number(interpretacion.id_tarea));
    const reply = construirRespuesta(interpretacion, message.trim());
    if (!validarRespuesta(interpretacion, reply)) {
      return res.json({ reply:'La respuesta de Qwen no pasó la validación. No cambié datos. Podés repetir el pedido con otras palabras o pedirme «ayuda».',pending:operacionPendiente(),source:'validacion',model:MODEL,recoverable:true });
    }
    if(['consultar_saldo','consultar_movimientos','consultar_tareas','consultar_tareas_completadas'].includes(interpretacion.tipo))sinonimos.prepararResultado(message,interpretacion.tipo);
    const respuestaFinal=reply+sinonimos.trasConsulta();
    res.json({ reply:respuestaFinal, model: MODEL, interpretacion, pending: operacionPendiente(),
      performance: {
        mode: modo,
        totalMs: Math.round((respuestaOllama.total_duration || 0) / 1e6),
        loadMs: Math.round((respuestaOllama.load_duration || 0) / 1e6),
        promptMs: Math.round((respuestaOllama.prompt_eval_duration || 0) / 1e6),
        generateMs: Math.round((respuestaOllama.eval_duration || 0) / 1e6),
        generatedTokens: respuestaOllama.eval_count || 0
      }
    });
  } catch (error) {
    if(req.emmaSignal?.aborted||error?.name==='AbortError'||error?.code==='ABORT_ERR')return res.status(499).json({reply:'Solicitud cancelada. No hice cambios.',pending:operacionPendiente(),source:'cancelled',cancelled:true});
    console.error("Error interpretando mensaje:", error.message);
    // El error técnico no es una respuesta del asistente: explicamos la causa
    // y nunca intentamos ejecutar escrituras por un fallo del modelo.
    return res.json({reply:mensajeDeFallo(error,{operacion:true}),pending:operacionPendiente(),source:'qwen_error',model:MODEL,recoverable:true});
  }
}
app.post("/api/chat",handleChat);
app.post('/api/chat/stream',handleChat);

// Audio: Piper corre en la misma laptop, fuera del acceso de red.
require("./voice-tts.cjs").registerVoiceRoutes(app);
require("./voice-stt.cjs").registerSpeechRoutes(app, memoriaAudio);

// Servir el frontend compilado sin Vite. Nunca publicar directorios de datos.
app.use(express.static(require('node:path').join(__dirname,'../frontend/dist')));


const listener=app.listen(PORT, "127.0.0.1", () => {
  if(process.send)process.send({type:'emma:ready',port:listener.address().port});
  console.log(`EMMA API: http://localhost:${PORT}`);
});
