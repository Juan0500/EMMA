// Narración separada de la presentación. Los identificadores, adornos y
// caracteres de Markdown sirven en pantalla, pero no para Piper.
const nombreNumero = n => {
  n = Math.trunc(Number(n));
  if (n < 0) return `menos ${nombreNumero(-n)}`;
  const unidades = ["cero","uno","dos","tres","cuatro","cinco","seis","siete","ocho","nueve","diez","once","doce","trece","catorce","quince","dieciséis","diecisiete","dieciocho","diecinueve","veinte","veintiuno","veintidós","veintitrés","veinticuatro","veinticinco","veintiséis","veintisiete","veintiocho","veintinueve"];
  const decenas = ["","","","treinta","cuarenta","cincuenta","sesenta","setenta","ochenta","noventa"];
  const cientos = ["","ciento","doscientos","trescientos","cuatrocientos","quinientos","seiscientos","setecientos","ochocientos","novecientos"];
  if (n < 30) return unidades[n];
  if (n < 100) return decenas[Math.floor(n / 10)] + (n % 10 ? ` y ${unidades[n%10]}` : "");
  if (n === 100) return "cien";
  if (n < 1000) return cientos[Math.floor(n/100)] + (n%100 ? ` ${nombreNumero(n%100)}` : "");
  if (n < 1000000) return (n<2000 ? "mil" : `${nombreNumero(Math.floor(n/1000))} mil`) + (n%1000 ? ` ${nombreNumero(n%1000)}` : "");
  if (n < 1000000000) return (n<2000000 ? "un millón" : `${nombreNumero(Math.floor(n/1000000))} millones`) + (n%1000000 ? ` ${nombreNumero(n%1000000)}` : "");
  return String(n);
};
const peso = n => n === 1 ? "peso" : "pesos";
const moneda = centavos => {
  const n = Number(centavos || 0);
  const ent = Math.trunc(Math.abs(n)/100);
  const dec = Math.abs(n)%100;
  return `${n < 0 ? "menos " : ""}${nombreNumero(ent)} ${peso(ent)} uruguayos${dec ? ` con ${nombreNumero(dec)} centavos` : ""}`;
};
function monetario(valor) {
  let s = String(valor).replace(/\s/g, "");
  s = s.replace(/\.(?=\d{3}(?:\.|,|$))/g, "");
  const n = Number(s.replace(",", "."));
  return Number.isFinite(n) ? moneda(Math.round(n*100)) : valor;
}
export function narracionNatural(contenido) {
  const entrada = String(contenido ?? "");
  let texto = entrada
    .replace(/```[\s\S]*?```/g, " omití el bloque de código. ")
    .replace(/!?\[([^\]]+)\]\(https?:\/\/[^)]+\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " un enlace ")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/\*\*|__|`|^#{1,6}\s+/gm, "")
    .replace(/(?<!\w)#\d+\b/g, "")
    .replace(/[✓✔▣○↗↘↕→←🔹✅]/gu, "")
    .replace(/\s*[·|]\s*/g, ". ")
    .replace(/\b(?:ID|id|registro)\s*[:#]?\s*\d+\b/g, "")
    .replace(/(?:\$\s*|\bUYU\s*)(-?\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|-?\d+(?:[.,]\d{1,2})?)/g, (_, n) => monetario(n))
    .replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (_, d, m, y) => {
      const meses = ["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"];
      return +m>=1 && +m<=12 ? `${nombreNumero(+d)} de ${meses[+m-1]} de ${nombreNumero(+y)}` : `${d}/${m}/${y}`;
    })
    .replace(/\b(\d{1,2}):(\d{2})\b/g, (_, h, m) => `${nombreNumero(+h)} horas${+m ? ` y ${nombreNumero(+m)} minutos` : ""}`)
    .replace(/[{}\[\]<>_=~*#]/g, " ")
    .replace(/[\r\n]+/g, ". ")
    .replace(/\s+-\s+/g, ". ")
    .replace(/\s+([,.!?])/g, "$1")
    .replace(/\.{2,}/g, ".")
    .replace(/\s+/g, " ").trim();
  if (texto.length > 880) texto = texto.slice(0, 875).replace(/\s+\S*$/, "") + ".";
  return texto;
}
function resumenTarjetas(view) {
  const items = Array.isArray(view.items) ? view.items : [];
  if (view.kind === "tasks") {
    const estado = view.status === "completadas" ? "completadas" : "pendientes";
    if (!items.length) return `No tenés tareas ${estado} registradas.`;
    const listado = items.slice(0, 4).map((t) => `${t.descripcion}${t.fecha && t.fecha !== "Sin fecha" ? `, ${t.fecha}` : ", sin fecha"}.`);
    return `Tenés ${nombreNumero(items.length)} tareas ${estado}. ${listado.join(" ")}${items.length > 4 ? " Hay más tareas en la pantalla." : ""}`;
  }
  if (view.kind === "balance") return `Tu saldo registrado es ${moneda(view.saldo)}. Ingresos: ${moneda(view.ingresos)}. Gastos: ${moneda(view.gastos)}.`;
  if (view.kind === "movements") {
    if (!items.length) return "No hay movimientos registrados para esta consulta.";
    return `Encontré ${nombreNumero(items.length)} movimientos. ${items.slice(0,3).map((m) => `${m.tipo === "ingreso" ? "Ingreso" : "Gasto"} de ${moneda(m.monto)} en ${m.categoria || "sin categoría"}, por ${m.descripcion || "un concepto sin descripción"}.`).join(" ")}${items.length > 3 ? " Hay más movimientos en pantalla." : ""}`;
  }
  return "";
}
export function textoParaVoz(mensaje) {
  if (!mensaje || typeof mensaje !== "object") return "";
  return narracionNatural(mensaje.view ? resumenTarjetas(mensaje.view) : mensaje.content);
}
