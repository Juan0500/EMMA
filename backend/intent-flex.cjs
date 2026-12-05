"use strict";

// Comprension contextual CONSERVADORA. Un porcentaje de similitud, por si solo,
// nunca autoriza guardar una tarea o mover dinero.
const normalizar = texto => String(texto ?? "").normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").toLowerCase();
const simplificar = texto => normalizar(texto).replace(/[¿¡!?.,;:]+/g, " ").replace(/\s+/g, " ").trim();

function confirmacionNatural(texto) {
  const normal = simplificar(texto);
  if (!normal || /\d|\$/.test(normal)) return false;
  // Solo corregir 1-2 letras en vocabulario de CONTROL, nunca contenido del
  // usuario. Se exige una afirmacion reconocible para considerar este camino.
  const vocabulario = ["correcto","correcta","perfecto","perfecta","exacto","exacta",
    "valor","monto","importe","categoria","descripcion","informacion","resumen"];
  const afirmacionInicial=/^(?:si|es|esta|correct|perfect|exact|confirm|acept|guard|registr|ok|dale|listo|vale)/.test(normal);
  const s = afirmacionInicial ? normal.split(" ").map(token => {
    if (vocabulario.includes(token) || token.length<5) return token;
    const cerca=vocabulario.filter(v=>Math.abs(v.length-token.length)<=2 &&
      distanciaDamerau(token,v) <= (v.length>=9?2:1));
    return cerca.length===1 ? cerca[0] : token;
  }).join(" ") : normal;
  // El agregado "pero/excepto" o una negacion prevalece sobre el "si".
  if (/\b(no|pero|aunque|excepto|salvo|sin embargo|antes|cambia|cambiar|corregi|corregir|modifica|modificar|ajusta|editar|edita|distinto|equivocad[oa]|error|menos|mas)\b/.test(s)) return false;
  const inicios = [
    /^(?:si\s+)?(?:es|esta)\s+(?:correct[oa]|bien|perfect[oa]|exact[oa])\b/,
    /^si\s+(?:correct[oa]|perfect[oa]|exact[oa]|esta bien|es eso)\b/,
    /^(?:correct[oa]|exact[oa]|perfect[oa]|de acuerdo|esta bien|asi esta bien|listo|ok|okay|vale|dale)\b/,
    /^(?:si|confirmo|confirmar|acepto|guardalo|guardala|registralo|registrala|confirmalo|confirmala|guardar|registrar)\b/
  ];
  let resto = null;
  for (const inicio of inicios) {
    const m = s.match(inicio);
    if (m) { resto = s.slice(m[0].length).trim(); break; }
  }
  if (resto === null) return false;
  if (!resto) return true;
  // Solo frases descriptivas cerradas, NO valores nuevos ni verbos de cambio.
  // Ej.: "si es correcto el valor", "si esta bien toda la informacion".
  const relleno = new Set(["el","la","los","las","de","del","un","una","todo","toda","todos","todas",
    "eso","ese","esa","estos","estas","valor","monto","importe","total","categoria","descripcion",
    "fecha","hora","datos","informacion","movimiento","gasto","ingreso","tarea","que","me","mostraste",
    "figura","aparece","mostrado","registrado","registro","en","resumen","y","tambien","asi","tal",
    "como","esta","estan","es","son","correcto","correcta","correctos","correctas","bien","perfecto",
    "perfecta","por","favor","puedes","podes","guardar","registrar","confirmar","lo"]);
  return resto.split(" ").every(p => relleno.has(p));
}

function distanciaDamerau(a, b) {
  const d = Array.from({length:a.length+1},()=>Array(b.length+1).fill(0));
  for(let i=0;i<=a.length;i++) d[i][0]=i;
  for(let j=0;j<=b.length;j++) d[0][j]=j;
  for(let i=1;i<=a.length;i++) for(let j=1;j<=b.length;j++) {
    d[i][j] = Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
    if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1]) d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1);
  }
  return d[a.length][b.length];
}

