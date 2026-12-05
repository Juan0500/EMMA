"use strict";
const { interpretarPeriodo, fechaLocal } = require("./habilidades.cjs");
function norm(texto) {return String(texto||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[¡¿]/g,"");}
function deseaCapacidades(texto) {
  const s = norm(texto).trim();
  // La consulta puede ser una de varias partes del mensaje (por ejemplo:
  // «bien, ¿qué sabés hacer?»). No exigimos que ocupe todo el texto.
  return /\b(?:que (?:podes|puedes|sabes) hacer|en que me (?:podes|puedes) ayudar|de que (?:sos|eres) capaz|cuales son tus (?:funciones|capacidades|habilidades)|mostrame tus (?:funciones|habilidades)|que funciones (?:tenes|tienes)|que sabes hacer)\b/.test(s);
}
function vistaHabilidades(texto, gestor) {
  const s = norm(texto);
  const esActual = deseaCapacidades(texto) || /\b(ya sabes|ya tenes|sabes hacer|habilidades actuales|habilidades disponibles|habilidades internas|que habilidades tenes|que habilidades sabes|funciones disponibles)\b/.test(s);
  const esListado = /\b(habilidades|capacidades|skills)\b/.test(s) && /\b(cuales|que|lista|listar|mostra|mostrame|mostrar|resumen|resumi|pendientes|nuevas|registradas|implementadas|tenes|sabes|aprendiste|aprendidas|disponibles|hoy|ayer|semana|ver)\b/.test(s) || /^habilidades\b/.test(s);
  if (!esActual && !esListado) return null;
  if (esActual) return {kind:"skills", titulo:"Habilidades disponibles", actuales:gestor.catalogo(), futuras:[]};
  const periodo = interpretarPeriodo(texto, new Date());
  if (periodo.error) return null;
  const estado = /\b(pendientes|por implementar|sin implementar)\b/.test(s) ? "pendiente" :
    /\b(implementadas|ya implementadas)\b/.test(s) ? "implementada" : null;
  const filtradas = gestor.solicitudes().filter(h=>{
    if (estado && h.estado !== estado) return false;
    if (!periodo.inicio) return true;
    const fecha = fechaLocal(new Date(h.creado_en));
    return fecha >= periodo.inicio && fecha < periodo.fin;
  });
  return {kind:"skills",titulo:"Habilidades por aprender", actuales:[], futuras:filtradas.slice(0,25), total:filtradas.length};
}
function instruccionesHabilidades(gestor) {
  // Disponible para el LLM pero NO le da acceso a ejecutar SQL ni HTTP.
  const capacidades = gestor.catalogo().map(h=>h.titulo+': '+(h.acciones||[]).map(a=>a.title).join(', ')).join('; ');
  return `\nHABILIDADES REALES DISPONIBLES: ${capacidades}. Podés sugerir estas funciones en tus respuestas cuando sean relevantes. Para ejecutar una función, la solicitud debe pasar por el backend y sus confirmaciones. No digas que ejecutaste algo si no recibiste éxito. Si el pedido es ambiguo, orientá a una frase concreta, ej. 'Mostrame mis tareas' o 'Registrá un gasto de 100 pesos en comida'. Lo que no existe puede anotarse como habilidad pendiente CON permiso; no lo presentes como funcionalidad activa.`;
}
module.exports = { deseaCapacidades, vistaHabilidades, instruccionesHabilidades };
