"use strict";
// Pruebas sin abrir la SQLite real del usuario. Solo verifican el analizador puro.
const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const original = Module._load;
Module._load = function (id, parent, isMain) {
  if (id === 'better-sqlite3') return class DatabaseMock {};
  if (id === './db.cjs' && parent?.filename?.endsWith('personal-memory.cjs')) return { dbPath: '/tmp/no-create.sqlite' };
  return original.call(this, id, parent, isMain);
};
const { interpretarEnsenanza, interpretarOlvido, categoriaPorSignificado } = require('../personal-memory.cjs');
Module._load = original;

test('Recordá que xis es comida produce enseñanza con Alimentación', () => {
  assert.deepEqual(interpretarEnsenanza('Emma, recordá que xis es comida'), {
    termino:'xis', significado:'comida', categoria:'Alimentación'
  });
});
test('Aprendé que facu significa universidad clasifica Educación', () => {
  assert.equal(interpretarEnsenanza('Emma, aprendé que facu significa universidad').categoria,'Educación');
});
test('Permite olvidar un término explícitamente', () => {
  assert.equal(interpretarOlvido('Emma, olvidá xis').termino,'xis');
});
test('No interpreta afirmaciones normales como orden de enseñanza', () => {
  assert.equal(interpretarEnsenanza('Hoy comí un xis con papas'),null);
  assert.equal(categoriaPorSignificado('algo que nunca definí'),null);
});
