"use strict";
const test=require('node:test');
const assert=require('node:assert/strict');
const {similitud,huellaWav,esConsultaSegura,comandoMemoriaAudio}=require('../memoria-audio.cjs');
const {validarRespuesta,intencionNoJustificada,respuestaSegura}=require('../recuperacion-segura.cjs');
function synthetic(freq=200){
 const samples=16000*2, b=Buffer.alloc(44+samples*2);
 b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(samples*2,40);
 for(let i=0;i<samples;i++)b.writeInt16LE(Math.trunc(13000*Math.sin(2*Math.PI*freq*i/16000)),44+i*2);
 return b;
}
test('huellas reproducibles con un mismo WAV',()=>{
 const f=huellaWav(synthetic());assert.ok(f);assert.ok(similitud(f,f)>.975);
});
test('no se empareja audio de distinta frecuencia',()=>{
 const a=huellaWav(synthetic(200)),b=huellaWav(synthetic(500));
 assert.ok(similitud(a,b)<.975);
});
test('no se empareja audio de distinta duración',()=>{
 const a=huellaWav(synthetic()),b={...a,segundos:10};assert.equal(similitud(a,b),0);
});
test('no se memorizan operaciones ni cifras',()=>{
 assert.equal(esConsultaSegura('Gasté 100 pesos'),false);
 assert.equal(esConsultaSegura('¿Cuánto gasté en la tarea 5?'),false);
 assert.equal(esConsultaSegura('¿Cuál es mi saldo?'),true);
});
test('la memoria requiere comando explícito',()=>{
 const s={on:false,entries:0}, memory={activar(v){s.on=v},activa(){return s.on},cantidad(){return s.entries},borrar(){return 0}};
 assert.equal(comandoMemoriaAudio('hola',memory),null);
 assert.match(comandoMemoriaAudio('EMMA, activá memoria de audio',memory),/Activé/);
 assert.equal(s.on,true);
 assert.match(comandoMemoriaAudio('EMMA, desactivá memoria de audio',memory),/Desactivé/);
 assert.equal(s.on,false);
});
test('salida vacía o errónea se rechaza',()=>{
 assert.equal(validarRespuesta({tipo:'general'},''),false);
 assert.equal(validarRespuesta(null,'ok'),false);
 assert.equal(validarRespuesta({tipo:'general'},'Todo bien'),true);
 assert.match(respuestaSegura().reply,/No pude interpretar/);
});

test('ninguna accion destructiva sugerida por Qwen sin orden explicita',()=>{
 assert.equal(intencionNoJustificada({tipo:'completar_tarea'},'¿Qué tareas tengo?'),true);
 assert.equal(intencionNoJustificada({tipo:'completar_tarea'},'Completá la tarea 3'),false);
 assert.equal(intencionNoJustificada({tipo:'establecer_saldo_inicial'},'¿Cuál es mi saldo?'),true);
});
