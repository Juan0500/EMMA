import {test} from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../backend/skill-catalog.json' with {type:'json'};
import {EMMA_TOUR_CATEGORIES,findTourCategory} from '../frontend/src/emma-tour-data.mjs';
import {parseHelpTourCommand} from '../frontend/src/emma-tour-entry.mjs';
test('tour y menú comparten todas las acciones y comienzan por crear',()=>{
 const actions=new Set(EMMA_TOUR_CATEGORIES.flatMap(g=>g.pasos.map(p=>p.action)).filter(Boolean));
 for(const a of catalog.flatMap(g=>g.actions))assert.ok(actions.has(a.id),a.id);
 assert.equal(EMMA_TOUR_CATEGORIES.find(g=>g.id==='tareas').pasos[0].action,'crear_tarea');
 assert.equal(EMMA_TOUR_CATEGORIES.find(g=>g.id==='supermercado').pasos[0].action,'compra_crear');
 for(const g of EMMA_TOUR_CATEGORIES)for(const p of g.pasos){assert.ok(p.frase&&p.command,p.etiqueta);assert.doesNotMatch(p.frase,/\{\w+\}/);}
 assert.match(EMMA_TOUR_CATEGORIES.find(g=>g.id==='tareas').pasos[0].command,/^\/accion crear_tarea /);
});
test('ayuda abre el recorrido sin secuestrar acciones',()=>{
 for(const s of ['/ayuda','/ayuda aprendizaje','/guia supermercado','/tour','¿Qué podés hacer?','Qué te puedo pedir'])assert.equal(parseHelpTourCommand(s).open,true,s);
 assert.equal(parseHelpTourCommand('bien, ¿qué sabés hacer?').open,true);
 for(const s of ['Quiero crear una tarea','Gasté 300 pesos','¿Qué tareas tengo pendientes?'])assert.equal(parseHelpTourCommand(s).open,false,s);
 assert.equal(parseHelpTourCommand('Qué sabés hacer y además creá una tarea').open,false);
 assert.equal(findTourCategory('sinónimos'),'aprendizaje');
});

