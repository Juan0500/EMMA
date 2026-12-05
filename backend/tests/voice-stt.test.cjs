const test = require("node:test");
const assert = require("node:assert/strict");
const { extractTranscription } = require("../voice-stt.cjs");

test("transcripción JSON con dos segmentos", () => {
  assert.equal(extractTranscription({transcription:[{text:" Hola"},{text:" EMMA, cómo estás"}]}), "Hola EMMA, cómo estás");
});
test("archivo sin segmentos no inventa respuesta", () => {
  assert.equal(extractTranscription({transcription:[]}), "");
});
