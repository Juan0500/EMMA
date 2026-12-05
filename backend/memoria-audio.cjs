"use strict";
// Memoria de audios opt-in: huellas de contenido, no reconocimiento de identidad.
// Cualquier coincidencia se confirma ANTES de invocar /api/chat.
function normalizar(s) {
  return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}
function esConsultaSegura(texto) {
  const s = normalizar(texto).replace(/^[¿¡\s]+/,'');
  if (s.length < 8 || s.length > 180 || /\d/.test(s)) return false;
  if (/\b(gaste|gasto |pague|cobre|cobro |recibi|compra|comprar|registra|registrar|anota|agrega|crear|crea |borra|elimina|modifica|corrige|confirma|cancela|transferi|enviar|guarda|guarda\b|sueldo|cien|mil|doscientos)\b/.test(s)) return false;
  return /^(?:emma[,\s]*)?(?:que|cual|cuanto|como|cuando|donde|decime|dime|mostra(?:me)?|mostra(?:r)?|consulta|ver|listar|listame|pasame|quiero ver|necesito ver|me podes decir)\b/.test(s);
}
// PCM 16 kHz mono. Muestreo temporal y frecuencial de la frase.
const RATE=16000;
function wavSamples(buffer){
 if (!Buffer.isBuffer(buffer) || buffer.length<12000 || buffer.toString('ascii',0,4)!=='RIFF' || buffer.toString('ascii',8,12)!=='WAVE') return null;
 let rate=0,ch=0,bits=0,fmt=0,dOff=-1,dLen=0;
 for(let off=12;off+8<=buffer.length;){const chunk=buffer.toString('ascii',off,off+4),len=buffer.readUInt32LE(off+4);if(len>buffer.length-off-8)break;
 if(chunk==='fmt '&&len>=16){fmt=buffer.readUInt16LE(off+8);ch=buffer.readUInt16LE(off+10);rate=buffer.readUInt32LE(off+12);bits=buffer.readUInt16LE(off+22)};
 if(chunk==='data'){dOff=off+8;dLen=len;break} off+=8+len+(len&1)}
 if(fmt!==1||rate!==RATE||ch!==1||bits!==16||dOff<0||dLen<24000||dLen>960000)return null;
 const n=dLen>>1;const samples=new Float32Array(n);for(let i=0;i<n;i++)samples[i]=buffer.readInt16LE(dOff+i*2)/32768;
 return samples;
}
function fftMagnitude(s,start){const N=512;const re=new Float64Array(N),im=new Float64Array(N);for(let i=0;i<N;i++){const v=s[start+i] || 0;re[i]=(v-(start+i>0?s[start+i-1] * .95:0))*(.5-.5*Math.cos(2*Math.PI*i/(N-1)))};
 let j=0;for(let i=1;i<N;i++){let bit=N>>1;for(;j&bit;bit>>=1)j^=bit;j^=bit;if(i<j){let tmp=re[i];re[i]=re[j];re[j]=tmp}}
 for(let len=2;len<=N;len*=2){const ang=-2*Math.PI/len;const wr=Math.cos(ang),wi=Math.sin(ang);for(let i=0;i<N;i+=len){let ur=1,ui=0;for(let k=0;k<len/2;k++){const a=i+k,b=a+len/2;const tr=ur*re[b]-ui*im[b],ti=ur*im[b]+ui*re[b];re[b]=re[a]-tr;im[b]=im[a]-ti;re[a]+=tr;im[a]+=ti;const v=ur*wr-ui*wi;ui=ur*wi+ui*wr;ur=v}}}
 const powers=new Float64Array(257);for(let i=0;i<=256;i++)powers[i]=re[i]*re[i]+im[i]*im[i];return powers;
}
const mel=x=>2595*Math.log10(1+x/700);const hz=x=>700*(10**(x/2595)-1);
const melEdges=Array.from({length:24},(_,i)=> hz(mel(100)+i*(mel(6500)-mel(100))/23)*512/RATE );
function melBands(spec){const out=[];for(let k=1;k<23;k++){const lower=melEdges[k-1],mid=melEdges[k],upper=melEdges[k+1];let p=0,n=0;for(let i=Math.floor(lower);i<=Math.ceil(upper);i++){if(i<0||i>256)continue;const w=i<mid?(i-lower)/(mid-lower):(upper-i)/(upper-mid);if(w>0){p+=spec[i]*w;n+=w}}out.push(Math.log(.001+p/(n||1)))}return out;}
function mfcc(melv){const V=melv.length;const c=[];for(let k=1;k<=12;k++){let s=0;for(let j=0;j<V;j++)s+=melv[j]*Math.cos(Math.PI*k*(j+.5)/V);c.push(s/Math.sqrt(V))}return c}
function vectorFeatures(samples){let peak=0;const hop=160;const rms=[];for(let i=0;i<samples.length;i+=hop){let e=0;for(let j=i;j<Math.min(i+hop,samples.length);j++)e+=samples[j]*samples[j];const v=Math.sqrt(e/Math.min(hop,samples.length-i));rms.push(v);peak=Math.max(peak,v)}
 const th=Math.max(.003,peak*.075);let start=rms.findIndex(v=>v>th);let end=rms.findLastIndex(v=>v>th);
 if(start<0||end<start)return null;
 start=Math.max(0,start-2)*hop;end=Math.min(samples.length,(end+3)*hop);
 if((end-start)/RATE<.65)return null;
 const raw=[];const stride=Math.max(160,Math.ceil((end-start)/180/160)*160);
 for(let i=start;i+512<=end;i+=stride){const p=fftMagnitude(samples,i);raw.push(mfcc(melBands(p)))}
 if(raw.length<12)return null;
 const dim=12,mean=Array(dim).fill(0),sd=Array(dim).fill(0);
 for(const x of raw)for(let k=0;k<dim;k++)mean[k]+=x[k]/raw.length;
 for(const x of raw)for(let k=0;k<dim;k++)sd[k]+=(x[k]-mean[k])**2/raw.length;
 for(let k=0;k<dim;k++)sd[k]=Math.sqrt(sd[k]+.04);
 const normalized=raw.map(x=>x.map((v,k)=>Math.max(-3,Math.min(3,(v-mean[k])/sd[k]))));
 const length=64;
 const frames=Array.from({length},(_,i)=>{const pos=i*(normalized.length-1)/(length-1),l=Math.floor(pos),r=Math.min(normalized.length-1,l+1),mix=pos-l;return normalized[l].map((v,k)=>Math.round((v*(1-mix)+normalized[r][k]*mix)*100)/100)});
 // Conservar tambien una firma espectral global. La normalizacion temporal
 // por si sola hace que tonos constantes de frecuencias distintas parezcan identicos.
 const firmaEspectral=mean.map(v=>Math.round(v*100)/100);
 return {version:2,segundos:Math.round((end-start)/RATE*100)/100,frames,firmaEspectral};
}
function dtw(a,b){const na=a.frames.length,nb=b.frames.length,dim=12;
 if(Math.abs(Math.log(a.segundos/b.segundos))>.55)return 0;
 const dp=Array.from({length:na+1},()=>new Float64Array(nb+1).fill(Infinity));dp[0][0]=0;
 for(let i=1;i<=na;i++)for(let j=Math.max(1,i-13);j<=Math.min(nb,i+13);j++){
  let dist=0;for(let k=0;k<dim;k++){const v=a.frames[i-1][k]-b.frames[j-1][k];dist+=v*v};
  dp[i][j]=dist/dim+Math.min(dp[i-1][j-1],dp[i-1][j]+.12,dp[i][j-1]+.12);
 }
 const cost=dp[na][nb]/na;
 let similitudGlobal=1;
 if(Array.isArray(a.firmaEspectral)&&Array.isArray(b.firmaEspectral)&&a.firmaEspectral.length===dim&&b.firmaEspectral.length===dim){
  let suma=0;
  for(let k=0;k<dim;k++)suma+=(a.firmaEspectral[k]-b.firmaEspectral[k])**2;
  // Una pequena divergencia conserva margen para variaciones de microfono y voz.
  similitudGlobal=Math.exp(-Math.sqrt(suma/dim)/4);
 }
 return Math.exp(-cost/2.1)*similitudGlobal;
}
function score(a,b){if(!a||!b)return 0;if(a.version===2&&b.version===2)return dtw(a,b);return 0}

