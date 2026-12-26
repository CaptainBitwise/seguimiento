// Suggested motives must be specific to the movement, use the captured data and
// always fit the two real lines of «Otros cambios» (page 4), even when the
// payment-form note is appended. Widths use Helvetica's AFM metrics (the font
// buildH107 writes with) plus a safety margin, so no network or pdf-lib needed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {splitTwoLines} from './pdf.js';
import {
  opcionesMotivo, motivoSugerido, PERIODICIDADES, RAZONES_CANCELACION,
  RAZON_CANCELACION_DEFECTO, razonCancelacion, mensajeWhatsApp,
} from './config.js';
import {withPaymentAttachment} from './payment.js';

const AFM = {
  ' ': 278, '!': 278, '%': 889, '(': 333, ')': 333, ',': 278, '-': 333, '.': 278, '/': 278,
  ':': 278, ';': 278, '?': 556, '«': 556, '»': 556,
  A: 667, B: 667, C: 722, D: 722, E: 667, F: 611, G: 778, H: 722, I: 278, J: 500, K: 667, L: 556, M: 833,
  N: 722, O: 778, P: 667, Q: 778, R: 722, S: 667, T: 611, U: 722, V: 667, W: 944, X: 667, Y: 667, Z: 611,
  a: 556, b: 556, c: 500, d: 556, e: 556, f: 278, g: 556, h: 556, i: 278, j: 222, k: 500, l: 222, m: 833,
  n: 556, o: 556, p: 556, q: 556, r: 333, s: 500, t: 278, u: 556, v: 500, w: 722, x: 500, y: 500, z: 500,
};
const helvetica = (texto, size) => [...String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '')]
  .reduce((w, ch) => w + (AFM[ch] ?? (/\d/.test(ch) ? 556 : 667)), 0) * size / 1000 * 1.03;
const cabe = t => splitTwoLines(t, helvetica).ok;
const conCobro = (t, tarjeta = 'debito') => withPaymentAttachment(t, {
  movement: 'periodicidad', periodicidad: 'Anual a mensual', domiciliacion: {tarjeta},
});

test('Cada movimiento tiene un motivo detallado que cabe en el formato', () => {
  const casos = [
    ['periodicidad', {periodicidad: 'Anual a mensual'}],
    ['rehabilitar', {}],
    ['beneficiarios', {beneficiarios: 3}],
    ['cancelacion', {razonCancelacion: 'necesidades'}],
    ['otro', {otroTipo: 'corregir_nombre', nombreCorregido: 'María Fernanda López Hernández'}],
  ];
  for (const [id, ctx] of casos) {
    const [detallado] = opcionesMotivo(id, ctx);
    assert.ok(cabe(detallado), `${id}: «${detallado}» no cabe en los dos renglones`);
    assert.equal(motivoSugerido(id, ctx, cabe), detallado, `${id}: se elige la versión más completa`);
  }
});

test('Ninguna opción es el texto genérico de antes y todas usan los datos capturados', () => {
  assert.match(opcionesMotivo('periodicidad', {periodicidad: 'Trimestral a anual'})[0], /de trimestral a anual/);
  assert.match(opcionesMotivo('beneficiarios', {beneficiarios: 2})[0], /a las 2 personas/);
  assert.match(opcionesMotivo('beneficiarios', {beneficiarios: 1})[0], /a la persona indicada/);
  assert.match(opcionesMotivo('otro', {otroTipo: 'corregir_nombre', nombreCorregido: 'Ana Ruiz'})[0], /el nombre correcto es Ana Ruiz\.$/);
  assert.match(opcionesMotivo('otro', {otroTexto: 'Añadir cobertura ISE'})[0], /: añadir cobertura ISE\.$/);
  for (const r of RAZONES_CANCELACION) {
    const elegido = motivoSugerido('cancelacion', {razonCancelacion: r.id}, cabe);
    assert.ok(elegido.includes(r.h107), `${r.id}: la razón entra al H107 («${elegido}»)`);
    assert.ok(cabe(elegido), `${r.id}: cabe`);
  }
  assert.match(opcionesMotivo('cancelacion', {razonCancelacion: 'financiera'})[0], /sin nuevos cargos.*cuenta del cargo/,
    'el H107 refleja lo que pide la carta');
});

test('Con el formato de cobro anexado se cae a una versión que sí cabe', () => {
  for (const p of PERIODICIDADES) {
    for (const tarjeta of ['debito', 'credito']) {
      const elegido = motivoSugerido('periodicidad', {periodicidad: p}, t => cabe(conCobro(t, tarjeta)));
      assert.ok(cabe(conCobro(elegido, tarjeta)), `${p} + ${tarjeta}: «${conCobro(elegido, tarjeta)}»`);
    }
  }
  for (const id of ['rehabilitar', 'beneficiarios']) {
    const elegido = motivoSugerido(id, {beneficiarios: 3}, t => cabe(conCobro(t)));
    assert.ok(cabe(conCobro(elegido)), `${id} + cobro: «${conCobro(elegido)}»`);
  }
});

test('La versión más corta de cada movimiento siempre cabe', () => {
  for (const id of ['periodicidad', 'rehabilitar', 'beneficiarios', 'cancelacion']) {
    for (const r of RAZONES_CANCELACION) {
      const corta = opcionesMotivo(id, {periodicidad: 'Semestral a trimestral', beneficiarios: 3, razonCancelacion: r.id}).at(-1);
      assert.ok(cabe(corta), `${id}: «${corta}»`);
    }
  }
});

test('Las razones de cancelación solo redactan el motivo del H107', () => {
  assert.equal(razonCancelacion(RAZON_CANCELACION_DEFECTO).id, 'financiera');
  assert.equal(razonCancelacion('desconocida').id, 'otra', 'una razón desconocida no inventa texto');
  assert.match(razonCancelacion('otra').h107, /a petición del contratante/);
  assert.ok(RAZONES_CANCELACION.every(r => !('carta' in r)), 'la carta del coordinador no lleva razón');
});

test('El mensaje de WhatsApp de una cancelación nombra la carta firmada', () => {
  const t = mensajeWhatsApp({poliza: '123', motivo: 'cancelación de póliza', cancelacion: true});
  assert.match(t, /H107 y la carta de cancelación firmada/);
  assert.ok(!/H107 firmado/.test(t));
  assert.match(mensajeWhatsApp({poliza: '123', motivo: 'rehabilitación de póliza'}), /H107 firmado correspondiente a la póliza 123/);
});