const etiquetas = {
  descripcion:["descripcion","concepto","detalle","motivo","actividad","titulo"],
  categoria:["categoria","rubro"],
  monto:["monto","importe","cantidad","valor","precio"],
  fecha:["fecha"],
  hora:["hora"]
};
function campoDe(palabra, permitidos) {
  const s=normalizar(palabra);
  const opciones=Object.entries(etiquetas).filter(([k])=>permitidos.includes(k))
    .flatMap(([campo,lista])=>lista.map(valor=>({campo,valor})));
  const exacto=opciones.find(x=>x.valor===s);
  if(exacto) return exacto.campo;
  if(s.length<5) return null;
  const matches=opciones.filter(x=>Math.abs(x.valor.length-s.length)<=2 &&
    distanciaDamerau(s,x.valor) <= (x.valor.length>=9?2:1));
  const campos=new Set(matches.map(x=>x.campo));
  return campos.size===1 ? [...campos][0] : null;
}

// Extrae campos mencionados explicitamente, incluso con errores leves en sus nombres.
// Corta cada valor al inicio de la SIGUIENTE etiqueta: no divide por la conjuncion
// "y", que podria formar parte de una descripcion como "pizza y refresco".
function extraerCampos(texto, permitidos=["monto","categoria","descripcion"]) {
  const entrada=String(texto??"");
  const tokens=[...entrada.matchAll(/[\p{L}]+/gu)];
  const hallados=[];
  for(let i=0;i<tokens.length;i++) {
    const palabra=tokens[i][0];
    const campo=campoDe(palabra,permitidos);
    if (!campo) continue;
    // No tratar "valor" en "ese valor" como campo editable cuando no sigue
    // un dato ni una estructura de rectificacion.
    const prefijo=normalizar(entrada.slice(Math.max(0,tokens[i].index-40),tokens[i].index));
    const sufijo=normalizar(entrada.slice(tokens[i].index+palabra.length,tokens[i].index+palabra.length+28));
    const contextual=/\b(?:la|el|mi|de la|del|y|con|poner|cambiar|cambia|modifica|corregir|corrige)\s*$/.test(prefijo) ||
      /[,;:.]\s*$/.test(prefijo) ||
      /^\s*(?:(?:correct[oa]|corret[oa]|nuev[oa]|actualizad[oa])\s*)?(?:es\b|a\b|por\b|sea\b|seria\b|debe\b|tiene\b|:|=|\d|\$|hoy\b|manana\b|pasado\b|sin\b)/.test(sufijo) ||
      (tokens[i].index===0);
    if(!contextual) continue;
    hallados.push({campo,inicio:tokens[i].index,fin:tokens[i].index+palabra.length});
  }
  if (!hallados.length) return { campos:{}, duplicados:[] };
  const resultado={}, duplicados=[];
  for(let i=0;i<hallados.length;i++) {
    const item=hallados[i];
    if (Object.hasOwn(resultado,item.campo)) {duplicados.push(item.campo);continue;}
    let valor=entrada.slice(item.fin,hallados[i+1]?.inicio??entrada.length)
      .replace(/(?:[,;]\s*|\s+y\s+)(?:el|la|los|las)?\s*$/i, "")
      .replace(/^[\s,;:.]+|[\s,;:.!?]+$/g, "")
      .trim();
    const primerToken=valor.match(/^[\p{L}]+/u)?.[0];
    if (primerToken && ["correcto","correcta","nuevo","nueva","actualizado","actualizada"]
      .some(v => distanciaDamerau(normalizar(primerToken),v) <= (v.length>=9?2:1))) {
      valor=valor.slice(primerToken.length).trim();
    }
    valor=valor.replace(/^(?:(?:debe|deberia|tiene que)\s+ser\s+|(?:es|era|fue|sea|sera|seria|queda|a|por|como|en|son|vale|valen)\b\s*|[:=]\s*)/i, "")
      .replace(/^\s*(?:a|por|en|de)\s+/i, "")
      .replace(/^[\s,;:.]+|[\s,;:.!?]+$/g, "").trim();
    resultado[item.campo]=valor;
  }
  return {campos:resultado,duplicados};
}

module.exports={confirmacionNatural,extraerCampos,normalizar};
