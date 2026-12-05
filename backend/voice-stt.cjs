"use strict";

// POST /api/voice/transcribe: bytes audio -> FFmpeg WAV 16 kHz -> whisper.cpp CLI.
// Whisper solo transcribe; el frontend pasa el texto por /api/chat, con confirmación de operaciones.
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const runFile = promisify(execFile);

const root = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), "AppData", "Local"), "EMMA", "whisper");
const cli = process.env.EMMA_WHISPER_BIN || path.join(root, "whisper-cli.exe");
const model = process.env.EMMA_WHISPER_MODEL || path.join(root, "ggml-base.bin");
// Whisper interpreta el prompt como contexto de transcripción, NO como una instrucción.
// Frases naturales (con el nombre Emma como palabra, no sigla) ayudan al vocabulario.
// No se reemplazan palabras en el resultado ni se inventa "Emma" si no se reconoció.
// Se puede desactivar con EMMA_WHISPER_PROMPT= (vacío).
const initialPrompt = process.env.EMMA_WHISPER_PROMPT === undefined
  ? "Emma, ¿qué tareas tengo pendientes? Emma, gasté pesos uruguayos en un xis. Emma, tomé el ómnibus a la facultad. Emma, cargué nafta."
  : String(process.env.EMMA_WHISPER_PROMPT).slice(0, 320);
const threads = Math.max(1, Math.min(8, Number.parseInt(process.env.EMMA_WHISPER_THREADS || "4", 10) || 4));
// El aumento de beam puede ayudar al reconocimiento a cambio de más CPU.
const beamSize = Math.max(1, Math.min(10, Number.parseInt(process.env.EMMA_WHISPER_BEAM_SIZE || "5", 10) || 5));
// Opcional; 1.0 conserva la velocidad original. No hay garantía de mejora al ralentizar.
const tempoValue = Number(process.env.EMMA_AUDIO_TEMPO || "1");
const tempo = Number.isFinite(tempoValue) && tempoValue >= 0.85 && tempoValue <= 1
  ? tempoValue : 1;
const ffmpeg = process.env.EMMA_FFMPEG_BIN || "ffmpeg";
// RNNoise es opcional. Por defecto no filtramos para evitar deformar una voz limpia.
// Se activa con EMMA_DENOISE=rnnoise y el modelo std.rnnn instalado localmente.
const denoiseMode = process.env.EMMA_DENOISE === "rnnoise" ? "rnnoise" : "off";
const denoiseModel = process.env.EMMA_RNNOISE_MODEL || path.join(root, "std.rnnn");
const denoiseModelName = path.basename(denoiseModel);
const maxBytes = 8 * 1024 * 1024;
let busy = false;

function buildConversionArgs({ inputFile, wav, denoise = "off", denoiseFile = "std.rnnn", tempoFactor = 1 }) {
  const args = ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", inputFile, "-t", "30"];
  const filters = [];
  if (denoise === "rnnoise") {
    filters.push("aformat=channel_layouts=mono", "aresample=48000", `arnndn=m=${denoiseFile}:mix=0.75`, "aresample=16000");
  }
  if (tempoFactor < 1) filters.push(`atempo=${tempoFactor.toFixed(2)}`);
  if (filters.length) args.push("-af", filters.join(","));
  args.push("-ar", "16000", "-ac", "1", "-c:a", "pcm_s16le", wav);
  return args;
}

function buildWhisperArgs({ modelPath, wav, outputBase, cpuThreads = 4, beam = 5, prompt = "" }) {
  const args = ["-m", modelPath, "-f", wav, "-l", "es", "-t", String(cpuThreads),
    "-ng", "-nt", "-oj", "-of", outputBase, "-bs", String(beam)];
  if (prompt.trim()) args.push("--prompt", prompt.trim());
  return args;
}

function extractTranscription(json) {
  const transcript = json?.transcription;
  if (!Array.isArray(transcript)) return "";
  return transcript.map((item) => String(item?.text || "")).join(" ").replace(/\s+/g, " ").trim();
}

