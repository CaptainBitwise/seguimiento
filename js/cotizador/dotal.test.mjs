// Dotal contra tres cotizaciones impresas por Nautilus 3.1.11.12 (12/12/2026, escenario
// Alto, inflación 5%). Sólo números: las cotizaciones se hicieron con datos ficticios.
import test from 'node:test';
import assert from 'node:assert/strict';
import {quote, ageBounds} from './engine.js';
import {generateNative, aniosProyeccion, plazoPago} from './projection-engine.js';
import {defaultLayout, printableColumns, validateTable, validateDocument} from './projection-model.js';
import {buildPlaceholders, buildFormatBlocks, normalizeSections, sectionOptions} from './format-model.js';
import {paymentForms} from './payment-forms.js';
import {toggleCoverage} from './coverage-rules.js';
import {plazosDe} from './products.js';
import {PRODUCT_DOT, CUOTAS_DOT, CUOTAS_DOT_FUMADOR} from './data-dotal.js';
import FACTORES from './dotal-vg-factors.js';

const CASOS = [
  {nombre: 'H27 P10 Regulares', input: {edad: 27, plan: 1, plazo: 6, seleccion: [1, 15, 8, 2, 7]}, total: 42588, pago: 10,
    primas: {1: 41252, 15: 488, 8: 136, 2: 232, 7: 480}, filas: `
1 27 42588 42588 400000 0 0
2 28 44717 87305 420000 0 0
3 29 46953 134259 441000 44704 33
4 30 49301 183560 463050 88938 48
5 31 51766 235326 486203 139764 59
6 32 54354 289680 510513 204501 71
7 33 57072 346752 536038 285381 82
8 34 59926 406677 562840 384898 95
9 35 62922 469599 590982 495568 106
10 36 66068 535667 620531 620531 116`},
  {nombre: 'H40 P20 pagos a 10', input: {edad: 40, plan: 4, plazo: 16, seleccion: [1, 15, 8, 2]}, total: 32544, pago: 10,
    primas: {1: 28160, 15: 2884, 8: 312, 2: 1188}, filas: `
1 40 32544 32544 400000 0 0
2 41 34171 66715 420000 0 0
3 42 35880 102595 441000 24709 24
4 43 37674 140269 463050 49514 35
5 44 39557 179826 486203 77627 43
6 45 41535 221361 510513 109413 49
7 46 43612 264974 536038 157375 59
8 47 45793 310766 562840 211538 68
9 48 48082 358849 590982 288299 80
10 49 50486 409335 620531 365021 89
11 50 0 409335 651558 415212 101
12 51 0 409335 684136 471322 115
13 52 0 409335 718343 534045 130
14 53 0 409335 754260 591769 145
15 54 0 409335 791973 648887 159
16 55 0 409335 831571 711600 174
17 56 0 409335 873150 772580 189
18 57 0 409335 916807 839035 205
19 58 0 409335 962648 911493 223
20 59 0 409335 1010780 1010780 247`},
  {nombre: 'H40 P20 pagos a 15', input: {edad: 40, plan: 5, plazo: 16, seleccion: [1, 15, 8, 2]}, total: 25152, pago: 15,
    primas: {1: 21928, 15: 2088, 8: 244, 2: 892}, filas: `
1 40 25152 25152 400000 0 0
2 41 26410 51562 420000 0 0
3 42 27730 79292 441000 23042 29
4 43 29117 108408 463050 42378 39
5 44 30572 138981 486203 64252 46
6 45 32101 171082 510513 91004 53
7 46 33706 204788 536038 121702 59
8 47 35391 240179 562840 160089 67
9 48 37161 277340 590982 205780 74
10 49 39019 316359 620531 259829 82
11 50 40970 357329 651558 323394 91
12 51 43018 400348 684136 402108 100
13 52 45169 445517 718343 485635 109
14 53 47428 492945 754260 573916 116
15 54 49799 542744 791973 665613 123
16 55 0 542744 831571 722486 133
17 56 0 542744 873150 784412 145
18 57 0 542744 916807 851879 157
19 58 0 542744 962648 925441 171
20 59 0 542744 1010780 1010780 186`},
];
const COLS = ['Año', 'Edad', 'Prima Anual', 'Prima Anual Acumulada', 'Protección Contratada', 'Valor en Efectivo Proyectado', '% Recuperación sobre Prima Total'];
const full = input => ({product: 'dot', genero: 1, sa: 400000, ahorro: null, ...input});
const value = (t, label, year) => Number(t.rows[year - 1][t.columns.find(c => c.label === label).id]);

for (const caso of CASOS) test(`${caso.nombre}: primas y proyección iguales al impreso`, () => {
  const input = full(caso.input), result = quote(input);
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.deepEqual(Object.fromEntries(result.rows.map(r => [r.id, r.prima])), caso.primas);
  assert.equal(result.totalAnual, caso.total);
  const n = aniosProyeccion('dot', input.plan, input.edad, input.plazo);
  assert.equal(plazoPago('dot', input.plan, input.edad, input.plazo), caso.pago);
  const t = generateNative({input, result}, 5, n);
  const filas = caso.filas.trim().split('\n').map(l => l.split(' ').map(Number));
  assert.equal(filas.length, n);
  filas.forEach((f, i) => assert.deepEqual(COLS.map(c => value(t, c, i + 1)), f, `año ${i + 1}`));
  // La plantilla inicial imprime esas mismas 7 columnas.
  const printed = printableColumns(t, defaultLayout(t.columns, 'dotal', 'dot')).map(c => c.label);
  assert.deepEqual([...printed].sort(), [...COLS].sort());
  assert.equal(validateTable(t).columns.length, t.columns.length);
});

