'use strict';
// Música y contextos declarativos para EMMA. Las reglas no ejecutan código ni abren URLs sin gesto del usuario.
const {randomUUID} = require('node:crypto');
const Database=require('./sqlite-android.cjs');
const norm=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[¿?!¡.,;]/g,' ').replace(/\s+/g,' ').trim().replace(/^emma\s+/, '');
const tidy=(s,n=120)=>String(s||'').trim().replace(/[.!?]+$/,'').slice(0,n);
const VALID_ACTIONS=Object.freeze({musica:'Escuchar música guardada',tareas:'Ver tareas pendientes',supermercado:'Consultar supermercado',saldo:'Consultar saldo',habilidades:'Ver habilidades pendientes',registrar_habilidad:'Registrar habilidad futura'});
const categoryAction=s=>/registrar\s+(?:una\s+)?habilidad|anotar\s+(?:una\s+)?habilidad|habilidad\s+pendiente/.test(s)?'registrar_habilidad':/m[uú]sic|playlist|canci[oó]n|tema/.test(s)?'musica':/tarea|pendiente|dej[eé] pendiente/.test(s)?'tareas':/supermercado|compra|carrito/.test(s)?'supermercado':/saldo|dinero/.test(s)?'saldo':/habilidades?/.test(s)?'habilidades':null;
function validarUrl(url){try{const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password||url.length>1000)throw 0;return u.href;}catch{throw Error('Usá un enlace HTTPS válido y sin credenciales.');}}
function crearContextoV5({dbPath, skills, tareasPendientes, consultaSaldo, consultaSupermercado}){
 const db=new Database(dbPath,{timeout:5000});db.pragma('journal_mode = WAL');
 db.exec(`CREATE TABLE IF NOT EXISTS emma_v5_musica (
 id TEXT PRIMARY KEY,nombre TEXT NOT NULL,url TEXT NOT NULL UNIQUE,creado_en TEXT NOT NULL DEFAULT (datetime('now')));
 CREATE TABLE IF NOT EXISTS emma_v5_contextos (
 id TEXT PRIMARY KEY,lugar TEXT NOT NULL,accion TEXT NOT NULL,modo TEXT NOT NULL DEFAULT 'sugerir',
 prioridad INTEGER NOT NULL DEFAULT 0,activo INTEGER NOT NULL DEFAULT 1,creado_en TEXT NOT NULL DEFAULT (datetime('now')),
 UNIQUE(lugar,accion));
 CREATE TABLE IF NOT EXISTS emma_v5_aliases (
 frase TEXT PRIMARY KEY,accion TEXT NOT NULL,creado_en TEXT NOT NULL DEFAULT (datetime('now')));
 CREATE TABLE IF NOT EXISTS emma_v5_uso (
 accion TEXT PRIMARY KEY,veces INTEGER NOT NULL DEFAULT 0,ultima_vez TEXT NOT NULL DEFAULT (datetime('now')));`);
 if(!db.pragma('table_info(emma_v5_contextos)').some(c=>c.name==='playlist_id'))
  db.exec('ALTER TABLE emma_v5_contextos ADD COLUMN playlist_id TEXT');
 const query=q=>db.prepare(q);let draft=null;let askSkill=false;let clarification=null;
 const publico=()=>draft&&Date.now()<draft.expira?{id:draft.id,tipo:'contexto_v5',etapa:'confirmar',resumen:draft.resumen,permiteCorregir:false}:(draft=null);
 function propuesta(kind,data,resumen,occupied){if(occupied)return {reply:'Confirmá o cancelá primero la operación pendiente.',source:'contexto'};if(publico())return {reply:'Primero confirmá o cancelá la propuesta anterior.',pending:publico(),source:'contexto'};draft={id:randomUUID(),expira:Date.now()+900000,kind,data,resumen};return {reply:resumen+' ¿Confirmás?',pending:publico(),source:'contexto'};}
 function confirmar(id,op){if(!publico()||id!==draft.id)return {error:true,reply:'Esa propuesta expiró.'};if(op==='cancelar'){draft=null;return {reply:'Entendido, no guardé cambios.'};}if(op!=='confirmar')return {error:true,reply:'Elegí confirmar o cancelar.'};const d=draft;draft=null;
  if(d.kind==='playlist') {query('INSERT INTO emma_v5_musica(id,nombre,url) VALUES(?,?,?) ON CONFLICT(url) DO UPDATE SET nombre=excluded.nombre').run(randomUUID(),d.data.nombre,d.data.url);return {reply:'Guardé la playlist «'+d.data.nombre+'» en tu biblioteca local de enlaces. El audio no se descargó.'};}
  if(d.kind==='regla'){query(`INSERT INTO emma_v5_contextos(id,lugar,accion,modo,prioridad,playlist_id) VALUES(?,?,?,?,?,?) ON CONFLICT(lugar,accion) DO UPDATE SET modo=excluded.modo,prioridad=excluded.prioridad,playlist_id=excluded.playlist_id,activo=1`).run(randomUUID(),d.data.lugar,d.data.accion,d.data.modo,d.data.prioridad,d.data.playlistId||null);return {reply:`Guardé la regla: al avisar que llegaste a «${d.data.lugar}», ${d.data.modo==='sugerir'?'sugerir':'mostrar'} ${VALID_ACTIONS[d.data.accion].toLowerCase()}. Podés agregar otras reglas para el mismo lugar.`};}
  if(d.kind==='alias'){query('INSERT INTO emma_v5_aliases(frase,accion) VALUES(?,?) ON CONFLICT(frase) DO UPDATE SET accion=excluded.accion').run(d.data.frase,d.data.accion);return {reply:`Aprendí que «${d.data.frase}» significa «${VALID_ACTIONS[d.data.accion]||d.data.accion}». Las operaciones seguirán requiriendo sus confirmaciones.`};}
  return {error:true,reply:'Propuesta desconocida.'};}
 const musica=()=>query('SELECT id,nombre,url FROM emma_v5_musica ORDER BY nombre COLLATE NOCASE LIMIT 150').all();
 const reglas=lugar=>query('SELECT id,lugar,accion,modo,prioridad,playlist_id FROM emma_v5_contextos WHERE lugar=? AND activo=1 ORDER BY prioridad DESC,creado_en DESC').all(lugar);
 const mapMusic=()=>({reply:'Tu biblioteca de música. Podés guardar varias playlists y también importar archivos de audio de tu teléfono; la reproducción necesita un toque tuyo.',source:'musica',view:{kind:'music_library',playlists:musica()}});
 function resolverAccion(action){if(action==='musica')return mapMusic();if(action==='tareas')return tareasPendientes();if(action==='supermercado')return consultaSupermercado();if(action==='saldo')return consultaSaldo();if(action==='habilidades')return {reply:skills.informe('listar habilidades pendientes'),source:'habilidades'};if(action==='registrar_habilidad'){askSkill=true;return {reply:'¿Qué habilidad futura querés registrar? Decime la descripción y te pediré confirmación.',source:'habilidades'};}return null;}
 function ejecutarContexto(lugar,accion,detail=''){
    let resp=resolverAccion(accion);
    if(accion==='tareas'&&/\bayer\b/.test(norm(detail))){
      // EMMA no dispone de snapshots históricos; no afirmar qué quedó pendiente ayer.
      resp={...tareasPendientes(),reply:'No tengo una fotografía histórica de tus pendientes de ayer. Te muestro los pendientes actuales; también puedo buscar tareas con fecha límite ayer.'};
    }
    if(accion==='musica'){
      const rule=reglas(lugar).find(r=>r.accion==='musica'),selected=musica().find(p=>p.id===rule?.playlist_id);
      if(selected)resp={...resp,reply:`Playlist preferida para ${lugar}: «${selected.nombre}». Tocá abrir para reproducirla. También están tus otras playlists.`,link:{url:selected.url,label:'Abrir '+selected.nombre},view:{kind:'music_library',playlists:[selected,...musica().filter(p=>p.id!==selected.id)]}};
    }
    return resp?{...resp,reply:`Llegaste a ${lugar}. ${resp.reply||''}`,source:'contexto'}:{reply:'Esa acción todavía no está disponible.',source:'contexto'};
  }
 function interceptar(frase,{ocupado=false}={}){
  const original=String(frase||'').trim(),s=norm(original);
  if(!s)return null;
  if(publico()&&/^(confirmar|si|s[ií]|cancelar|no)$/.test(s)){const p=publico();return {...confirmar(p.id,/^(confirmar|si|s[ií])$/.test(s)?'confirmar':'cancelar'),pending:publico(),source:'contexto'};}
  if(askSkill){askSkill=false;if(/^(cancelar|no|olvidalo)$/.test(s))return {reply:'Perfecto, no guardé ninguna habilidad.',source:'habilidades'};
   if(original.length>160)return {reply:'Describí la habilidad en menos de 160 caracteres.',source:'habilidades'};
   return {reply:skills.proponer(original,ocupado),pending:skills.publico(),source:'habilidades'};}
  // Prioridad a «anotá NUEVA habilidad»; antes se confundía con crear módulos.
  const nueva=original.match(/^(?:(?:emma)[,\s]*)?(?:anot[aá]|registr[aá]|guard[aá]|agreg[aá]|apunt[aá])\s+(?:(?:una|la)\s+)?(?:(?:nueva|otra)\s+)?(?:habilidad|funcionalidad|funci[oó]n)(?:\s+(?:nueva|pendiente|para despu[eé]s))?\s*[:\-]?\s*(.*)$/i);
  if(nueva){let desc=(nueva[1]||'').replace(/^que\s+/i,'').trim();if(!desc){askSkill=true;return {reply:'¿Qué habilidad querés anotar para implementar después? Describímela y te pediré confirmación.',source:'habilidades'};}return {reply:skills.proponer(desc,ocupado),pending:skills.publico(),source:'habilidades'};}
  const learn=original.match(/^(?:emma[,\s]*)?(?:aprend[eé]|enseñ[aá]te)\s+que\s+[«"']([^«»"']{4,100})[»"']\s+(?:significa|es|quiere decir|equivale a)\s+(.+)$/i);
  if(learn){const accion=categoryAction(norm(learn[2]));if(!accion)return {reply:'Puedo aprender equivalencias para música, tareas, supermercado, saldo o habilidades. Decime una de esas acciones.',source:'aprendizaje'};const fn=norm(learn[1]);if(/\b\d|\b(no|nunca|cancelar|eliminar|borrar)\b/.test(fn))return {reply:'No guardaré números ni negaciones como comandos aprendidos. Usá una expresión genérica.',source:'aprendizaje'};return propuesta('alias',{frase:fn,accion},`Aprender la frase «${fn}» como ${VALID_ACTIONS[accion]}`,ocupado);}
  const alias=query('SELECT frase,accion FROM emma_v5_aliases WHERE frase=?').get(s);
  if(alias)return resolverAccion(alias.accion);
  const prefix=query('SELECT frase,accion FROM emma_v5_aliases WHERE accion=? ORDER BY length(frase) DESC LIMIT 100').all('registrar_habilidad').find(x=>s.startsWith(x.frase+': '));
  if(prefix){const text=original.slice(original.indexOf(':')+1).trim();return {reply:skills.proponer(text,ocupado),pending:skills.publico(),source:'habilidades'};}
  const add=original.match(/^(?:(?:emma)[,\s]*)?(?:guard[aá]|agreg[aá]|anot[aá])\s+(?:(?:la|una|esta|mi)\s+)?playlist\s+(?:llamada\s+)?[«"']?([^:«»"']{2,80})[»"']?\s*:\s*(https:\/\/\S+)$/i);
  if(add){let url;try{url=validarUrl(add[2]);}catch(e){return {reply:e.message,source:'musica'};}return propuesta('playlist',{nombre:tidy(add[1],80),url},`Guardar «${tidy(add[1],80)}» en tu biblioteca`,ocupado);}
  if(/^(?:ver|mostrar|mostrame|listar|abrir|quiero ver|escuchar|poneme|quiero escuchar)\s+(?:(?:mi|mis)\s+|las?\s+)?(?:musica|playlists?|biblioteca de musica)(?:\s+guardada)?$/.test(s)||/^(?:guardar|importar|agregar)\s+(?:musica|audios?|canciones)\s+(?:local|del telefono|al telefono|en el celular)/.test(s))return mapMusic();
  const config=original.match(/^(?:emma[,\s]*)?cuando\s+(?:yo\s+)?(?:llegue|est[eé]|entre)\s+(?:a\s+|al\s+|a la\s+|en\s+)?([^,]+?),\s*(sugerime|mostrame|ofreceme|recomendame|abrime|poneme)\s+(.+)$/i);
  if(config){const action=categoryAction(norm(config[3]));if(!action)return {reply:'Para ese lugar puedo ofrecer música, tareas, supermercado, saldo o habilidades. ¿Cuál querés?',source:'contexto'};const place=norm(config[1]);if(place.length<2||place.length>60)return {reply:'Usá un nombre de lugar de 2 a 60 caracteres.',source:'contexto'};
   const modo=/^(sugerime|ofreceme|recomendame)$/i.test(config[2])?'sugerir':'mostrar';
   const playlistName=config[3].match(/playlist\s+(?:llamada\s+)?[«"']?(.+?)[»"']?$/i)?.[1]?.trim();
   const playlist=playlistName?musica().find(x=>norm(x.nombre)===norm(playlistName)):null;
   if(playlistName&&!playlist)return {reply:'No tengo guardada esa playlist. Primero decime «Guardá playlist Nombre: https://...».',source:'contexto'};
   return propuesta('regla',{lugar:place,accion:action,modo,prioridad:0,playlistId:playlist?.id||null},`Configurar «${place}» para ${modo} ${playlist?'la playlist '+playlist.nombre:VALID_ACTIONS[action].toLowerCase()}`,ocupado);}
  const simpleDefault=original.match(/^(?:emma[,\s]*)?(?:en|para|al llegar a|al llegar al)\s+(.+?),\s*(?:pon[eé]|marc[aá]|prioriz[aá]|dej[aá])\s+(?:como\s+)?(?:acci[oó]n\s+)?(?:por\s+)?defecto\s+(?:la\s+)?(?:opci[oó]n\s+de\s+)?(.+)$/i);
  if(simpleDefault){const action=categoryAction(norm(simpleDefault[2]));if(!action||action==='registrar_habilidad')return {reply:'Elegí música, tareas, supermercado, saldo o habilidades como opción preferida.',source:'contexto'};return propuesta('regla',{lugar:norm(simpleDefault[1]),accion:action,modo:'mostrar',prioridad:10},`Priorizar ${VALID_ACTIONS[action]} en «${norm(simpleDefault[1])}»`,ocupado);}
  const setDefault=original.match(/^al\s+llegar\s+(?:a\s+|al\s+|en\s+)?(.+?),?\s+(?:por defecto\s+)?(?:quiero|elegi|preferi|prioriza|pon)\s+(?:que\s+)?(?:se\s+)?(?:muestre|sugiera|priorice)?\s*(musica|tareas|supermercado|saldo|habilidades)\s+(?:por defecto)?$/i);
  if(setDefault){const action=categoryAction(norm(setDefault[2]));return propuesta('regla',{lugar:norm(setDefault[1]),accion:action,modo:'mostrar',prioridad:10},`Marcar ${VALID_ACTIONS[action]} como preferida al llegar a «${norm(setDefault[1])}»`,ocupado);}
  if(/^(?:que|cuales|mostrame|listar|ver)\s+(?:acciones|automatizaciones|reglas)\s+(?:tengo\s+)?(?:en|para|de)\s+(.+)$/.test(s)){
    const p=s.match(/(?:en|para|de)\s+(.+)$/)[1],items=reglas(p);return {reply:items.length?`Configuraste ${items.length} acción(es) para «${p}».`:`No hay reglas para «${p}».`,view:{kind:'context_rules',place:p,items},source:'contexto'};
  }
  const arrived=original.match(/^(?:(?:ya\s+)?llegu[eé]|estoy|acabo de llegar)\s+(?:a\s+|al\s+|a la\s+|en\s+)?(.+)$/i);
  if(arrived){const match=arrived[1].match(/^(.+?)[,;]\s*(.+)$/);const place=norm(tidy(match?match[1]:arrived[1],60)),explicit=match?categoryAction(norm(match[2])):null;
    if(explicit)return ejecutarContexto(place,explicit,match[2]);
    const all=reglas(place);if(!all.length)return {reply:`Entendido, llegaste a «${place}». Todavía no hay acciones configuradas. Podés decir «cuando llegue a ${place}, sugerime música» o pedirme tareas ahora.`,source:'contexto'};
    const preferred=all.find(x=>x.prioridad>0)||all.find(x=>x.modo==='mostrar');if(preferred){const result=ejecutarContexto(place,preferred.accion);return {...result,reply:`${result.reply}\nTambién tenés estas opciones: ${all.filter(x=>x.accion!==preferred.accion).map(x=>VALID_ACTIONS[x.accion]).join(', ')||'ninguna otra'}.`,contextRules:all};}
    return {reply:`¡Llegaste a ${place}! ¿Qué querés hacer? Opciones: ${all.map(x=>VALID_ACTIONS[x.accion]).join(', ')}. Podés pedírmelo en el mismo mensaje.`,view:{kind:'context_rules',place,items:all},source:'contexto'};
  }
  return null;
 }
 function contarAccion(accion){if(!VALID_ACTIONS[accion])return;query(`INSERT INTO emma_v5_uso(accion,veces) VALUES(?,1) ON CONFLICT(accion) DO UPDATE SET veces=veces+1,ultima_vez=datetime('now')`).run(accion);}
 function listarAcciones(){return {playlists:musica(),reglas:query('SELECT lugar,accion,modo,prioridad,playlist_id FROM emma_v5_contextos WHERE activo=1 ORDER BY lugar,prioridad DESC').all()};}
 return {interceptar,publico,confirmar,contarAccion,listarAcciones,VALID_ACTIONS};
}
module.exports={crearContextoV5,norm,validarUrl,categoryAction};
