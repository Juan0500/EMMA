const { test } = require('node:test');
const assert = require('node:assert/strict');
const { registerVoiceRoutes } = require('../voice-tts.cjs');
function fakeApp() {
  const routes = new Map();
  return {
    routes,
    get(route, handler) { routes.set(`GET ${route}`, handler); },
    post(route, handler) { routes.set(`POST ${route}`, handler); },
  };
}
function mockRes() {
  return {
    statusCode: 200, body: null, headers: {}, headersSent: false,
    status(value) { this.statusCode = value; return this; },
    set(value, additional) { Object.assign(this.headers, typeof value === 'string' ? {[value]: additional} : value); return this; },
    json(value) { this.body = value; return this; },
    send(value) { this.body = value; return this; },
  };
}
const originalFetch = global.fetch;

// Direct route invocation avoids requiring Express or running Piper in tests.
test('TTS registra endpoints y valida texto antes de llamar a Piper', async () => {
  const app = fakeApp(); registerVoiceRoutes(app);
  assert.ok(app.routes.has('GET /api/voice/status'));
  assert.ok(app.routes.has('POST /api/voice/speak'));
  const res = mockRes();
  await app.routes.get('POST /api/voice/speak')({body:{text:''}},res);
  assert.equal(res.statusCode,400);
  const res2 = mockRes();
  await app.routes.get('POST /api/voice/speak')({body:{text:'x'.repeat(901)}},res2);
  assert.equal(res2.statusCode,400);
});

test('Piper devuelve audio WAV local, proxy lo entrega con audio/wav', async () => {
  const app = fakeApp(); registerVoiceRoutes(app);
  const wav = Buffer.alloc(44);
  wav.write('RIFF',0); wav.writeUInt32LE(36,4); wav.write('WAVE',8);
  wav.write('fmt ',12); wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20);
  wav.writeUInt16LE(1,22); wav.writeUInt32LE(22050,24); wav.write('data',36);
  let url;
  global.fetch = async (dest, options) => {
    url=dest;
    assert.equal(JSON.parse(options.body).text,'Hola EMMA');
    return {ok:true, headers:{get:()=>String(wav.length)}, arrayBuffer:async()=>wav.buffer.slice(wav.byteOffset,wav.byteOffset+wav.byteLength)};
  };
  const res = mockRes();
  try {
    await app.routes.get('POST /api/voice/speak')({body:{text:'Hola EMMA'}},res);
    assert.equal(url,'http://127.0.0.1:5000/synthesize');
    assert.equal(res.statusCode,200);
    assert.equal(res.headers['Content-Type'],'audio/wav');
    assert.equal(res.body.length,44);
  } finally { global.fetch = originalFetch; }
});

test('Piper desconectado no bloquea otras rutas', async () => {
  const app = fakeApp(); registerVoiceRoutes(app);
  global.fetch = async () => {throw new Error('ECONNREFUSED')};
  const res = mockRes();
  try {
    await app.routes.get('POST /api/voice/speak')({body:{text:'Prueba'}},res);
    assert.equal(res.statusCode,503);
    assert.match(res.body.error,/Piper/);
  } finally { global.fetch = originalFetch; }
});
