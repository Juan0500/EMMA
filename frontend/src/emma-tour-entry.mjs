import {closestAction} from '../../backend/text-match.mjs';
/** Solo activa la guía; no interpreta ni procesa órdenes de negocio. */
export function parseHelpTourCommand(raw){
 const text=String(raw||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[¿?¡!]/g,'').trim();
 const command=text.match(/^\/(?:ayuda|guia|tour)(?:\s+(.*))?$/);
 if(command){const category=(command[1]||'').trim();return {open:true,category:closestAction(category,['comenzar','continuar','finalizar','pausar','reiniciar','completo','omitir','demo'].map(phrase=>({id:phrase,phrase})))||category};}
 const capability=/\b(?:que podes hacer|que puedes hacer|que sabes hacer|que te puedo pedir|que funciones tenes|cuales son tus habilidades)\b/.test(text);
 const alsoRequestsAction=/\b(?:crea|crear|crees|registra|registrar|agrega|agregar|anota|anotar|guarda|guardar|completa|completar|edita|editar|borra|borrar|elimina|eliminar)\b/.test(text);
 if(capability&&!alsoRequestsAction)return {open:true,category:''};
 return {open:false,category:''};
}
