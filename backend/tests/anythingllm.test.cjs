const test = require("node:test");
const assert = require("node:assert/strict");
const { createDocuments } = require("../anythingllm.cjs");
const settings = { url: "http://127.0.0.1:3001", workspace: "apuntes", key: "clave-de-prueba" };
test("consulta documental usa query y devuelve fuentes sin exponer la clave", async () => {
  const client = createDocuments({ readConfig: () => settings, fetchApi: async (url, options) => {
    assert.equal(url, "http://127.0.0.1:3001/api/v1/workspace/apuntes/chat");
    assert.equal(JSON.parse(options.body).mode, "query");
    assert.equal(options.headers.Authorization, "Bearer clave-de-prueba");
    return { ok: true, json: async () => ({ textResponse: "Respuesta", sources: [{ title: "Apuntes.pdf" }] }) };
  }});
  const result = await client.query("¿Qué temas hay?");
  assert.match(result.reply, /Apuntes.pdf/);
  assert.doesNotMatch(JSON.stringify(result), /clave-de-prueba/);
});
test("configuración ausente y conexión fallida dan instrucciones útiles", async () => {
  const missing = createDocuments({ readConfig: () => ({}) });
  await assert.rejects(missing.query("Pregunta"), /configurar-documentos/);
  const disconnected = createDocuments({ readConfig: () => settings, fetchApi: async () => { throw Error("ECONNREFUSED"); } });
  await assert.rejects(disconnected.query("Pregunta"), /No pude conectar/);
});
test("rechaza destinos remotos y credenciales inválidas", async () => {
  const remote = createDocuments({ readConfig: () => ({ ...settings, url: "https://example.com" }) });
  await assert.rejects(remote.query("Pregunta"), /dirección local/);
  const unauthorized = createDocuments({ readConfig: () => settings, fetchApi: async () => ({ status: 401, ok: false }) });
  await assert.rejects(unauthorized.query("Pregunta"), /rechazó la clave/);
});
