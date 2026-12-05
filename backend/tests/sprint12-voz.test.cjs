"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { PRESETS, validateWav, processVoiceWav, registerVoiceRoutes } = require("../voice-tts.cjs");
const runFile = promisify(execFile);

function sampleWav() {
  const rate = 24000, seconds = 0.35;
  const count = Math.round(rate * seconds);
  const dataLen = count * 2;
  const wav = Buffer.alloc(44 + dataLen);
  wav.write("RIFF", 0); wav.writeUInt32LE(dataLen + 36, 4);
  wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write("data", 36); wav.writeUInt32LE(dataLen, 40);
  for (let i = 0; i < count; i++) wav.writeInt16LE(Math.round(Math.sin(2 * Math.PI * 220 * i / rate) * 6000), 44 + i * 2);
  return wav;
}

test("solo acepta cuatro perfiles definidos y seguros", () => {
  assert.deepEqual(Object.keys(PRESETS), ["original", "tierno", "juvenil", "jugueton"]);
  assert.equal(PRESETS.original.lengthScale, null);
  assert.ok(PRESETS.juvenil.pitch > 1 && PRESETS.juvenil.pitch < 1.1);
});

test("rechaza archivos que no sean WAV", () => {
  assert.throws(() => validateWav(Buffer.from("hola")), /WAV/);
  assert.equal(validateWav(sampleWav()), 24000);
});

test("perfil original devuelve bytes idénticos y no llama a FFmpeg", async () => {
  const wav = sampleWav();
  const result = await processVoiceWav(wav, "original", {
    runFile: async () => { throw new Error("No debería ejecutarse"); }
  });
  assert.strictEqual(result, wav);
});

test("perfil desconocido no ejecuta un comando externo", async () => {
  await assert.rejects(() => processVoiceWav(sampleWav(), "../../bin"), /desconocido/);
});

test("la ruta TTS rechaza estilo ajeno sin llamar a Piper", async () => {
  let handler;
  const app = { get() {}, post(route, cb) { if (route === "/api/voice/speak") handler = cb; } };
  registerVoiceRoutes(app);
  let status = 0, payload;
  await handler({ body: { text: "Hola", style: "invalido" } }, {
    status(n) { status = n; return this; },
    json(x) { payload = x; return this; }
  });
  assert.equal(status, 400);
  assert.match(payload.error, /inválido/i);
});

test("voz juvenil genera WAV reproducible y conserva frecuencia", async (t) => {
  try { await runFile(process.env.EMMA_FFMPEG_BIN || "ffmpeg", ["-version"], { timeout: 8000 }); }
  catch { t.skip("FFmpeg no instalado en este entorno"); return; }
  const original = sampleWav();
  const result = await processVoiceWav(original, "juvenil");
  assert.equal(validateWav(result), 24000);
  const sizeRatio = result.length / original.length;
  assert.ok(sizeRatio > 0.8 && sizeRatio < 1.2, `duración alterada demasiado: ${sizeRatio}`);
  assert.notDeepEqual(result, original);
});
