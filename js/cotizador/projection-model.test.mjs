import test from 'node:test';
import assert from 'node:assert/strict';
import {printableColumns, normalizeLayout, storeCombination, validateCombinations, PRINT_COLUMN_LIMIT} from './projection-model.js';
import {buildPlaceholders} from './format-model.js';
import {COLUMN_GLOSSARY} from './projection-catalog.js';

const columns = Array.from({length: 24}, (_, i) => ({id: `c${i}`, label: i ? `Columna ${i}` : 'Año'}));
const ids = cols => cols.map(c => c.id);

for (const count of [1, 7, 8, 9, 24]) {
  test(`Una sola selección de hasta ocho columnas: ${count} disponibles`, () => {
    const table = {columns: columns.slice(0, count)};
    assert.deepEqual(printableColumns(table), table.columns.slice(0, PRINT_COLUMN_LIMIT));
  });
}

test('El corte respeta el orden visible sin reagrupar ni repetir columnas', () => {
  const layout = {order: ['c0', 'c9', 'c8', 'c7', 'c6', 'c5', 'c4', 'c3', 'c2', 'c1'], hidden: ['c7'],
    groups: {c9: 'Grupo A', c8: 'Grupo B', c6: 'Grupo A'}};
  const original = structuredClone(layout);
  assert.deepEqual(ids(printableColumns({columns}, layout)), ['c0', 'c9', 'c8', 'c6', 'c5', 'c4', 'c3', 'c2']);
  assert.deepEqual(layout, original);
  assert.equal(columns.length, 24);
});

test('La columna de año no puede ocultarse y los ids obsoletos se ignoran', () => {
  const layout = {order: ['missing', 'c0', 'c0', 'c1'], hidden: columns.map(c => c.id)};
  assert.deepEqual(ids(printableColumns({columns}, layout)), ['c0']);
  assert.deepEqual(printableColumns({columns: []}, layout), []);
});

test('Las combinaciones guardadas conservan selección, orden y grupos sin guardar cifras', () => {
  const layout = normalizeLayout(columns, {order: ['c0', 'c9', 'c8'], hidden: ['c2'], groups: {c9: 'Proyecciones'}});
  const stored = storeCombination([], 'Mi combinación', columns, layout);
  const loaded = validateCombinations(JSON.parse(JSON.stringify(stored)), columns)[0];
  assert.deepEqual(normalizeLayout(columns, loaded), layout);
  assert.deepEqual(printableColumns({columns}, loaded), printableColumns({columns}, layout));
  assert.deepEqual(Object.keys(loaded).sort(), ['groups', 'hidden', 'name', 'order', 'signature']);
});

for (const product of ['cap', 'tra']) {
  test(`El glosario ${product} sólo describe las columnas impresas y en su orden`, () => {
    const labels = Object.keys(COLUMN_GLOSSARY[product]).slice(0, 12);
    const projection = {columns: labels.map((label, i) => ({id: `c${i}`, label}))};
    const layout = {order: ['c0', 'c11', 'c10', 'c9', 'c8', 'c7', 'c6', 'c5', 'c4'], hidden: ['c10']};
    const values = buildPlaceholders({snapshot: {input: {product}}, projection, layout});
    const expected = printableColumns(projection, layout)
      .map(c => `• ${c.label}:${COLUMN_GLOSSARY[product][c.label]}`).join('\n');
    assert.equal(values['|DescripcionProyeccion|'], expected);
    assert.equal(expected.split('\n').length, 8);
  });
}