test('el formato lleva los textos y plazos de Dotal', () => {
  const doc = i => { const input = full(CASOS[i].input), result = quote(input), projection = {...generateNative({input, result}, 5, i ? 20 : 10), product: 'dot'};
    return {snapshot: {input, result}, client: '', projection, layout: defaultLayout(projection.columns, 'dotal', 'dot'), format: 'proyeccion',
      scenario: {type: 'predefinido', scenarioId: 3}, sections: normalizeSections('dot', {16: true, 41: true, 19: true, 47: true}, 'proyeccion')}; };
  const a = buildPlaceholders(doc(0)), b = buildPlaceholders(doc(1));
  assert.deepEqual([a['|PLAZOSELECCIONADO|'], a['|PLAZOPAGOSELECCIONADO|'], a['|PLAZO_REAL_SIN_PREFIJO|'], a['|PRIMA|']], ['10 años', '', '10 años', '$42,588']);
  assert.deepEqual([b['|PLAZOSELECCIONADO|'], b['|PLAZOPAGOSELECCIONADO|'], b['|PLAZO_REAL_SIN_PREFIJO|'], b['|PRIMA|']], ['20 años', 'Plazo de pago: 10 años', '10 años', '$32,544']);
  assert.deepEqual([a['|INFLACION|'], a['|TasaInteres|']], ['5.00', '6.05']);
  const texto = JSON.stringify(buildFormatBlocks(doc(0)));
  assert.match(texto, /ahorro garantizado para el cumplimiento/);
  assert.match(texto, /Solo 6 de cada 10 mexicanos/);
  assert.doesNotMatch(texto, /\|[A-Z]/);
  assert.equal(validateDocument(doc(0)), true);
  assert.equal(sectionOptions('dot').length, sectionOptions('tra').length);
});

test('planes y plazos que Nautilus no ofrece se rechazan', () => {
  assert.deepEqual([1, 4, 5].map(p => plazosDe('dot', p).map(z => z.id)), [[6, 11, 16], [11, 16], [16]]);
  assert.equal(quote(full({edad: 40, plan: 5, plazo: 11})).ok, false);
  assert.equal(quote(full({edad: 40, plan: 4, plazo: 6})).ok, false);
  assert.equal(quote(full({edad: 17, plan: 1, plazo: 6})).ok, false);
  assert.equal(quote(full({edad: 40, plan: 1, plazo: 6, sa: 399999})).ok, false);
});

test('toda edad, sexo, hábito, plan y plazo contratable tiene prima y proyección', () => {
  for (const habito of ['no_fumador', 'fumador']) for (const genero of [1, 2]) for (const plan of [1, 4, 5]) for (const {id: plazo} of plazosDe('dot', plan)) {
    const b = ageBounds('dot', plan, plazo, genero, habito === 'fumador' ? 1 : 2);
    assert.deepEqual(b, {min: 18, max: 80});
    for (let edad = b.min; edad <= b.max; edad++) {
      const input = full({edad, plan, plazo, genero, habito}), result = quote(input);
      assert.equal(result.ok, true);
      const t = generateNative({input, result}, 5, aniosProyeccion('dot', plan, edad, plazo));
      const n = t.rows.length;
      assert.equal(value(t, 'Valor en Efectivo Proyectado', n), value(t, 'Protección Contratada', n), 'al vencer se entrega la suma garantizada');
    }
  }
  assert.equal(Object.keys(FACTORES).length, 1512);
  for (const t of [CUOTAS_DOT, CUOTAS_DOT_FUMADOR]) for (const k of ['kt', 'gen']) assert.equal(new Set(t[k].keys).size, t[k].vals.length);
});

test('cada cobertura deja de cobrarse en su edad de cancelación', () => {
  const input = full({edad: 60, plan: 1, plazo: 6, seleccion: [1, 15, 8, 2]}), result = quote(input), t = generateNative({input, result}, 0, 10);
  const prima = id => result.rows.find(r => r.id === id).prima;
  assert.equal(value(t, 'Prima Anual', 5), result.totalAnual);
  assert.equal(value(t, 'Prima Anual', 6), prima(1) + prima(15));
});

test('la Protección Adicional por Fallecimiento suma a la Protección Total', () => {
  const input = full({edad: 35, plan: 1, plazo: 6, seleccion: [1, 9]}), result = quote(input), t = generateNative({input, result}, 5, 10);
  assert.equal(value(t, 'Protección Contratada', 1), 400000);
  assert.equal(value(t, 'Protección Total', 1), 800000);
});

test('dependencias entre coberturas de Nautilus', () => {
  const t = (sel, id, on, edad = 35) => toggleCoverage(sel, id, on, edad).sort((a, b) => a - b);
  assert.deepEqual(t([1, 7], 3, true), [1, 3]);
  assert.deepEqual(t([1, 3], 7, true), [1, 7]);
  assert.deepEqual(t([1, 4], 17, true), [1, 17]);
  assert.deepEqual(t([1], 13, true), [1, 2, 8, 9, 10, 13]);
  assert.deepEqual(t([1, 2, 8, 9, 10, 13, 15], 8, false), [1, 9]);
  assert.deepEqual(t([1, 8, 9, 10, 13], 9, false), [1, 8]);
  assert.deepEqual(t([1], 15, true), [1, 8, 15]);
  assert.deepEqual(t([1], 15, true, 70), [1, 15]);
});

test('formas de pago del catálogo de Dotal', () => {
  assert.deepEqual(paymentForms('dot', 42588, 1).map(p => [p.pagos, p.recargo]), [[1, 0], [2, 4], [4, 6.3], [12, 8]]);
  assert.equal(PRODUCT_DOT.coberturas.some(c => c.id === 18), false);
});
