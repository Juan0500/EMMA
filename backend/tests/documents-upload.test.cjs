const test = require("node:test");
const assert = require("node:assert/strict");
const { createDocuments } = require("../anythingllm.cjs");
const settings = { url: "http://127.0.0.1:3001", workspace: "apuntes", key: "prueba" };
test("la lista muestra títulos originales y tolera metadatos inválidos", async () => {
  const client = createDocuments({ readConfig: () => settings, fetchApi: async () => ({
    ok: true, json: async () => ({ workspace: [{ name: "Apuntes", documents: [
      { filename: "interno.json", metadata: JSON.stringify({ title: "Clase.pdf" }) },
      { filename: "notas.txt-12345678-1234-1234-1234-123456789abc.json", metadata: "inválido" }
    ] }] })
  }) });
  assert.deepEqual((await client.status()).documents, ["Clase.pdf", "notas.txt"]);
});
test("la carga envía multipart al espacio configurado", async () => {
  const client = createDocuments({
    readConfig: () => settings,
    fetchApi: async (url, options) => {
      assert.equal(url, "http://127.0.0.1:3001/api/v1/document/upload");
      assert.equal(options.headers["Content-Type"], undefined);
      assert.equal(options.body.get("addToWorkspaces"), "apuntes");
      assert.equal(options.body.get("file").name, "apuntes.txt");
      assert.equal(await options.body.get("file").text(), "Datos de prueba");
      return { ok: true, json: async () => ({ success: true }) };
    }
  });
  assert.deepEqual(await client.upload("apuntes.txt", Buffer.from("Datos de prueba")), { success: true });
});
test("rechaza ejecutables, rutas y archivos vacíos antes de transmitirlos", async () => {
  const client = createDocuments({ readConfig: () => settings, fetchApi: () => { throw Error("No debe transmitir"); } });
  for (const name of ["programa.exe", "../apuntes.txt", "carpeta\\apuntes.txt"]) {
    await assert.rejects(client.upload(name, Buffer.from("x")), /nombre válido/);
  }
  await assert.rejects(client.upload("apuntes.txt", Buffer.alloc(0)), /10 MB/);
  await assert.rejects(client.upload("apuntes.txt", Buffer.alloc(10 * 1024 * 1024 + 1)), /10 MB/);
});
