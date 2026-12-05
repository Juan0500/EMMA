"use strict";
// Adaptador local Ollama -> llama.cpp: conserva las llamadas de EMMA.
// Puertos locales: Ollama compatible 11434 -> llama-server 8080.
const http = require("node:http");
const LLAMA_URL = "http://127.0.0.1:8080/v1/chat/completions";
const SERVER_PORT = 11434;

function startBridge() {
  const server = http.createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    if (req.method !== "POST" || req.url !== "/api/chat") {
      res.writeHead(404).end(JSON.stringify({ error: "Ruta no disponible" }));
      return;
    }
    let raw = "";
    try {
      for await (const chunk of req) {
        raw += chunk.toString("utf8");
        if (raw.length > 128000) throw new Error("Petición demasiado grande");
      }
      const b = JSON.parse(raw);
      const options = b.options || {};
      const payload = {
        model: "emma",
        messages: Array.isArray(b.messages) ? b.messages : [],
        stream: false,
        temperature: Number.isFinite(Number(options.temperature)) ? Number(options.temperature) : 0,
        max_tokens: Math.min(500,Math.max(1,Number(options.num_predict) || 200))
      };
      if (b.format && typeof b.format === "object") {
        payload.response_format = {type: "json_schema", schema: b.format};
      } else if (b.format === "json") {
        payload.response_format = {type: "json_object"};
      }
      const t0 = Date.now();
      const response = await fetch(LLAMA_URL, {
        method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify(payload), signal: AbortSignal.timeout(125000)
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        res.writeHead(response.status).end(JSON.stringify({error: data.error || "Error en llama.cpp", details: data}));
        return;
      }
      const content = data.choices?.[0]?.message?.content || "";
      const totalMs = Date.now() - t0;
      res.writeHead(200).end(JSON.stringify({
        model: b.model || "emma", done: true,
        message: {role: "assistant", content},
        total_duration: totalMs * 1e6,
        prompt_eval_count: data.usage?.prompt_tokens || 0,
        eval_count: data.usage?.completion_tokens || 0
      }));
    } catch (err) {
      console.error("Puente llama.cpp:",err.message);
      if (!res.headersSent) res.writeHead(503).end(JSON.stringify({error: "Comprobá que llama-server esté activo en el puerto 8080", detail: err.message}));
    }
  });
  server.listen(SERVER_PORT, "127.0.0.1", () => console.log("EMMA puente Ollama: http://127.0.0.1:11434 -> llama.cpp:8080"));
  return server;
}
module.exports = { startBridge };
if (require.main === module) startBridge();
