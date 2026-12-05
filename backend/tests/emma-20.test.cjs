'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
let DatabaseSync;try { DatabaseSync=require('better-sqlite3'); } catch { DatabaseSync=require('node:sqlite').DatabaseSync; }
const {mkdtempSync,readFileSync,rmSync}=require('node:fs');
const os=require('node:os'),path=require('node:path');
const {crearIntencionesAprendidas}=require('../intenciones-aprendidas.cjs');
const {crearMemoriaAudio,huellaWav,similitud}=require('../memoria-audio.cjs');
function temporal(fn){const dir=mkdtempSync(path.join(os.tmpdir(),'emma20-test-'));try{return fn(path.join(dir,'data.sqlite'));}finally{try{rmSync(dir,{recursive:true,force:true});}catch{/* Windows puede mantener SQLite abierto durante la prueba. */}}}
function aprendizaje(dbPath){return crearIntencionesAprendidas({dbPath,Database:DatabaseSync});}
function wav(tone=250){const n=16000*2,b=Buffer.alloc(44+n*2);b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(n*2,40);
 for(let i=0;i<n;i++){const seg=Math.floor(i/4000),f=tone*(1+seg%3*.12);b.writeInt16LE(Math.round(Math.sin(2*Math.PI*f*i/16000)*8500),44+i*2);}return b;}
test('frases desconocidas se aprenden solo tras éxito y autorización',()=>temporal(p=>{
 const a=aprendizaje(p);a.recordar('Exonera la tarea 3','modelo');a.recordar('Dale cierre a la tarea 3','modelo');
 assert.equal(a.prepararResultado('Marcá tarea 3 como completa','completar_tarea',3),true);
 assert.equal(a.resolver('Exonera la tarea 8'),null);
 assert.match(a.trasConfirmarTarea(),/Aprender frases/);
 assert.match(a.respuestaAsociacion('Aprender frases'),/Aprendí 2/);
 const restarted=aprendizaje(p);
 assert.equal(restarted.resolver('Exonera la tarea 99')?.id,99);
 assert.equal(restarted.resolver('Dale cierre a la tarea 5')?.id,5);
 assert.equal(restarted.resolver('No exonera la tarea 99'),null);
}));
test('cancelar no aprende y olvido requiere confirmación',()=>temporal(p=>{
 const a=aprendizaje(p);a.recordar('Exonera la tarea 3','modelo');a.prepararResultado('marcá la tarea 3','completar_tarea',3);a.descartar();
 assert.equal(a.trasConfirmarTarea(),'');assert.equal(a.resolver('exonera la tarea 3'),null);
 a.recordar('Exonera la tarea 3','modelo');a.prepararResultado('marcá tarea 3','completar_tarea',3);a.trasConfirmarTarea();a.respuestaAsociacion('Aprender frase');
 assert.match(a.respuestaAsociacion('mostrame mis frases aprendidas'),/exonera/);
 assert.match(a.respuestaAsociacion('olvidá la frase aprendida 1'),/olvidar/i);
 assert.ok(a.resolver('exonera la tarea 3'));
 assert.match(a.respuestaAsociacion('Sí, olvidar frase'),/Olvidé/);
 assert.equal(a.resolver('exonera la tarea 3'),null);
}));
test('no aprende operaciones ambiguas ni números discordantes',()=>temporal(p=>{
 const a=aprendizaje(p);a.recordar('exonera la tarea 4','modelo');a.recordar('no completes la tarea 3','modelo');
 assert.equal(a.prepararResultado('completa la tarea 3','completar_tarea',3),false);
 assert.equal(a.trasConfirmarTarea(),'');
}));
test('aprende consulta no destructiva después de aclaración',()=>temporal(p=>{
 const a=aprendizaje(p);a.recordar('cuanta plata me queda en el bolsillo','modelo');
 assert.ok(a.prepararResultado('Mostrame mi saldo','consultar_saldo'));
 assert.match(a.trasConsulta(),/Aprender/);
 a.respuestaAsociacion('Aprender frases');
 assert.equal(aprendizaje(p).resolver('cuanta plata me queda en el bolsillo')?.tipo,'consultar_saldo');
}));
test('huellas v2 se comparan, controles siguen desactivados de inicio',()=>temporal(p=>{
 const mem=crearMemoriaAudio({dbPath:p,Database:DatabaseSync});
 assert.equal(mem.activa(),false);const a=huellaWav(wav()),b=huellaWav(wav());assert.ok(a&&b);assert.equal(a.version,2);assert.ok(similitud(a,b)>0.98);
 mem.activar(true);assert.equal(mem.guardar(a,'¿Cuál es mi saldo?'),true);
 assert.equal(mem.buscar(b).candidate?.text,'¿Cuál es mi saldo?');
 assert.equal(mem.guardar(a,'Gasté 100 pesos'),false);
 mem.borrar();assert.equal(mem.buscar(b).candidate,null);
}));
