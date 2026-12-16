import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRASCIENDE_SCENARIOS,
  CONSOLIDA_SCENARIOS,
  CAPITALIZA_INFLATIONS,
  ESQUEMAS_PAGO,
  CAPITALIZA_FUNDS,
  DEFAULT_DISTRIBUTION,
  DEFAULT_RATE_5,
  DEFAULT_RATE_10,
  formatRate,
  formatPonderada,
  weightedRates,
  distributionTotal,
  defaultScenario,
  normalizeScenario,
  scenarioValues,
} from './scenario-catalog.js';

test('Los escenarios de Trasciende son los de la base Nautilus', () => {
  assert.deepEqual(TRASCIENDE_SCENARIOS.map(s => [s.id, s.name, s.inflation, s.real, s.nominal]), [
    [1, 'Bajo', 0, 1, 1],
    [2, 'Medio', 3.5, 1, 4.535],
    [3, 'Alto', 5, 1, 6.05],
  ]);
  assert.equal(TRASCIENDE_SCENARIOS.filter(s => s.selected).length, 1);
  assert.equal(defaultScenario('tra').scenarioId, 1);
  assert.equal(defaultScenario('tra').esquemaId, 4);
});

test('Los escenarios de Consolida son los de la base Nautilus (producto 14)', () => {
  assert.deepEqual(CONSOLIDA_SCENARIOS.map(s => [s.id, s.name, s.nominal, s.inflation, s.real]), [
    [1, 'Bajo', 1, 0, 1],
    [2, 'Medio', 5.57, 3.5, 2],
    [3, 'Alto', 6.6, 3.5, 3],
  ]);
  assert.equal(CONSOLIDA_SCENARIOS.filter(s => s.selected).length, 1);
  assert.equal(defaultScenario('con').scenarioId, 1);
  assert.equal(defaultScenario('con').esquemaId, 4);
  const norm = normalizeScenario('con', {type: 'predefinido', scenarioId: 3});
  assert.equal(norm.nominal, 6.6);
  assert.equal(norm.inflation, 3.5);
  assert.equal(norm.real, 3);
});

test('Capitaliza ofrece 4.0% y 0.0% y arranca en 4.0%', () => {
  assert.deepEqual(CAPITALIZA_INFLATIONS.map(x => [x.id, x.label, x.inflation]), [[7, '4.0%', 4], [8, '0.0%', 0]]);
  assert.equal(defaultScenario('cap').inflationId, 7);
  assert.equal(defaultScenario('cap').customRates, true);
  assert.equal(defaultScenario('cap').rate5, DEFAULT_RATE_5);
  assert.equal(defaultScenario('cap').rate10, DEFAULT_RATE_10);
  assert.deepEqual(defaultScenario('cap').distribution, DEFAULT_DISTRIBUTION);
});

test('Los cuatro esquemas de pago existen para ambos productos y Regular es el default', () => {
  assert.deepEqual(ESQUEMAS_PAGO.map(x => x.name), ['Autofinanciable', 'Pagos limitados', 'Pagos variables', 'Regular']);
  assert.equal(defaultScenario('cap').esquemaId, 4);
  assert.equal(defaultScenario('tra').esquemaId, 4);
});

test('Los doce fondos traen sus tasas históricas verificadas', () => {
  assert.equal(CAPITALIZA_FUNDS.length, 12);
  assert.deepEqual(CAPITALIZA_FUNDS[2], {id: 3, name: 'Vida Activa 2040', rate5: 4.42, rate10: 6.16});
  assert.ok(CAPITALIZA_FUNDS.every(f => Number.isFinite(f.rate5) && Number.isFinite(f.rate10)));
});

test('formatRate y formatPonderada siguen a formato_numero y redondearNumero', () => {
  assert.equal(formatRate(0), '0.00');
  assert.equal(formatRate(4), '4.00');
  assert.equal(formatRate(3.5), '3.50');
  assert.equal(formatRate(4.535), '4.54');
  assert.equal(formatRate('x'), '0.00');
  // redondearNumero no es un redondeo estándar: umbral >= 4 en el último decimal
  // conservado y sin ceros sobrantes porque el valor pasa por un double de QML.
  assert.equal(formatPonderada(11), '11');
  assert.equal(formatPonderada(3.63), '3.63');
  assert.equal(formatPonderada(5.33), '5.33');
  assert.equal(formatPonderada(5.7553), '5.76');
  assert.equal(formatPonderada(5.7649), '5.77');
  assert.equal(formatPonderada(0), '0');
  assert.equal(formatPonderada(undefined), '0');
});