function huellaLegacy(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12000 || buffer.toString('ascii',0,4) !== 'RIFF' || buffer.toString('ascii',8,12) !== 'WAVE') return null;
  let off=12, rate=0, channels=0, bits=0, dataOff=-1, dataLen=0;
  while (off+8 <= buffer.length) {
    const chunk=buffer.toString('ascii',off,off+4), len=buffer.readUInt32LE(off+4);
    if (chunk==='fmt ' && len>=16 && off+24<=buffer.length) { channels=buffer.readUInt16LE(off+10);rate=buffer.readUInt32LE(off+12);bits=buffer.readUInt16LE(off+22); }
    if (chunk==='data') {dataOff=off+8;dataLen=Math.min(len,buffer.length-dataOff);break;}
    off+=8+len+(len%2);
  }
  if (rate!==16000 || bits!==16 || channels!==1 || dataOff<0) return null;
  const samples=Math.floor(dataLen/2), segundos=samples/16000;
  if (segundos<0.75 || segundos>15) return null;
  const nFrames=24, freqs=[230,350,510,730,1000,1400,1950,2600];
  const N=Math.min(2048,Math.floor(samples/nFrames));
  if(N<300) return null;
  const huella=[];
  for (let i=0;i<nFrames;i++) {
    const center=Math.floor(samples*(i+.5)/nFrames);
    const start=Math.max(0,Math.min(samples-N,center-Math.floor(N/2)));
    const frame=new Float64Array(N);
    let energy=0;
    for(let k=0;k<N;k++) {
      const win=.5-.5*Math.cos(2*Math.PI*k/(N-1));
      const v=(buffer.readInt16LE(dataOff+2*(start+k))/32768)*win;
      frame[k]=v;energy+=v*v;
    }
    const vector=[];
    for(const f of freqs) {
      const coef=2*Math.cos(2*Math.PI*f/16000);
      let prev=0, prev2=0;
      for(let k=0;k<N;k++){const v=frame[k]+coef*prev-prev2;prev2=prev;prev=v;}
      const power=Math.max(0, prev*prev+prev2*prev2-coef*prev*prev2);
      vector.push(Math.log1p(power));
    }
    const norm=Math.hypot(...vector)||1;
    huella.push(vector.map(v=>Math.round(1000*v/norm)/1000));
  }
  return {version:1,segundos:Math.round(segundos*100)/100,frames:huella};
}
function similitudLegacy(a,b){
  if(!a || !b || a.version!==1 || b.version!==1 || !Array.isArray(a.frames) || a.frames.length!==24 || !Array.isArray(b.frames) || b.frames.length!==24) return 0;
  if(Math.abs(a.segundos-b.segundos)>Math.max(.65,Math.min(a.segundos,b.segundos)*.35)) return 0;
  let score=0;
  for(let i=0;i<24;i++){
    const x=a.frames[i], y=b.frames[i];
    if(!Array.isArray(x)||!Array.isArray(y)||x.length!==8||y.length!==8)return 0;
    let dot=0;
    for(let j=0;j<8;j++)dot+=x[j]*y[j];
    score+=dot;
  }
  return score/24;
}

