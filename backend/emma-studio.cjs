'use strict';
// EMMA Studio: CRUD declarativo, frases aprendidas y lugares indicados por el usuario.
// No ejecuta código generado por IA ni lee ubicación real ni notificaciones.
const { randomUUID } = require('node:crypto');
const Database = require('./sqlite-android.cjs');
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[¿?¡!.,;:«»"']/g,' ').replace(/\s+/g, ' ').trim().replace(/^emma\s+/, '');
const text = (v,max=160) => typeof v === 'string' ? v.trim().slice(0,max+1) : '';
const safeId = s => /^[a-z][a-z0-9_]{2,39}$/.test(s);
const TYPES = ['texto','numero','fecha','si_no'];
const ALLOWED_ACTIONS = Object.freeze({
  registrar_habilidad:'Registrar una habilidad pendiente', consultar_tareas:'Consultar tareas',
  crear_tarea:'Crear una tarea', consultar_saldo:'Consultar saldo', consultar_movimientos:'Consultar movimientos',
  consultar_habilidades:'Consultar habilidades', completar_tarea:'Completar tarea (requiere número)',
  supermercado_ver:'Consultar la compra del supermercado', supermercado_agregar:'Agregar producto al supermercado',
  supermercado_recoger:'Marcar producto recogido', supermercado_finalizar:'Finalizar compra (con confirmación)',
  modulos_listar:'Consultar módulos creados', modulos_registro:'Agregar registro a un módulo',
  lugares_listar:'Consultar lugares guardados'
});
function camposValidos(input) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 12) throw Error('Elegí entre 1 y 12 campos.');
  const seen = new Set();
  return input.map(c => {
    const nombre = text(c?.nombre,48);
    const tipo = c?.tipo;
    const key = norm(nombre).replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'').slice(0,40);
    if (nombre.length < 2 || nombre.length > 48 || !safeId(key) || seen.has(key) || !TYPES.includes(tipo)) throw Error('Nombre de campo repetido o inválido.');
    seen.add(key);
    return {key,nombre,tipo,obligatorio: Boolean(c.obligatorio)};
  });
}
function datosValidos(campos, values) {
  if (!values || typeof values !== 'object' || Array.isArray(values)) throw Error('Los datos deben ser un objeto.');
  if (Object.keys(values).some(k => !campos.some(c => c.key === k))) throw Error('El registro tiene un campo desconocido.');
  const result = {};
  for (const field of campos) {
    const raw = values[field.key];
    let v = raw === undefined || raw === null ? '' : raw;
    if (field.tipo === 'si_no') v = v === true || v === 'true';
    else if (field.tipo === 'numero' && v !== '') { v = Number(v); if (!Number.isFinite(v) || Math.abs(v) > 1e12) throw Error(`Valor inválido en ${field.nombre}`); }
    else { v= String(v).trim(); if (v.length > 1000) throw Error('Texto demasiado largo'); }
    if (field.tipo === 'fecha' && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw Error(`Fecha inválida en ${field.nombre}`);
    if (field.obligatorio && (v === '' || v === null)) throw Error(`Falta ${field.nombre}`);
    result[field.key] = v;
  }
  return result;
}
function crearStudio({dbPath, skills, taskDb, now=()=>Date.now(), ocupado=()=>false}) {
  const db=new Database(dbPath,{timeout:5000});
  db.pragma('journal_mode = WAL');
  db.exec(`
CREATE TABLE IF NOT EXISTS emma_studio_modulos (
 id TEXT PRIMARY KEY, nombre TEXT NOT NULL, descripcion TEXT NOT NULL DEFAULT '', campos_json TEXT NOT NULL,
 creado_en TEXT NOT NULL DEFAULT (datetime('now')),
 activo INTEGER NOT NULL DEFAULT 1 CHECK(activo IN (0,1)));
CREATE TABLE IF NOT EXISTS emma_studio_registros (
 id TEXT PRIMARY KEY, modulo_id TEXT NOT NULL, datos_json TEXT NOT NULL,
 creado_en TEXT NOT NULL DEFAULT (datetime('now')), actualizado_en TEXT NOT NULL DEFAULT (datetime('now')),
 archivado INTEGER NOT NULL DEFAULT 0 CHECK(archivado IN (0,1)),
 FOREIGN KEY(modulo_id) REFERENCES emma_studio_modulos(id));
CREATE INDEX IF NOT EXISTS idx_emma_studio_registros ON emma_studio_registros(modulo_id,archivado,creado_en);
CREATE TABLE IF NOT EXISTS emma_studio_frases (
 frase TEXT PRIMARY KEY, accion TEXT NOT NULL, creado_en TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS emma_studio_lugares (
 id TEXT PRIMARY KEY, nombre TEXT NOT NULL, mensaje TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '',
 creado_en TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS emma_studio_auditoria (
 id INTEGER PRIMARY KEY AUTOINCREMENT, origen TEXT NOT NULL, operacion TEXT NOT NULL,
 registro_id TEXT NOT NULL, anterior_json TEXT NOT NULL DEFAULT '',
 nuevo_json TEXT NOT NULL DEFAULT '', fecha TEXT NOT NULL DEFAULT (datetime('now')));
`);
  const stmt=(q)=>db.prepare(q);
  let draft=null;
  const publico=()=>draft && now()<draft.expira ? {
    id:draft.id, tipo:'studio', etapa:'confirmar', permiteCorregir:false, resumen:draft.resumen
  } : (draft=null);
  function auditar(origen,operacion,id,antes='',despues=''){
    stmt('INSERT INTO emma_studio_auditoria(origen,operacion,registro_id,anterior_json,nuevo_json) VALUES(?,?,?,?,?)').run(origen,operacion,id,JSON.stringify(antes),JSON.stringify(despues));
  }
  function confirmar(id,accion){
    if (!publico() || draft.id!==id) return {error:true,reply:'La propuesta ya expiró.'};
    if (accion==='cancelar') {draft=null;return {reply:'De acuerdo. No guardé ese cambio.'};}
    if (accion!=='confirmar') return {error:true,reply:'Elegí Confirmar o Cancelar.'};
    const d=draft; draft=null;
    if (d.kind==='frase') {
      stmt('INSERT OR REPLACE INTO emma_studio_frases(frase,accion) VALUES(?,?)').run(d.frase,d.accion);
      auditar('frases','enseñar',d.frase,'',d.accion);
      return {reply:`Aprendí «${d.frase}» para ${ALLOWED_ACTIONS[d.accion]}. Voy a seguir pidiendo confirmación en acciones que modifican datos.`};
    }
    if(d.kind==='modulo'){
      const idModulo=randomUUID();
      stmt('INSERT INTO emma_studio_modulos(id,nombre,descripcion,campos_json) VALUES(?,?,?,?)').run(idModulo,d.nombre,d.descripcion,JSON.stringify(d.campos));
      auditar('modulos','crear',idModulo,'',{nombre:d.nombre,campos:d.campos});
      return {reply:`Creé el módulo «${d.nombre}». Ya tiene formularios y operaciones CRUD en Estudio de habilidades. No instalé código ni permisos nuevos.`};
    }
    return {error:true,reply:'Propuesta inválida.'};
  }
  function oferta(kind,payload,resumen) {
    if(ocupado()) return {reply:"Primero confirmá o cancelá la operación pendiente antes de enseñar o crear módulos.",pending:null};
    if(publico()) return {reply:'Hay una operación de EMMA Studio sin confirmar. Terminá o cancelala primero.',pending:publico()};
    draft={id:randomUUID(),kind,...payload,resumen,expira:now()+20*60000};
    return {reply:resumen+' ¿Confirmás?',pending:publico(),source:'studio'};
  }
  function enseñar(frase,accion){
    const f=norm(frase);
    if(f.length<4||f.length>120||/\b(nunca|no|sin|cancelar|ignorar|borrar|eliminar)\b/.test(f)) throw Error('Usá una frase positiva, específica (4-120 caracteres).');
    if(!ALLOWED_ACTIONS[accion]) throw Error('Acción desconocida.');
    return oferta('frase',{frase:f,accion},`Enseñar «${f}» como «${ALLOWED_ACTIONS[accion]}».`);
  }
  function proponerModulo(nombre,campos,descripcion=''){
    const n=text(nombre,80), d=text(descripcion,250);
    if(n.length<3||n.length>80)throw Error('Nombre de módulo inválido.');
    const clean=camposValidos(campos);
    return oferta('modulo',{nombre:n,descripcion:d,campos:clean},`Crear el módulo «${n}» con ${clean.length} campos y CRUD local.`);
  }
  function listarModulos() {return stmt('SELECT id,nombre,descripcion,campos_json,creado_en FROM emma_studio_modulos WHERE activo=1 ORDER BY creado_en DESC').all().map(x=>({...x,campos:JSON.parse(x.campos_json),campos_json:undefined}));}
  function modulo(id){ const m=stmt('SELECT * FROM emma_studio_modulos WHERE id=? AND activo=1').get(id); if(!m)throw Error('El módulo no existe.');return {...m,campos:JSON.parse(m.campos_json)}; }
  function registros(id){ modulo(id);return stmt('SELECT id,datos_json,creado_en,actualizado_en FROM emma_studio_registros WHERE modulo_id=? AND archivado=0 ORDER BY creado_en DESC LIMIT 500').all(id).map(r=>({...r,datos:JSON.parse(r.datos_json),datos_json:undefined})); }
  function validarRelaciones(campos,values) {
    for(const f of campos.filter(c=>c.refModule)) {
      const recordId=String(values[f.key]||'').trim();
      if(recordId && !stmt('SELECT 1 FROM emma_studio_registros WHERE id=? AND modulo_id=? AND archivado=0').get(recordId,f.refModule))
        throw Error(`La referencia ${f.nombre} no corresponde a un registro existente. Consultá el módulo relacionado para obtener el ID.`);
    }
  }
  const nuevoRegistro=db.transaction((id,datos)=>{const m=modulo(id),safe=datosValidos(m.campos,datos);validarRelaciones(m.campos,safe);const rid=randomUUID();stmt('INSERT INTO emma_studio_registros(id,modulo_id,datos_json) VALUES(?,?,?)').run(rid,id,JSON.stringify(safe));auditar('registros','crear',rid,'',safe);return {id:rid,datos:safe};});
  const cambiarRegistro=db.transaction((id,rid,datos)=>{const m=modulo(id),p=stmt('SELECT * FROM emma_studio_registros WHERE id=? AND modulo_id=? AND archivado=0').get(rid,id);if(!p)throw Error('Registro inexistente');const safe=datosValidos(m.campos,datos);validarRelaciones(m.campos,safe);stmt("UPDATE emma_studio_registros SET datos_json=?,actualizado_en=datetime('now') WHERE id=?").run(JSON.stringify(safe),rid);auditar('registros','editar',rid,JSON.parse(p.datos_json),safe);return {id:rid,datos:safe};});
  const archivarRegistro=db.transaction((id,rid)=>{modulo(id);const p=stmt('SELECT * FROM emma_studio_registros WHERE id=? AND modulo_id=? AND archivado=0').get(rid,id);if(!p)throw Error('Registro inexistente');
    // Proteger integridad de relaciones de un MER: no archivar un padre referenciado.
    for(const related of listarModulos())for(const field of related.campos.filter(c=>c.refModule===id)){
      const dependent=stmt(`SELECT id FROM emma_studio_registros WHERE modulo_id=? AND archivado=0 AND json_extract(datos_json,?)=? LIMIT 1`).get(related.id,'$.'+field.key,rid);
      if(dependent)throw Error('Este registro está referenciado desde «'+related.nombre+'». Desvinculá primero los registros dependientes.');
    }
    stmt('UPDATE emma_studio_registros SET archivado=1 WHERE id=?').run(rid);auditar('registros','archivar',rid,JSON.parse(p.datos_json),'');return {ok:true};});
  function editarTarea(id,descripcion,fecha){
   const num=Number(id),d=text(descripcion,200);
   if(!Number.isSafeInteger(num)||num<1||!d||d.length>200)throw Error('Número o descripción de tarea inválido.');
   const actual=stmt('SELECT id,descripcion,fecha_limite,estado FROM tareas WHERE id=?').get(num);
   if(!actual)throw Error('La tarea no existe.');
   // Fecha null significa conservar el valor anterior; nunca borrarla por accidente.
   const next={descripcion:d,fecha_limite:fecha===null?actual.fecha_limite:fecha};
   const tx=db.transaction(()=>{stmt('UPDATE tareas SET descripcion=?,fecha_limite=? WHERE id=?').run(next.descripcion,next.fecha_limite,num);auditar('tareas','editar',String(num),actual,next);});tx();return {ok:true};
  }
  function frases(){return stmt('SELECT frase,accion,creado_en FROM emma_studio_frases ORDER BY creado_en DESC LIMIT 200').all();}
  function resolverFrase(message){const normalized=norm(message);const all=frases();const direct=all.find(x=>x.frase===normalized);if(direct)return {accion:direct.accion,detalle:''};
    for(const f of all){if(normalized.startsWith(f.frase+' ')){ const extra=text(String(message).slice(f.frase.length).replace(/^\s*[:,-]?\s*/,''),160);return {accion:f.accion,detalle:extra};}}return null;}
  function lugarNombre(n){return norm(n).replace(/^(?:el|la)\s+/,'').slice(0,60);}
  function validarUrl(s){const u=text(s,500); if(!u) return '';let p;try{p=new URL(u);}catch{throw Error('Usá un enlace completo https://');}if(p.protocol!=='https:'||p.username||p.password)throw Error('Solo admitimos enlaces HTTPS sin credenciales.');return u;}
  function listarLugares(){return stmt('SELECT id,nombre,mensaje,url FROM emma_studio_lugares ORDER BY nombre').all();}
  function guardarLugar(data){const nombre=text(data.nombre,60);if(nombre.length<3||nombre.length>60)throw Error('Nombre de lugar inválido.');const id=lugarNombre(nombre);const mensaje=text(data.mensaje,220),url=validarUrl(data.url);stmt('INSERT INTO emma_studio_lugares(id,nombre,mensaje,url) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET nombre=excluded.nombre,mensaje=excluded.mensaje,url=excluded.url').run(id,nombre,mensaje,url);auditar('lugares','guardar',id,'',{nombre,mensaje,url});return {id,nombre,mensaje,url};}
  function borrarLugar(id){const x=stmt('SELECT * FROM emma_studio_lugares WHERE id=?').get(id);if(!x)return {ok:false};stmt('DELETE FROM emma_studio_lugares WHERE id=?').run(id);auditar('lugares','eliminar',id,x,'');return {ok:true};}
  function llegada(message){const s=norm(message);const m=s.match(/^(?:ya\s+)?(?:llegue|estoy|acabo de llegar)\s+(?:a\s+|al\s+|en\s+|a la\s+)?(.+)$/);if(!m)return null;const id=lugarNombre(m[1]);const l=stmt('SELECT * FROM emma_studio_lugares WHERE id=?').get(id);if(!l)return null;return {reply:(l.mensaje||`¡Qué bueno! Registré que me avisaste tu llegada a ${l.nombre}.`)+(l.url?' Podés abrir tu enlace desde el botón de abajo.':''),link:l.url?{url:l.url,label:'Abrir enlace de '+l.nombre}:null,source:'lugar'};}
  function chatEnseñar(message){
    const m=String(message).match(/(?:emma[,\s]*)?(?:aprend[eé]|record[aá]|enseñ[aá]te|cuando diga)\s+(?:que\s+)?[«"']([^»"']{4,120})[»"']\s+(?:significa|es|quiero que|para)\s+(.+)/i);
    if(!m)return null;const s=norm(m[2]);
    const accion=/supermercado|lista de compras|carrito/.test(s)
      ? (/agreg|anot|sum|meter|poner/.test(s)?'supermercado_agregar':/recog|agarr|marcar/.test(s)?'supermercado_recoger':/finaliz|termin|cerrar/.test(s)?'supermercado_finalizar':'supermercado_ver')
      : /(?:ver|consultar|listar|mostr).*modulos/.test(s)?'modulos_listar'
      : /(?:agregar|crear|guardar).*registro/.test(s)?'modulos_registro'
      : /(?:ver|consultar|listar).*lugares/.test(s)?'lugares_listar'
      : /(?:ver|consultar|listar).*habilidad/.test(s)?'consultar_habilidades'
      : /habilidad|funcionalidad|capacidad|funcion para despues/.test(s)?'registrar_habilidad'
      : /saldo/.test(s)?'consultar_saldo':/movimientos/.test(s)?'consultar_movimientos'
      : /terminad|completad/.test(s)?'completar_tarea'
      : /consultar.*tarea|ver.*tarea|pendientes/.test(s)?'consultar_tareas'
      : /crear.*tarea|anotar.*tarea/.test(s)?'crear_tarea':null;
    if(!accion)return {reply:'Reconocí la frase, pero necesito que me digas una habilidad existente (tareas, finanzas, supermercado, módulos, lugares o habilidades pendientes).',source:'studio'};
    return enseñar(m[1],accion);
  }
  function interpretarChat(message){
    if(publico()){
      const s=norm(message);
      if(/^(confirmar|si|dale|de acuerdo)$/.test(s)) return {...confirmar(draft.id,'confirmar'),pending:null,source:'studio'};
      if(/^(cancelar|no|mejor no)$/.test(s)) return {...confirmar(draft.id,'cancelar'),pending:null,source:'studio'};
      return {reply:'Tenés una propuesta del Estudio pendiente. Confirmala o cancelala antes de seguir.',pending:publico(),source:'studio'};
    }
    const enseñarChat=chatEnseñar(message);if(enseñarChat)return enseñarChat;
    const lugar=llegada(message);if(lugar)return lugar;
    const m=String(message).match(/^(?:emma[,\s]*)?(?:cre[aá]|arm[aá]|gener[aá]|constru[ií]|quiero)\s+(?:un\s+)?(?:m[oó]dulo|habilidad|funcionalidad)\s+(?:para\s+)?(?:registrar\s+|guardar\s+)?(.+)$/i);
    if(m && !/\b(externa|youtube|spotify|whatsapp|correo|notificaciones|gps|bluetooth)\b/i.test(m[1])) {
      const nombre=text(m[1].replace(/[.!?]+$/,''),80);
      return proponerModulo(nombre,[{nombre:'Nombre',tipo:'texto',obligatorio:true},{nombre:'Notas',tipo:'texto'}], 'Módulo de datos creado desde conversación, editable en Estudio de habilidades.');
    }
    const x=resolverFrase(message);if(!x)return null;
    if(x.accion==='supermercado_ver')return {reply:'Voy a consultar tu compra.',redirect:'Mostrame la lista del supermercado',source:'aprendida'};
    if(x.accion==='supermercado_agregar')return {reply:'Voy a agregar ese producto.',redirect:x.detalle?'Agregá '+x.detalle+' a la lista':'Agregá un producto a la lista',source:'aprendida'};
    if(x.accion==='supermercado_recoger')return {reply:'Voy a consultar ese producto.',redirect:x.detalle?'Ya agarré '+x.detalle:'Mostrame mi supermercado',source:'aprendida'};
    if(x.accion==='supermercado_finalizar')return {reply:'Voy a preparar el cierre.',redirect:'Finalizar compra del supermercado',source:'aprendida'};
    if(x.accion==='modulos_listar')return {reply:'Voy a mostrar tus módulos.',redirect:'Mostrame mis módulos',source:'aprendida'};
    if(x.accion==='modulos_registro')return {reply:'Voy a abrir el formulario conversacional.',redirect:'Agregá un registro al módulo '+x.detalle,source:'aprendida'};
    if(x.accion==='lugares_listar')return {reply:'Voy a mostrar tus lugares.',redirect:'Mostrame mis lugares',source:'aprendida'};
    if(x.accion==='registrar_habilidad') {
      if(!x.detalle)return {reply:'¿Qué habilidad futura querés anotar? Podés escribir la frase aprendida seguida de dos puntos y una descripción.',source:'studio'};
      return {reply:skills.proponer(x.detalle,false),pending:skills.publico(),source:'habilidades'};
    }
    if(x.accion==='consultar_habilidades')return {reply:skills.informe('listar habilidades'),source:'studio'};
    if(x.accion==='consultar_tareas')return {reply:'Usá «Mostrame mis tareas pendientes» para abrir el listado de EMMA.',source:'studio',redirect:'Mostrame mis tareas pendientes'};
    if(x.accion==='consultar_saldo')return {reply:'Usá «¿Cuál es mi saldo?» para consultar la función.',source:'studio',redirect:'¿Cuál es mi saldo?'};
    if(x.accion==='consultar_movimientos')return {reply:'Usá «Mostrame mis movimientos» para consultar los registros.',source:'studio',redirect:'Mostrame mis movimientos'};
    if(x.accion==='crear_tarea')return {reply:'Usá «Crear una tarea» para iniciar un borrador.',source:'studio',redirect:'Crear una tarea'};
    return {reply:'Indicame el número de tarea a completar con el comando «completá la tarea 3».',source:'studio'};
  }
  async function sugerirEsquema(idea){
    const frase=text(idea,240);
    if(frase.length<8||frase.length>240)throw Error('Explicá la funcionalidad en 8 a 240 caracteres.');
    const schema={type:'object',additionalProperties:false,required:['nombre','descripcion','campos'],properties:{nombre:{type:'string'},descripcion:{type:'string'},campos:{type:'array',minItems:1,maxItems:8,items:{type:'object',additionalProperties:false,required:['nombre','tipo','obligatorio'],properties:{nombre:{type:'string'},tipo:{type:'string',enum:TYPES},obligatorio:{type:'boolean'}}}}}};
    const prompt='Proponé ÚNICAMENTE un módulo de datos local y sus campos para esta solicitud. No código, permisos, enlaces ni integraciones. Si requiere integración externa, proponé solo el registro manual de los datos. JSON en español. Solicitud: '+frase;
    const response=await fetch('http://127.0.0.1:11434/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:'qwen2.5:1.5b',stream:false,format:schema,messages:[{role:'system',content:'Sos un diseñador de formularios locales seguros. Proponé campos texto, numero, fecha, si_no. Evitá datos sensibles salvo que sean imprescindibles. Respuesta JSON.'},{role:'user',content:prompt}],options:{temperature:0,num_predict:260}}),signal:AbortSignal.timeout(80000)});
    if(!response.ok)throw Error('Qwen no está disponible. Podés crear el módulo manualmente.');
    const body=await response.json();let parsed;try{parsed=JSON.parse(body?.message?.content||'');}catch{throw Error('Qwen no propuso un esquema válido. Probá manualmente.');}
    const nombre=text(parsed.nombre,80),descripcion=text(parsed.descripcion,250),campos=camposValidos(parsed.campos);
    if(nombre.length<3||nombre.length>80)throw Error('Qwen devolvió un nombre inválido.');
    return {nombre,descripcion,campos,nota:'Borrador propuesto por Qwen. Revisalo antes de confirmarlo: no se ha creado ninguna función.'};
  }
  function register(app){
    const respond=(res,fn)=>{try{return res.json(fn());}catch(e){return res.status(400).json({error:e.message});}};
    app.post('/api/studio/suggest',async(req,r)=>{try{return r.json(await sugerirEsquema(req.body?.idea));}catch(e){return r.status(400).json({error:e.message});}});
    app.get('/api/studio/modules',(_,r)=>respond(r,()=>({items:listarModulos()})));
    app.post('/api/studio/modules/propose',(req,r)=>respond(r,()=>proponerModulo(req.body?.nombre,req.body?.campos,req.body?.descripcion)));
    app.get('/api/studio/modules/:id/records',(req,r)=>respond(r,()=>({items:registros(req.params.id)})));
    app.post('/api/studio/modules/:id/records',(req,r)=>respond(r,()=>nuevoRegistro(req.params.id,req.body?.datos)));
    app.put('/api/studio/modules/:id/records/:rid',(req,r)=>respond(r,()=>cambiarRegistro(req.params.id,req.params.rid,req.body?.datos)));
    app.delete('/api/studio/modules/:id/records/:rid',(req,r)=>respond(r,()=>archivarRegistro(req.params.id,req.params.rid)));
    app.get('/api/studio/phrases',(_,r)=>respond(r,()=>({items:frases(),actions:ALLOWED_ACTIONS})));
    app.post('/api/studio/phrases/propose',(req,r)=>respond(r,()=>enseñar(req.body?.frase,req.body?.accion)));
    app.get('/api/studio/places',(_,r)=>respond(r,()=>({items:listarLugares()})));
    app.post('/api/studio/places',(req,r)=>respond(r,()=>guardarLugar(req.body||{})));
    app.delete('/api/studio/places/:id',(req,r)=>respond(r,()=>borrarLugar(req.params.id)));
    app.get('/api/studio/tasks',(_,r)=>respond(r,()=>({items:stmt('SELECT id,descripcion,fecha_limite,estado FROM tareas ORDER BY id DESC LIMIT 500').all()})));
    app.put('/api/studio/tasks/:id',(req,r)=>respond(r,()=>{
      if(ocupado() || publico())throw Error('Terminá la operación pendiente antes de editar tareas.');
      const id=Number(req.params.id),d=text(req.body?.descripcion,200),fecha=req.body?.fecha_limite;
      if(!Number.isSafeInteger(id)||id<1||d.length<1||d.length>200||!(fecha===null||fecha===''||/^\d{4}-\d{2}-\d{2}$/.test(String(fecha))))throw Error('Descripción o fecha inválida.');
      const actual=stmt('SELECT id,descripcion,fecha_limite,estado FROM tareas WHERE id=?').get(id);if(!actual)throw Error('Tarea inexistente.');
      const next={descripcion:d,fecha_limite:fecha||null};
      const update=db.transaction(()=>{stmt('UPDATE tareas SET descripcion=?,fecha_limite=? WHERE id=?').run(next.descripcion,next.fecha_limite,id);auditar('tareas','editar',String(id),actual,next)});update();return {ok:true};
    }));
    app.get('/api/studio/movements',(_,r)=>respond(r,()=>({items:stmt('SELECT id,tipo,monto_centavos,categoria,descripcion,fecha FROM movimientos ORDER BY id DESC LIMIT 200').all(),readonly:true})));
  }
  return {register,publico,accion:confirmar,interpretarChat,proponerModulo,resolverFrase,listarModulos,registros,nuevoRegistro,cambiarRegistro,archivarRegistro,listarLugares,guardarLugar,editarTarea,db};
}
module.exports={crearStudio,norm,camposValidos,datosValidos};
