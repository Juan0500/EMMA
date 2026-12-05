'use strict';
// EMMA Chat primero: el chat coordina funciones ya validadas, sin ejecutar codigo generado por modelos.
const {randomUUID}=require('node:crypto');
const {datosValidos}=require('./emma-studio.cjs');
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[¡!¿?]/g,'').replace(/\s+/g,' ').trim().replace(/^emma[, ]+/,'');
const money=n=>new Intl.NumberFormat('es-UY',{style:'currency',currency:'UYU'}).format(Number(n||0)/100);
const brl=n=>'R$ '+(Number(n||0)/100).toFixed(2).replace('.',',');
const price=s=>String(s||'').replace(',','.');
const positive=x=>/^\d+(?:[.,]\d{1,3})?$/.test(String(x||'').trim());
const MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
function currentMonth(){const p=new Intl.DateTimeFormat('en-US',{year:'numeric',month:'2-digit',timeZone:'America/Montevideo'}).formatToParts(new Date());return `${p.find(x=>x.type==='year').value}-${p.find(x=>x.type==='month').value}`;}
function monthIn(s){const iso=s.match(/20\d{2}-(?:0[1-9]|1[0-2])/);if(iso)return iso[0];const m=MONTHS.findIndex(x=>s.includes(x));if(m<0)return null;const y=s.match(/20\d{2}/)?.[0]||currentMonth().slice(0,4);return `${y}-${String(m+1).padStart(2,'0')}`;}
function campoTexto(s){return String(s||'').trim().replace(/[.!?]+$/,'').replace(/\s+/g,' ');}
function crearChatHabilidades({supermercado,studio,tareasDB,ocupado=()=>false}){
 let draft=null;
 let sesion={listaId:null,moduloId:null,registros:[],ultima:'',expira:0};
 const vigente=()=>sesion.expira>Date.now();
 function contexto(tipo){sesion.ultima=tipo;sesion.expira=Date.now()+30*60*1000;}
 function publico(){if(draft&&draft.expira>Date.now())return {id:draft.id,tipo:'chat_habilidad',etapa:'confirmar',resumen:draft.resumen,permiteCorregir:false};draft=null;return null;}
 function ofrecer(kind,payload,resumen){if(ocupado()&&!publico())return {reply:'Tenés otra operación pendiente. Confirmala o cancelala primero.',source:'chat-habilidades'};if(publico())return {reply:'Primero confirmá o cancelá la propuesta anterior.',pending:publico(),source:'chat-habilidades'};draft={id:randomUUID(),expira:Date.now()+20*60000,kind,payload,resumen};return {reply:resumen+' ¿Confirmás?',pending:publico(),source:'chat-habilidades'};}
 function verLista(x,reply='Esta es tu compra.'){
  sesion.listaId=x.lista.id;contexto('supermercado');
  const t=x.totales;return {reply:`${reply} ${t.recogidos} recogidos, ${t.pendientes} pendientes. Total recogido: ${brl(t.recogido_brl_centavos)} (${t.recogido_uyu_centavos===null?'falta cotización':money(t.recogido_uyu_centavos)}).`,view:{kind:'supermercado_chat',lista:x.lista,items:x.items,totales:t},source:'supermercado'};
 }
 function listaActual({crear=false,mes=null}={}){
  const listas=supermercado.listar();let l=mes?listas.find(x=>x.periodo===mes):null;
  if(!mes){l=sesion.listaId?listas.find(x=>x.id===sesion.listaId):null;if(!l||l.estado!=='abierta')l=listas.find(x=>x.periodo===currentMonth()&&x.estado==='abierta')||listas.find(x=>x.estado==='abierta');}
  if(!l&&crear)return supermercado.crearLista(mes||currentMonth());
  return l?supermercado.ver(l.id):null;
 }
 function resolverItem(lista,valor){
  const token=norm(valor).replace(/^(?:el\s+)?producto\s*/, '').replace(/^#/, '');if(/^\d+$/.test(token)){const item=lista.items.find(x=>x.id===Number(token));if(item)return item;throw Error('No encuentro ese número de producto en la lista.');}
  const clean=token.replace(/^(?:el|la|los|las)\s+/,'').replace(/[.,;:]$/,'');
  const exact=lista.items.filter(x=>norm(x.nombre)===clean);
  const found=exact.length?exact:lista.items.filter(x=>norm(x.nombre).includes(clean)&&clean.length>=3);
  if(found.length!==1)throw Error(found.length>1?'Hay varios productos parecidos. Indicame el número # del producto.':'No encuentro ese producto. Pedime que lo agregue primero.');
  return found[0];
 }
 function listarModulos(){const mods=studio.listarModulos();return {reply:mods.length?`Tenés ${mods.length} módulos. Podés pedirme «mostrame los registros de [nombre]» o «agregá un registro al módulo [nombre]».`:'Todavía no hay módulos. Podés decir «creá un módulo para registrar libros».',view:{kind:'modulos_chat',items:mods},source:'modulos'};}
 function resolverModulo(s){const mods=studio.listarModulos();const normalized=norm(s);const found=mods.filter(x=>normalized.includes(norm(x.nombre)));
  if(found.length===1)return found[0];if(!found.length&&vigente()&&sesion.moduloId)return mods.find(x=>x.id===sesion.moduloId)||null;
  if(found.length>1)throw Error('Mencionaste varios módulos. Decime el nombre exacto.');return null;
 }
 function verModulo(m,reply=`Estos son los registros de «${m.nombre}».`){const items=studio.registros(m.id);sesion.moduloId=m.id;sesion.registros=items.map(x=>x.id);contexto('modulos');return {reply,view:{kind:'registros_chat',modulo:{id:m.id,nombre:m.nombre,campos:m.campos},items},source:'modulos'};}
 function parseCampos(raw,campos){const text=String(raw||'').trim();const parts=text.split(/\s*;\s*/).filter(Boolean);const vals={};
  for(const p of parts){const m=p.match(/^([^:=]{2,50})\s*[:=]\s*(.+)$/);if(!m)throw Error('Para los datos usá «Campo: valor; Otro campo: valor».');const c=campos.find(x=>norm(x.nombre)===norm(m[1])||norm(x.key)===norm(m[1]));if(!c)throw Error(`El campo «${m[1].trim()}» no existe en el módulo.`);vals[c.key]=c.tipo==='numero'?m[2].trim().replace(',','.'):m[2].trim();}
  if(!Object.keys(vals).length)throw Error('Indicame al menos un campo.');return vals;
 }
 function pedirCampos(m,modo,registro=null){sesion.moduloId=m.id;sesion.registros=studio.registros(m.id).map(x=>x.id);contexto('modulos');sesion.espera={modo,registro,moduloId:m.id};
  const campos=m.campos.map(x=>`${x.nombre}: ${x.tipo}${x.obligatorio?' (obligatorio)':''}`).join('; ');
  return {reply:`Para ${modo==='crear'?'agregar':'editar'} en «${m.nombre}», escribí los datos como «Campo: valor; Campo: valor». Campos: ${campos}. No guardaré nada hasta que confirmes.`,source:'modulos'};
 }
 function obtenerRegistro(m,s){const items=studio.registros(m.id);const id=String(s||'').match(/(?:registro\s*)?#?(\d{1,3})\b/i)?.[1];if(!id)throw Error('Indicame «registro #1» (el número mostrado en la última lista).');const idx=Number(id)-1;const rid=vigente()&&sesion.moduloId===m.id?sesion.registros[idx]:items[idx]?.id;const record=items.find(x=>x.id===rid);if(!record)throw Error('No encuentro ese registro. Pedime la lista actualizada.');return record;}
 function accion(id,act){if(!publico()||draft.id!==id)return {error:true,reply:'La propuesta expiró. Volvé a pedírmela.'};if(act==='cancelar'){draft=null;return {reply:'Perfecto, cancelé la operación. No cambié tus datos.',source:'chat-habilidades'};}if(act!=='confirmar')return {error:true,reply:'Elegí Confirmar o Cancelar.'};const d=draft;draft=null;
  try{const p=d.payload;
   if(d.kind==='modelo')return interpretar(p.mensaje);
   if(d.kind==='editar_tarea'){studio.editarTarea(p.id,p.descripcion,p.fecha);return {reply:`Actualicé la tarea #${p.id}.`,source:'tareas'};}
   if(d.kind==='finalizar')return verLista(supermercado.finalizar(p.id,true),'Compra finalizada y gasto de supermercado registrado una sola vez en Finanzas.');
   if(d.kind==='archivar_item')return verLista(supermercado.archivar(p.id,p.item),'Producto archivado (no borrado).');
   if(d.kind==='editar_item')return verLista(supermercado.editar(p.id,p.item,p.datos),'Producto corregido.');
   if(d.kind==='studio_crear'){const r=studio.nuevoRegistro(p.mid,p.datos);return verModulo(studio.listarModulos().find(m=>m.id===p.mid),`Registro agregado correctamente (${r.id.slice(0,8)}).`);}
   if(d.kind==='studio_editar'){studio.cambiarRegistro(p.mid,p.rid,p.datos);return verModulo(studio.listarModulos().find(m=>m.id===p.mid),'Registro actualizado.');}
   if(d.kind==='studio_archivar'){studio.archivarRegistro(p.mid,p.rid);return verModulo(studio.listarModulos().find(m=>m.id===p.mid),'Registro archivado, no eliminado de SQLite.');}
   if(d.kind==='lugar'){studio.guardarLugar(p);return {reply:`Guardé el lugar «${p.nombre}». Cuando me digas «llegué a ${p.nombre}» te mostraré su mensaje y enlace. No uso GPS ni abro enlaces por mi cuenta.`,source:'lugares'};}
   throw Error('Operación desconocida');
  }catch(e){return {error:true,reply:'No pude completar la acción: '+e.message,source:'chat-habilidades'};}
 }
 function interpretar(message){let raw=String(message||'').trim(),s=norm(raw);if(!s)return null;
  if(publico()){
   if(/^(si|sí|confirmar|confirmo|dale|de acuerdo|ok)$/.test(s))return {...accion(draft.id,'confirmar'),pending:publico()};
   if(/^(no|cancelar|no gracias|dejalo|mejor no)$/.test(s))return {...accion(draft.id,'cancelar'),pending:publico()};
   return {reply:'Hay una acción pendiente. Decime «confirmar» o «cancelar» antes de continuar.',pending:publico(),source:'chat-habilidades'};
  }
  // Una respuesta corta puede completar el precio de un artículo mencionado antes.
  if(sesion.esperaPrecio&&vigente()){
   if(/^(cancelar|no|olvidalo)$/.test(s)){sesion.esperaPrecio=null;return {reply:'Dejé el producto sin marcar. No cambié su precio.',source:'supermercado'};}
   const m=s.match(/^(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)\s*(?:r\$|reales?)?$/);
   if(m){const e=sesion.esperaPrecio;sesion.esperaPrecio=null;let l=supermercado.editar(e.listaId,e.itemId,{precio_brl:price(m[1])});return verLista(supermercado.marcar(l.lista.id,e.itemId,true),'Guardé el precio y marqué el producto recogido.');}
   sesion.esperaPrecio=null;
  }
  // Seguimiento conversacional de registros generados. No guarda hasta confirmar.
  if(sesion.espera&&vigente()){
   if(/^(cancelar|olvidalo|deja eso)$/.test(s)){sesion.espera=null;return {reply:'Cancelé el ingreso de datos.',source:'modulos'};}
   const espera=sesion.espera;
   if(/[=:]/.test(raw)&&!/(?:https?:\/\/)/i.test(raw)){
    const m=studio.listarModulos().find(x=>x.id===espera.moduloId);
    if(!m){sesion.espera=null;return {reply:'El módulo ya no existe.',source:'modulos'};}
    const values=parseCampos(raw,m.campos);
    if(espera.modo==='crear'){
     // El motor de Studio valida todos los campos otra vez al confirmar.
     const base=Object.fromEntries(m.campos.map(x=>[x.key,x.tipo==='si_no'?false:'']));
     const datos={...base,...values};
     try{datosValidos(m.campos,datos);}catch(e){return {reply:'Revisá los campos: '+e.message+' Podés volver a escribirlos.',source:'modulos'};}
     sesion.espera=null;return ofrecer('studio_crear',{mid:m.id,datos},`Agregar a «${m.nombre}»: ${JSON.stringify(datos).slice(0,420)}.`);
    }
    const registro=studio.registros(m.id).find(x=>x.id===espera.registro);
    if(!registro){sesion.espera=null;throw Error('Registro inexistente, consultá la lista nuevamente.');}
    sesion.espera=null;return ofrecer('studio_editar',{mid:m.id,rid:registro.id,datos:{...registro.datos,...values}},`Actualizar registro de «${m.nombre}»: ${JSON.stringify(values).slice(0,420)}.`);
   }
   if(!/\b(supermercado|compra|saldo|tarea|gasto|modulo|modulo[s]?|lista)\b/.test(s))return {needsModel:true,reply:'No reconocí los campos. Podés escribir «Campo: valor» o elegir otra acción del módulo.',source:'modulos'};
   sesion.espera=null;
  }
  // La edición de tareas también se pide desde el chat y exige confirmación.
  if(/\b(?:edita|editar|corrige|corregir|modifica|modificar|cambia|cambiar)\b.*\b(?:tarea|actividad)\b/.test(s)) {
   const id=Number(s.match(/(?:tarea|actividad)\s*#?(\d+)/)?.[1]);
   if(!Number.isSafeInteger(id)||id<1)return {reply:'¿Qué tarea querés editar? Decime «Editá tarea #3: nueva descripción».',source:'tareas'};
   const actual=tareasDB.buscarTarea(id);if(!actual)return {reply:'Esa tarea no existe. Consultá las tareas y elegí su número.',source:'tareas'};
   const nueva=raw.match(/(?:tarea|actividad)\s*#?\d+\s*[:=]\s*(.{1,200})$/i)?.[1];
   if(!nueva)return {reply:`La tarea #${id} dice «${actual.descripcion}». Escribí «Editá tarea #${id}: nueva descripción».`,source:'tareas'};
   return ofrecer('editar_tarea',{id,descripcion:campoTexto(nueva),fecha:null},`Actualizar descripción de la tarea #${id} a «${campoTexto(nueva)}». La fecha actual no se modifica.`);
  }

  // Lugares: se autorizan de forma conversacional, sin leer sensores Android.
  if(/^(?:configura|configurar|guarda|guardar|registra|registrar|crea|crear)\s+(?:un\s+)?lugar\s*[: ]/i.test(s)){
   const x=raw.replace(/^(?:emma[, ]*)?(?:configur[aá]|guardar?|registr[aá]|cre[aá])\s+(?:un\s+)?lugar\s*:?\s*/i,'').split(/\s*;\s*/);
   const nombre=campoTexto(x[0]);const mensaje=x.find(z=>/^mensaje\s*:/i.test(z))?.replace(/^mensaje\s*:/i,'').trim()||'';
   const url=x.find(z=>/^(?:enlace|playlist|url)\s*:/i.test(z))?.replace(/^(?:enlace|playlist|url)\s*:/i,'').trim()||'';
   if(!nombre)return {reply:'Decime «Configurá lugar: Trabajo; mensaje: Bienvenido; enlace: https://...».',source:'lugares'};
   return ofrecer('lugar',{nombre,mensaje,url},`Guardar lugar «${nombre}»${url?' y enlace HTTPS':''}.`);
  }
  if(/\b(?:mostra|mostrame|ver|lista|listar|cuales|que)\b.*\b(?:mis\s+)?lugares\b/.test(s))return {reply:'Estos son tus lugares guardados.',view:{kind:'lugares_chat',items:studio.listarLugares()},source:'lugares'};

  // Habilidades tipo CRUD: la referencia al módulo debe estar presente o existir un contexto activo.
  if(/\b(?:modulos|modulo[s]? creados|habilidades creadas|mis modulos)\b/.test(s)&&/^(?:mostra|mostrar|mostrame|lista|listar|ver|cuales|que|tengo)/.test(s))return listarModulos();
  const esRegistro=/\b(?:registro[s]?|registros|datos del modulo|fichas?)\b/.test(s);
  if(esRegistro){
   const mod=resolverModulo(s);
   if(/\b(?:mostra|mostrar|mostrame|lista|listar|ver|consulta|consultar|cuales|que)\b/.test(s))return mod?verModulo(mod):listarModulos();
   if(/\b(?:agrega|agregar|anota|anotar|crea|crear|guarda|guardar|nuevo)\b/.test(s))return mod?pedirCampos(mod,'crear'):{reply:'¿En qué módulo querés agregarlo? Decime «agregá registro al módulo Libros».',source:'modulos'};
   if(/\b(?:edita|editar|cambia|cambiar|modifica|modificar|corrige|corregir)\b/.test(s))return mod?pedirCampos(mod,'editar',obtenerRegistro(mod,s).id):{reply:'Decime módulo y número de registro. Por ejemplo «editar registro #1 del módulo Libros».',source:'modulos'};
   if(/\b(?:archiva|archivar|quita|quitar|elimina|eliminar|borra|borrar)\b/.test(s)){
    if(!mod)return {reply:'¿De qué módulo y número de registro hablamos?',source:'modulos'};
    const r=obtenerRegistro(mod,s);return ofrecer('studio_archivar',{mid:mod.id,rid:r.id},`Archivar registro de «${mod.nombre}» (#${r.id.slice(0,8)}). No se elimina físicamente.`);
   }
  }

  const isShop=/\b(?:supermercado|super|compra(?:s)?|compras del mes|carrito|productos?|recogid[oa]s?|cotizaci[oó]n del real|reales|r\$|lista mensual)\b/.test(s)
    ||/\b(?:agrega|agregar|anota|anotar|anadi|anadir|sum[aá]|pone|pon[eé]|meti|agregue)\b.*\b(?:a (?:la|mi) lista)\b/.test(s)
    ||(vigente()&&sesion.ultima==='supermercado'&&/\b(?:agarre|agarr[eé]|recogi|recog[ií]|devolve|devolver|desmarca|desmarcar|agrega|anota|suma|pone|anadi|mete|falta|cuanto llevo|total|precio)\b/.test(s));
  if(!isShop)return null;
  if(/\b(?:tareas|lista de tareas|movimientos|finanzas|habilidad(?:es)?|saldo|historial de gastos|gastos registrados)\b/.test(s))return null;
  let lista=listaActual({mes:monthIn(s)});
  if(/\b(?:crear|crea|abrir|abri|inicia|iniciar|nueva)\b.*\b(?:lista|compra|supermercado)\b/.test(s)||/\b(?:lista|compra)\b.*\b(?:nuevo mes|este mes)\b/.test(s)){
   return verLista(supermercado.crearLista(monthIn(s)||currentMonth()),'Abrí la lista de supermercado.');
  }
  if(/\b(?:finaliza|finalizar|termina|terminar|cerr[aá]|cerrar)\b.*\b(?:compra|lista|supermercado)\b/.test(s)){
   if(!lista)return {reply:'No encuentro una compra abierta. Decime «creá lista de supermercado».',source:'supermercado'};
   if(!lista.items.length||!lista.totales.recogidos)return verLista(lista,'No puedo finalizar una compra vacía o sin productos recogidos. Agregá productos y marcá los que compraste.');
   if(!lista.lista.cambio_uyu_por_brl_micros||!lista.totales.recogido_uyu_centavos)return verLista(lista,'Antes de finalizar, configurá la cotización y un total mayor a cero.');
   const t=lista.totales;return ofrecer('finalizar',{id:lista.lista.id},`Finalizar compra ${lista.lista.periodo}: ${t.recogidos} recogidos, ${brl(t.recogido_brl_centavos)} (${t.recogido_uyu_centavos===null?'sin cotización':money(t.recogido_uyu_centavos)}). Se registrará un único gasto en Finanzas.`);
  }
  if(/\b(?:edita|editar|corrige|corregir|cambia|cambiar)\b.*\bproducto\b/.test(s)){
   if(!lista)return {reply:'Primero creá una lista.',source:'supermercado'};
   const id=s.match(/producto\s*#?(\d+)/)?.[1];
   const item=resolverItem(lista,id||'');
   const datos={};
   for(const part of raw.split(';')){
    const m=part.trim().match(/(?:^|:\s*)(nombre|cantidad|unidad|precio)\s*:\s*(.+)$/i);
    if(m)datos[{nombre:'nombre',cantidad:'cantidad',unidad:'unidad',precio:'precio_brl'}[m[1].toLowerCase()]]=m[2].trim();
   }
   if(!Object.keys(datos).length)return {reply:'Elegí los datos para corregir el producto.',source:'supermercado',view:{kind:'skill_form',action:require('./skill-catalog.json').find(g=>g.id==='supermercado').actions.find(a=>a.id==='compra_editar'),values:{id:String(item.id),nombre:item.nombre,cantidad:String(item.cantidad),unidad:item.unidad,precio:String(item.precio_brl??'')}}};
   return ofrecer('editar_item',{id:lista.lista.id,item:item.id,datos},`Corregir «${item.nombre}»: ${JSON.stringify(datos)}.`);
  }
  // Cotización 1 real = 8.25 pesos o "cambio 8,25" con contexto de supermercado.
  if(/\b(?:cambio|cotizacion|real vale|real a pesos|r\$\s*=|peso[s]?\s+por\s+real)\b/.test(s)){
   const m=s.match(/1\s*(?:r\$|real)\s*(?:=|son|vale|equivale a)\s*(\d+(?:[.,]\d{1,4})?)/)||s.match(/(?:cambio|cotizacion)[^0-9]{0,48}(\d+(?:[.,]\d{1,4})?)/)||s.match(/(?:real vale|r\$\s*=)\s*(\d+(?:[.,]\d{1,4})?)/);
   if(!m)return {reply:'¿Cuántos pesos uruguayos equivale 1 real? Por ejemplo: «Cambio del supermercado: 8,25».',source:'supermercado'};
   if(!lista)lista=supermercado.crearLista(currentMonth());return verLista(supermercado.fijarCambio(lista.lista.id,price(m[1])),'Guardé tu cambio de compra.');
  }
  // Consultas son lectura: no crean una lista nueva.
  if(/\b(?:mostrame|mostrar|ver|lista|listar|cuantos|cuanto|total|pendientes|recogidos|gastando|llevo gastado|gaste|que falta)\b/.test(s)&&!/\b(?:agrega|agregar|anota|anotar|edita|editar|precio|cambia|marcar|marca|recogi|agarre|devolve|devolver|elimina|eliminar|quita|quitar|borra|borrar|archiva|archivar)\b/.test(s)){
   return lista?verLista(lista,'Acá tenés el estado de tu compra.'):{reply:'No encuentro una lista todavía. Decime «creá lista del supermercado de este mes».',source:'supermercado'};
  }
  if(/\b(?:archiva|archivar|quita|quitar|elimina|eliminar|borra|borrar)\b/.test(s)){
   if(!lista)return {reply:'Todavía no hay productos.',source:'supermercado'};
   const m=s.match(/(?:archiva|archivar|quita|quitar|elimina|eliminar|borra|borrar)\s+(?:el\s+producto\s+)?(?:el\s+|la\s+)?(.+?)(?:\s+de\s+la\s+lista)?$/);
   if(!m)return {reply:'¿Qué producto querés archivar?',source:'supermercado'};
   const i=resolverItem(lista,m[1].replace(/\s+(?:del supermercado|de la compra|de la lista)$/,''));return ofrecer('archivar_item',{id:lista.lista.id,item:i.id},`Quitar «${i.nombre}» de la compra. Se conserva el registro archivado en SQLite.`);
  }
  // Precio del producto existente.
  if(/\b(?:precio|costo|salio|cost[oó]|pag[ué]|vale|valia)\b/.test(s)&&/(?:r\$|real(?:es)?|precio)/.test(s)){
   if(!lista)return {reply:'Primero creá la lista de supermercado.',source:'supermercado'};
   let m=s.match(/(?:precio (?:de|del) |(?:el |la )?)([\wáéíóúñ#][\wáéíóúñ# ]{0,80}?)\s+(?:sale|salio|cuesta|vale|es|a|de)\s*(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)\s*(?:r\$|reales?)?$/);
   if(!m)m=s.match(/(?:precio (?:de|del) )(.+?)\s*(?:a|es|de|=)\s*(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)\s*(?:reales?)?$/);
   if(m){const i=resolverItem(lista,m[1]);return verLista(supermercado.editar(lista.lista.id,i.id,{precio_brl:price(m[2])}),`Actualicé el precio de «${i.nombre}».`);}
  }
  // Recoger / devolver producto.
  if(/\b(?:agarre|agarro|recogi|recogido|recogida|marc[aá]|marcar|devolve|devolver|pendiente otra vez)\b/.test(s)){
   if(!lista)return {reply:'Todavía no hay productos. Decime «agregá arroz a mi lista de supermercado».',source:'supermercado'};
   const volver=/\b(?:devolve|devolver|pendiente otra vez|desmarcar|desmarca)\b/.test(s);
   let m=s.match(/(?:agarre|agarro|recogi|recogido|recogida|marc[aá]|marcar|devolve|devolver|desmarcar|desmarca)\s+(?:(?:como |el |la |producto )+)?(.+?)(?:\s+(?:como )?(?:recogido|pendiente))?$/);
   if(!m)return {reply:'Indicame el producto: «Ya agarré arroz» o «Devolvé el arroz a pendientes».',source:'supermercado'};
   let token=m[1].replace(/\s+(?:de|del)\s+(?:supermercado|lista|compra)$/,'');let i=resolverItem(lista,token);
   if(!volver&&i.precio_brl===null){sesion.esperaPrecio={listaId:lista.lista.id,itemId:i.id};return {reply:`Antes de marcar «${i.nombre}», ¿cuánto costó en R$? Podés responder simplemente «8,50 reales».`,source:'supermercado'};}
   return verLista(supermercado.marcar(lista.lista.id,i.id,!volver),volver?`«${i.nombre}» volvió a pendientes.`:`Marqué «${i.nombre}» como recogido.`);
  }
  // Alta de producto. No tomamos "anota un gasto" como producto.
  const add=s.match(/^(?:(?:por favor|quiero que)\s+)?(?:agrega|agregar|anota|anotar|anadi|anadir|suma|sumar|pone|poner|mete|meter)\s+(.+)$/);
  if(add && (/(?:producto|supermercado|lista|compra)/.test(s)||vigente()&&sesion.ultima==='supermercado')){
   if(!lista)lista=supermercado.crearLista(currentMonth());
   let v=add[1].replace(/\s+(?:a|en)\s+(?:la|mi)\s+(?:lista|compra|supermercado).*$/,'').replace(/^producto\s+/,'').trim();
   const priceMatch=v.match(/\s+(?:a|por|precio)\s+(?:r\$\s*)?(\d+(?:[.,]\d{1,2})?)\s*(?:r\$|reales?)?$/);
   let precio=null;if(priceMatch){precio=price(priceMatch[1]);v=v.slice(0,priceMatch.index).trim();}
   const palabras={un:'1',una:'1',uno:'1',dos:'2',tres:'3',cuatro:'4',cinco:'5',seis:'6',siete:'7',ocho:'8',nueve:'9',diez:'10'};
   v=v.replace(/^(un|una|uno|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s+/,(_,p)=>palabras[p]+' ');
   const q=v.match(/^(\d+(?:[.,]\d{1,3})?)\s*(unidades?|un|kg|kilos?|g|gramos?|l|litros?|ml|paquetes?)?\s+(.+)$/);
   const cantidad=q?q[1]:'1',unidad=q?({unidades:'un',unidad:'un',paquetes:'paquete',paquete:'paquete',kilo:'kg',kilos:'kg',gramo:'g',gramos:'g',litro:'l',litros:'l'}[q[2]]||q[2]||'un'):'un';
   const nombre=campoTexto(q?q[3]:v).replace(/^(?:de|el|la)\s+/,'');
   if(!nombre||nombre.length>160||/^(?:un |una )?producto(?: nuevo)?$/.test(nombre))return {reply:'Decime el producto, por ejemplo «Agregá 2 kg de arroz a la lista».',source:'supermercado'};
   return verLista(supermercado.agregar(lista.lista.id,{nombre,cantidad:price(cantidad),unidad,precio_brl:precio}),`Agregué «${nombre}» a la lista.`);
  }
  return {needsModel:true,reply:'¿Querés agregar, consultar, editar o marcar un producto? Decime cuál.',source:'supermercado'};
 }
 // Qwen solo traduce lenguaje ambiguo a una operación permitida. NUNCA ejecuta directamente.
 async function interpretarModelo(message){
  const schema={type:'object',additionalProperties:false,required:['accion','producto','cantidad','unidad','precio','cotizacion'],properties:{
   accion:{type:'string',enum:['consultar','agregar','precio','recoger','devolver','finalizar','cambio','desconocido']},
   producto:{type:'string'},cantidad:{type:'string'},unidad:{type:'string'},precio:{type:'string'},cotizacion:{type:'string'}
  }};
  try{
   const r=await fetch('http://127.0.0.1:11434/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:'qwen2.5:1.5b',stream:false,format:schema,messages:[
    {role:'system',content:'Sos un clasificador local para una lista de supermercado. Devuelve SOLO JSON válido. Si el usuario no pide claramente una operación, accion desconocido. No inventes producto, cantidad, precio ni cotización. Todas las cifras son cadenas; "" si faltan. Si pide varias operaciones, desconocido. No ejecutes nada. Acciones: consultar, agregar, precio, recoger, devolver, finalizar, cambio, desconocido.'},
    {role:'user',content:String(message).slice(0,600)}],options:{temperature:0,num_predict:130,num_ctx:1024}}),signal:AbortSignal.timeout(65000)});
   if(!r.ok)throw Error('Modelo local no disponible');
   const d=JSON.parse((await r.json()).message?.content||'{}');
   const p=campoTexto(d.producto).slice(0,160);
   const q=positive(d.cantidad)?price(d.cantidad):'1';
   const unit=['un','kg','g','l','ml','paquete'].includes(d.unidad)?d.unidad:'un';
   const value=positive(d.precio)?price(d.precio):null;
   const cot=positive(d.cotizacion)?price(d.cotizacion):null;
   let canonical=null;
   if(d.accion==='consultar')canonical='Mostrame la lista del supermercado';
   if(d.accion==='agregar'&&p)canonical=`Agregá ${q} ${unit} ${p}${value!==null?' a R$ '+value:''} a la lista`;
   if(d.accion==='precio'&&p&&value!==null)canonical=`Precio de ${p} a ${value} reales`;
   if(d.accion==='recoger'&&p)canonical=`Ya agarré ${p}`;
   if(d.accion==='devolver'&&p)canonical=`Devolvé ${p}`;
   if(d.accion==='cambio'&&cot!==null)canonical=`Cambio del supermercado: ${cot}`;
   if(d.accion==='finalizar')canonical='Finalizar compra del supermercado';
   if(!canonical)return {reply:'No identifiqué una acción clara. Por ejemplo: «agregá dos leches a la lista», «marcá el arroz recogido» o «mostrame la compra».',source:'supermercado'};
   if(d.accion==='consultar'||d.accion==='finalizar')return interpretar(canonical);
   return ofrecer('modelo',{mensaje:canonical},`Interpreté que querés: ${canonical}. Voy a usar la función local correspondiente, sin inventar datos.`);
  }catch(e){return {reply:'No pude interpretar esa frase con Qwen ahora. Probá con «agregá 2 leches a la lista» o «mostrame el supermercado». Las funciones directas siguen disponibles.',source:'supermercado'};}
 }
 function ejecutar(id,datos){
  if(ocupado()||publico())return {reply:'Confirmá o cancelá primero la operación pendiente.',pending:publico(),source:'supermercado'};
  let lista=listaActual();
  if(id==='compra_crear')return verLista(supermercado.crearLista(currentMonth()),'Abrí la lista de supermercado.');
  if(id==='compra_listar')return lista?verLista(lista):{reply:'Todavía no hay una lista. Creá una para empezar.',source:'supermercado'};
  if(!lista)throw Error('Primero creá una lista de supermercado.');
  const listId=lista.lista.id;
  if(id==='compra_agregar')return verLista(supermercado.agregar(listId,{nombre:datos.producto,cantidad:datos.cantidad,unidad:datos.unidad,precio_brl:datos.precio}),'Producto agregado.');
  if(id==='compra_cambio')return verLista(supermercado.fijarCambio(listId,datos.cotizacion),'Cotización actualizada.');
  if(id==='compra_editar'){
   const item=resolverItem(lista,datos.id);
   // Validación completa sin escritura; el servicio vuelve a validar al confirmar.
   if(!datos.nombre.trim()||datos.nombre.length>160||!positive(datos.cantidad)||Number(price(datos.cantidad))<=0||!positive(datos.precio)||!['un','kg','g','l','ml','paquete'].includes(datos.unidad))throw Error('Revisá nombre, cantidad, unidad y precio del producto.');
   return ofrecer('editar_item',{id:listId,item:item.id,datos:{nombre:datos.nombre,cantidad:datos.cantidad,unidad:datos.unidad,precio_brl:datos.precio}},`Corregir «${item.nombre}»: ${datos.nombre}, ${datos.cantidad} ${datos.unidad}, R$ ${datos.precio}.`);
  }
  if(id==='compra_eliminar'){const item=resolverItem(lista,datos.id);return ofrecer('archivar_item',{id:listId,item:item.id},`Quitar «${item.nombre}» de la lista.`);}
  if(id==='compra_recoger'||id==='compra_devolver')return verLista(supermercado.marcar(listId,Number(datos.id),id==='compra_recoger'),'Estado del producto actualizado.');
  if(id==='compra_finalizar'){
   const t=lista.totales;if(!t.recogidos||!t.recogido_uyu_centavos||t.recogido_uyu_centavos<=0)return verLista(lista,'No puedo finalizar una compra vacía, sin productos recogidos o sin total válido.');
   return ofrecer('finalizar',{id:listId},`Finalizar la compra con ${t.recogidos} productos recogidos por ${money(t.recogido_uyu_centavos)}. Se registrará un único gasto.`);
  }
  throw Error('Acción de supermercado desconocida.');
 }
 return {interpretar,interpretarModelo,publico,accion,ejecutar,cancelarEntrada(){sesion.espera=null;sesion.esperaPrecio=null;}};
}
module.exports={crearChatHabilidades,norm};
