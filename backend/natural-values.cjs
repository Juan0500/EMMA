'use strict';

const {normalizeIntent}=require('./message-normalization.mjs');
const {parseCatalogMessage}=require('./catalog-parser.cjs');
const {candidatos:moneyCandidates}=require('./money-words.cjs');
const {conceptoDesdeMensaje,categoriaPorConcepto}=require('./finance-dialog.cjs');

const PERIOD=/\b(?:hoy|ayer|anteayer|esta semana|la semana actual|semana pasada|semana anterior|este mes|mes actual|mes pasado|mes anterior|desde .+? hasta .+|entre .+? y .+|(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|setiembre|septiembre|octubre|noviembre|diciembre)(?: de \d{4})?)\b/i;
const QUANTITIES={un:'1',una:'1',uno:'1',dos:'2',tres:'3',cuatro:'4',cinco:'5',seis:'6',siete:'7',ocho:'8',nueve:'9',diez:'10'};
function amount(text){const refs=moneyCandidates(text,raw=>{let n=Number(String(raw).replace(',','.'));return Number.isFinite(n)?Math.round(n*100):null;});return refs.length===1&&refs[0].centavos>0?String(refs[0].centavos/100):'';}
function clean(value){return String(value||'').trim().replace(/[.!?]+$/,'').replace(/\s+/g,' ').slice(0,300);}
function extractNaturalValues(action,text){
 const raw=String(text||'').trim(),s=normalizeIntent(raw),values={};
 const parsed=parseCatalogMessage(raw);if(parsed?.id===action.id)Object.assign(values,parsed.values);
 if(action.fields.includes('periodo')&&!values.periodo){const m=raw.match(PERIOD);if(m)values.periodo=clean(m[0]);}
 if(action.fields.includes('id')&&!values.id){const m=raw.match(/#\s*(\d{1,7})\b|(?:tarea|movimiento|producto|registro|habilidad)\s*(?:numero|nro\.?|#)?\s*(\d{1,7})\b/i);if(m)values.id=m[1]||m[2];}
 if(action.fields.includes('monto')&&!values.monto){const found=amount(raw);if(found)values.monto=found;}
 if(action.fields.includes('url')&&!values.url){const m=raw.match(/https:\/\/\S+/i);if(m)values.url=clean(m[0]);}
 if(action.fields.includes('descripcion')&&!values.descripcion){
  if(action.id==='editar_tarea'){const m=raw.match(/(?:tarea|actividad)\s*(?:numero|nro\.?|#)?\s*\d+\s*(?::|=|a\s+ser|por)\s*(.+)$/i);if(m)values.descripcion=clean(m[1]);}
  else if(action.id==='habilidad_crear'){const m=raw.match(/(?:habilidad|funcionalidad|funcion)\s*(?::|-)?\s*(.+)$/i);if(m)values.descripcion=clean(m[1]);}
  else if(['gasto','ingreso'].includes(action.id)){const concept=conceptoDesdeMensaje(raw);if(concept)values.descripcion=clean(concept);}
 }
 if(action.fields.includes('categoria')&&!values.categoria){const explicit=raw.match(/categoria\s*[:=]\s*([^;,.]+)/i)?.[1];const concept=values.descripcion||conceptoDesdeMensaje(raw);const category=clean(explicit||categoriaPorConcepto(action.id,concept));if(category)values.categoria=category;}
 if(action.fields.includes('recuerdo')&&!values.recuerdo){const m=raw.match(/(?:recorda|acordate|guarda(?:r)?(?: el)? recuerdo)(?:\s+que)?\s+(.+)$/i);if(m)values.recuerdo=clean(m[1]);}
 if(action.fields.includes('termino')&&!values.termino){const m=raw.match(/(?:de|sobre|olvida(?:r)?|borra(?:r)?)\s+[«"']?([^«»"']+)[»"']?$/i);if(m)values.termino=clean(m[1]);}
 if(action.fields.includes('frase')&&action.fields.includes('objetivo')){const m=raw.match(/[«"']([^«»"']+)[»"']\s+(?:significa|quiere decir|equivale a|es)\s+(.+)$/i);if(m){values.frase=clean(m[1]);values.objetivo=clean(m[2]);}}
 if(action.fields.includes('modulo')&&!values.modulo){const m=raw.match(/modulo\s+[«"']?([^«»"',.;:]+)[»"']?/i);if(m)values.modulo=clean(m[1]);}
 if(action.fields.includes('lugar')&&!values.lugar){const m=raw.match(/(?:llegue|llegar|estoy|en|a)\s+(?:al?|la)?\s*[«"']?([^,;:]+)[»"']?/i);if(m)values.lugar=clean(m[1]);}
 if(action.fields.includes('pregunta')&&!values.pregunta)values.pregunta=clean(raw.replace(/^.*?(?:documentos?|archivos?)\s*[:,-]?\s*/i,''));
 if(action.fields.includes('producto')&&!values.producto){const m=raw.match(/(?:agrega|agregá|anota|anotá|suma|sumá|pone|poné|quiero)\s+(?:(\d+(?:[.,]\d+)?|un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s+)?(?:(kg|kilos?|l|litros?|un|unidades?)\s+)?([^,;]+?)(?:\s+a\s+\d+(?:[.,]\d+)?\s+reales|\s+(?:a|en)\s+(?:la\s+lista|el\s+carrito)|$)/i);if(m){if(action.fields.includes('cantidad')&&m[1])values.cantidad=QUANTITIES[normalizeIntent(m[1])]||m[1];if(action.fields.includes('unidad')&&m[2])values.unidad=clean(m[2]);values.producto=clean(m[3]);}}
 if(action.fields.includes('precio')&&!values.precio){const m=raw.match(/(?:a|precio\s*[:=]?)\s*(\d+(?:[.,]\d+)?)\s*(?:reales|r\$)/i);if(m)values.precio=m[1];}
 if(action.fields.includes('cotizacion')&&!values.cotizacion){const m=raw.match(/(?:cambio|cotizacion|real)\D{0,20}(\d+(?:[.,]\d+)?)/i);if(m)values.cotizacion=m[1];}
 if(action.fields.includes('nombre')&&!values.nombre){const m=raw.match(/(?:playlist|lugar|modulo|producto)\s+(?:llamad[oa]\s+)?[«"']?([^:;,«»"']+)[»"']?/i);if(m)values.nombre=clean(m[1]);}
 if(action.fields.includes('mensaje')&&!values.mensaje){const m=raw.match(/mensaje\s*[:=]\s*([^;]+)/i);if(m)values.mensaje=clean(m[1]);}
 if(action.fields.includes('accion')&&!values.accion){const m=raw.match(/(?:sugerime|mostrame|ofreceme|recomendame|accion\s*[:=])\s+(.+)$/i);if(m)values.accion=clean(m[1]);}
 return Object.fromEntries(Object.entries(values).filter(([key,value])=>action.fields.includes(key)&&typeof value==='string'&&value.trim()));
}

module.exports={extractNaturalValues};
