import {test} from 'node:test';
import assert from 'node:assert/strict';
import {conversationOnly,isNavigationCommand,isInteractionView} from '../frontend/src/chat-presentation.mjs';
test('la guía se omite pero los formularios se conservan en la conversación',()=>{
 const messages=[
 {id:1,role:'user',content:'/ayuda siguiente'},
 {id:2,role:'assistant',content:'Probá esta función',view:{kind:'tour_chat'}},
 {id:3,role:'user',content:'/accion crear_tarea'},
 {id:4,role:'assistant',content:'Completá los datos',view:{kind:'skill_form'}},
 {id:5,role:'user',content:'/accion crear_tarea {"descripcion":"Exposición"}'},
 {id:6,role:'assistant',content:'Registré la tarea',view:{kind:'tasks',items:[{id:1}]}},
 {id:7,role:'user',content:'¿Qué otras tareas tengo?'}
 ];
 assert.deepEqual(conversationOnly(messages).map(m=>m.id),[4,5,6,7]);
 assert.equal(messages.length,7);
});
test('los mensajes operativos se conservan y los selectores pueden presentarse en el chat',()=>{
 assert.equal(isNavigationCommand('/accion compra_recoger {"id":"1"}'),false);
 for(const command of ['/ayuda','/formulario compra_editar {}','/opciones supermercado','/accion gasto'])assert.equal(isNavigationCommand(command),true);
 for(const kind of ['tour_chat','skill_form','skill_picker','aprendizaje','diagram_designer'])assert.equal(isInteractionView({kind}),true);
 assert.equal(isInteractionView({kind:'supermercado_chat'}),false);
});
