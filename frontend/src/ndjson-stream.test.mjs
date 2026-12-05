import test from 'node:test';
import assert from 'node:assert/strict';
import {readNdjsonStream,isAbortError} from './ndjson-stream.mjs';

test('NDJSON conserva eventos aunque una línea llegue partida',async()=>{
 const encoder=new TextEncoder();
 const stream=new ReadableStream({start(controller){
  controller.enqueue(encoder.encode('{"type":"stage","stage":"local_'));
  controller.enqueue(encoder.encode('search"}\n{"type":"delta","text":"Ho"}\n'));
  controller.enqueue(encoder.encode('{"type":"delta","text":"la"}\n{"type":"done"}\n'));
  controller.close();
 }});
 const events=[];await readNdjsonStream(new Response(stream,{status:200}),event=>events.push(event));
 assert.deepEqual(events,[{type:'stage',stage:'local_search'},{type:'delta',text:'Ho'},{type:'delta',text:'la'},{type:'done'}]);
});

test('acepta prefijo data y descarta líneas vacías o DONE',async()=>{
 const stream=new ReadableStream({start(controller){controller.enqueue(new TextEncoder().encode('\ndata: {"type":"done"}\n\ndata: [DONE]\n'));controller.close();}});
 const events=[];await readNdjsonStream(new Response(stream),event=>events.push(event));
 assert.deepEqual(events,[{type:'done'}]);
});

test('propaga el mensaje JSON de una respuesta HTTP fallida',async()=>{
 await assert.rejects(()=>readNdjsonStream(new Response(JSON.stringify({error:'No disponible'}),{status:503}),()=>{}),/No disponible/);
 assert.equal(isAbortError(new DOMException('Cancelada','AbortError')),true);
});
