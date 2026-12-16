// Reglas de coberturas de Nautilus en Trasciende y Capitaliza.
import test from 'node:test';
import assert from 'node:assert/strict';
import {quote, cuota} from './engine.js';
import {generateNative} from './projection-engine.js';
import {toggleCoverage} from './coverage-rules.js';
import {newConsolidaDraft, toggleConsolidaCoverage, consolidaQuote} from './consolida-ui.js';
const base = {tra: {product: 'tra', edad: 38, plan: 4, plazo: 24, sa: 400000, ahorro: null}, cap: {product: 'cap', edad: 38, plan: 4, plazo: 24, sa: 400000, ahorro: 30000}};
const t = (sel, id, on) => toggleCoverage(sel, id, on, 38).sort((a, b) => a - b);

test('IMA/DIBA y Cobertura Mujer/Doble se sustituyen entre sí', () => {
  assert.deepEqual(t([5, 8, 2, 7], 3, true), [2, 3, 5, 8]);
  assert.deepEqual(t([5, 8, 2, 3], 7, true), [2, 5, 7, 8]);
  assert.deepEqual(t([5, 4], 17, true), [5, 17]);
  assert.deepEqual(t([5, 17], 4, true), [4, 5]);
});
test('Invalidez Sin Espera exige la Exención', () => {
  assert.deepEqual(t([5], 2, true), [2, 5, 8]);
  assert.deepEqual(t([5, 8, 2], 8, false), [5]);
  assert.deepEqual(t([5, 8, 2], 2, false), [5, 8]);
});
test('las coberturas de mujer no se cotizan a un hombre y la prima del resto no cambia', () => {
  for (const b of Object.values(base)) {
    const con = quote({...b, genero: 1, seleccion: [5, 8, 2, 4, 17]}), sin = quote({...b, genero: 1, seleccion: [5, 8, 2]});
    assert.ok(con.coverages.filter(c => [4, 17].includes(c.id)).every(c => !c.disponible && c.prima === null));
    assert.deepEqual(con.rows, sin.rows);
    assert.ok(quote({...b, genero: 2, seleccion: [5, 4]}).rows.find(r => r.id === 4).prima > 0);
  }
});

// «CAPITALIZA H27 P65», impresa por Nautilus 3.1.11.12 con datos ficticios (12/12/2026).
const H27 = {product: 'cap', genero: 1, edad: 27, plan: 7, plazo: 25, sa: 10000, ahorro: 200000, seleccion: [5, 2, 7, 8]};
const prima = (r, id) => r.rows.find(x => x.id === id)?.prima;

test('Capitaliza con Muerte Accidental: primas, nombre y proyección iguales al impreso', () => {
  const result = quote(H27);
  assert.deepEqual([5, 2, 7, 8].map(id => prima(result, id)), [646, 24, 13, 3358]);
  assert.equal(result.totalAnual, 204041);
  assert.equal(result.rows.find(r => r.id === 8).nombre, 'Exención de Pago de Primas por Invalidez para Objetivo de Ahorro, Indemnización por Muerte Accidental y Fallecimiento');
  // Ahorro adicional de 10,000 en los años 1 a 4 con las tasas por defecto (11% y 11%).
  const t = generateNative({input: H27, result}, 4, 38, 11, {rate5: 11, savings: {aportaciones: {1: 10000, 2: 10000, 3: 10000, 4: 10000}}});
  const v = (label, y) => Number(t.rows[y - 1][t.columns.find(c => c.label === label).id]);
  const T = 'Tasa Histórica de 10 años';
  const filas = {1: [204041, 204041, 10000, 219351, 11100], 2: [212203, 416244, 10400, 240573, 23421], 4: [229518, 866453, 11249, 289378, 52278], 5: [238699, 1105152, 11699, 317376, 58029], 20: [429884, 6075949, 21068, 1268255, 277643], 38: [870865, 17541473, 42681, 6685992, 1816772]};
  for (const [y, f] of Object.entries(filas)) assert.deepEqual(['Aportación Anual', 'Aportación Anual Acumulada', 'Suma Asegurada', `Prem. de Leal. del Obj. de Ahorro/ ${T}`, `Proyección de Aportaciones Adicionales/ ${T}`].map(l => v(l, Number(y))), f, `año ${y}`);
  assert.equal(v(`Proyec. del Obj. de Ahorro/${T}`, 38), 112479666);
});