function huellaWav(buffer){
 const samples=wavSamples(buffer);if(!samples)return null;
 const f=vectorFeatures(samples);if(!f)return null;
 return {...f,legacy:huellaLegacy(buffer)};
}
function similitud(a,b){
 if(!a||!b)return 0;
 if(a.version===2&&b.version===2)return score(a,b);
 if(a.version===2&&b.version===1&&a.legacy)return similitudLegacy(a.legacy,b);
 if(a.version===1&&b.version===1)return similitudLegacy(a,b);
 return 0;
}
function crearMemoriaAudio({dbPath, Database, now=()=>Date.now()}={}){
 if(!dbPath)throw Error('Falta ruta SQLite');
 const DB=Database||require('./sqlite-android.cjs');const db=new DB(dbPath);
 db.exec(`CREATE TABLE IF NOT EXISTS emma_memoria_audio_config (id INTEGER PRIMARY KEY CHECK(id=1), activa INTEGER NOT NULL DEFAULT 0);
 INSERT OR IGNORE INTO emma_memoria_audio_config(id,activa) VALUES(1,0);
 CREATE TABLE IF NOT EXISTS emma_memoria_audio_frases(id INTEGER PRIMARY KEY AUTOINCREMENT,huella TEXT NOT NULL,texto TEXT NOT NULL,fecha INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS idx_emma_audio_fecha ON emma_memoria_audio_frases(fecha DESC);`);
 const activa=()=>Boolean(db.prepare('SELECT activa FROM emma_memoria_audio_config WHERE id=1').get()?.activa);
 const cantidad=()=>db.prepare('SELECT COUNT(*) AS n FROM emma_memoria_audio_frases').get().n;
 const activar=v=>{db.prepare('UPDATE emma_memoria_audio_config SET activa=? WHERE id=1').run(v?1:0);return activa();};
 const borrar=()=>db.prepare('DELETE FROM emma_memoria_audio_frases').run().changes;
 function buscar(firma){
  if(!activa())return {candidate:null,diagnostico:{motivo:'desactivada'}};
  if(!firma)return {candidate:null,diagnostico:{motivo:'audio_no_valido'}};
  const limite=now()-45*86400000;
  const filas=db.prepare('SELECT huella,texto FROM emma_memoria_audio_frases WHERE fecha>? ORDER BY fecha DESC LIMIT 100').all(limite);
  let mejor=null, segundo=null, validas=0;
  for(const fila of filas){try{
    if(!esConsultaSegura(fila.texto))continue;
    const anterior=JSON.parse(fila.huella);
    const sc=similitud(firma,anterior);
    if(sc>0){validas++;const r={text:fila.texto,score:sc,version:anterior.version};
     if(!mejor||sc>mejor.score){if(mejor&&normalizar(mejor.text)!==normalizar(r.text))segundo=mejor;mejor=r;}
     else if(normalizar(mejor.text)!==normalizar(r.text)&&(!segundo||sc>segundo.score))segundo=r;
    }
  }catch{}}
  const umbral=mejor && mejor.version === 2 ? 0.86 : 0.94;
  const ambigua=segundo&&mejor&&(mejor.score-segundo.score)<.07;
  const aceptada=mejor&&mejor.score>=umbral&&!ambigua;
  return {candidate:aceptada?mejor:null,diagnostico:{motivo:!mejor?'sin_muestras_comparables':ambigua?'ambigua':mejor.score<umbral?'similitud_insuficiente':'coincidencia',score:mejor?Number(mejor.score.toFixed(3)):0,umbral,comparadas:validas,version:mejor?.version||null}};
 }
 function candidata(f){return buscar(f).candidate;}
 function guardar(f,text){
  if(!activa()||!f||f.version!==2||!esConsultaSegura(text))return false;
  db.prepare('INSERT INTO emma_memoria_audio_frases(huella,texto,fecha) VALUES(?,?,?)').run(JSON.stringify(f),text,now());
  db.prepare('DELETE FROM emma_memoria_audio_frases WHERE fecha<? OR id NOT IN(SELECT id FROM emma_memoria_audio_frases ORDER BY id DESC LIMIT 100)').run(now()-45*86400000);
  return true;
 }
 return {activa,activar,borrar,cantidad,candidata,buscar,guardar,huellaWav};
}
function comandoMemoriaAudio(input,memoria) {
  const s=normalizar(input).replace(/[.!?¿¡]+/g,'');
  if(!/\b(memoria|cache) de (?:mis )?audios?\b/.test(s))return null;
  if(/\b(activar|activa|habilitar|habilita|encender|enciende)\b/.test(s)) {
    memoria.activar(true);
    return 'Activé la memoria de audio opcional. Solo intentaré reconocer consultas repetidas y siempre te mostraré la frase para confirmarla antes de enviarla al chat. No guardo tus grabaciones.';
  }
  if(/\b(desactivar|desactiva|apagar|apaga)\b/.test(s)){
    memoria.activar(false);
    return 'Desactivé la memoria de audio. Las frases guardadas siguen disponibles por si decidís reactivarla. Podés pedirme que las borre.';
  }
  if(/\b(borrar|borra|eliminar|elimina|olvidar|olvida|limpiar|limpia)\b/.test(s)){
    const n=memoria.borrar();
    return `Borré ${n} transcripciones aprendidas y sus huellas acústicas. No modifiqué el historial del chat.`;
  }
  if(/\b(estado|cuantas|cuantos|mostrar|mostra|consultar|consulta|que sabes|como funciona)\b/.test(s)) {
    return `La memoria de audio está ${memoria.activa()?'activada':'desactivada'}. Tengo ${memoria.cantidad()} frases acústicas aprendidas. Para usarla, decime «EMMA, activá memoria de audio».`;
  }
  return 'Puedo activar o desactivar la memoria de audio, consultar su estado y borrar las frases aprendidas. ¿Qué preferís?';
}
module.exports={crearMemoriaAudio,comandoMemoriaAudio,huellaWav,similitud,esConsultaSegura};
