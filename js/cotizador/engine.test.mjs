import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PRODUCTS, SCOPE, CUOTA_SCALE} from './data.js';
import {quote, cuota, recargoFijo, ageBounds, rangoEdad, rangoSa, keyOf, formatMoney} from './engine.js';

const fixtures = JSON.parse(readFileSync(new URL('./fixtures.json', import.meta.url), 'utf8'));

// Los 13 PDF de cotización de Nautilus (8 Capitaliza + 5 Trasciende).
// Cada fila del PDF es terreno verificado: 38 líneas en total.
test('Las 13 cotizaciones de referencia coinciden exactamente con Nautilus', () => {
  assert.equal(fixtures.length, 13);
  let lines = 0;
  for (const f of fixtures) {
    const expected = f.rows.map(r => ({cob: r.cob === 'EXEN_CAP' ? 8 : r.cob, sa: r.sa, prima: r.prima}));
    const result = quote({
      product: f.product, edad: f.edad, genero: f.genero, plan: f.plan, plazo: f.plazo,
      sa: f.sa, ahorro: f.ahorro, seleccion: expected.map(r => r.cob),
    });
    assert.deepEqual(result.errors, [], `${f.file}: ${result.errors.map(e => e.message).join(' | ')}`);
    const got = result.rows.map(r => ({cob: r.id, sa: r.sa, prima: r.prima})).sort((a, b) => a.cob - b.cob);
    const want = expected.slice().sort((a, b) => a.cob - b.cob);
    assert.deepEqual(got, want, `${f.file} (edad ${f.edad}, plan ${f.plan}, SA ${f.sa})`);
    lines += expected.length;
  }
  assert.equal(lines, 38);
});

test('RecargoFijo de Fallecimiento sale de los catálogos, sin valores propios', () => {
  for (const plan of [4, 5, 6, 7]) {
    for (const plazo of [24, 25]) assert.equal(recargoFijo('cap', plan, plazo), 600, `cap plan ${plan} plazo ${plazo}`);
  }
  for (const plan of [3, 4, 5, 6, 7]) assert.equal(recargoFijo('tra', plan, 24), 2600, `tra plan ${plan}`);
  assert.equal(recargoFijo('tra', 8, 24), 0, 'tra plan 8 (1 año)');
  assert.equal(recargoFijo('cap', 99, 24), null);
});

test('Los límites de edad nacen de RestriccionEdad y de la existencia de cuota', () => {
  assert.deepEqual(ageBounds('cap', 4, 24, 1), {min: 18, max: 80});
  assert.deepEqual(ageBounds('cap', 7, 24, 2), {min: 18, max: 55});
  assert.deepEqual(ageBounds('tra', 4, 24, 2), {min: 18, max: 80});
  assert.deepEqual(ageBounds('tra', 7, 24, 2), {min: 18, max: 54});
  assert.deepEqual(rangoEdad('tra', 2, 5, 24), [18, 55]);
});

test('Las sumas fijas de Cobertura y Doble Mujer salen de RestriccionSA', () => {
  assert.deepEqual(rangoSa('cap', 4, 4), [1250000, 1250000]);
  assert.deepEqual(rangoSa('cap', 17, 4), [2500000, 2500000]);
  assert.deepEqual(rangoSa('tra', 4, 4), [1250000, 1250000]);
  assert.deepEqual(rangoSa('tra', 17, 4), [2500000, 2500000]);
  const ivonne = quote({product: 'tra', edad: 29, genero: 2, plan: 4, plazo: 24, sa: 400000, ahorro: null, seleccion: [4]});
  const mujer = ivonne.rows.find(r => r.id === 4);
  assert.equal(mujer.sa, 1250000, 'la Protección capturada no sustituye la suma fija');
});

test('Cobertura Mujer no existe para hombre en Trasciende: se descarta por falta de cuota', () => {
  const result = quote({product: 'tra', edad: 30, genero: 1, plan: 4, plazo: 24, sa: 400000, ahorro: null, seleccion: [4]});
  const row = result.coverages.find(c => c.id === 4);
  assert.equal(row.disponible, false);
  assert.equal(row.prima, null);
  assert.ok(row.motivo.length > 0);
});

test('Edades sin cobertura accesible la excluyen del cuadro, como en el PDF', () => {
  // ZOILA (64 años) y ABUELITA (63 años) solo muestran Fallecimiento.
  for (const edad of [63, 64]) {
    const result = quote({product: 'tra', edad, genero: 2, plan: edad === 63 ? 6 : 5, plazo: 24, sa: 400000, ahorro: null});
    assert.deepEqual(result.errors, [], `edad ${edad}`);
    assert.deepEqual(result.rows.map(r => r.id), [5], `edad ${edad}`);
    for (const id of [2, 8]) {
      const row = result.coverages.find(c => c.id === id);
      assert.equal(row.seleccionada, true, `edad ${edad} cob ${id} sigue marcada en el catálogo`);
      assert.equal(row.disponible, false, `edad ${edad} cob ${id} debe quedar fuera`);
    }
  }
});

test('Una Protección fuera de RestriccionSA bloquea la cotización con el motivo exacto', () => {
  const low = quote({product: 'tra', edad: 30, genero: 2, plan: 4, plazo: 24, sa: 100000, ahorro: null, seleccion: [5]});
  assert.equal(low.ok, false);
  assert.equal(low.errors[0].field, 'sa');
  assert.match(low.errors[0].message, /400,000/);
  const cap = quote({product: 'cap', edad: 30, genero: 1, plan: 4, plazo: 24, sa: 5000, ahorro: 20000, seleccion: [5]});
  assert.equal(cap.ok, false);
  assert.match(cap.errors[0].message, /10,000/);
});

