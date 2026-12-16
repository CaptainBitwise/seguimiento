// Columnas completas de Capitaliza y ahorro adicional, contra cifras impresas por
// Nautilus 3.1.11.12 (cotizaciones de referencia; sólo números, sin datos personales).
import test from 'node:test';
import assert from 'node:assert/strict';
import {quote} from './engine.js';
import {generateNative, verifyNative} from './projection-engine.js';
import {normalizeSavings, DEFAULT_SAVINGS, savingsConflict, projectSavings, TOPE_ART151} from './capitaliza-ahorro.js';
import {defaultLayout, printableColumns, validateTable, CAPITALIZA_TEMPLATE, PRINT_COLUMN_LIMIT} from './projection-model.js';
import {PROJECTION_COLUMNS} from './projection-catalog.js';
import {normalizeScenario, scenarioValues, defaultScenario} from './scenario-catalog.js';
import {buildPlaceholders} from './format-model.js';

const snap = input => ({input, result: quote(input)});
const H38 = {product: 'cap', genero: 1, edad: 38, plan: 4, plazo: 24, sa: 10000, ahorro: 30000, seleccion: [5, 2, 8]};
const H73 = {product: 'cap', genero: 1, edad: 73, plan: 4, plazo: 25, sa: 10000, ahorro: 1000000, seleccion: [5]};
const value = (table, label, year) => {
  const col = table.columns.find(c => c.label === label);
  assert.ok(col, `falta la columna ${label}`);
  return Number(table.rows[year - 1][col.id]);
};
const T10 = 'Tasa Histórica de 10 años', T5 = 'Tasa Histórica de 5 años';

test('la plantilla por defecto son las 8 columnas pedidas, en su orden, y lo demás queda disponible', () => {
  const t = generateNative(snap(H38), 4, 62, 5.43, {rate5: 4.13});
  const layout = defaultLayout(t.columns, 'capitaliza', 'cap');
  const printed = printableColumns(t, layout);
  assert.deepEqual(printed.map(c => c.label), [...CAPITALIZA_TEMPLATE]);
  assert.equal(printed.length, PRINT_COLUMN_LIMIT);
  assert.equal(layout.hidden.length, t.columns.length - PRINT_COLUMN_LIMIT);
  assert.equal(validateTable(t).columns.length, t.columns.length);
  const rows = {
    1: [1, 31130, 30000, 31130, 15626, 39064, 10000, 49064],
    2: [2, 32375, 31200, 63505, 16278, 69946, 10400, 80346],
    10: [10, 44308, 42699, 373750, 22573, 447749, 14233, 461982],
    11: [11, 0, 0, 373750, 23515, 466428, 14802, 481230],
  };
  for (const [year, expected] of Object.entries(rows))
    assert.deepEqual(printed.map(c => Number(t.rows[year - 1][c.id])), expected, `año ${year}`);
});

test('todas las columnas de Nautilus para un objetivo de ahorro están y sus etiquetas existen en el catálogo', () => {
  const labels = new Set(generateNative(snap(H38), 4, 10, 5.43).columns.map(c => c.label));
  const deseadas = PROJECTION_COLUMNS.cap.map(c => c.label).filter(l => !/Ahorro [23]\/|2do|3er/.test(l));
  assert.deepEqual(deseadas.filter(l => !labels.has(l)), []);
  assert.equal(labels.size, deseadas.length + 1, 'sólo se agrega «Monto deducible al Art. 151»');
});

test('la tasa de 5 años reproduce el resumen de Nautilus (H38 y H73)', () => {
  const a = generateNative(snap(H38), 4, 62, 5.43, {rate5: 4.13});
  assert.equal(value(a, `Prem. de Leal. del Obj. de Ahorro/ ${T5}`, 10), 19939);
  assert.equal(value(a, `Proyec. del Obj. de Ahorro/${T5}`, 10), 417930);
  const b = generateNative(snap(H73), 4, 10, 5.43, {rate5: 4.13});
  assert.equal(value(b, `Proyec. del Obj. de Ahorro/${T10}`, 10), 14924954);
  assert.equal(value(b, `Proyec. del Obj. de Ahorro/${T5}`, 10), 13930997);
  // Sin tasa de 5 años no se inventa la cifra.
  const c = generateNative(snap(H73), 4, 10, 5.43);
  const col = c.columns.find(x => x.label === `Proyec. del Obj. de Ahorro/${T5}`);
  assert.equal(c.rows[0][col.id], '—');
});

test('el ahorro adicional reproduce la proyección impresa (H73 con 12,000 en los años 1 y 2)', () => {
  const extras = {rate5: 4.13, savings: {aportaciones: {1: 12000, 2: 12000}, tasasPropias: false}};
  const t = generateNative(snap(H73), 4, 10, 5.43, extras);
  const label = `Proyección de Aportaciones Adicionales/ ${T10}`;
  assert.deepEqual([1, 3, 5, 7, 9].map(y => value(t, label, y)), [12652, 27401, 30458, 33856, 37632]);
  // No toca el objetivo de ahorro ni las primas; sí suma a saldo y protección.
  const base = generateNative(snap(H73), 4, 10, 5.43, {rate5: 4.13});
  for (const l of ['Aportación Anual', `Proyec. del Obj. de Ahorro/${T10}`, `Prem. de Leal. del Obj. de Ahorro/ ${T10}`])
    for (let y = 1; y <= 10; y++) assert.equal(value(t, l, y), value(base, l, y));
  assert.equal(value(t, `Saldo Total/${T10}`, 1), 1302147 + 12652);
  assert.equal(value(t, `Protec. Tot./ ${T10}`, 1), 1312147 + 12652);
  assert.equal(value(t, 'Aportación Total', 1), 1001217 + 12000);
  assert.equal(value(t, 'Aportación Total Acumulada', 2), 2042483 + 24000);
  assert.ok(verifyNative({...t, product: 'cap'}, snap(H73), 4, 5.43, extras) > 8);
  assert.throws(() => verifyNative({...t, product: 'cap'}, snap(H73), 4, 5.43, {rate5: 4.13}), /no corresponde/);
});