test('la Exención de Capitaliza cubre la prima de las coberturas opcionales', () => {
  const b = {...base.cap, sa: 5000000, genero: 2}, q = sel => quote({...b, seleccion: sel});
  const c = (cob, i = b) => cuota('cap', cob, i.edad, i.plan, i.genero, i.plazo) / 10000;
  const espera = extra => Math.round(c(20) * (b.ahorro + c(19) * b.sa / 1000 + extra) / 100);
  assert.equal(prima(q([5, 8]), 8), espera(0));
  assert.equal(prima(q([5, 8, 7]), 8), espera(c(7) * b.sa / 1000));
  assert.equal(prima(q([5, 8, 3, 4]), 8), espera(c(3) * b.sa / 1000 + c(4) * 1250));
  assert.ok(espera(c(7) * b.sa / 1000) > espera(0));
  assert.match(q([5, 8, 4]).rows.find(r => r.id === 8).nombre, /Objetivo de Ahorro, Cobertura Mujer y Fallecimiento$/);
  // Trasciende no cambia.
  assert.equal(prima(quote({...base.tra, genero: 1, seleccion: [5, 8, 7]}), 8), prima(quote({...base.tra, genero: 1, seleccion: [5, 8]}), 8));
});

test('Consolida aplica las mismas dependencias', () => {
  const t = (coberturas, id, on) => toggleConsolidaCoverage({...newConsolidaDraft(), edad: '38', coberturas}, id, on).coberturas;
  assert.deepEqual(t(['fallecimiento'], 'ise', true), ['fallecimiento', 'bit', 'ise']);
  assert.deepEqual(t(['fallecimiento', 'bit', 'ise', 'ima', 'pam', 'bitPam', 'isePam'], 'bit', false), ['fallecimiento', 'ima', 'pam']);
  assert.deepEqual(t(['fallecimiento'], 'isePam', true), ['fallecimiento', 'bit', 'ise', 'pam', 'bitPam', 'isePam']);
  assert.deepEqual(t(['fallecimiento', 'bit', 'pam', 'bitPam'], 'pam', false), ['fallecimiento', 'bit']);
  assert.deepEqual(t(['fallecimiento', 'ima'], 'diba', true), ['fallecimiento', 'diba']);
  assert.deepEqual(t(['fallecimiento', 'bit'], 'fallecimiento', false), ['fallecimiento', 'bit']);
});

// Exención confirmada por la agencia en Nautilus 3.1.11.12 (12/12/2026), suma alta con DIBA.
test('Capitaliza, 50 años y $5 millones: la Exención es la que da Nautilus', () => {
  const r = quote({product: 'cap', genero: 1, edad: 50, plan: 4, plazo: 24, sa: 5000000, ahorro: 30000, seleccion: [5, 2, 3, 8]});
  assert.equal(prima(r, 8), 3816);
});

test('Consolida ofrece Cobertura Mujer y Doble, sólo a mujeres y sin acumularse', () => {
  const s = (genero, coberturas) => ({...newConsolidaDraft(), edad: '38', genero, pago: '4', sa: '400000', coberturas});
  const ids = r => r.rows.map(x => x.id);
  const m = consolidaQuote(s('2', ['fallecimiento', 'mujer'])), d = consolidaQuote(s('2', ['fallecimiento', 'dobleMujer'])), solo = consolidaQuote(s('2', ['fallecimiento']));
  const c = cob => cuota('con', cob, 38, 4, 2, 22) / 10000;
  assert.deepEqual([prima(m, 4), m.rows.find(r => r.id === 4).sa], [Math.round(c(4) * 1250), 1250000]);
  assert.deepEqual([prima(d, 17), d.rows.find(r => r.id === 17).sa], [Math.round(c(17) * 2500), 2500000]);
  assert.equal(m.totalAnual, solo.totalAnual + prima(m, 4));
  assert.deepEqual(ids(consolidaQuote(s('1', ['fallecimiento', 'mujer', 'dobleMujer']))), [1]);
  assert.deepEqual(toggleConsolidaCoverage(s('2', ['fallecimiento', 'mujer']), 'dobleMujer', true).coberturas, ['fallecimiento', 'dobleMujer']);
  assert.deepEqual(toggleConsolidaCoverage(s('2', ['fallecimiento', 'dobleMujer']), 'mujer', true).coberturas, ['fallecimiento', 'mujer']);
});
