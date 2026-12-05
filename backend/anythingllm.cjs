"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

function configPath() {
  const dir = process.env.EMMA_DATA_DIR || (process.platform === "win32"
    ? path.join(process.env.LOCALAPPDATA, "EMMA") : path.join(os.homedir(), ".emma"));
  return path.join(dir, "anythingllm.json");
}

function createDocuments({ fetchApi = (...args) => fetch(...args), readConfig } = {}) {
  function config() {
    let saved = {};
    if (readConfig) saved = readConfig();
    else if (fs.existsSync(configPath())) saved = JSON.parse(fs.readFileSync(configPath(), "utf8"));
    const url = new URL(process.env.EMMA_ANYTHINGLLM_URL || saved.url || "http://127.0.0.1:3001");
    if (!["http:", "https:"].includes(url.protocol) || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
        || url.username || url.password || url.search || url.hash) {
      throw new Error("Configurá una dirección local de AnythingLLM.");
    }
    if (url.port === String(process.env.EMMA_PORT || 3002)) throw new Error("AnythingLLM y EMMA deben usar puertos distintos.");
    const key = process.env.EMMA_ANYTHINGLLM_KEY || saved.key;
    const workspace = process.env.EMMA_ANYTHINGLLM_WORKSPACE || saved.workspace;
    if (!key || !workspace) throw new Error("Configurá AnythingLLM ejecutando configurar-documentos.cmd.");
    return { base: url.origin + "/api/v1", key, workspace };
  }

  async function request(endpoint, body, multipart = false) {
    const settings = config();
    let response;
    try {
      response = await fetchApi(settings.base + endpoint(settings), {
        method: body ? "POST" : "GET",
        headers: { Authorization: "Bearer " + settings.key, ...(!multipart ? { "Content-Type": "application/json" } : {}) },
        ...(body ? { body: multipart ? body : JSON.stringify(body) } : {}),
        redirect: "error",
        signal: AbortSignal.timeout(multipart ? 170000 : body ? 120000 : 8000)
      });
    } catch {
      throw new Error("No pude conectar con AnythingLLM. Abrí la aplicación y comprobá el puerto de su API.");
    }
    if (response.status === 401 || response.status === 403) throw new Error("AnythingLLM rechazó la clave API. Revisala en configurar-documentos.cmd.");
    if (response.status === 404) throw new Error("No encontré el espacio de documentos. Revisá su identificador.");
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      if (/ollama.*(reach|respond|connect)|fetch failed/i.test(String(detail.error || ""))) {
        throw new Error("AnythingLLM no puede conectar con Ollama. Abrí Ollama o ejecutá iniciar-emma.cmd y volvé a preguntar.");
      }
      throw new Error("AnythingLLM devolvió un error. Revisá su estado y el modelo configurado.");
    }
    return response.json();
  }

  async function status() {
    const result = await request(c => "/workspace/" + encodeURIComponent(c.workspace));
    const workspaces = result.workspace;
    if (!Array.isArray(workspaces) || !workspaces.length) throw new Error("El espacio configurado no existe.");
    const documents = (workspaces[0].documents || []).map(document => {
      let metadata = document.metadata;
      if (typeof metadata === "string") {
        try { metadata = JSON.parse(metadata); } catch { metadata = null; }
      }
      const title = metadata && typeof metadata.title === "string" ? metadata.title : null;
      return title || String(document.filename || document.name || document.docpath || "Documento")
        .replace(/^.*[\\/]/, "").replace(/-[a-f0-9-]{32,36}\.json$/i, "");
    });
    return { connected: true, workspace: workspaces[0].name || config().workspace, documents };
  }

  async function query(question) {
    if (typeof question !== "string" || !question.trim() || question.length > 2000) throw new Error("Escribí una pregunta de hasta 2000 caracteres.");
    const result = await request(c => "/workspace/" + encodeURIComponent(c.workspace) + "/chat",
      { message: question.trim(), mode: "query" });
    if (result.error || result.type === "abort") throw new Error("AnythingLLM no pudo consultar los documentos. Revisá el modelo y los archivos del espacio.");
    if (typeof result.textResponse !== "string" || !result.textResponse.trim()) throw new Error("AnythingLLM devolvió una respuesta vacía.");
    const sources = [...new Set((Array.isArray(result.sources) ? result.sources : [])
      .map(source => source.title || source.name).filter(name => typeof name === "string")
      .map(name => name.replace(/[\r\n]/g, " ").slice(0, 160)))].slice(0, 8);
    return { reply: result.textResponse.trim() + (sources.length ? "\n\nFuentes consultadas\n" + sources.map(name => "• " + name).join("\n") : ""),
      source: "documentos" };
  }
  async function upload(name, buffer) {
    if (typeof name !== "string" || name.length > 180 || /[\\/\r\n]/.test(name) || !/\.(pdf|docx|txt|md)$/i.test(name)) {
      throw new Error("Elegí un PDF, DOCX, TXT o Markdown con un nombre válido.");
    }
    if (!Buffer.isBuffer(buffer) || !buffer.length || buffer.length > 10 * 1024 * 1024) {
      throw new Error("El documento debe ocupar entre 1 byte y 10 MB.");
    }
    const data = new FormData();
    data.append("file", new Blob([buffer]), name);
    data.append("addToWorkspaces", config().workspace);
    const result = await request(() => "/document/upload", data, true);
    if (!result.success) throw new Error("El documento no terminó de indexarse. Actualizá la lista y revisá AnythingLLM antes de volver a subirlo.");
    return { success: true };
  }
  return { status, query, upload };
}

function registerDocuments(app) {
  const documents = createDocuments();
  const readFile = require("express").raw({ type: "application/octet-stream", limit: "10mb" });
  app.post("/api/documents/upload", (req, res, next) => {
    readFile(req, res, error => {
      if (error) return res.status(error.status === 413 ? 413 : 400).json({ error: "No pude recibir el archivo. El máximo permitido es 10 MB." });
      next();
    });
  }, async (req, res) => {
    try { res.json(await documents.upload(req.query.name, req.body)); }
    catch (error) { res.status(400).json({ error: error.message }); }
  });
  app.get("/api/documents/status", async (_req, res) => {
    try { res.json(await documents.status()); }
    catch (error) { res.json({ connected: false, detail: error.message }); }
  });
  return documents;
}
module.exports = { createDocuments, registerDocuments, configPath };
