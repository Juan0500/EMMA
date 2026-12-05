'use strict';
const {randomUUID}=require('node:crypto');
const activeRequests=new Map();

// Instala el transporte antes de la demostración y del resto de middlewares.
// Así las capas existentes (historial, formato conversacional y saneamiento de
// demo) siguen envolviendo res.json y solo cambia la entrega final al navegador.
function registerChatStreamTransport(app){
 app.use((req,res,next)=>{
  if(req.method!=='POST'||req.path!=='/api/chat/stream')return next();
  const requestId=/^[a-zA-Z0-9_-]{8,80}$/.test(String(req.headers['x-emma-request-id']||''))?String(req.headers['x-emma-request-id']):randomUUID();
  const controller=new AbortController();let finished=false,headers=false;
  activeRequests.set(requestId,controller);
  const start=Date.now();
  function prepare(){
   if(headers||res.headersSent)return;headers=true;
   res.statusCode=res.statusCode||200;
   res.setHeader('Content-Type','application/x-ndjson; charset=utf-8');
   res.setHeader('Cache-Control','no-store, no-transform');
   res.setHeader('X-Accel-Buffering','no');
   res.setHeader('X-Emma-Request-ID',requestId);
   res.flushHeaders?.();
  }
  function write(event){
   if(finished||res.destroyed||res.writableEnded)return false;
   prepare();return res.write(JSON.stringify({...event,requestId,elapsedMs:Date.now()-start})+'\n');
  }
  req.emmaSignal=controller.signal;
  req.emmaProgress=(stage,label,meta={})=>write({type:'stage',stage,label,...meta});
  req.emmaDelta=text=>{if(text)write({type:'delta',text:String(text)});};
  res.json=payload=>{
   if(finished||res.destroyed||res.writableEnded)return res;
   write({type:'result',status:res.statusCode||200,data:payload});
   write({type:'done'});finished=true;activeRequests.delete(requestId);clearInterval(heartbeat);res.end();return res;
  };
  const heartbeat=setInterval(()=>write({type:'heartbeat'}),15000);heartbeat.unref?.();
  const abort=()=>{activeRequests.delete(requestId);if(!finished){controller.abort();clearInterval(heartbeat);}};
  req.once('aborted',abort);
  res.once('close',abort);
  next();
 });
}

function cancelChatRequest(requestId){
 const controller=activeRequests.get(String(requestId||''));if(!controller)return false;
 activeRequests.delete(String(requestId));controller.abort();return true;
}

module.exports={registerChatStreamTransport,cancelChatRequest};
