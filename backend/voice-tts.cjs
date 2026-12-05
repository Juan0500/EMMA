"use strict";

// Síntesis local: Piper HTTP -> (opcional) procesamiento ligero FFmpeg -> WAV.
// No modifica STT, no envía datos a Internet y no conserva audios.
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const runFile = promisify(execFile);

const PIPER_BASE = "http://127.0.0.1:5000";
// El servidor C de Qwen3-TTS se inicia por separado en WSL2. Solo localhost.
const QWEN_BASE = "http://127.0.0.1:8080";
const EMMA_INT8 = "emma_int8";
const QWEN_MAX_CHARS = 350; // Las respuestas extensas tardan demasiado en CPU.
const MAX_CHARS = 900;
const MAX_AUDIO_BYTES = 16 * 1024 * 1024;
const FFMPEG = process.env.EMMA_FFMPEG_BIN || "ffmpeg";
let synthesizing = false;

// Una voz de Piper puede tener un carácter propio. Estos perfiles no sustituyen
// el hablante original; permiten comparar retoques moderados sin instalar modelos.
const PRESETS = Object.freeze({
  original: Object.freeze({ pitch: 1.0, lengthScale: null }),
  tierno: Object.freeze({ pitch: 1.045, lengthScale: 1.05 }),
  juvenil: Object.freeze({ pitch: 1.085, lengthScale: 0.99 }),
  jugueton: Object.freeze({ pitch: 1.12, lengthScale: 0.96 })
});

function isWav(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length >= 44 &&
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WAVE";
}

function validateWav(buffer) {
  if (!isWav(buffer) || buffer.length > MAX_AUDIO_BYTES) {
    throw new Error("El motor de voz no devolvió un WAV válido o superó el límite de tamaño.");
  }
  // Piper genera audio mono PCM; el formato RIFF contiene la frecuencia en byte 24.
  const sampleRate = buffer.readUInt32LE(24);
  if (sampleRate < 8000 || sampleRate > 96000) {
    throw new Error("La frecuencia de muestreo del WAV no es válida.");
  }
  return sampleRate;
}

async function processVoiceWav(buffer, preset, options = {}) {
  const voice = PRESETS[preset];
  if (!voice) throw new Error("Estilo de voz desconocido.");
  const sampleRate = validateWav(buffer);
  if (preset === "original") return buffer;

  const ffmpegBin = options.ffmpegBin || FFMPEG;
  const processFile = options.runFile || runFile;
  const fsApi = options.fsApi || fs;
  const tempDir = await fsApi.mkdtemp(path.join(os.tmpdir(), "emma-voz-"));
  try {
    const inputFile = path.join(tempDir, "entrada.wav");
    const outputFile = path.join(tempDir, "salida.wav");
    await fsApi.writeFile(inputFile, buffer);
    const factor = voice.pitch;
    // asetrate aumenta un poco el tono; aresample conserva la frecuencia de salida;
    // atempo compensa el cambio de duración sin volver a modificar el tono.
    const filter = `asetrate=${Math.round(sampleRate * factor)},aresample=${sampleRate},atempo=${(1 / factor).toFixed(6)}`;
    await processFile(ffmpegBin, [
      "-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", inputFile,
      "-af", filter, "-ar", String(sampleRate), "-ac", "1",
      "-c:a", "pcm_s16le", outputFile
    ], { timeout: 30000, windowsHide: true, maxBuffer: 512 * 1024 });
    const result = await fsApi.readFile(outputFile);
    validateWav(result);
    return result;
  } finally {
    await fsApi.rm(tempDir, { recursive: true, force: true }).catch(() => {});
  }
}

