"use strict";
/** Modulo Supermercado de EMMA. No altera ni recrea las tablas existentes. */
const SQLite = require('./sqlite-android.cjs');

const UNIDADES = new Set(['un','kg','g','l','ml','paquete']);
function fallo(texto, code=400) { const e = new Error(texto); e.status = code; throw e; }
function idValido(v) { const n = Number(v); if (!Number.isSafeInteger(n) || n<=0) fallo('Identificador inválido'); return n; }
function dineroDecimal(v, {permitirCero=true, max=1000000}={}) {
  if (v===null || v===undefined || String(v).trim()==='') return null;
  const s=String(v).trim().replace(',', '.');
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(s)) fallo('El precio debe tener hasta dos decimales');
  const [a,b='']=s.split('.'); const cents=Number(a)*100+Number(b.padEnd(2,'0'));
  if (!Number.isSafeInteger(cents) || Number(a)>max || (!permitirCero && cents===0)) fallo('Precio fuera de rango');
  return cents;
}
function milUnidades(v) {
  const s=String(v??'').trim().replace(',', '.');
  if (!/^\d{1,5}(?:\.\d{1,3})?$/.test(s)) fallo('Cantidad inválida (hasta 3 decimales)');
  const [a,b='']=s.split('.');const n=Number(a)*1000+Number(b.padEnd(3,'0'));
  if(n<=0||n>10000000) fallo('La cantidad debe ser mayor a cero y menor o igual a 10000');
  return n;
}
function cambioMicros(v) {
  const s=String(v??'').trim().replace(',', '.');
  if(!/^\d{1,4}(?:\.\d{1,4})?$/.test(s)) fallo('Ingresá cuántos pesos uruguayos equivale 1 R$ (hasta 4 decimales)');
  const [a,b='']=s.split('.');const n=Number(a)*1000000+Number(b.padEnd(4,'0'))*100;
  if(!Number.isSafeInteger(n)||n<=0||n>1000*1000000) fallo('Cotización fuera de rango');
  return n;
}
function enteroSeguro(n) {if(n>BigInt(Number.MAX_SAFE_INTEGER))fallo('Importe demasiado grande');return Number(n);}
// Evitamos errores de coma flotante en cantidades, precios y cambio de moneda.
function totalItem(item) {return item.precio_brl_centavos===null?null:enteroSeguro((BigInt(item.cantidad_mil)*BigInt(item.precio_brl_centavos)+500n)/1000n);}
function convertirUyu(centavosBRL,cambio) {return enteroSeguro((BigInt(centavosBRL)*BigInt(cambio)+500000n)/1000000n);}
function mesActual() {
  const parts = new Intl.DateTimeFormat('en-US',{timeZone:'America/Montevideo', year:'numeric',month:'2-digit'}).formatToParts(new Date());
  return parts.find(x=>x.type==='year').value+'-'+parts.find(x=>x.type==='month').value;
}
function crearSupermercado({dbPath}) {
  const db = new SQLite(dbPath);
  db.pragma('foreign_keys = ON');
  db.pragma('busy_timeout = 5000');
  db.exec(`
  CREATE TABLE IF NOT EXISTS supermercado_listas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    periodo TEXT NOT NULL UNIQUE,
    estado TEXT NOT NULL DEFAULT 'abierta' CHECK(estado IN ('abierta','finalizada')),
    cambio_uyu_por_brl_micros INTEGER,
    total_final_brl_centavos INTEGER,
    total_final_uyu_centavos INTEGER,
    movimiento_id INTEGER UNIQUE,
    creado_en TEXT NOT NULL DEFAULT (datetime('now')),
    finalizada_en TEXT,
    FOREIGN KEY(movimiento_id) REFERENCES movimientos(id)
  );
  CREATE TABLE IF NOT EXISTS supermercado_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lista_id INTEGER NOT NULL REFERENCES supermercado_listas(id),
    nombre TEXT NOT NULL CHECK(length(nombre) BETWEEN 1 AND 160),
    cantidad_mil INTEGER NOT NULL CHECK(cantidad_mil > 0),
    unidad TEXT NOT NULL DEFAULT 'un',
    precio_brl_centavos INTEGER,
    recogido INTEGER NOT NULL DEFAULT 0 CHECK(recogido IN (0,1)),
    archivado_en TEXT,
    creado_en TEXT NOT NULL DEFAULT (datetime('now')),
    actualizado_en TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_supermercado_items_lista ON supermercado_items(lista_id, archivado_en, recogido);
  `);
  const findList=db.prepare('SELECT * FROM supermercado_listas WHERE id=?');
  const findPeriod=db.prepare('SELECT * FROM supermercado_listas WHERE periodo=?');
  const findItem=db.prepare('SELECT * FROM supermercado_items WHERE id=? AND lista_id=? AND archivado_en IS NULL');
  const listItems=db.prepare('SELECT * FROM supermercado_items WHERE lista_id=? AND archivado_en IS NULL ORDER BY recogido ASC, id ASC');
  function requireLista(id,editable=false) {
    const r=findList.get(idValido(id)); if(!r) fallo('Lista no encontrada',404);
    if(editable && r.estado!=='abierta') fallo('La lista ya está finalizada; sus registros son históricos',409);
    return r;
  }
  function requireItem(listaId,id) {const r=findItem.get(idValido(id),idValido(listaId));if(!r)fallo('Producto no encontrado',404);return r;}
  function resumen(lista) {
    const items=listItems.all(lista.id); let recogido=0, presupuestado=0, sinPrecio=0, recogidos=0, pendientes=0;
    for(const item of items){const val=totalItem(item);if(val===null)sinPrecio++;else {presupuestado+=val;if(!Number.isSafeInteger(presupuestado))fallo('Importe demasiado grande');}
      if(item.recogido){recogidos++;if(val!==null){recogido+=val;if(!Number.isSafeInteger(recogido))fallo('Importe demasiado grande');}}else pendientes++;}
    const tasa=lista.cambio_uyu_por_brl_micros;
    return {lista:{...lista,cambio_uyu_por_brl:tasa===null?null:tasa/1000000},
      items:items.map(x=>({...x,cantidad:x.cantidad_mil/1000,precio_brl:x.precio_brl_centavos===null?null:x.precio_brl_centavos/100,total_brl_centavos:totalItem(x)})),
      totales:{recogido_brl_centavos:recogido,presupuestado_brl_centavos:presupuestado,
        recogido_uyu_centavos:tasa===null?null:convertirUyu(recogido,tasa),
        presupuestado_uyu_centavos:tasa===null?null:convertirUyu(presupuestado,tasa),
        recogidos,pendientes,sin_precio:sinPrecio}};
  }
  function listar() {return db.prepare('SELECT * FROM supermercado_listas ORDER BY periodo DESC LIMIT 120').all();}
  function crearLista(periodo=mesActual()) {
    if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(periodo)) fallo('Mes inválido; usá AAAA-MM');
    let lista=findPeriod.get(periodo);
    if(!lista){db.prepare('INSERT INTO supermercado_listas(periodo) VALUES (?)').run(periodo);lista=findPeriod.get(periodo);}
    return resumen(lista);
  }
  function ver(id) {return resumen(requireLista(id));}
  function fijarCambio(id,tasa) {
    const lista=requireLista(id,true);const value=cambioMicros(tasa);
    db.prepare('UPDATE supermercado_listas SET cambio_uyu_por_brl_micros=? WHERE id=?').run(value,lista.id);
    return ver(lista.id);
  }
  function datosProducto(raw, actual=null) {
    const name=String(raw.nombre??actual?.nombre??'').trim().replace(/\s+/g,' ');
    if(name.length<1||name.length>160)fallo('Ingresá un nombre de producto (máximo 160 caracteres)');
    const cantidad=milUnidades(raw.cantidad??(actual?actual.cantidad_mil/1000:1));
    const unidad=String(raw.unidad??actual?.unidad??'un').trim();
    if(!UNIDADES.has(unidad))fallo('Unidad no permitida');
    let price=actual?.precio_brl_centavos??null;
    if(Object.hasOwn(raw,'precio_brl')) price=dineroDecimal(raw.precio_brl);
    return {name,cantidad,unidad,price};
  }
  function agregar(id,raw) {
    const lista=requireLista(id,true); const d=datosProducto(raw||{});
    db.prepare('INSERT INTO supermercado_items(lista_id,nombre,cantidad_mil,unidad,precio_brl_centavos) VALUES (?,?,?,?,?)')
      .run(lista.id,d.name,d.cantidad,d.unidad,d.price);
    return ver(lista.id);
  }
  function editar(id,itemId,raw) {
    const lista=requireLista(id,true);const item=requireItem(lista.id,itemId);
    const d=datosProducto(raw||{},item);
    if(item.recogido && d.price===null)fallo('Un producto recogido debe tener precio');
    db.prepare('UPDATE supermercado_items SET nombre=?,cantidad_mil=?,unidad=?,precio_brl_centavos=?,actualizado_en=datetime(\'now\') WHERE id=?')
      .run(d.name,d.cantidad,d.unidad,d.price,item.id);
    return ver(lista.id);
  }
  function marcar(id,itemId,recogido) {
    const lista=requireLista(id,true);const item=requireItem(lista.id,itemId);
    if(typeof recogido!=='boolean')fallo('Indica true o false para recogido');
    if(recogido && !lista.cambio_uyu_por_brl_micros) fallo('Antes de recoger el primer producto, ingresá la cotización del real');
    if(recogido && item.precio_brl_centavos===null) fallo('Asigná el precio en R$ antes de marcar el producto como recogido');
    db.prepare('UPDATE supermercado_items SET recogido=?,actualizado_en=datetime(\'now\') WHERE id=?').run(recogido?1:0,item.id);
    return ver(lista.id);
  }
  function archivar(id,itemId) {
    const lista=requireLista(id,true);const item=requireItem(lista.id,itemId);
    db.prepare('UPDATE supermercado_items SET archivado_en=datetime(\'now\') WHERE id=?').run(item.id);
    return ver(lista.id);
  }
  // Misma conexión SQLite para alta financiera y cierre: todo se confirma o nada se modifica.
  const finalizarTx=db.transaction((id,confirmado)=>{
    if(confirmado!==true)fallo('Debés confirmar que querés finalizar la compra');
    const lista=requireLista(id);
    if(lista.estado==='finalizada') return {...resumen(lista),ya_finalizada:true};
    if(!lista.cambio_uyu_por_brl_micros)fallo('Falta la cotización R$ a UYU');
    const r=resumen(lista);if(r.totales.recogidos===0)fallo('No hay productos recogidos para registrar como gasto');
    const brl=r.totales.recogido_brl_centavos;
    const uyu=r.totales.recogido_uyu_centavos;
    if(!Number.isSafeInteger(uyu)||uyu<=0)fallo('El gasto en UYU debe ser mayor a cero');
    const op='supermercado-lista-'+lista.id;
    // Fecha ISO ISO8601 YYYY-MM-DD sin depender del formato del sistema.
    const partes = new Intl.DateTimeFormat('en-US',{timeZone:'America/Montevideo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const get = key => partes.find(p=>p.type===key).value;
    const fecha=`${get('year')}-${get('month')}-${get('day')}`;
    const description=`Supermercado ${lista.periodo} · R$ ${(brl/100).toFixed(2)} · 1 R$ = ${(lista.cambio_uyu_por_brl_micros/1000000).toFixed(4)} UYU`;
    const result=db.prepare(`INSERT OR IGNORE INTO movimientos(tipo,monto_centavos,categoria,descripcion,fecha,operacion_id)
      VALUES ('gasto', ?, 'supermercado', ?, ?, ?)`).run(uyu,description,fecha,op);
    const mov=result.changes ? Number(result.lastInsertRowid):db.prepare('SELECT id FROM movimientos WHERE operacion_id=?').get(op)?.id;
    if(!mov)fallo('No se pudo crear el asiento financiero',500);
    if(!result.changes){const anterior=db.prepare('SELECT tipo,monto_centavos,categoria FROM movimientos WHERE id=?').get(mov);
      if(anterior?.tipo!=='gasto'||anterior.monto_centavos!==uyu||anterior.categoria!=='supermercado')
        fallo('Conflicto con una operación financiera anterior; no se finalizó la lista',409);
    }
    db.prepare(`UPDATE supermercado_listas SET estado='finalizada', total_final_brl_centavos=?,
      total_final_uyu_centavos=?, movimiento_id=?, finalizada_en=datetime('now') WHERE id=?`)
      .run(brl,uyu,mov,lista.id);
    return {...ver(lista.id),ya_finalizada:false};
  });
  return {crearLista,listar,ver,fijarCambio,agregar,editar,marcar,archivar,finalizar:(id,ok)=>finalizarTx(id,ok),close:()=>db.close()};
}
function registrarRutasSupermercado(app,{dbPath}) {
  const service=crearSupermercado({dbPath});
  const route = handler => (req,res)=>{try{res.json(handler(req));}catch(err){res.status(err.status || 500).json({error:err.status?err.message:'Error interno en Supermercado'});if(!err.status)console.error('[Supermercado]',err);}};
  app.get('/api/supermercado/listas',route(()=>({items:service.listar()})));
  app.post('/api/supermercado/listas',route(req=>service.crearLista(req.body?.periodo)));
  app.get('/api/supermercado/listas/:id',route(req=>service.ver(req.params.id)));
  app.put('/api/supermercado/listas/:id/cambio',route(req=>service.fijarCambio(req.params.id,req.body?.cambio_uyu_por_brl)));
  app.post('/api/supermercado/listas/:id/items',route(req=>service.agregar(req.params.id,req.body)));
  app.put('/api/supermercado/listas/:id/items/:item',route(req=>service.editar(req.params.id,req.params.item,req.body)));
  app.patch('/api/supermercado/listas/:id/items/:item/recogido',route(req=>service.marcar(req.params.id,req.params.item,req.body?.recogido)));
  app.delete('/api/supermercado/listas/:id/items/:item',route(req=>service.archivar(req.params.id,req.params.item)));
  app.post('/api/supermercado/listas/:id/finalizar',route(req=>service.finalizar(req.params.id,req.body?.confirmar)));
  return service;
}
module.exports={crearSupermercado,registrarRutasSupermercado};