function registerSpeechRoutes(app, memoriaAudio = null) {
  const express = require("express");
  app.get("/api/voice/transcribe/status", async (_req, res) => {
    const available = await Promise.all([fs.access(cli), fs.access(model)]).then(() => true).catch(() => false);
    const denoiseReady = denoiseMode !== "rnnoise" || await fs.access(denoiseModel).then(() => true).catch(() => false);
    res.status(available && denoiseReady ? 200 : 503).json({
      available: available && denoiseReady,
      model: path.basename(model),
      noiseReduction: denoiseMode,
      noiseModelAvailable: denoiseReady,
      audioTempo: tempo,
      beamSize,
      contextualPrompt: Boolean(initialPrompt.trim()),
      message: !available ? `Falta whisper-cli.exe o ${path.basename(model)}` :
        !denoiseReady ? `Falta el modelo de limpieza ${denoiseModelName}. Ejecuta descargar-rnnoise.cmd.` :
        "Whisper disponible"
    });
  });

  const readAudio = express.raw({
    type: ["audio/webm", "audio/mp4", "audio/ogg", "audio/wav", "audio/x-wav"],
    limit: "8mb",
  });

  app.post("/api/voice/transcribe", readAudio, async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length < 1000 || req.body.length > maxBytes) {
      return res.status(400).json({ error: "Audio vacío, demasiado pequeño o de más de 8 MB." });
    }
    if (busy) return res.status(429).json({ error: "EMMA ya está transcribiendo otro audio." });
    busy = true;
    let tmp;
    try {
      await fs.access(cli);
      await fs.access(model);
      if (denoiseMode === "rnnoise") {
        await fs.access(denoiseModel);
        if (!/^[A-Za-z0-9_.-]+$/.test(denoiseModelName)) throw new Error("Nombre de modelo RNNoise no válido.");
      }
      tmp = await fs.mkdtemp(path.join(os.tmpdir(), "emma-stt-"));
      const inputFile = path.join(tmp, "input.audio");
      const wav = path.join(tmp, "input.wav");
      const outputBase = path.join(tmp, "transcription");
      await fs.writeFile(inputFile, req.body);
      // Máximo 30 segundos, 16 kHz, PCM s16le mono: requerido por whisper-cli.
      // 48 kHz mono para RNNoise, luego 16 kHz WAV para whisper.cpp.
      // Usamos basename + cwd para evitar problemas de escapes con rutas C:\ de Windows.
      const convertArgs = buildConversionArgs({ inputFile, wav,
        denoise: denoiseMode, denoiseFile: denoiseModelName, tempoFactor: tempo });
      await runFile(ffmpeg, convertArgs, {
        timeout: 45000, windowsHide: true, maxBuffer: 512 * 1024,
        cwd: denoiseMode === "rnnoise" ? path.dirname(denoiseModel) : undefined
      });
      let huella = null;
      let diagnosticoAudio = null;
      try {
        if (memoriaAudio?.activa()) huella = memoriaAudio.huellaWav(await fs.readFile(wav));
        const forzar = req.get("X-EMMA-Force-Transcription") === "1";
        if (huella && !forzar) {
          const resultadoAudio = memoriaAudio.buscar(huella);
          diagnosticoAudio = resultadoAudio.diagnostico;
          const coincidencia = resultadoAudio.candidate;
          if (coincidencia) {
            res.set("Cache-Control", "no-store");
            return res.json({ text: coincidencia.text, candidate: true, audioMemory:{diagnostico:diagnosticoAudio, cantidad:memoriaAudio.cantidad()},
              requiresUserConfirmation: true, engine: "memoria-audio" });
          }
        }
      } catch (err) { console.warn("La memoria de audio no está disponible; continúo con Whisper:", err.message); }
      const args = buildWhisperArgs({modelPath: model, wav, outputBase,
        cpuThreads: threads, beam: beamSize, prompt: initialPrompt});
      await runFile(cli, args,
        { timeout: 240000, windowsHide: true, cwd: path.dirname(cli), maxBuffer: 1024 * 1024 });
      const obj = JSON.parse(await fs.readFile(`${outputBase}.json`, "utf8"));
      const text = extractTranscription(obj);
      if (!text || text.length > 2000) return res.status(422).json({ error: "No se pudo reconocer una frase válida. Reintentá con voz más clara." });
      let guardada=false;
      try { if (huella) guardada=Boolean(memoriaAudio.guardar(huella, text)); } catch (err) { console.warn("No se guardó la huella:", err.message); }
      res.set("Cache-Control", "no-store");
      res.json({ text, engine: "whisper.cpp", language: "es", noiseReduction: denoiseMode,
        audioMemory: memoriaAudio?.activa() ? {guardada, cantidad:memoriaAudio.cantidad(), diagnostico:diagnosticoAudio, motivo:guardada?'consulta_guardada':'frase_no_elegible_o_audio_no_valido'} : {activa:false},
        model: path.basename(model), audioTempo: tempo, requiresActionConfirmation: true });
    } catch (err) {
      console.error("Whisper STT:", err.message);
      const missing = err.code === "ENOENT";
      res.status(503).json({ error: missing ?
        "Falta instalar Whisper o FFmpeg. Revisá LEEME.txt y las rutas de Windows." :
        "No pude transcribir el audio. Revisá los componentes de Whisper y la consola del backend." });
    } finally {
      busy = false;
      if (tmp) await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
    }
  });
}

module.exports = { registerSpeechRoutes, extractTranscription, buildConversionArgs, buildWhisperArgs };
