import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chatSuggestions} from '../frontend/src/chat-autocomplete.mjs';

test('autocompleta comandos de ayuda parciales',()=>{
 const values=chatSuggestions('/ayud').map(item=>item.value);
 assert.equal(values[0],'/ayuda');
 assert.ok(values.includes('/ayuda comenzar'));
});

test('sugiere habilidades por palabras naturales y no muestra nada sin texto',()=>{
 assert.equal(chatSuggestions('').length,0);
 assert.ok(chatSuggestions('completa tar').some(item=>item.label==='Completar tarea'));
 assert.ok(chatSuggestions('registrar gasto').some(item=>item.label==='Registrar gasto'));
});

test('muestra dónde completar los datos y excluye ajustes',()=>{
 const task=chatSuggestions('crear tarea').find(item=>item.label==='Crear tarea');
 assert.match(task.value,/\[descripción\].*\[fecha\].*\[hora\]/);
 assert.match(task.hint,/Completá/);
 assert.equal(chatSuggestions('configuracion').some(item=>item.group==='Interfaz'),false);
});
