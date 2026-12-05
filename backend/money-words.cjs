"use strict";

// Reconoce importes de pesos expresados con palabras en español. Este módulo
// devuelve candidatos, nunca decide una categoría ni escribe en SQLite.
// Una expresión con varios importes se considera ambigua en finance-dialog.

function normalizar(s) {
  return String(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

const unidades = Object.freeze({
  cero: 0, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5,
  seis: 6, siete: 7, ocho: 8, nueve: 9
});
const especiales = Object.freeze({
  diez:10, once:11, doce:12, trece:13, catorce:14, quince:15,
  dieciseis:16, diecisiete:17, dieciocho:18, diecinueve:19,
  veinte:20, veintiun:21, veintiuno:21, veintiuna:21, veintidos:22,
  veintitres:23, veinticuatro:24, veinticinco:25, veintiseis:26,
  veintisiete:27, veintiocho:28, veintinueve:29
});
const decenas = Object.freeze({ treinta:30, cuarenta:40, cincuenta:50,
  sesenta:60, setenta:70, ochenta:80, noventa:90 });
const centenas = Object.freeze({ cien:100, ciento:100,
  doscientos:200, doscientas:200, trescientos:300, trescientas:300,
  cuatrocientos:400, cuatrocientas:400, quinientos:500, quinientas:500,
  seiscientos:600, seiscientas:600, setecientos:700, setecientas:700,
  ochocientos:800, ochocientas:800, novecientos:900, novecientas:900 });
const todas = new Set([...Object.keys(unidades),...Object.keys(especiales),
  ...Object.keys(decenas),...Object.keys(centenas), "mil", "millon", "millones", "y"]);

function menorDeCien(arr) {
  if (arr.length === 0) return 0;
  if (arr.length === 1) {
    const v = arr[0];
    return Object.hasOwn(unidades, v) ? unidades[v] :
      Object.hasOwn(especiales,v) ? especiales[v] :
      Object.hasOwn(decenas,v) ? decenas[v] : null;
  }
  if (arr.length === 3 && Object.hasOwn(decenas,arr[0]) && arr[1] === "y" &&
      Object.hasOwn(unidades,arr[2]) && unidades[arr[2]] > 0) {
    return decenas[arr[0]] + unidades[arr[2]];
  }
  return null;
}

function menorDeMil(arr) {
  if (arr.length === 0) return 0;
  if (Object.hasOwn(centenas,arr[0])) {
    if (arr[0] === "cien" && arr.length !== 1) return null;
    if (arr[0] === "ciento" && arr.length === 1) return null;
    const resto = menorDeCien(arr.slice(1));
    return resto === null ? null : centenas[arr[0]] + resto;
  }
  return menorDeCien(arr);
}

function enteroEsp(arr) {
  if (!arr.length || arr.some(x => !todas.has(x))) return null;
  const millonIndex = arr.findIndex(x => x === "millon" || x === "millones");
  if (millonIndex >= 0) {
    const multiplicador = menorDeMil(arr.slice(0,millonIndex));
    if (multiplicador === null || multiplicador < 1) return null;
    if (arr[millonIndex] === "millon" && multiplicador !== 1) return null;
    const resto = arr.slice(millonIndex+1);
    const valorResto = resto.length ? enteroMenorUnMillon(resto) : 0;
    return valorResto === null ? null : multiplicador * 1000000 + valorResto;
  }
  return enteroMenorUnMillon(arr);
}

function enteroMenorUnMillon(arr) {
  const index = arr.indexOf("mil");
  if (index < 0) return menorDeMil(arr);
  const prefijo = arr.slice(0,index);
  const multiplicador = prefijo.length ? menorDeMil(prefijo) : 1;
  if (multiplicador === null || multiplicador < 1) return null;
  const cola = arr.slice(index+1);
  const resto = cola.length ? menorDeMil(cola) : 0;
  return resto === null ? null : multiplicador * 1000 + resto;
}

function esUnidadSola(candidato) {
  return candidato.length === 1 && ["un","una","uno"].includes(candidato[0]);
}

function candidatos(texto, convertirNumero) {
  const input = String(texto ?? "");
  const referencias = [];
  const spansMixtos = [];
  // También acepta combinaciones habituales como «10 mil pesos» o
  // «1,5 millones». Se procesan como una sola referencia monetaria.
  const mixtos = /(?<![\p{L}\d])(\d[\d.,]*)\s+(mil|mill[oó]n|millones)(?![\p{L}\d])/giu;
  for (const m of input.matchAll(mixtos)) {
    const base = convertirNumero(m[1]);
    const factor = normalizar(m[2]) === "mil" ? 1000 : 1000000;
    if (base === null || base === undefined || !Number.isFinite(base * factor)) continue;
    spansMixtos.push([m.index, m.index + m[0].length]);
    referencias.push({texto:m[0],inicio:m.index,fin:m.index+m[0].length,centavos:base*factor});
  }
  // Igual que el extractor anterior: no tomar cifras pegadas a letras.
  const numericos = /(?<![\p{L}\d])\d[\d.,]*(?![\p{L}\d])/gu;
  for (const m of input.matchAll(numericos)) {
    if (spansMixtos.some(([inicio,fin])=>m.index>=inicio&&m.index<fin)) continue;
    const raw = m[0].replace(/[.,]+$/, "");
    referencias.push({ texto: raw, inicio: m.index, fin: m.index + raw.length,
      centavos: convertirNumero(raw) });
  }

  const tokens = [...input.matchAll(/[\p{L}]+|\d[\d.,]*/gu)].map(m => ({
    n:normalizar(m[0]), texto:m[0], inicio:m.index, fin:m.index+m[0].length
  }));
  for (let i = 0; i < tokens.length; i++) {
    if (spansMixtos.some(([inicio,fin])=>tokens[i].inicio>=inicio&&tokens[i].inicio<fin)) continue;
    if (!todas.has(tokens[i].n) || tokens[i].n === "y") continue;
    // Buscamos la secuencia numérica más larga, sin absorber palabras de concepto.
    let max = i+1;
    while (max < tokens.length && todas.has(tokens[max].n) &&
      /^[\s-]+$/u.test(input.slice(tokens[max-1].fin,tokens[max].inicio))) max++;
    let fin = i, valor = null;
    for (let j = max; j > i; j--) {
      const n = enteroEsp(tokens.slice(i,j).map(t=>t.n));
      if (n !== null && Number.isSafeInteger(n)) { fin = j; valor = n; break; }
    }
    if (fin <= i) continue;
    const secuencia = tokens.slice(i,fin).map(t=>t.n);
    const siguiente = tokens[fin]?.n;
    const anterior = tokens[i-1]?.n;
    const hayPesos = ["peso","pesos","uyu","uruguayos"].includes(siguiente);
    if (!esUnidadSola(secuencia) || hayPesos ||
      ["importe","monto","valor","saldo","cantidad"].includes(anterior)) {
      // No se convierten ni siquiera en candidatos los artículos «un xis».
      referencias.push({texto:input.slice(tokens[i].inicio,tokens[fin-1].fin),
        inicio:tokens[i].inicio, fin:tokens[fin-1].fin, centavos:valor*100});
    }
    i = fin-1;
  }
  return referencias.sort((a,b)=>a.inicio-b.inicio || b.fin-a.fin);
}

module.exports = { candidatos, enteroEsp };