// Se conserva el contrato de /api/voice/speak para Android y el frontend existente.
// INT8 utiliza la huella vocal emma.bin que el servidor de WSL2 carga al arrancar.
function registerVoiceRoutes(app) {
  app.get("/api/voice/status", async (_req, res) => {
    const [piper, qwen] = await Promise.all([
      fetch(`${PIPER_BASE}/info`, { signal: AbortSignal.timeout(2500) })
        .then(async (r) => r.ok ? (await r.json()) : null).catch(() => null),
      fetch(`${QWEN_BASE}/v1/health`, { signal: AbortSignal.timeout(2500) })
        .then(async (r) => r.ok ? (await r.json()) : null).catch(() => null)
    ]);
    const int8Ready = qwen?.status === "ok";
    const piperReady = Boolean(piper);
    res.set("Cache-Control", "no-store");
    res.status(int8Ready || piperReady ? 200 : 503).json({
      available: int8Ready || piperReady,
      voice: int8Ready ? "EMMA · Qwen3-TTS INT8" : (piper?.name || piper?.voice || "Piper local"),
      styles: [...Object.keys(PRESETS), EMMA_INT8],
      engines: { emma_int8: int8Ready, piper: piperReady }
    });
  });

  app.post("/api/voice/speak", async (req, res) => {
    const text = req.body?.text;
    const preset = req.body?.style ?? "original"; // Mantiene compatibilidad.
    if (typeof text !== "string" || !text.trim() || text.length > MAX_CHARS) {
      return res.status(400).json({ error: `El texto debe contener entre 1 y ${MAX_CHARS} caracteres.` });
    }
    if (typeof preset !== "string" || (preset !== EMMA_INT8 && !PRESETS[preset])) {
      return res.status(400).json({ error: "Estilo de voz inválido." });
    }
    if (preset === EMMA_INT8 && text.length > QWEN_MAX_CHARS) {
      return res.status(400).json({ error: `Por ahora, la voz INT8 admite hasta ${QWEN_MAX_CHARS} caracteres por intervención. Probá una frase más corta o elegí Piper.` });
    }
    if (synthesizing) return res.status(429).json({ error: "EMMA está generando otro audio. Volvé a intentarlo." });
    synthesizing = true;
    try {
      let audio;
      if (preset === EMMA_INT8) {
        // El perfil emma.bin y el modo INT8 se cargan en el iniciador de WSL2;
        // cada petición solo proporciona texto y lenguaje. Sin tono artificial.
        let response;
        try {
          response = await fetch(`${QWEN_BASE}/v1/tts`, {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ text: text.trim(), language: "Spanish", seed: 42 }),
            signal: AbortSignal.timeout(180000)
          });
        } catch (err) {
          throw new Error("INT8 no responde. Abrí iniciar-emma-int8.cmd y dejá la ventana del motor abierta.", { cause: err });
        }
        if (!response.ok) throw new Error(`INT8 devolvió HTTP ${response.status}. Revisá la ventana del motor.`);
        const size = Number(response.headers.get("content-length"));
        if (Number.isFinite(size) && size > MAX_AUDIO_BYTES) throw new Error("El audio INT8 supera el límite permitido.");
        audio = Buffer.from(await response.arrayBuffer());
        validateWav(audio);
      } else {
        const payload = { text: text.trim() };
        if (PRESETS[preset].lengthScale !== null) {
          payload.length_scale = PRESETS[preset].lengthScale;
        }
        const response = await fetch(`${PIPER_BASE}/synthesize`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload), signal: AbortSignal.timeout(90000)
        });
        if (!response.ok) throw new Error(`Piper HTTP ${response.status}`);
        const reportedSize = Number(response.headers.get("content-length"));
        if (reportedSize > MAX_AUDIO_BYTES) throw new Error("El audio generado excede el tamaño permitido");
        const initial = Buffer.from(await response.arrayBuffer());
        validateWav(initial);
        audio = await processVoiceWav(initial, preset);
      }
      res.set({ "Content-Type": "audio/wav", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      res.send(audio);
    } catch (err) {
      console.error(preset === EMMA_INT8 ? "Qwen TTS:" : "Piper TTS:", err.message);
      if (!res.headersSent) res.status(503).json({
        error: preset === EMMA_INT8
          ? (err.message.startsWith("INT8") ? err.message : "No pude generar la voz INT8. Revisá el servidor WSL2.")
          : "No pude generar esta voz. Revisá Piper y FFmpeg; podés elegir Original mientras tanto."
      });
    } finally {
      synthesizing = false;
    }
  });
}

module.exports = { PRESETS, isWav, validateWav, processVoiceWav, registerVoiceRoutes };
