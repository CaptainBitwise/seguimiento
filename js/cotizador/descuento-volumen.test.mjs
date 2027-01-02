// DescuentoPorVolumen de Nautilus 3.1.11.14 (liberación 175): se resta a la cuota de Fallecimiento.
// Los importes salen de sus tablas (CuotaBase, Descuento, RecargoFijo) y de su regla «cuota − descuento».
// Cotejado en vivo con Nautilus 3.1.11.14 el 2027-01-02 (ver el primer caso).
import test from 'node:test';
import assert from 'node:assert/strict';
import {quote, descuentoVolumen} from './engine.js';
import {generateNative} from './projection-engine.js';
import {quoteTrasciendeMenores} from './trasciende-menores.js';
import {nativeDocument} from './consolida-native-pdf.fixture.mjs';
import {buildPlaceholders} from './format-model.js';

const cap = over => ({product: 'cap', edad: 35, genero: 1, habito: 'no_fumador', plan: 4, plazo: 25, sa: 5000000, ahorro: 30000, seleccion: [5], ...over});
const tra = over => ({product: 'tra', edad: 35, genero: 1, habito: 'no_fumador', plan: 8, plazo: 24, sa: 2000000, ahorro: null, seleccion: [5], ...over});
const fall = input => quote(input).rows.find(r => r.id === 5).prima;

test('cotejo en vivo: Capitaliza $5,000,000 y Trasciende pago único $2,000,000', () => {
  const primas = input => { const r = quote(input); return [Object.fromEntries(r.rows.map(x => [x.id, x.prima])), r.totalAnual]; };
  // La pantalla de Nautilus trunca la Exención (102.588 → 102); el total sí la redondea.
  assert.deepEqual(primas(cap({seleccion: [5, 2, 8]})), [{5: 11950, 2: 3150, 8: 103}, 45203]);
  assert.deepEqual(primas(tra({seleccion: [5, 2]})), [{5: 570920, 2: 50260}, 621180]);
});

test('Capitaliza Temporal: (3.47 − descuento) por millar más $600', () => {
  assert.equal(fall(cap({sa: 999999})), 4070);
  assert.equal(fall(cap({sa: 1000000})), 4050);      // 0.02
  assert.equal(fall(cap({sa: 2500000})), 7550);      // 0.69
  assert.equal(fall(cap()), 11950);                  // 1.20
});

test('Trasciende pago único: (304.46 − descuento) por millar', () => {
  assert.equal(fall(tra({sa: 999999})), 304460);
  assert.equal(fall(tra({sa: 1000000})), 289460);    // 15
  assert.equal(fall(tra()), 570920);                 // 19
});

test('planes y productos sin descuento no cambian', () => {
  for (const plan of [4, 5, 7]) assert.equal(descuentoVolumen('tra', plan, 24, 35, 1, 2, 50000000), 0);
  assert.equal(descuentoVolumen('cap', 4, 24, 35, 1, 2, 50000000), 0);   // A edad 100
  for (const p of ['con', 'dot', 'pro', 'pab']) assert.equal(descuentoVolumen(p, 1, 22, 35, 1, 2, 50000000), 0);
});

test('sólo baja Fallecimiento: las demás coberturas conservan su prima y la proyección usa la nueva', () => {
  const r = quote(cap({seleccion: [5, 2, 8]})), flat = quote(cap({seleccion: [5, 2, 8], sa: 999999}));
  assert.ok(r.rows.find(x => x.id === 2).prima > flat.rows.find(x => x.id === 2).prima * 4.9);
  const input = tra(), result = quote(input), tabla = generateNative({input, result}, 0, 3);
  assert.equal(Number(tabla.rows[0].c2), result.totalAnual);
});

test('Trasciende Menores usa la misma tabla que Trasciende', () => {
  const q = sa => quoteTrasciendeMenores({product: 'trm', edad: 5, genero: 1, habito: 'no_fumador', plan: 8, plazo: 24, sa, contratante: null}).rows.find(r => r.id === 5).prima;
  assert.equal(q(2000000), q(1000000) * 2 - 2 * 4000);   // de 15 a 19 por millar
});

test('«Un mes gratis» sólo aparece en Trasciende con pago mensual, como en Nautilus', () => {
  const con = nativeDocument();
  for (const [product, visible] of [['tra', 'inline'], ['dot', 'none'], ['con', 'none']]) {
    const document = product === 'con' ? {...con, paymentFormId: 4} : {snapshot: {input: product === 'tra' ? tra() : {product: 'dot', edad: 35, genero: 1, habito: 'no_fumador', plan: 1, plazo: 11, sa: 400000, seleccion: [1]}}, paymentFormId: 4};
    document.snapshot.result ??= quote(document.snapshot.input);
    assert.equal(buildPlaceholders(document)['|MENSAJEMENSUAL|'], visible, product);
  }
});

test('Consolida: Aportación Total Acumulada suma el ahorro adicional a la prima', () => {
  const tabla = extra => { const d = nativeDocument({input: extra}); const id = Object.fromEntries(d.projection.columns.map(c => [c.label, c.id])); return d.projection.rows.map(r => [Number(r[id['Prima Total  Acumulada']]), Number(r[id['Aportación Total Acumulada']])]); };
  assert.ok(tabla({}).every(([p, a]) => p === a));
  const con = tabla({ahorrosAdicionales: {1: 1000, 3: 500}});
  assert.deepEqual(con.slice(0, 4).map(([p, a]) => a - p), [1000, 1000, 1500, 1500]);
});
