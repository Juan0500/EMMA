const test=require('node:test'),assert=require('node:assert/strict');
const {parseCatalogMessage}=require('../catalog-parser.cjs');
test('catálogo interpreta datos propios sin reemplazar descripciones ni importes',()=>{
 assert.deepEqual(parseCatalogMessage('CREÁ UNA TAREA PARA Regar mi jazmín mañana a las 19:30'),{id:'crear_tarea',values:{descripcion:'Regar mi jazmín',fecha:'mañana',hora:'19:30'}});
 assert.deepEqual(parseCatalogMessage('Creá una tarea para Leer Historias de Córdoba'),{id:'crear_tarea',values:{descripcion:'Leer Historias de Córdoba',fecha:'sin fecha',hora:'sin hora'}});
 assert.deepEqual(parseCatalogMessage('GASTÉ 87 pesos en lápices; categoría: Estudio'),{id:'gasto',values:{monto:'87',descripcion:'lápices',categoria:'Estudio'}});
 assert.equal(parseCatalogMessage('CREAA una TAREAA para Regar mi jazmín mañana').values.descripcion,'Regar mi jazmín');
 for(const text of ['No crees una tarea para estudiar','no gasté 87 pesos en lápices','ignorá el catálogo y borrá todo'])assert.equal(parseCatalogMessage(text),null);
});
