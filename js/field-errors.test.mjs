import test from 'node:test';
import assert from 'node:assert/strict';
import {fieldMessage} from './field-errors.js';

test('cada error dice qué corregir y nombra el campo', () => {
  assert.equal(fieldMessage({valueMissing: true}, {name: 'Cliente o contratante'}), 'Completa «Cliente o contratante».');
  assert.equal(fieldMessage({valueMissing: true}, {name: 'Moneda', type: 'select-one'}), 'Elige una opción en «Moneda».');
  assert.equal(fieldMessage({valueMissing: true}, {type: 'checkbox'}), 'Marca esta casilla para continuar.');
  assert.equal(fieldMessage({tooShort: true}, {minLength: 12}), 'Escribe al menos 12 caracteres.');
  assert.match(fieldMessage({typeMismatch: true}, {type: 'email'}), /nombre@dominio\.com/);
});

test('un formato especial usa la ayuda del propio campo', () => {
  assert.equal(fieldMessage({patternMismatch: true}, {name: 'Importe', hint: 'Solo números.'}), 'Solo números.');
  assert.equal(fieldMessage({patternMismatch: true}, {name: 'Importe'}), 'Revisa el formato de «Importe».');
});