test('por defecto el ahorro adicional lleva tasas personalizadas de 11% y 11%, aparte de las del objetivo', () => {
  assert.equal(normalizeSavings(null), null);
  assert.deepEqual([DEFAULT_SAVINGS.tasasPropias, DEFAULT_SAVINGS.rate5, DEFAULT_SAVINGS.rate10], [true, 11, 11]);
  const t = generateNative(snap(H73), 4, 10, 5.43, {rate5: 4.13, savings: {aportaciones: {1: 12000}}});
  assert.equal(value(t, `Proyección de Aportaciones Adicionales/ ${T10}`, 1), 13320);
  assert.equal(value(t, `Proyección de Aportaciones Adicionales/ ${T5}`, 1), 13320);
  assert.equal(value(t, `Proyec. del Obj. de Ahorro/${T10}`, 10), 14924954);
  assert.equal(normalizeSavings({tasasPropias: false}).tasasPropias, false);
  assert.equal(normalizeSavings({aportaciones: {1: 1}, rate10: 0}).rate10, 0);
});

test('retiros: se descuentan en su año y nunca pueden superar lo aportado', () => {
  const s = normalizeSavings({aportaciones: {1: 10000}, retiros: {3: 4000}, tasasPropias: false});
  const serie = projectSavings(s, 3, 0, 10);
  assert.ok(Math.abs(serie[2].saldo10 - ((10000 * 1.1 * 1.1) - 4000) * 1.1) < 1e-6);
  assert.equal(savingsConflict(s, 10), null);
  assert.equal(savingsConflict(normalizeSavings({aportaciones: {2: 100}, retiros: {1: 50}}), 10), 1);
  assert.equal(savingsConflict(normalizeSavings({aportaciones: {1: 100}, retiros: {2: 60, 4: 60}}), 10), 4);
});

test('Art. 151: la aportación adicional deduce sólo hasta 5 UMA', () => {
  const t = generateNative(snap(H38), 0, 3, 5.43, {savings: {aportaciones: {1: 50000, 2: 900000}}});
  assert.equal(value(t, 'Monto deducible al Art. 151', 1), 80000);
  assert.equal(value(t, 'Monto deducible al Art. 151', 2), Math.round(TOPE_ART151));
  assert.equal(value(t, 'Monto deducible al Art. 151', 3), 30000);
});

test('Art. 151 tras el plazo de pago: la aportación adicional sigue deduciendo hasta 5 UMA (Nautilus 3.1.11.14)', () => {
  // H38 paga 10 años. Nautilus 3.1.11.12 dejaba el tope en 0 desde el año 11; la liberación 175 lo quitó.
  const t = generateNative(snap(H38), 0, 13, 5.43, {savings: {aportaciones: {11: 50000, 12: 900000}}});
  assert.equal(value(t, 'Aportación Anual', 11), 0);
  assert.equal(value(t, 'Monto deducible al Art. 151', 10), 30000);
  assert.equal(value(t, 'Monto deducible al Art. 151', 11), 50000);
  assert.equal(value(t, 'Monto deducible al Art. 151', 12), Math.round(TOPE_ART151));
  assert.equal(value(t, 'Monto deducible al Art. 151', 13), 0);
  // El tope crece con la inflación del escenario igual que durante el plazo de pago.
  const c = generateNative(snap(H38), 4, 12, 5.43, {savings: {aportaciones: {12: 900000}}});
  assert.equal(value(c, 'Monto deducible al Art. 151', 12), Math.round(TOPE_ART151 * 1.04 ** 11));
});

test('el escenario guarda el ahorro adicional sólo si existe y descarta importes no válidos', () => {
  assert.deepEqual(normalizeScenario('cap', null), defaultScenario('cap'));
  assert.equal('savings' in normalizeScenario('cap', {savings: {aportaciones: {1: 0, 2: 'x', 3: -5}}}), false);
  const v = scenarioValues('cap', {savings: {aportaciones: {1: 5000}, tasasPropias: true, rate5: 3, rate10: 4}});
  assert.deepEqual(v.savings, {aportaciones: {1: 5000}, retiros: {}, tasasPropias: true, rate5: 3, rate10: 4});
});

test('el resumen del PDF toma el año de vencimiento y no incluye el ahorro adicional', () => {
  const snapshot = snap(H38);
  const t = generateNative(snapshot, 4, 62, 5.43, {rate5: 4.13, savings: {aportaciones: {1: 12000}}});
  const p = buildPlaceholders({snapshot, projection: t, layout: defaultLayout(t.columns, 'capitaliza', 'cap')});
  assert.equal(p['|PREMIOLEALTAD10|'], '$22,573');
  assert.equal(p['|AHORROTOTAL10|'], '$447,749');
  assert.equal(p['|PREMIOLEALTAD5|'], '$19,939');
  assert.equal(p['|AHORROTOTAL5|'], '$417,930');
});
