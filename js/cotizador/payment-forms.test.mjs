import test from 'node:test';
import assert from 'node:assert/strict';
import {paymentForms} from './payment-forms.js';
import {PRODUCTS} from './data.js';

const byName = rows => Object.fromEntries(rows.map(r => [r.descripcion, r]));

test('Trasciende proyecta las cuatro modalidades con el recargo del catálogo', () => {
  const rows = paymentForms('tra', 47000, 4);
  assert.deepEqual(rows.map(r => [r.id, r.descripcion, r.pagos, r.recargo]), [
    [1, 'Anual', 1, 0],
    [2, 'Semestral', 2, 4],
    [3, 'Trimestral', 4, 6.3],
    [4, 'Mensual', 12, 8],
  ]);
});

test('Trasciende con total 47,000 reproduce los importes verificados en Nautilus', () => {
  const r = byName(paymentForms('tra', 47000, 4));
  assert.deepEqual([r.Anual.prima, r.Anual.anualizada], [47000, 47000]);
  assert.deepEqual([r.Semestral.prima, r.Semestral.anualizada], [24440, 48880]);
  // 47,000 x 1.063 = 49,961 (el "49,981" de la descripción era +20).
  assert.deepEqual([r.Trimestral.prima, r.Trimestral.anualizada], [12490, 49961]);
  assert.deepEqual([r.Mensual.prima, r.Mensual.anualizada], [4230, 50760]);
});

test('Trasciende con total 9,484 reproduce el anualizado semestral 9,863', () => {
  const r = byName(paymentForms('tra', 9484, 4));
  // 9,484 x 1.04 = 9,863.36 -> 9,863 (el "9,883" de la descripción era +20).
  assert.equal(r.Semestral.anualizada, 9863);
  assert.equal(r.Semestral.prima, 4932);          // round(9484 x 1.04 / 2)
  assert.equal(r.Mensual.anualizada, 10243);      // 9484 x 1.08 = 10242.72
  assert.equal(r.Mensual.prima, 854);             // round(10242.72 / 12)
});

test('Trasciende H41 (PDF de Nautilus, cotizada en mensual) reproduce 1,878 y 22,537', () => {
  // Estudio TRASCIENDE H41 P100 PL10 (hombre 41, SA 400,000, VPL 10, plazo 100):
  // Nautilus cotizó con forma de pago MENSUAL, por eso su proyección anual ya
  // trae el +8%: cada aportación del PDF es la del portal x 1.08
  // (18,524 -> 20,006 · 100 -> 108 · 1,412 -> 1,525 · 832 -> 899).
  // Base del portal con Indemnización por Muerte Accidental marcada: 20,868.
  const r = byName(paymentForms('tra', 20868, 4));
  assert.deepEqual([r.Anual.prima, r.Anual.anualizada], [20868, 20868]);
  assert.deepEqual([r.Semestral.prima, r.Semestral.anualizada], [10851, 21703]);
  assert.deepEqual([r.Trimestral.prima, r.Trimestral.anualizada], [5546, 22183]);
  // PDF: "aportación de $1,878 pesos mensuales" y "Prima Anual $22,537".
  assert.deepEqual([r.Mensual.prima, r.Mensual.anualizada], [1878, 22537]);
});

test('Capitaliza sólo ofrece Anual y Mensual, como en Nautilus', () => {
  const rows = paymentForms('cap', 133772, 4);
  assert.deepEqual(rows.map(r => [r.descripcion, r.pagos, r.recargo]), [
    ['Anual', 1, 0],
    ['Mensual', 12, 0],
  ]);
});

test('El catálogo conserva el 1.0% de Capitaliza aunque el ticket no lo aplique', () => {
  assert.equal(PRODUCTS.cap.formasPago.find(f => f.id === 4).recargo, 1);
  assert.equal(PRODUCTS.tra.formasPago.find(f => f.id === 4).recargo, 8);
});

test('Capitaliza reproduce el ticket en vivo: 133,772 → 11,148 y anualizado igual', () => {
  // Captura de Nautilus 2026-11-06: Prima total 133,772, Prima de protección 3,773.
  // Ticket: Anual 1 pago de 133,772 / Anualizado 133,772;
  //         Mensual 12 pagos de 11,148 / Anualizado 133,772 (sin recargo).
  const rows = paymentForms('cap', 133772, 7);
  assert.deepEqual(rows.map(r => [r.prima, r.anualizada]), [
    [133772, 133772],
    [11148, 133772],
  ]);
});

test('El recargo sólo se aplica cuando la forma está en su posición canónica', () => {
  // Trasciende publica [1,2,3,4]: alineada, aplica 0/4/6.3/8.
  assert.ok(paymentForms('tra', 47000, 4).every(r => r.recargo > 0 || r.id === 1));
  // Capitaliza publica [1,4]: Mensual (id 4) cae en el hueco 2 → sin recargo.
  assert.deepEqual(paymentForms('cap', 47000, 4).map(r => r.recargo), [0, 0]);
});

test('El redondeo es al peso, igual que el ticket de Nautilus', () => {
  // 133,772 / 12 = 11,147.67 -> 11,148 en la captura de Capitaliza (sin recargo).
  assert.equal(Math.round(133772 / 12), 11148);
  // Con el 1.0% del catálogo serían 11,259: cifra que Nautilus NO muestra.
  assert.equal(Math.round(133772 * 1.01 / 12), 11259);
});

test('Sin total utilizable no hay modalidades', () => {
  assert.deepEqual(paymentForms('tra', 0, 4), []);
  assert.deepEqual(paymentForms('tra', NaN, 4), []);
  assert.deepEqual(paymentForms('tra', -5, 4), []);
  assert.deepEqual(paymentForms('otro', 47000, 4), []);
});

test('El orden sigue ProductoFormaPago.Orden', () => {
  assert.deepEqual(paymentForms('tra', 47000, 4).map(r => r.pagos), [1, 2, 4, 12]);
  assert.deepEqual(paymentForms('cap', 47000, 4).map(r => r.pagos), [1, 12]);
});

test('Consolida ofrece 4 modalidades y sus propios recargos extraídos de Nautilus', () => {
  const rows=paymentForms('con',23328,4);
  assert.deepEqual(rows.map(r=>[r.id,r.descripcion,r.pagos,r.recargo]),[
    [1,'Anual',1,0],
    [2,'Semestral',2,3.64],
    [3,'Trimestral',4,4.08],
    [4,'Mensual',12,4.38],
  ]);
  assert.deepEqual(rows.map(r=>[r.prima,r.anualizada]),[
    [23328,23328],
    [12089,24177],
    [6070,24280],
    [2029,24350],
  ]);
});

test('Consolida recalcula las modalidades con las tres primas verificadas sin reutilizar recargos de Trasciende', () => {
  for(const [total, mensual, anualizado] of [[23328,2029,24350],[38724,3368,40420],[41615,3620,43438]]){
    const rows=paymentForms('con',total,4);
    assert.equal(rows.length,4);
    assert.equal(rows[0].prima,total);
    assert.deepEqual([rows[3].prima,rows[3].anualizada],[mensual,anualizado]);
  }
  assert.equal(paymentForms('tra',23328,4)[3].recargo,8);
  assert.equal(paymentForms('con',23328,4)[3].recargo,4.38);
  assert.deepEqual(paymentForms('con',0,4),[]);
});
