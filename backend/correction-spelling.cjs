"use strict";
// Tolerancia limitada a errores de escritura en ETIQUETAS de campos.
// No se corrigen nombres propios, descripciones ni importes.
const palabras = new Set(["descripcion", "categoria", "importe", "monto", "actividad", "fecha", "hora", "concepto", "detalle", "correcta", "correcto"]);
function simplificar(s) { return String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); }
function distancia(a,b) {
  const dp = Array.from({length:a.length+1},()=>Array(b.length+1).fill(0));
  for(let i=0;i<=a.length;i++) dp[i][0]=i;
  for(let j=0;j<=b.length;j++) dp[0][j]=j;
  for(let i=1;i<=a.length;i++) for(let j=1;j<=b.length;j++) {
    dp[i][j]=Math.min(dp[i-1][j]+1,dp[i][j-1]+1,dp[i-1][j-1]+(a[i-1]===b[j-1]?0:1));
    if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1]) dp[i][j]=Math.min(dp[i][j],dp[i-2][j-2]+1);
  }
  return dp[a.length][b.length];
}
function corregirEtiquetas(texto) {
  let numero = 0;
  let enValor = false;
  return String(texto??"").replace(/[\p{L}]+|[:=]/gu, palabra => {
    numero++;
    const val=simplificar(palabra);
    // Después de "es", dos puntos, etc., no tocar ninguna palabra:
    // podría ser un nombre personal, un alimento local o una descripción.
    if(["es","sera","seria","por","como",":","="].includes(val)) enValor = true;
    if(enValor || numero>6) return palabra;
    if(palabras.has(val) || val.length<5) return palabra;
    const coincidencias=[...palabras].filter(c => Math.abs(c.length-val.length)<=2 && distancia(val,c)<= (c.length>=9?2:1));
    // En caso de más de una palabra plausible, no asumimos ninguna.
    return coincidencias.length===1 ? coincidencias[0] : palabra;
  });
}
module.exports={corregirEtiquetas};
