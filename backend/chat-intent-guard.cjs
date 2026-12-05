"use strict";
const limpio = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/^[¿¡\s]*(?:emma[,.:]?\s*)?/, "").trim();
function esInicioTarea(s) {
  return /^(?:quiero|necesito|me gustaria|podes|puedes)?\s*(?:crear|crea|registrar|registra|anotar|anota|agregar|agrega|guardar|guarda)\s+(?:(?:una|la|nueva)\s+)?tarea\s*[.!?]*$/.test(limpio(s));
}
function esDeclaracionHabito(s) {
  const t=limpio(s);
  if (/\b(?:recorda|recuerda|recordame|registrar|registra|crear|crea|anota|agenda)\b/.test(t)) return false;
  return /^(?:casi siempre|por lo general|generalmente|normalmente|habitualmente|suelo|acostumbro|usualmente|a menudo)\b/.test(t) &&
    /\b(?:estudio|estudiar|trabajo|trabajar|voy|hago|prefiero|duermo|salgo|me levanto|como|almuerzo|ceno)\b/.test(t);
}
module.exports={esInicioTarea,esDeclaracionHabito};
