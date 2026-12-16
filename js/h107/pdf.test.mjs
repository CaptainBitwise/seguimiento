// Structural rules of the H107: character admission, length budgets and the
// two ruled motive lines. Pure module, no DOM and no pdf-lib.
import test from 'node:test';
import assert from 'node:assert/strict';
import {validateH107, normalizarWinAnsi, safeFileName, splitTwoLines} from './pdf.js';
import {H107_FIELDS} from './fields.js';
import {newPayment} from './payment.js';

const base = () => ({
  poliza: '0123456789',
  fecha: '2026-01-15',
  contratante: {paterno: 'Pérez', materno: 'López', nombres: 'María José', sexo: 'F', gobierno: 'no', cargo: '', dependencia: ''},
  movement: 'rehabilitar',
  periodicidad: '',
  otraPeriodicidad: '',
  motivo: 'Solicito la rehabilitación de la póliza indicada, sujeto a revisión y autorización de GNP.',
  beneficiarios: [],
  agente: {clave: '123456', zona: 'ZONA', nombre: 'Agente Demo'},
  otro: {tipo: '', nombreCorregido: ''}
});

test('Un H107 completo y correcto pasa la validación', () => {
  const check = validateH107(base());
  assert.deepEqual(check.errors, []);
  assert.equal(check.ok, true);
});

test('Las tildes capturadas como combinación se aceptan y quedan compuestas', () => {
  const d = base();
  d.contratante.nombres = 'Jose\u0301 Mari\u0301a';
  const check = validateH107(d);
  assert.deepEqual(check.errors, [], 'la tilde compuesta debe ser admitida');
  assert.equal(normalizarWinAnsi(d.contratante.nombres), 'José María');
});

test('Guiones tipográficos y espacios no separables se normalizan al escribir', () => {
  assert.equal(normalizarWinAnsi('a\u2011b\u2010c\u2015d'), 'a-b-c-d');
  assert.equal(normalizarWinAnsi('1\u00A02\u202F3'), '1 2 3');
  assert.equal(normalizarWinAnsi('x\u200By\u00ADz'), 'xyz');
  assert.equal(normalizarWinAnsi(null), '');
});

test('Los caracteres que el formato PDF no admite se rechazan nombrándolos', () => {
  const d = base();
  d.contratante.nombres = 'María 😀';
  const check = validateH107(d);
  assert.equal(check.ok, false);
  const error = check.errors.join(' | ');
  assert.match(error, /no admite|no admite estos caracteres/i);
  assert.match(error, /U\+1F600/, 'el agente debe saber cuál carácter falla');
  assert.ok(check.errors.every(e => !/undefined/.test(e)), 'sin mensajes rotos');
});

test('Un texto más largo que la caja se rechaza sin truncarse', () => {
  const d = base();
  d.contratante.nombres = 'A'.repeat(H107_FIELDS.contratanteNombre.hardMaxChars + 1);
  const check = validateH107(d);
  assert.equal(check.ok, false);
  assert.match(check.errors.join(' | '), /no cabe en el campo/);
  // El presupuesto de aviso sigue siendo más holgado que el de error.
  const largo = 'A'.repeat(H107_FIELDS.contratanteNombre.maxChars + 1);
  const aviso = validateH107({...d, contratante: {...d.contratante, nombres: largo}});
  assert.equal(aviso.ok, true, 'un texto largo pero escribible solo avisa');
  assert.match(aviso.warnings.join(' | '), /reducirá un poco el tamaño/);
});

test('La validación sigue exigiendo los campos obligatorios', () => {
  const d = base();
  d.poliza = '';
  d.contratante.paterno = '';
  d.motivo = '';
  const check = validateH107(d);
  assert.equal(check.ok, false);
  const error = check.errors.join(' | ');
  assert.match(error, /número de póliza/);
  assert.match(error, /apellido paterno del contratante/);
  assert.match(error, /Escribe el motivo/);
});

test('El nombre de archivo se limpia solo para descargar, nunca en el documento', () => {
  assert.equal(safeFileName('a/b:c*d"e<f>g|h-i'), 'H107-abcdefghi.pdf');
  assert.equal(safeFileName(''), 'H107-POLIZA.pdf');
  assert.equal(safeFileName('  0123456789  '), 'H107-0123456789.pdf');
});

test('El motivo se parte en los dos renglones reales sin truncar palabras', () => {
  const measure = text => text.length * 20; // ancho arbitrario estable para el test
  const short = splitTwoLines('Solicito la rehabilitación de la póliza.', measure);
  assert.equal(short.ok, true);
  assert.equal(short.rest, '');
  assert.ok(short.lines[0].length > 0);
  const long = splitTwoLines('una palabra larguisima que no entra en ningun renglone del formato', measure);
  assert.equal(long.ok, false);
  assert.ok(long.rest.length > 0, 'lo que sobra se reporta, no se corta');
  assert.equal(splitTwoLines('   ', measure).reason, 'vacio');
});
