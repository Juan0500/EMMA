import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeUserMessage,normalizeIntent,looksLikeSkillRequest} from '../backend/message-normalization.mjs';
test('normalización conserva valores y crea una clave separada para la intención',()=>{
 const n=normalizeUserMessage('  EMMA, por favor CREÁ una tarea para Leer a García por $-12,50 en https://ejemplo.com/A?b=3  ');
 assert.equal(n.text,'EMMA, por favor CREÁ una tarea para Leer a García por $-12,50 en https://ejemplo.com/A?b=3');
 assert.equal(n.routingText,'CREÁ una tarea para Leer a García por $-12,50 en https://ejemplo.com/A?b=3');
 assert.equal(normalizeIntent('EMMA, por favor ¡MI CARRITO!'),'mi carrito');
 assert.ok(n.text.includes('$-12,50'));assert.ok(n.text.includes('García'));
 assert.equal(normalizeUserMessage('Crea\u200b una tarea').text,'Crea una tarea');
});
test('normalización idempotente y negaciones preservadas',()=>{
 for(const raw of ['  NO confirmes  ','Gasté 12,50 pesos en café','EMMA, mi carrito!']){
  const once=normalizeUserMessage(raw);assert.equal(normalizeUserMessage(once.text).text,once.text);
 }
 assert.equal(normalizeIntent('EMMA, no lo guardes'),'no lo guardes');
 assert.equal(looksLikeSkillRequest('Hola cómo estás'),false);
 assert.equal(looksLikeSkillRequest('Me ayudas a poner en orden lo pendiente'),true);
});
