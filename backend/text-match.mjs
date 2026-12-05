export const normalizeText=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').replace(/\s+/g,' ').trim();
export function editDistance(a,b){
 const rows=[Array.from({length:b.length+1},(_,i)=>i)];
 for(let i=1;i<=a.length;i++){
  const row=[i],prev=rows[i-1];
  for(let j=1;j<=b.length;j++){row[j]=Math.min(prev[j]+1,row[j-1]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])row[j]=Math.min(row[j],rows[i-2][j-2]+1);}
  rows.push(row);
 }
 return rows[a.length][b.length];
}
export function phraseDistance(input,expected){
 const a=normalizeText(input),b=normalizeText(expected);
 if(a===b)return 0;
 if(!a||!b||a.length>350||b.length>350)return Infinity;
 if(JSON.stringify(a.match(/\d+/g)||[])!==JSON.stringify(b.match(/\d+/g)||[]))return Infinity;
 for(const word of ['no','nunca','jamas','sin','cancelar'])if(a.split(' ').includes(word)!==b.split(' ').includes(word))return Infinity;
 const minLength=Math.min(a.length,b.length);
 const max=Math.min(4,Math.max(minLength>=4?1:0,Math.floor(minLength*.13)));
 if(max<1)return Infinity;
 const distance=editDistance(a,b);if(distance<=max)return distance;
 const aw=a.split(' '),bw=b.split(' ');
 if(aw.length!==bw.length)return Infinity;
 let total=0;
 for(let i=0;i<aw.length;i++){
  if(aw[i]===bw[i])continue;
  if(/\d/.test(aw[i]+bw[i])||Math.min(aw[i].length,bw[i].length)<4)return Infinity;
  const d=editDistance(aw[i],bw[i]);
  if(d>(Math.min(aw[i].length,bw[i].length)>=8?2:1))return Infinity;
  total+=d;
 }
 return total<=Math.ceil(aw.length*.6)?total:Infinity;
}
export const closePhrase=(input,expected)=>Number.isFinite(phraseDistance(input,expected));
export function closestAction(input,candidates){
 const scores=new Map();
 for(const {id,phrase}of candidates){const distance=phraseDistance(input,phrase);if(Number.isFinite(distance))scores.set(id,Math.min(scores.get(id)??Infinity,distance));}
 const sorted=[...scores].sort((a,b)=>a[1]-b[1]);
 return sorted.length&&(!sorted[1]||sorted[0][1]<sorted[1][1])?sorted[0][0]:null;
}


// Only explicit, short decisions: never reinterpret a correction as approval.
export function confirmationIntent(value){
 const text=normalizeText(value).replace(/^(?:(?:emma|por favor|bueno|bueno entonces)\s+)+/,'').replace(/ por favor$/,'');
 if(/^(?:no|nop|nope|negativo|rechazo|rechazar|cancela|cancelalo|cancelala|cancelar|cancelado|anular|anula|descartar|descartalo|descartala|ahora no|todavia no|mejor no|olvidalo|dejalo|para|detente|no gracias|no quiero|no quiero hacerlo|no me convence|no esta bien|no es correcto|no por ahora|abortar|detener|rechazar esto|no lo hagas|no hagas eso|no lo guardes|no guardes|no guardar|no confirmes|no confirmar|no acepto|no autorizo|no quiero (?:confirmar|guardar|continuar|seguir)|no estoy de acuerdo)$/.test(text))return 'cancelar';
 if(/^(?:no|nunca|jamas|sin)\b/.test(text))return null;
 if(/^[a-z]{6,12}$/.test(text)&&editDistance(text,'cancelar')<=2)return 'cancelar';
 const candidates=['confirmar','confirmo','acepto','si','si confirmar','si confirmo','de acuerdo','adelante','ok','si dale','dale','esta bien','perfecto','correcto','hacelo','hazlo','si esta correcto'].map(phrase=>({id:'confirmar',phrase}));
 candidates.push(...['cancelar','rechazar','descartar','mejor no','no gracias'].map(phrase=>({id:'cancelar',phrase})));
 return closestAction(text,candidates);
}