test('weightedRates promedia la distribución y con inflación 0% no deflacta ni recorta (Fix 09-Nov-2026 de Nautilus)', () => {
  // Vida Activa 2040 al 100% con inflación 4%.
  assert.deepEqual(weightedRates({3: 100}, 4), {rate5: 4.42, rate10: 6.16});
  // Con inflación 0% Nautilus divide entre (1 + 0): la tasa queda igual, ya no entre 1.04.
  const cero = weightedRates({3: 100}, 0);
  assert.ok(Math.abs(cero.rate5 - 4.42) < 1e-9);
  assert.ok(Math.abs(cero.rate10 - 6.16) < 1e-9);
  // Las tasas negativas se toman tal cual, ya no se clavan en cero.
  const dollars = weightedRates({9: 100}, 0);
  assert.ok(Math.abs(dollars.rate5 - -2.59) < 1e-9);
  assert.ok(Math.abs(dollars.rate10 - -1.26) < 1e-9);
  assert.ok(Math.abs(weightedRates({9: 100}, 4).rate5 - -2.59) < 1e-9);
  // Mezcla 50/50 entre Vida Activa 2040 y Bolsa USA.
  const mixed = weightedRates({3: 50, 12: 50}, 4);
  assert.ok(Math.abs(mixed.rate5 - (4.42 + 6.31) / 2) < 1e-9);
  // Una distribución vacía o desconocida cae al default, nunca divide entre cero.
  assert.deepEqual(weightedRates({}, 4), {rate5: 4.42, rate10: 6.16});
  assert.deepEqual(weightedRates({99: 100}, 4), {rate5: 4.42, rate10: 6.16});
});

test('distributionTotal suma sólo los fondos conocidos, sin caer al default', () => {
  assert.equal(distributionTotal({3: 100}), 100);
  assert.equal(distributionTotal({3: 40, 12: 60}), 100);
  assert.equal(distributionTotal({3: 40}), 40);
  assert.equal(distributionTotal({99: 100}), 0);
  assert.equal(distributionTotal({}), 0);
  assert.equal(distributionTotal(null), 0);
  assert.equal(distributionTotal({3: -10}), 0);
});

test('normalizeScenario rellena ids desconocidos con los defaults', () => {
  const tra = normalizeScenario('tra', {scenarioId: 999, esquemaId: 77});
  assert.equal(tra.scenarioId, 1);
  assert.equal(tra.esquemaId, 4);
  assert.equal(tra.type, 'predefinido');
  const cap = normalizeScenario('cap', {inflationId: 77, esquemaId: 77, rate5: 'x'});
  assert.equal(cap.inflationId, 7);
  assert.equal(cap.esquemaId, 4);
  assert.equal(cap.rate5, DEFAULT_RATE_5);
  const nada = normalizeScenario('cap', null);
  assert.deepEqual(nada, defaultScenario('cap'));
});

test('scenarioValues devuelve lo que imprime el formato', () => {
  assert.deepEqual(scenarioValues('tra', {scenarioId: 3}), {inflation: 5, nominal: 6.05, real: 1});
  assert.deepEqual(scenarioValues('tra', {type: 'personalizado', inflation: 2.5, nominal: 7, real: 4.4}), {
    inflation: 2.5, nominal: 7, real: 4.4,
  });
  // Personalizado ignora el escenario predefinido elegido.
  assert.deepEqual(scenarioValues('tra', {type: 'personalizado', scenarioId: 3, inflation: 2.5, nominal: 7, real: 4.4}), {
    inflation: 2.5, nominal: 7, real: 4.4,
  });
  const custom = scenarioValues('cap', {inflationId: 7});
  assert.equal(custom.inflation, 4);
  assert.equal(custom.rate5, 11);
  assert.equal(custom.rate10, 11);
  assert.equal(custom.customRates, true);
  const computed = scenarioValues('cap', {inflationId: 8, customRates: false});
  assert.equal(computed.inflation, 0);
  assert.ok(Math.abs(computed.rate5 - 4.42) < 1e-9);
  assert.ok(Math.abs(computed.rate10 - 6.16) < 1e-9);
  assert.equal(computed.customRates, false);
});
