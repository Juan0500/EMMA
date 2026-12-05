import {test} from 'node:test';
import assert from 'node:assert/strict';
import {closePhrase,closestAction,confirmationIntent} from '../backend/text-match.mjs';
import {EMMA_GUIDE_STEPS,EMMA_INTRO_STEPS,EMMA_ADVANCED_STEPS,guideSteps,guideMatches} from '../frontend/src/guided-tour.mjs';
test('diez pasos esenciales y continuación sin repetir ni perder etapas',()=>{
 assert.equal(EMMA_INTRO_STEPS.length,10);
 assert.equal(guideSteps('intro'),EMMA_INTRO_STEPS);
 assert.equal(guideSteps('advanced'),EMMA_ADVANCED_STEPS);
 const ids=[...EMMA_INTRO_STEPS,...EMMA_ADVANCED_STEPS].map(s=>s.id);
 assert.equal(new Set(ids).size,EMMA_GUIDE_STEPS.length);
 assert.equal(ids.length,EMMA_GUIDE_STEPS.length);
 assert.equal(EMMA_INTRO_STEPS[0].action,'crear_tarea');
 assert.equal(EMMA_INTRO_STEPS.at(-1).action,'consultar_saldo');
});
test('las sugerencias toleran mayúsculas, tildes, signos y errores pequeños',()=>{
 for(const [typed,expected]of [
 ['¡MOSTRAME MIS TAREAS PENDIENTES!','Mostrame mis tareas pendientes'],
 ['Confimar','Confirmar'],['Mostrame mis tareass pendientes','Mostrame mis tareas pendientes'],
 ['Creá una tarea para estduiar mañana','Creá una tarea para estudiar mañana'],
 ['Edíta tarea #1: Repasar la exposicion','Editá tarea #1: Repasar la exposición']
 ])assert.equal(closePhrase(typed,expected),true,typed);
 assert.equal(guideMatches(EMMA_INTRO_STEPS[1],'Confimar'),true);
});
test('no se corrigen números, negaciones ni acciones ambiguas por aproximación',()=>{
 for(const [typed,expected]of [
 ['Gasté 4500 pesos en comida','Gasté 450 pesos en comida'],
 ['Completá la tarea 2','Completá la tarea 1'],
 ['No confimar','Confirmar'],['Sin confirmar','Confirmar'],
 ['No guardes esta tarea','Guardá esta tarea']
 ])assert.equal(closePhrase(typed,expected),false,typed);
 assert.equal(closestAction('crear coso',[{id:'a',phrase:'crear cosa'},{id:'b',phrase:'crear caso'}]),null);
});


test('decisiones negativas, errores y correcciones no se convierten en confirmaciones',()=>{
 for(const text of ['NO','No gracias','mejor no','ahora no','no lo hagas','no quiero guardar','no confirmes','NEGATIVO','cancelalo','rechazar','Canclelar'])assert.equal(confirmationIntent(text),'cancelar',text);
 for(const text of ['no canceles','no cambies la descripción','no, mejor guardá otra cosa','sin confirmar'])assert.notEqual(confirmationIntent(text),'confirmar',text);
 for(const text of ['CONFIMAR','Sí','SI CONFIRMO','confirmo','acepto'])assert.equal(confirmationIntent(text),'confirmar',text);
});

test('los comandos de ayuda toleran errores sin capturar pedidos de negocio',async()=>{
 const {parseHelpTourCommand}=await import('../frontend/src/emma-tour-entry.mjs');
 assert.equal(parseHelpTourCommand('/AYUDA COMENSAR').category,'comenzar');
 assert.equal(parseHelpTourCommand('Creá mi tarea de química').open,false);
});
