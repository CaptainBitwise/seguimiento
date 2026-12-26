// The cancellation letter must reproduce the coordinator's current format:
// same paragraphs with the wizard's data substituted, validation before any
// pdf-lib work (tests never touch the network) and the download filename.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  textoCarta, validarCarta, cartaFileName, envolver, buildCarta,
} from './carta-cancelacion.js';
import {formatFechaLarga, splitTwoLines} from './pdf.js';
import {H107_FIELDS, MOTIVO_MAX_CHARS} from './fields.js';
import {
  CARTA_LUGAR_DEFECTO, MOVIMIENTOS, motivoSugerido, motivoCorto,
} from './config.js';

const base = () => ({
  poliza: '00000726151400',
  fecha: '2026-07-02',
  contratante: {paterno: 'Pinto', materno: 'Avendaño', nombres: 'Casto Antonio'},
  cartaLugar: CARTA_LUGAR_DEFECTO,
});

test('La carta reproduce el documento original con los datos capturados', () => {
  const t = textoCarta(base()).join('\n');
  assert.match(t, /Lugar y Fecha:\s+Tuxtla Gutiérrez, 02 de julio del 2026/);
  assert.match(t, /Número de Póliza: 00000726151400/);
  assert.match(t, /Grupo Nacional Provincial, S\.A\.B\./);
  assert.match(t, /Por medio de la presente, yo, CASTO ANTONIO PINTO AVENDAÑO, solicito formalmente la cancelación de mi póliza de seguro de Vida número 00000726151400\./);
  assert.match(t, /NO AUTORIZO que se realicen nuevos cargos, cobros automáticos, domiciliaciones o descuentos/);
  assert.match(t, /derivados de la póliza cuya cancelación solicito\./, 'primera persona en presente');
  assert.match(t, /sean devueltos a la cuenta con la que se realizó el cargo, por lo que adjunto mi estado de cuenta\./);
  assert.match(t, /copia de mi identificación oficial vigente/);
  assert.match(t, /Quedo en espera de su acuse de recibo y pronta resolución\./);
  assert.match(t, /\nATENTAMENTE\n/);
  assert.ok(!/motivo de mi decisión/i.test(t), 'la carta no expresa la razón');
  assert.equal(textoCarta(base()).filter(p => p.includes('00000726151400')).length, 2,
    'la misma póliza en el encabezado y en el cuerpo');
  assert.match(t, /_{10,}/, 'la línea de firma queda en blanco para el cliente');
  assert.ok(t.trim().endsWith('CASTO ANTONIO PINTO AVENDAÑO'), 'el nombre impreso cierra la carta');
  assert.ok(!/\[(NOMBRE|POLIZA|MOTIVO)\]/.test(t), 'sin marcadores sin sustituir');
});

test('La fecha de la carta se escribe en formato largo en español', () => {
  assert.equal(formatFechaLarga('2026-07-02'), '02 de julio del 2026');
  assert.equal(formatFechaLarga('2026-11-27'), '27 de noviembre del 2026');
  assert.equal(formatFechaLarga('2026-02-30'), '');
  assert.equal(formatFechaLarga('no-fecha'), '');
});

test('El nombre de archivo de la carta sigue el patrón del H107', () => {
  assert.equal(cartaFileName('0123456789'), 'CARTA-CANCELACION-0123456789.pdf');
  assert.equal(cartaFileName('a/b:c'), 'CARTA-CANCELACION-abc.pdf');
  assert.equal(cartaFileName(''), 'CARTA-CANCELACION-POLIZA.pdf');
});

test('La validación de la carta nombra el dato que falta antes de tocar pdf-lib', async () => {
  await assert.rejects(buildCarta({data: {...base(), poliza: ''}}), /póliza/);
  await assert.rejects(buildCarta({data: {...base(), fecha: '2026-02-30'}}), /fecha/);
  await assert.rejects(buildCarta({data: {...base(), cartaLugar: '   '}}), /lugar/);
  await assert.rejects(
    buildCarta({data: {...base(), contratante: {paterno: '', materno: '', nombres: ''}}}),
    /contratante/,
  );
});

test('La carta rechaza caracteres que WinAnsi no admite nombrándolos', async () => {
  await assert.rejects(buildCarta({data: {...base(), contratante: {...base().contratante, nombres: 'Ana 😀'}}}), /U\+1F600/);
  const errs = validarCarta({...base(), cartaLugar: 'Tuxtla 🚀'});
  assert.equal(errs.length, 1);
  assert.match(errs[0], /U\+1F680/);
});

test('validarCarta reporta todos los problemas de una vez', () => {
  const errs = validarCarta({...base(), poliza: '', cartaLugar: ''});
  assert.equal(errs.length, 2);
  assert.deepEqual(validarCarta(base()), []);
});

test('Los párrafos largos se envuelven por palabras sin cortar términos', () => {
  const lineas = envolver('palabra '.repeat(60).trim(), t => t.length * 5, 100);
  assert.ok(lineas.length > 1, 'el párrafo se parte en varios renglones');
  assert.ok(lineas.every(l => l.length * 5 <= 100 || !l.includes(' ')),
    'cada renglón cabe o es una sola palabra');
  assert.equal(lineas.join(' ').replace(/\s+/g, ' '), 'palabra '.repeat(60).trim(),
    'sin perder ni reordenar palabras');
});

test('La ruta de cancelación existe en el catálogo con su motivo sugerido', () => {
  assert.ok(MOVIMIENTOS.some(m => m.id === 'cancelacion'), 'el movimiento aparece en el catálogo');
  assert.ok(CARTA_LUGAR_DEFECTO, 'la carta nace con lugar por defecto');
  const motivo = motivoSugerido('cancelacion');
  assert.match(motivo, /cancelación/);
  assert.ok(motivo.length <= MOTIVO_MAX_CHARS,
    `el motivo sugerido (${motivo.length}) entra en los dos renglones (${MOTIVO_MAX_CHARS})`);
  assert.equal(splitTwoLines(motivo, t => t.length * 4.5).ok, true,
    'cabe en las columnas reales de "Otros cambios"');
  assert.equal(motivoCorto({movement: 'cancelacion'}), 'cancelación de póliza');
  assert.ok(H107_FIELDS.motivo1.maxChars > 0, 'los renglones siguen viniendo de la tabla');
});
