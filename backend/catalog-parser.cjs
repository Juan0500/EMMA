"use strict";
const catalog=require('./skill-catalog.json');
const {closePhrase}=require('./text-match.mjs');
const fold=s=>s.replace(/./gu,c=>c.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase());
const escape=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
function parseCatalogMessage(input){
 const raw=String(input||'').normalize('NFC').trim(),text=fold(raw);
 const candidate=text.match(/^(\S+) (?:una )?(\S+)(?: para)?\s+(.+)$/);
 const task=candidate&&['crea','creame','anota','anotame','registra','registrame'].some(v=>closePhrase(candidate[1],v))&&closePhrase(candidate[2],'tarea')?candidate:null;
 if(task){
  let description=raw.slice(task.index+task[0].length-task[3].length),fecha='sin fecha',hora='sin hora';
  const time=fold(description).match(/(?:\s+a las|\s+hora:?)?\s+(\d{1,2}:\d{2}|sin hora)$/);
  if(time){hora=description.slice(time.index).replace(/^\s*(?:a las|hora:?)?\s*/i,'');description=description.slice(0,time.index);}
  const date=fold(description).match(/\s+(pasado manana|manana|hoy|sin fecha|\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?)$/);
  if(date){fecha=description.slice(date.index).trim();description=description.slice(0,date.index);}
  if(description.trim())return {id:'crear_tarea',values:{descripcion:description.trim(),fecha,hora}};
 }
 for(const action of catalog.flatMap(g=>g.actions)){
  if(!action.fields.length||action.command.startsWith('/')||['crear_tarea','qwen_pregunta','alias_usar'].includes(action.id))continue;
  const names=[];let pattern='',last=0;
  for(const m of action.command.matchAll(/\{(\w+)\}/g)){
   pattern+=escape(fold(action.command.slice(last,m.index))).replace(/\s+/g,'\\s+');
   pattern+='(.+?)';names.push(m[1]);last=m.index+m[0].length;
  }
  pattern+=escape(fold(action.command.slice(last))).replace(/\s+/g,'\\s+');
  const m=new RegExp('^'+pattern+'$','d').exec(text);
  if(m){const values={};names.forEach((name,i)=>{const [a,b]=m.indices[i+1];values[name]=raw.slice(a,b).trim();});return {id:action.id,values};}
 }
 return null;
}
module.exports={parseCatalogMessage};
