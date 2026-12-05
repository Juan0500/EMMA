const test=require('node:test');
const assert=require('node:assert/strict');
const catalog=require('../skill-catalog.json');
const {routeRequest}=require('../request-router.cjs');
const {matchNaturalAction}=require('../natural-skill-match.cjs');
const {extractNaturalValues}=require('../natural-values.cjs');

const action=id=>catalog.flatMap(group=>group.actions).find(item=>item.id===id);

test('reconoce habilidades en texto libre, con variantes y errores menores',()=>{
 const examples=[
  ['Mostrame mis tareas de esta semana','tareas_periodo'],
  ['mostrame mis tareaz desta semana','tareas_periodo'],
  ['quiero ver lo que tengo pendiente','consultar_tareas'],
  ['poné dos leches en el carrito','compra_agregar'],
  ['qué sabés de mí','perfil_ver'],
  ['organizame la semana','rutina_plan'],
  ['quiero escuchar tu respuesta','voz_escuchar']
 ];
 for(const [message,expected] of examples){
  const route=routeRequest(message);
  assert.equal(route.actionId,expected,message+' => '+JSON.stringify(route));
 }
});

test('la coincidencia informa porcentaje y palabras reconocidas',()=>{
 const match=matchNaturalAction('mostrame mis tareaz desta semana',{intent:'read'});
 assert.equal(match.actionId,'tareas_periodo');
 assert.ok(match.confidence>=.8);
 assert.ok(match.matchedWords>=3);
});

test('extrae del mismo mensaje los datos disponibles y deja visibles los faltantes',()=>{
 assert.deepEqual(extractNaturalValues(action('tareas_periodo'),'Mostrame mis tareas de esta semana'),{periodo:'esta semana'});
 assert.deepEqual(extractNaturalValues(action('editar_tarea'),'Editá la tarea 1: repasar la exposición'),{id:'1',descripcion:'repasar la exposición'});
 const expense=extractNaturalValues(action('gasto'),'Gasté diez mil pesos en comida');
 assert.equal(expense.monto,'10000');
 assert.ok(expense.descripcion);
 assert.ok(expense.categoria);
 const product=extractNaturalValues(action('compra_agregar'),'Poné leche en el carrito');
 assert.equal(product.producto,'leche');
 assert.equal(product.cantidad,undefined);
 assert.equal(product.precio,undefined);
 const counted=extractNaturalValues(action('compra_agregar'),'Poné dos leches en el carrito');
 assert.equal(counted.cantidad,'2');
 assert.equal(counted.producto,'leches');
});

test('una negación no activa una modificación aunque coincidan palabras',()=>{
 for(const message of ['No quiero crear una tarea','No guardes este recuerdo','Nunca agregues leche al carrito']){
  const route=routeRequest(message);
  assert.notEqual(route.kind,'operation',message);
 }
});
