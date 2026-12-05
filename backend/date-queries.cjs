"use strict";
// Consultas de solo lectura por fechas, calculadas en America/Montevideo.
// No modifica tareas, movimientos, chat ni borradores.
const ZONA = "America/Montevideo";
const nombresMeses = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"];
const dformat = new Intl.DateTimeFormat("en-US", { timeZone: ZONA, year:"numeric", month:"2-digit", day:"2-digit",hour:"2-digit", minute:"2-digit", second:"2-digit", hourCycle:"h23" });
const n = x => String(x ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function localHoy(now = new Date()) {
  const o = Object.fromEntries(dformat.formatToParts(now).map(x=>[x.type,x.value]));
  return {y:Number(o.year),m:Number(o.month),d:Number(o.day)};
}
function iso(y,m,d) { return `${y}-${String(m).padStart(2,"0")}-${String(d).padStart(2,"0")}`; }
function addDays(d,dias) {
  const fecha = new Date(Date.UTC(d.y,d.m-1,d.d+dias));
  return {y:fecha.getUTCFullYear(),m:fecha.getUTCMonth()+1,d:fecha.getUTCDate()};
}
function validDate(y,m,d) {
  const x = new Date(Date.UTC(y,m-1,d));
  return Number.isSafeInteger(y) && y>=2000 && y<=2100 && x.getUTCFullYear()===y && x.getUTCMonth()===m-1 && x.getUTCDate()===d;
}
function diaDeFecha(frase, hoy) {
  const s=n(frase).trim();
  if (s==="hoy") return hoy;
  if (s==="ayer" || s==="dia anterior") return addDays(hoy,-1);
  if (s==="anteayer") return addDays(hoy,-2);
  let m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) { const [y,mo,d]=m.slice(1).map(Number); return validDate(y,mo,d)?{y,m:mo,d}:null; }
  m=s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/);
  if (m) { const d=Number(m[1]),mo=Number(m[2]),y=Number(m[3]||hoy.y);return validDate(y,mo,d)?{y,m:mo,d}:null; }
  m=s.match(/^(\d{1,2})\s+de\s+([a-z]+)(?:\s+de\s+(\d{4}))?$/);
  if (m) { const d=Number(m[1]),mo=nombresMeses.indexOf(m[2])+1 || (m[2]==="septiembre"?9:0),y=Number(m[3]||hoy.y);return validDate(y,mo,d)?{y,m:mo,d}:null; }
  return null;
}
function localMidnightMs(v) {
  // Iteración que evita asumir un desplazamiento fijo UTC-3 para todas las fechas.
  const objetivo=Date.UTC(v.y,v.m-1,v.d);let candidate=objetivo;
  for(let i=0;i<3;i++) {
    const p=Object.fromEntries(dformat.formatToParts(new Date(candidate)).map(x=>[x.type,x.value]));
    const actual=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);
    candidate+=objetivo-actual;
  }
  return candidate;
}
function periodo(inicio,fin,tipo) {
  if (!inicio||!fin) return null;
  const start=Date.UTC(inicio.y,inicio.m-1,inicio.d),end=Date.UTC(fin.y,fin.m-1,fin.d);
  if(end<=start||end-start>366*86400000) return null;
  const startMs=localMidnightMs(inicio),endMs=localMidnightMs(fin);
  return { inicio:iso(inicio.y,inicio.m,inicio.d),fin:iso(fin.y,fin.m,fin.d),startMs,endMs,
    utcInicio:new Date(startMs).toISOString().slice(0,19).replace("T"," "),
    utcFin:new Date(endMs).toISOString().slice(0,19).replace("T"," "), tipo};
}
function mesPeriodo(y,m,etiqueta) { return periodo({y,m,d:1},m===12?{y:y+1,m:1,d:1}:{y,m:m+1,d:1},etiqueta); }
function semanaPeriodo(d,etiqueta){const dow=new Date(Date.UTC(d.y,d.m-1,d.d)).getUTCDay();const ini=addDays(d,-((dow+6)%7));return periodo(ini,addDays(ini,7),etiqueta);}
function leerPeriodo(texto, now = new Date()) {
  const s=n(texto).replace(/\s+/g," ").trim(), hoy=localHoy(now);
  let m;
  // Intervalos dd/mm/yyyy o AAAA-MM-DD, con extremos inclusivos.
  m=s.match(/\b(?:del|desde|entre)\s+(\d{4}-\d\d-\d\d|\d{1,2}\/\d{1,2}(?:\/\d{4})?)\s+(?:al|hasta|y)\s+(\d{4}-\d\d-\d\d|\d{1,2}\/\d{1,2}(?:\/\d{4})?)\b/);
  if(m) {const a=diaDeFecha(m[1],hoy),b=diaDeFecha(m[2],hoy);return a&&b?periodo(a,addDays(b,1),"intervalo"):null;}
  // «del 10 al 20 de octubre [de 2026]».
  m=s.match(/\bdel\s+(\d{1,2})\s+al\s+(\d{1,2})\s+de\s+([a-z]+)(?:\s+de\s+(\d{4}))?\b/);
  if(m){ const mes=nombresMeses.indexOf(m[3])+1 || (m[3]==="septiembre"?9:0),y=Number(m[4]||hoy.y),a=Number(m[1]),b=Number(m[2]);
    return validDate(y,mes,a)&&validDate(y,mes,b)?periodo({y,m:mes,d:a},addDays({y,m:mes,d:b},1),"intervalo"):null;}
  if(/\banteayer\b/.test(s)) return periodo(addDays(hoy,-2),addDays(hoy,-1),"anteayer");
  if(/\bayer\b|\bdia anterior\b/.test(s)) return periodo(addDays(hoy,-1),hoy,"ayer");
  if(/\bhoy\b/.test(s)) return periodo(hoy,addDays(hoy,1),"hoy");
  if(/\bsemana (?:pasada|anterior|ultima)\b/.test(s)) return semanaPeriodo(addDays(hoy,-7),"semana pasada");
  if(/\b(?:esta|la|presente) semana\b|\bsemana actual\b/.test(s)) return semanaPeriodo(hoy,"esta semana");
  if(/\b(?:mes pasado|mes anterior|ultimo mes calendario)\b/.test(s)) return mesPeriodo(hoy.m===1?hoy.y-1:hoy.y,hoy.m===1?12:hoy.m-1,"mes pasado");
  if(/\b(?:este|el|presente) mes\b|\bmes actual\b/.test(s)) return mesPeriodo(hoy.y,hoy.m,"este mes");
  m=s.match(/\b(?:el|dia|del|en|para el|fecha)?\s*(\d{1,2}\s+de\s+[a-z]+(?:\s+de\s+\d{4})?|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{4})?)\b/);
  if(m){const d=diaDeFecha(m[1],hoy);return d?periodo(d,addDays(d,1),"día indicado"):null;}
  // «octubre de 2026», «en octubre», «mes de octubre».
  m=s.match(/\b(?:en\s+|de\s+|mes\s+de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|setiembre|septiembre|octubre|noviembre|diciembre)(?:\s+de\s+(\d{4}))?\b/);
  if(m){const mes=m[1]==="septiembre"?9:nombresMeses.indexOf(m[1])+1;return mesPeriodo(Number(m[2]||hoy.y),mes,`mes de ${m[1]}`);}
  return null;
}
function clasificarConsulta(texto) {
  const s=n(texto).replace(/[¿¡!?.,;:]+/g," ").trim();
  // Sólo consultas; nunca interceptar altas, cambios, confirmaciones o correcciones.
  if(/\b(gaste|pague|registrar|registra|crear|crea|anotar|anota|agrega|agregar|corregir|corrige|cambia|cambiar|marca|marcar|completa|completar|borrar|borra|olvida)\b/.test(s)) return null;
  const pregunta=/\b(cuales|cual|cuanto|cuanta|cuantos|que|mostra|mostrame|muestra|muestrame|lista|listame|listar|pasame|dame|decime|dime|consulta|consultar|ver|ensenan|ensenar|total|resumen|quiero saber)\b/.test(s);
  if(!pregunta) return null;
  if(/\b(tareas?|actividades?)\b/.test(s)) {
    if(/\b(completad[ao]s?|cumplid[ao]s?|terminad[ao]s?|finalizad[ao]s?|hech[ao]s?|realizad[ao]s?|complete|cumpli|termine|finalice|hice)\b/.test(s)) return {dominio:"tareas",accion:"completadas"};
    if(/\b(creadas?|agregadas?|anotadas?|registre|registradas?)\b/.test(s)) return {dominio:"tareas",accion:"creadas"};
    if(/\b(pendientes?)\b/.test(s)) return {dominio:"tareas",accion:"pendientes"};
    return {dominio:"tareas",accion:"programadas"};
  }
  if(/\b(sueldo|sueldos|salario|salarios|nomina)\b/.test(s)) return {dominio:"finanzas",accion:"sueldo"};
  if(/\b(saldo|balance)\b/.test(s)) return {dominio:"finanzas",accion:"saldo_historico"};
  if(/\b(movimientos?|gastos?|ingresos?|egresos?|cobre|cobrado|recibi|dinero)\b/.test(s)) {
    return {dominio:"finanzas",accion:/\b(gastos?|egresos?)\b/.test(s)&&!/\b(ingresos?)\b/.test(s)?"gasto":/\b(ingresos?)\b/.test(s)&&!/\b(gastos?)\b/.test(s)?"ingreso":"todos"};
  }
  if(/\b(peticiones?|pedidos?|preguntas?|consultas?|solicitudes?|mensajes?|conversaciones?)\b|\bque (?:te )?(?:pedi|pregunte|dije)\b|\bde que hablamos\b/.test(s)) return {dominio:"historial",accion:"peticiones"};
  return null;
}
function detectarConsultaRango(texto, now = new Date()) {
  const consulta=clasificarConsulta(texto);
  if(!consulta) return null;
  const rango=leerPeriodo(texto,now);
  return rango?{...consulta,rango}:null;
}
function consultarRango(texto,{dbPath, now = new Date(), openDb}={}) {
  const consulta=detectarConsultaRango(texto,now);
  if(!consulta) return null;
  const abrir = openDb || ((ruta) => { const Database=require("./sqlite-android.cjs"); return new Database(ruta,{readonly:true}); });
  const db=abrir(dbPath);
  try {
    const {inicio,fin,startMs,endMs,utcInicio,utcFin}=consulta.rango;
    const [fy,fm,fd]=fin.split("-").map(Number);
    const hasta=addDays({y:fy,m:fm,d:fd},-1);
    const fechaTexto = v => new Intl.DateTimeFormat("es-UY", {timeZone:ZONA,day:"numeric",month:"long",year:"numeric"})
      .format(new Date(Date.UTC(v.y,v.m-1,v.d,12)));
    const [iy,im,id]=inicio.split("-").map(Number);
    const desde={y:iy,m:im,d:id};
    const etiqueta=desde.y===hasta.y&&desde.m===hasta.m&&desde.d===hasta.d
      ? `del ${fechaTexto(desde)}` : `entre el ${fechaTexto(desde)} y el ${fechaTexto(hasta)}`;
    if (consulta.accion === "saldo_historico") return {reply:
      `No tengo un saldo histórico reconstruido para ese período. Puedo mostrarte los ingresos y gastos registrados ${etiqueta}, o tu saldo actual.`,
      source:"sqlite",interpretacion:{tipo:"consulta_saldo_historico"}};
    // Cuando un rango supera el máximo de filas, informamos el total y la cantidad mostrada.
    if(consulta.dominio==="tareas") {
      const col=consulta.accion==="completadas"?"completada_en":consulta.accion==="creadas"?"creada_en":"fecha_limite";
      const where=`${col} >= ? AND ${col} < ?`;
      const p=col==="fecha_limite"?[inicio,fin]:[utcInicio,utcFin];
      const estado=consulta.accion==="pendientes"?" AND estado = 'pendiente'":consulta.accion==="completadas"?" AND estado = 'completada'":"";
      const total=db.prepare(`SELECT COUNT(*) AS n FROM tareas WHERE ${where}${estado}`).get(...p).n;
      const items=db.prepare(`SELECT id, descripcion, estado, fecha_limite, creada_en, completada_en FROM tareas WHERE ${where}${estado} ORDER BY ${col} DESC, id DESC LIMIT 80`).all(...p);
      const titulo=consulta.accion==="completadas"?"Tareas completadas":consulta.accion==="creadas"?"Tareas creadas":"Tareas programadas";
      const lineas=items.map(t=>`#${t.id} · ${t.descripcion}${t.fecha_limite?` · para ${t.fecha_limite.slice(0,16).replace('T',' ')}`:''}`);
      return {reply: total?`${titulo} ${etiqueta}: ${total}.\n${lineas.join("\n")}${total>items.length?`\nMostré ${items.length} de ${total}.`:""}`:`No encontré ${titulo.toLowerCase()} ${etiqueta}.`,interpretacion:{tipo:"consulta_tareas_fecha"},source:"sqlite"};
    }
    if(consulta.dominio==="finanzas") {
      let cond="fecha >= ? AND fecha < ?"; const params=[inicio,fin];
      if(consulta.accion==="sueldo") {
        cond+=" AND tipo = 'ingreso' AND (LOWER(categoria) IN ('salario','sueldo') OR LOWER(descripcion) LIKE '%sueldo%' OR LOWER(descripcion) LIKE '%salario%')";
      } else if(consulta.accion!=="todos") {cond+=" AND tipo = ?";params.push(consulta.accion);}
      const r=db.prepare(`SELECT COUNT(*) AS cantidad, COALESCE(SUM(monto_centavos),0) AS total FROM movimientos WHERE ${cond}`).get(...params);
      const lista=db.prepare(`SELECT id,tipo,categoria,descripcion,monto_centavos,fecha FROM movimientos WHERE ${cond} ORDER BY fecha DESC,id DESC LIMIT 80`).all(...params);
      const money=c=>new Intl.NumberFormat("es-UY",{style:"currency",currency:"UYU"}).format(c/100);
      const title=consulta.accion==="sueldo"?"Ingresos de sueldo":consulta.accion==="gasto"?"Gastos":consulta.accion==="ingreso"?"Ingresos":"Movimientos";
      const total=money(r.total);
      const lines=lista.map(m=>`#${m.id} · ${m.descripcion} · ${money(m.monto_centavos)} · ${m.fecha.slice(0,10)}`);
      const reply=r.cantidad?`${title} ${etiqueta}: ${r.cantidad} registro${r.cantidad===1?'':'s'}, total ${total}.\n${lines.join('\n')}${r.cantidad>lista.length?`\nMostré ${lista.length} de ${r.cantidad}.`:''}`:`No encontré ${title.toLowerCase()} ${etiqueta}. Total: ${total}.`;
      return {reply, source:"sqlite",interpretacion:{tipo:"consulta_finanzas_fecha"}};
    }
    const total=db.prepare("SELECT COUNT(*) AS n FROM chat_messages WHERE role='user' AND created_ms >= ? AND created_ms < ?").get(startMs,endMs).n;
    const items=db.prepare("SELECT content,created_ms FROM chat_messages WHERE role='user' AND created_ms >= ? AND created_ms < ? ORDER BY created_ms ASC, id ASC LIMIT 80").all(startMs,endMs);
    const lines=items.map(x=>`• ${new Intl.DateTimeFormat("es-UY",{timeZone:ZONA,hour:'2-digit',minute:'2-digit'}).format(new Date(x.created_ms))}: ${x.content}`);
    return {reply:total?`Me hiciste ${total} petici${total===1?'ón':'ones'} ${etiqueta}:\n${lines.join('\n')}${total>items.length?`\nMostré ${items.length} de ${total}.`:''}`:`No encontré peticiones tuyas ${etiqueta}.`,source:"sqlite",interpretacion:{tipo:"consulta_peticiones_fecha"}};
  } finally {db.close();}
}
module.exports={leerPeriodo,detectarConsultaRango,consultarRango,localHoy,localMidnightMs};
