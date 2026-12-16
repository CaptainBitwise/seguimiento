// The field map is the single source of truth for the H107: agents and the
// generator both read it, so its invariants are pinned here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {H107_FIELDS, MOTIVO_LINEAS, MOTIVO_MAX_CHARS, SIGNATURE_FIELDS, WRITABLE_FIELDS} from './fields.js';

const entries = Object.entries(H107_FIELDS);
const flat = entries.flatMap(([key, value]) => Array.isArray(value) ? value.map((f, i) => [`${key}[${i}]`, f]) : [[key, value]]);
const textFields = flat.filter(([, f]) => f.type === 'Tx');
const buttonFields = flat.filter(([, f]) => f.type === 'Btn');

test('Cada columna del H107 declara nombre de campo PDF, página y significado', () => {
  assert.ok(flat.length >= 20, 'la tabla cubre las cinco páginas del formato');
  for (const [key, f] of flat) {
    assert.ok(f.name, `${key}: falta el nombre del campo PDF`);
    assert.ok([1, 3, 4, 5].includes(f.page), `${key}: página fuera del formato`);
    assert.ok(['Tx', 'Btn'].includes(f.type), `${key}: tipo desconocido`);
    assert.ok(f.meaning, `${key}: falta el significado para los mensajes de error`);
  }
  for (const [key] of buttonFields) assert.ok(H107_FIELDS[key], key);
});

test('Los presupuestos de caracteres son coherentes y nunca truncan en silencio', () => {
  for (const [key, f] of textFields) {
    assert.ok(f.w > 0 && f.h > 0, `${key}: caja sin dimensiones`);
    assert.ok(Number.isInteger(f.maxChars) && f.maxChars > 0, `${key}: maxChars inválido`);
    assert.ok(Number.isInteger(f.hardMaxChars), `${key}: hardMaxChars inválido`);
    assert.ok(f.maxChars <= f.hardMaxChars, `${key}: aviso más estricto que el error`);
    assert.ok(f.minFontSize > 0 && f.minFontSize <= f.fontSize, `${key}: tamaños de letra incoherentes`);
  }
  assert.ok(textFields.every(([, f]) => f.type === 'Tx'));
});

test('WRITABLE_FIELDS documenta exactamente las columnas escribibles', () => {
  const declaradas = flat.map(([, f]) => f.name);
  assert.deepEqual([...WRITABLE_FIELDS].sort(), [...declaradas].sort());
  assert.equal(new Set(WRITABLE_FIELDS).size, WRITABLE_FIELDS.length, 'sin nombres repetidos');
  for (const firma of SIGNATURE_FIELDS) {
    assert.ok(!WRITABLE_FIELDS.includes(firma), `nunca se escribe ${firma}`);
  }
  assert.equal(SIGNATURE_FIELDS.length, 5);
});

test('Las dos líneas del motivo y su presupuesto salen de la tabla', () => {
  assert.equal(MOTIVO_LINEAS[0].key, 'motivo1');
  assert.equal(MOTIVO_LINEAS[1].key, 'motivo2');
  assert.equal(MOTIVO_LINEAS[0].width, H107_FIELDS.motivo1.w - 2);
  assert.equal(MOTIVO_LINEAS[1].size, H107_FIELDS.motivo2.fontSize);
  assert.equal(MOTIVO_MAX_CHARS, H107_FIELDS.motivo1.maxChars + H107_FIELDS.motivo2.maxChars);
  for (const linea of MOTIVO_LINEAS) assert.ok(H107_FIELDS[linea.key].name === linea.name);
});
