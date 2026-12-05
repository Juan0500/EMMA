"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { registerVoiceRoutes } = require("../voice-tts.cjs");

function fakeApp() {
  const routes = new Map();
  return { routes,
    get(path, fn) { routes.set(`GET ${path}`, fn); },
    post(path, fn) { routes.set(`POST ${path}`, fn); }
  };
}
function fakeRes() {
  return { statusCode: 200, body: null, headers: {}, headersSent: false,
    status(status) { this.statusCode = status; return this; },
    set(key, value) { Object.assign(this.headers, typeof key === "string" ? { [key]: value } : key); return this; },
    json(value) { this.body = value; return this; },
    send(value) { this.body = value; return this; }
  };
}
function wav() {
  const audio = Buffer.alloc(44);
  audio.write("RIFF", 0);
  audio.write("WAVE", 8);
  audio.writeUInt32LE(24000, 24);
  return audio;
}
const originalFetch = global.fetch;

test("INT8 envia el texto al servidor local sin tocar Piper", async () => {
  const app = fakeApp(); registerVoiceRoutes(app);
  const fixture = wav();
  let calls = 0;
  global.fetch = async (url, options) => {
    calls++;
    assert.equal(url, "http://127.0.0.1:8080/v1/tts");
    const body = JSON.parse(options.body);
    assert.deepEqual(body, { text: "¡Buenas! Soy EMMA.", language: "Spanish", seed: 42 });
    return { ok: true, headers: { get() { return String(fixture.length); } },
      arrayBuffer: async () => fixture.buffer.slice(fixture.byteOffset, fixture.byteOffset + fixture.byteLength) };
  };
  try {
    const res = fakeRes();
    await app.routes.get("POST /api/voice/speak")({ body: { style: "emma_int8", text: "¡Buenas! Soy EMMA." } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(calls, 1);
    assert.deepEqual(res.body, fixture);
    assert.equal(res.headers["Content-Type"], "audio/wav");
  } finally { global.fetch = originalFetch; }
});

test("estado detecta Qwen encendido y Piper apagado", async () => {
  const app = fakeApp(); registerVoiceRoutes(app);
  global.fetch = async (url) => {
    if (url.endsWith("/info")) throw new Error("offline");
    assert.ok(url.endsWith("/v1/health"));
    return { ok: true, json: async () => ({ status: "ok" }) };
  };
  try {
    const res = fakeRes();
    await app.routes.get("GET /api/voice/status")({}, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.engines.emma_int8, true);
    assert.equal(res.body.engines.piper, false);
    assert.ok(res.body.styles.includes("emma_int8"));
  } finally { global.fetch = originalFetch; }
});

test("INT8 ausente devuelve error sin falsificar la voz con Piper", async () => {
  const app = fakeApp(); registerVoiceRoutes(app);
  global.fetch = async () => { throw new Error("ECONNREFUSED"); };
  try {
    const res = fakeRes();
    await app.routes.get("POST /api/voice/speak")({ body: { style: "emma_int8", text: "Hola" } }, res);
    assert.equal(res.statusCode, 503);
    assert.match(res.body.error, /iniciar-emma-int8/i);
  } finally { global.fetch = originalFetch; }
});

test("limite de INT8 evita generacion excesiva", async () => {
  const app = fakeApp(); registerVoiceRoutes(app);
  const res = fakeRes();
  await app.routes.get("POST /api/voice/speak")({ body: { style: "emma_int8", text: "a".repeat(351) } }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.error, /350/);
});
