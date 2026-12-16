// Trasciende Menores (necesidad 7, producto 7, enfoque 2) contra Nautilus 3.1.11.14.
// Cotejo en vivo 2026-12-16 con datos ficticios: menor hombre de 5 años, no fumador,
// contratante de 35, pago a 10 años, protección $1,000,000, escenario Alto (5 %).
import test from 'node:test';
import assert from 'node:assert/strict';
import {quoteTrasciendeMenores, PRODUCT_TRM, rangoMenorTrm, rangoContratanteTrm, menoresPlaceholders} from './trasciende-menores.js';
import {generateNative, aniosProyeccion, plazoPago} from './projection-engine.js';
import {FORMAT_SECTIONS} from './format-sections.js';
import {buildPlaceholders, normalizeSections} from './format-model.js';
import {paymentForms} from './payment-forms.js';

const CASO = {product: 'trm', edad: 5, genero: 1, habito: 'no_fumador', plan: 4, plazo: 24, sa: 1000000, contratante: 35};

test('catálogo de Menores: planes VPL 1/5/10/15/20, Fallecimiento y MAC, menor de 0 a 17', () => {
  assert.deepEqual(PRODUCT_TRM.planes.map(p => p.pagos), [5, 10, 15, 20, 1]);
  assert.deepEqual(PRODUCT_TRM.coberturas.map(c => c.id), [5, 18]);
  assert.deepEqual(rangoMenorTrm(4), [0, 17]);
  assert.deepEqual(rangoContratanteTrm(4), [18, 90]);
});

test('primas igual a Nautilus: Fallecimiento $20,850 + MAC $298 = $21,148', () => {
  const r = quoteTrasciendeMenores(CASO);
  assert.equal(r.ok, true);
  assert.deepEqual(r.rows.map(x => [x.id, x.sa, x.prima]), [[5, 1000000, 20850], [18, 100000, 298]]);
  assert.equal(r.totalAnual, 21148);
  assert.deepEqual(paymentForms('trm', r.totalAnual, CASO.plan).map(p => p.id), [1, 2, 3, 4]);
});

test('contratante obligatorio salvo pago único; sin él no hay MAC', () => {
  const sin = quoteTrasciendeMenores({...CASO, contratante: ''});
  assert.equal(sin.ok, false);
  assert.equal(sin.errors[0].field, 'contratante');
  const unico = quoteTrasciendeMenores({...CASO, plan: 8, contratante: ''});
  assert.equal(unico.ok, true);
  assert.deepEqual(unico.rows.map(x => x.id), [5]);
  assert.equal(quoteTrasciendeMenores({...CASO, contratante: 91}).errors[0].field, 'contratante');
  assert.equal(quoteTrasciendeMenores({...CASO, edad: 18}).errors[0].field, 'edad');
  assert.equal(quoteTrasciendeMenores({...CASO, sa: 399999}).errors[0].field, 'sa');
});

test('proyección Alto igual a Nautilus celda por celda (20 años)', () => {
  assert.equal(aniosProyeccion('trm', CASO.plan, CASO.edad, CASO.plazo), 95);
  assert.equal(plazoPago('trm', CASO.plan, CASO.edad, CASO.plazo), 10);
  const t = generateNative({input: CASO, result: quoteTrasciendeMenores(CASO)}, 5, 95);
  const col = l => t.rows.slice(0, 20).map(r => Number(r[t.columns.find(c => c.label === l).id]));
  const resto = (a, n) => [...a, ...Array(n).fill(a.at(-1))];
  assert.deepEqual(col('Prima Anual'), [21148, 22205, 23316, 24481, 25706, 26991, 28340, 29757, 31245, 32807, ...Array(10).fill(0)]);
  assert.deepEqual(col('Protección Contratada'), [1000000, 1050000, 1102500, 1157625, 1215506, 1276282, 1340096, 1407100, 1477455, 1551328,
    1628895, 1710339, 1795856, 1885649, 1979932, 2078928, 2182875, 2292018, 2406619, 2526950]);
  assert.deepEqual(col('Valor en Efectivo Proyectado'), [0, 0, 14851, 27193, 43625, 64720, 91395, 124275, 164529, 212842,
    230668, 249881, 270600, 292973, 317106, 343148, 371263, 401607, 434395, 469811]);
  assert.deepEqual(col('% Recuperación sobre Prima Básica'), [0, 0, 23, 30, 38, 46, 54, 62, 72, 81, 88, 95, 103, 112, 121, 131, 142, 153, 166, 179]);
  assert.deepEqual(col('Prima Básica Acumulada'), resto([20850, 42743, 65730, 89866, 115209, 141820, 169761, 199099, 229904, 262249], 10), 'año 2: 42,742.5 → 42,743');
  assert.deepEqual(col('Prima Anual Acumulada'), resto([21148, 43353, 66669, 91151, 116856, 143847, 172187, 201945, 233190, 265997], 10));
});

test('la MAC deja de pagarse cuando el contratante cumple 99', () => {
  const input = {...CASO, plan: 6, contratante: 85};
  const t = generateNative({input, result: quoteTrasciendeMenores(input)}, 0, 95);
  const prima = t.rows.map(r => Number(r.c2));
  const fall = quoteTrasciendeMenores(input).rows.find(r => r.id === 5).prima;
  assert.equal(prima[13], fall + quoteTrasciendeMenores(input).rows.find(r => r.id === 18).prima, 'año 14: contratante de 98');
  assert.equal(prima[14], fall, 'año 15: contratante de 99, sólo Fallecimiento');
});

test('formato: secciones y marcadores de Menores', () => {
  const ids = FORMAT_SECTIONS.trm.map(s => s.id);
  assert.ok(!ids.includes(43), 'Menores no tiene «Complementa tu protección»');
  assert.match(FORMAT_SECTIONS.trm.find(s => s.id === 41).blocks[1].text, /^5 de cada 10 jóvenes no ahorra/);
  assert.match(FORMAT_SECTIONS.trm.find(s => s.id === 18).blocks[0].text, /mejor futuro para tus hijos/);
  const ph = buildPlaceholders({snapshot: {input: {...CASO, edad: 0}, result: quoteTrasciendeMenores({...CASO, edad: 0})}, client: ''});
  assert.equal(ph['|PRODUCTO|'], 'Trasciende');
  assert.equal(ph['|EDADSOL|'], '0');
  assert.equal(ph['|EXTRA_CONTRATANTE|'], 'block');
  assert.equal(ph['|EDADCONTRATANTE|'], '35');
  assert.equal(menoresPlaceholders({snapshot: {input: {...CASO, edad: 1, contratante: ''}}}, {})['|EDADMENORDESCRIPCION|'], 'año');
  assert.equal(menoresPlaceholders({snapshot: {input: {...CASO, contratante: ''}}}, {})['|EXTRA_CONTRATANTE|'], 'none');
  assert.deepEqual(normalizeSections('trm', {}, 'proyeccion').includes(44), true);
});
