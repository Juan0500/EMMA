"use strict";
const RESPUESTA = 'No pude interpretar tu pedido con suficiente seguridad. No voy a inventar información ni registrar nada. Podés reformularlo o pedirme que consulte tus tareas, saldo, movimientos, habilidades o rutina.';
function validarRespuesta(interpretacion,reply) {
  if(!interpretacion || typeof interpretacion !== 'object' || typeof interpretacion.tipo !== 'string') return false;
  return typeof reply==='string' && reply.trim().length>0 && reply.length<=5000;
}
function intencionNoJustificada(datos, mensaje) {
  const s=String(mensaje||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  if (datos?.tipo==='completar_tarea') {
    return !/\b(completa|completar|completa?me|marca|marcar|termina|terminar|finaliza|finalizar|da por terminada|ya hice)\b/.test(s);
  }
  if (datos?.tipo==='establecer_saldo_inicial') {
    return !/\bsaldo inicial\b/.test(s) || !/\b(establece|establecer|fija|fijar|cambia|cambiar|poner|pone|pon|ajusta|configura|es|sera)\b/.test(s);
  }
  return false;
}
function respuestaSegura(pendiente=null) {
  return {reply:RESPUESTA,pending:pendiente,source:'recuperacion',interpretacion:{tipo:'general'},recoverable:true};
}
module.exports={validarRespuesta,intencionNoJustificada,respuestaSegura,RESPUESTA};
