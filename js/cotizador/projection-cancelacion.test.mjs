// Coberturas que se cancelan antes de terminar de pagar y congelamiento a los 65.
// Reglas leídas en el ejecutable de Nautilus 3.1.11.14: proyeccionTrasciende (0x5277b0,
// 0x52a960), ProyeccionesCapitaliza (0x514bb2–0x514fab) y fondoproyeccionCap (0x55558b).
// Los importes esperados se calculan aquí con esas reglas; no son de una cotización impresa.
import test from 'node:test';
import assert from 'node:assert/strict';
import {quote} from './engine.js';
import {generateNative} from './projection-engine.js';

const tabla = (input, infl, n, ...tasas) => {
  const result = quote(input);
  assert.ok(result.ok, JSON.stringify(result.errors));
  const t = generateNative({input, result}, infl, n, ...tasas);
  const prima = id => result.rows.find(r => r.id === id)?.prima ?? 0;
  const valor = (label, edad) => {
    const col = t.columns.find(c => c.label === label);
    assert.ok(col, `falta la columna ${label}`);
    return Number(t.rows[edad - input.edad][col.id]);
  };
  return {t, prima, valor, total: result.totalAnual};
};
const tra = extra => ({product: 'tra', genero: 1, edad: 55, plan: 4, plazo: 24, sa: 1000000, ahorro: null, ...extra});
const cap = extra => ({product: 'cap', genero: 1, edad: 50, plan: 6, plazo: 24, sa: 500000, ahorro: 30000, ...extra});

test('Trasciende: Exención e Invalidez dejan de cobrarse a los 60', () => {
  const {valor, prima, total} = tabla(tra(), 0, 45);
  assert.equal(total, 70870);
  assert.equal(valor('Prima Anual', 59), 70870);
  assert.equal(valor('Prima Anual', 60), prima(5));
  assert.equal(valor('Prima Anual', 64), 62300);
  assert.equal(valor('Prima Anual', 65), 0);
  assert.equal(valor('Prima Anual Acumulada', 64), 5 * 70870 + 5 * 62300);
  assert.equal(valor('Prima Básica Acumulada', 64), 10 * 62300);
});

test('Trasciende: Cobertura Mujer se cancela a los 65 y Muerte Accidental a los 70', () => {
  const {valor, prima} = tabla(tra({genero: 2, plan: 6, seleccion: [5, 4, 7]}), 0, 45);
  assert.ok(prima(4) > 0 && prima(7) > 0);
  assert.equal(valor('Prima Anual', 64), prima(5) + prima(4) + prima(7));
  assert.equal(valor('Prima Anual', 65), prima(5) + prima(7));
  assert.equal(valor('Prima Anual', 69), prima(5) + prima(7));
  assert.equal(valor('Prima Anual', 70), prima(5));
});

test('Trasciende: el valor en efectivo se muestra y no depende de las coberturas canceladas', () => {
  const con = tabla(tra(), 5, 45), sin = tabla(tra({seleccion: [5]}), 5, 45);
  for (const label of ['Valor en Efectivo Proyectado', '% Recuperación sobre Prima Básica', 'Prima Básica Acumulada'])
    for (const edad of [57, 64, 80]) assert.equal(con.valor(label, edad), sin.valor(label, edad), label);
  assert.ok(con.valor('Valor en Efectivo Proyectado', 64) > 0);
});

test('Trasciende: los acumulados se suman año por año (69,800.5 → 69,801)', () => {
  const {valor, total} = tabla(tra({edad: 33, seleccion: [5]}), 3.5, 2);
  assert.equal(total * 2.035, 69800.5);
  assert.equal(valor('Prima Anual Acumulada', 34), 69801);
});

test('Capitaliza a edad 100: a los 65 se congela la aportación y salen Exención e Invalidez', () => {
  const {valor, prima, total} = tabla(cap({seleccion: [5, 2, 8, 7]}), 4, 50, 10, {rate5: 9});
  assert.ok(prima(8) > 0 && prima(2) > 0 && prima(7) > 0);
  const g = 1.04 ** 15, r = Math.round;
  assert.equal(valor('Aportación Anual', 64), r(total * 1.04 ** 14));
  const a65 = r((total - prima(8) - prima(2)) * g);
  for (const edad of [65, 66, 69]) {
    assert.equal(valor('Aportación Anual', edad), a65);
    assert.equal(valor('Aportación  Objetivo de Ahorro', edad), r(30000 * g));
    assert.equal(valor('Suma Asegurada', edad), r(500000 * g));
  }
  assert.equal(valor('Aportación Anual', 70), 0);
});

test('Capitaliza: Muerte Accidental se cobra hasta los 69', () => {
  const {valor, prima, total} = tabla(cap({edad: 55, seleccion: [5, 7]}), 0, 45, 10);
  const optativas65 = prima(8) + prima(2);
  assert.equal(valor('Aportación Anual', 69), total - optativas65);
  assert.equal(valor('Aportación Anual', 70), total - optativas65 - prima(7));
});

test('Capitaliza Temporal: después de los 65 la aportación y la suma asegurada siguen creciendo', () => {
  const {valor, prima, total} = tabla(cap({plazo: 25, seleccion: [5, 2]}), 4, 20, 10);
  const optativas65 = prima(8) + prima(2);
  assert.equal(valor('Aportación Anual', 69), Math.round((total - optativas65) * 1.04 ** 19));
  assert.equal(valor('Suma Asegurada', 69), Math.round(500000 * 1.04 ** 19));
});