test('Capitaliza exige ahorro explícito para calcular el desembolso total, con o sin Exención', () => {
  const base = {product: 'cap', edad: 30, genero: 1, plan: 4, plazo: 24, sa: 10000};
  const without = quote({...base, ahorro: null, seleccion: [5, 2]});
  assert.equal(without.ok, false);
  assert.equal(without.totalAnual, null);
  assert.equal(without.errors[0].field, 'ahorro');
  const withExencion = quote({...base, ahorro: null, seleccion: [5, 2, 8]});
  assert.equal(withExencion.ok, false);
  assert.equal(withExencion.errors[0].field, 'ahorro');
  const negative = quote({...base, ahorro: -1, seleccion: [5, 2, 8]});
  assert.equal(negative.errors[0].field, 'ahorro');
});

test('Total anual incluye ahorro más todas las primas seleccionadas sin invertir el seguro', () => {
  for (const f of fixtures) {
    const result = quote({...f, seleccion: f.rows.map(r => r.cob === 'EXEN_CAP' ? 8 : r.cob)});
    const insurance = f.rows.reduce((sum, row) => sum + row.prima, 0);
    const savings = f.product === 'cap' ? f.ahorro : 0;
    assert.equal(result.primaSeguro, insurance);
    assert.equal(result.primaAhorro, savings);
    assert.equal(result.totalAnual, insurance + savings);
  }
  const base = {product:'cap', edad:30, genero:1, plan:4, plazo:24, sa:10000, ahorro:20000};
  const basic = quote({...base, seleccion:[5]});
  const extended = quote({...base, seleccion:[5,2,8]});
  assert.equal(extended.totalAnual - basic.totalAnual, extended.primaSeguro - basic.primaSeguro);
  assert.equal(extended.primaAhorro, basic.primaAhorro);
  assert.equal(quote({...base, ahorro:0}).totalAnual, quote({...base, ahorro:0}).primaSeguro);
});

test('Datos incompletos, fracciones y enteros inseguros no arrojan BigInt ni totales válidos', () => {
  const base = {product:'cap', edad:30, genero:1, plan:4, plazo:24, sa:10000, ahorro:20000};
  for (const changes of [{sa:1.5},{sa:'no'},{sa:Infinity},{sa:2**54},{ahorro:-1},{ahorro:0.25},{ahorro:2**54},{edad:''},{edad:NaN}]) {
    const result = quote({...base, ...changes});
    assert.equal(result.ok, false, JSON.stringify(changes));
    assert.equal(result.totalAnual, null);
  }
});

test('El paquete solo contiene el alcance verificado', () => {
  assert.equal(SCOPE.IdHabito, 2);
  assert.equal(SCOPE.IdRiesgo, 1);
  assert.equal(SCOPE.IdMoneda, 1);
  assert.equal(CUOTA_SCALE, 10000);
  assert.deepEqual(PRODUCTS.cap.plazos.map(p => p.id), [24, 25]);
  assert.deepEqual(PRODUCTS.tra.plazos.map(p => p.id), [24]);
  assert.deepEqual(PRODUCTS.cap.planes.map(p => p.label), ['10 años', '15 años', '20 años', 'A edad 65']);
  assert.deepEqual(PRODUCTS.tra.planes.map(p => p.label), ['5 años', '10 años', '15 años', '20 años', 'A edad 65', '1 año']);
  assert.deepEqual(PRODUCTS.cap.coberturas.map(c => c.id), [5, 2, 7, 3, 8, 4, 17]);
  assert.deepEqual(PRODUCTS.tra.coberturas.map(c => c.id), [5, 8, 2, 7, 3, 4, 17]);
});

test('Las coberturas obligatorias no se pueden quitar', () => {
  const base = {product: 'cap', edad: 30, genero: 1, plan: 4, plazo: 24, sa: 10000, ahorro: 20000};
  const defaults = quote(base);
  assert.deepEqual(defaults.errors, []);
  assert.deepEqual(defaults.rows.map(r => r.id), [5, 2, 8], 'orden del catálogo (Orden)');
  const deselected = quote({...base, seleccion: []});
  assert.deepEqual(deselected.errors, []);
  assert.deepEqual(deselected.rows.map(r => r.id), [5], 'Fallecimiento sigue presente sin marcarse');
  assert.equal(deselected.coverages.find(c => c.id === 5).obligatoria, true);
});

test('La codificación de claves es inyectiva dentro del alcance', () => {
  assert.equal(keyOf(2, 18, 4, 1, 24), 2184024);
  assert.notEqual(keyOf(2, 18, 4, 1, 24), keyOf(2, 18, 4, 2, 24));
  assert.notEqual(keyOf(2, 18, 4, 1, 24), keyOf(3, 18, 4, 1, 24));
  assert.equal(typeof cuota('cap', 5, 30, 4, 1, 24), 'number');
  assert.equal(cuota('cap', 5, 30, 99, 1, 24), null);
});

test('El formato de dinero sigue el estilo de los PDF de Nautilus', () => {
  assert.equal(formatMoney(1074), '$1,074');
  assert.equal(formatMoney(2000000), '$2,000,000');
});
