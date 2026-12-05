const test=require('node:test');
const assert=require('node:assert/strict');
const {routeRequest,normalizeRouting}=require('../request-router.cjs');

const cases={
 insert:[
  ['Crear una tarea para estudiar','tareas'],['Creame una tarea','tareas'],['Registrame un gasto','finanzas'],
  ['Nueva tarea de física','tareas'],['Agregame arroz al carrito','supermercado'],['Añadí leche a la lista de compras','supermercado'],
  ['Anotame un pendiente','tareas'],['Apuntá un gasto de 200 pesos','finanzas'],['Guardame esta playlist','musica'],
  ['Insertá un registro en el módulo','modulos'],['Cargá un nuevo registro del módulo','modulos'],['Programame una tarea','tareas'],
  ['Recordame estudiar mañana','tareas'],['Tengo que estudiar','tareas'],['Gasté 200 pesos','finanzas'],
  ['registar una tarea','tareas'],['agragar un producto al carrito','supermercado']
 ],
 select:[
  ['Consultame las tareas','tareas'],['Mostrame las tareas','tareas'],['Listame los movimientos','finanzas'],
  ['Buscame un producto en el carrito','supermercado'],['Revisame el saldo','finanzas'],['Cuáles son mis tareas','tareas'],
  ['Pasame los movimientos','finanzas'],['consutar los registros del módulo','modulos']
 ],
 update:[
  ['Editame la tarea 3','tareas'],['Corregilo en la tarea 2','tareas'],['Cambiame el saldo inicial','finanzas'],
  ['Modificá un producto del carrito','supermercado'],['Actualizá el registro del módulo','modulos'],
  ['Arreglame la tarea','tareas'],['actulizar el producto del carrito','supermercado']
 ],
 delete:[
  ['Borrame la tarea 4','tareas'],['Eliminá un movimiento','finanzas'],['Quitalo del carrito','supermercado'],
  ['Sacá ese producto del supermercado','supermercado'],['Vaciá el carrito','supermercado'],['Archivá el registro del módulo','modulos'],
  ['elminar una tarea','tareas'],['borar un producto del carrito','supermercado']
 ]
};

for(const [operation,examples] of Object.entries(cases))test('variantes '+operation+' se enrutan sin clasificador de recursos',()=>{
 for(const [message,skill] of examples){
  const route=routeRequest(message);
  assert.equal(route.kind,'operation',message+' => '+JSON.stringify(route));
  assert.equal(route.operation,operation,message);
  assert.deepEqual(route.skills,[skill],message);
 }
});

test('variantes de finalización se tratan como actualización segura',()=>{
 for(const message of ['Completá la tarea 2','Terminé la tarea','Finalicé la tarea','Dalo por listo al pendiente','La tarea quedó lista']){
  const route=routeRequest(message);assert.equal(route.kind,'operation',message);assert.equal(route.operation,'update',message);assert.deepEqual(route.skills,['tareas'],message);
 }
});

test('solo saludos mínimos, identidad, agradecimientos y despedidas tienen respuesta fija',()=>{
 for(const message of ['hola','Hola EMMA','Cómo te llamas?','Gracias','Muchas gracias','Chau','Nos vemos']){
  const route=routeRequest(message);assert.equal(route.kind,'local',message+' => '+JSON.stringify(route));
 }
 for(const message of ['Hola, ¿cómo estás?','Hola EMMA, buen día','Buen día','Buenos días','Muy buenas','Buenas tardes','Buenas noches EMMA','Cómo estás','Cómo andás','Qué tal'])assert.equal(routeRequest(message).kind,'conversation',message);
});

test('preguntas explicativas, negaciones y charla no se convierten en CRUD',()=>{
 for(const message of ['¿Qué es una tarea?','¿Cómo puedo crear una tarea?','Explicame cómo funciona el saldo','No quiero crear una tarea','Si digo crear, ¿qué entendés?','Hoy fue un día largo']){
  assert.equal(routeRequest(message).kind,'conversation',message);
 }
});

test('un verbo sin dominio y un dominio sin verbo piden precisión local',()=>{
 assert.equal(routeRequest('crear').kind,'clarify');
 assert.equal(routeRequest('mis tareas').kind,'clarify');
 assert.equal(routeRequest('crear',{active:'tareas'}).kind,'operation');
});

test('varias operaciones explícitas preguntan cuál habilidad se hace primero',()=>{
 const route=routeRequest('Creá una tarea y mostrame el saldo');
 assert.equal(route.kind,'clarify');assert.match(route.reply,/cuál querés hacer primero/i);
 assert.deepEqual(new Set(route.skills),new Set(['tareas','finanzas']));
});

test('una pregunta sobre acciones pasadas sigue siendo solo lectura',()=>{
 for(const message of ['¿Qué tareas ya terminé?','¿Qué tengo que hacer?','Mostrame las tareas que completé','¿Qué productos compré en el supermercado?']){
  const route=routeRequest(message);assert.equal(route.kind,'operation',message);assert.equal(route.operation,'select',message);
 }
});

test('normaliza errores frecuentes antes de aplicar reglas',()=>{
 assert.equal(normalizeRouting('Quiero rejistrar una tarea'),'quiero registrar una tarea');
 assert.equal(normalizeRouting('Elminar producto'),'eliminar producto');
 assert.equal(normalizeRouting('Complta la tarea 1'),'completa la tarea 1');
});

test('completar tarea conserva acción local con tildes, numeral y errores menores',()=>{
 for(const message of ['completa la tarea 1','completá la tarea #1','complta la tarea 1','comletar tarea nro 1'])assert.equal(routeRequest(message).actionId,'completar_tarea',message);
});

test('reconoce una habilidad interna aunque aparezca en medio de una frase larga',()=>{
 const route=routeRequest('hoy necesito que crees una tarea para mí, sobre estudiar álgebra mañana a las 19:00');
 assert.equal(route.kind,'operation');assert.equal(route.actionId,'crear_tarea');
 assert.equal(route.reason,'habilidad_local');assert.deepEqual(route.skills,['tareas']);
 for(const message of ['Por favor, cuando puedas, creá una tarea para leer','Necesito que registres un gasto de 200 pesos','Quiero que agregues un producto al carrito','Podés creaar una tareaa para estudiar'])assert.ok(routeRequest(message).actionId,message);
});

test('reconoce una habilidad nueva dentro de una explicación larga',()=>{
 const route=routeRequest('Estaba pensando algo y quiero que anotes como nueva habilidad: un temporizador visual en pantalla');
 assert.equal(route.kind,'operation');assert.equal(route.actionId,'habilidad_crear');
});

test('negaciones y metadiscurso no activan una habilidad local',()=>{
 for(const message of ['Hoy no quiero que crees una tarea para estudiar','Si digo crear tarea, ¿qué entendés?','Explicame cómo puedo crear una tarea','Dame un ejemplo de crear una tarea']){
  assert.equal(routeRequest(message).kind,'conversation',message);
  assert.equal(routeRequest(message).actionId,undefined,message);
 }
});

test('solo devuelve actionId cuando la acción del dominio es unívoca',()=>{
 assert.equal(routeRequest('creá una tarea').actionId,'crear_tarea');
 assert.equal(routeRequest('registrá un gasto').actionId,'gasto');
 assert.equal(routeRequest('registrá un ingreso').actionId,'ingreso');
 assert.equal(routeRequest('registrá un movimiento').actionId,undefined);
});
