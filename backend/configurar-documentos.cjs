"use strict";
const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline/promises");
const { configPath, createDocuments } = require("./anythingllm.cjs");
(async () => {
  const input = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    console.log("Activá Developer API en AnythingLLM y copiá la clave y el identificador del espacio.");
    const url = (await input.question("URL local de AnythingLLM (ej. http://127.0.0.1:3001): ")).trim();
    const workspace = (await input.question("Identificador del espacio (slug): ")).trim();
    const key = (await input.question("Clave API (se muestra mientras la escribís): ")).trim();
    const config = { url, workspace, key };
    const client = createDocuments({ readConfig: () => config });
    const status = await client.status();
    fs.mkdirSync(path.dirname(configPath()), { recursive: true });
    fs.writeFileSync(configPath(), JSON.stringify(config, null, 2), { mode: 0o600 });
    console.log("Conexión verificada con " + status.workspace + ". Configuración guardada fuera del proyecto.");
  } finally { input.close(); }
})().catch(error => { console.error(error.message); process.exitCode = 1; });
