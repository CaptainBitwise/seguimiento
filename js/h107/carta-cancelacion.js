// Carta de cancelación que acompaña al H107. Se genera desde cero con pdf-lib
// (sin plantilla privada) porque es una carta estándar del coordinador: reproduce
// CANCELACION.docx con la póliza, el nombre y la fecha capturados en el wizard.
// Textos en español neutro, igual que el documento original.
import {
  caracteresInvalidos, describeChar, formatFecha, formatFechaLarga,
  nombreCompleto, safeFileName,
} from './pdf.js';

const PDF_LIB = 'https://esm.sh/pdf-lib@1.17.1';
const MARGEN = 72;
const ANCHO = 612 - MARGEN * 2; // Carta (letter) en puntos.

const trim = v => String(v ?? '').trim();

// Orden nominal de una carta: nombres, apellido paterno, apellido materno.
const nombreCarta = c => nombreCompleto([c?.nombres, c?.paterno, c?.materno]);

// Same filesystem sanitization as the H107 filename; only the prefix changes.
export const cartaFileName = poliza =>
  `CARTA-CANCELACION-${safeFileName(poliza).slice('H107-'.length)}`;

/**
 * Everything the letter needs before it can be rendered. Returns the full list
 * of problems (Spanish, agent-facing) so the view can show them all at once;
 * buildCarta() throws only the first one.
 */
export function validarCarta(data) {
  const d = data || {};
  const errores = [];
  const poliza = trim(d.poliza);
  const lugar = trim(d.cartaLugar);
  const motivo = trim(d.cartaMotivo);
  const nombre = nombreCarta(d.contratante);

  if (!poliza) errores.push('Indica el número de póliza que aparece en la carta.');
  if (!formatFecha(d.fecha)) errores.push('Indica una fecha de solicitud válida para la carta.');
  if (!lugar) errores.push('Indica el lugar (ciudad) de la carta.');
  if (!motivo) errores.push('Escribe el motivo de la cancelación que va en la carta.');
  if (!nombre) errores.push('Indica el nombre del contratante que firma la carta.');

  for (const [campo, valor] of [['Lugar', lugar], ['Motivo', motivo], ['Nombre', nombre]]) {
    const malos = caracteresInvalidos(valor);
    if (malos.length) {
      errores.push(`${campo} de la carta: el PDF no admite estos caracteres: ${malos.slice(0, 6).map(describeChar).join(', ')}. Usa letras del alfabeto español (á, é, í, ó, ú, ñ), números y signos comunes.`);
    }
  }
  return errores;
}

/**
 * The letter as plain paragraphs, in the exact order of CANCELACION.docx, with
 * the wizard's data substituted. The PDF builder wraps each long paragraph; the
 * tests assert on this text directly.
 */
export function textoCarta(data) {
  const d = data || {};
  const nombre = nombreCarta(d.contratante);
  const poliza = trim(d.poliza);
  const lugar = trim(d.cartaLugar);
  const fecha = formatFechaLarga(d.fecha);
  const motivo = trim(d.cartaMotivo);
  const motivoOracion = /[.!?]$/.test(motivo) ? motivo : `${motivo}.`;
  return [
    'VIDA',
    '',
    `Lugar y Fecha:   ${lugar}${fecha ? `, ${fecha}` : ''}`,
    '',
    `Número de Póliza: ${poliza}`,
    '',
    'Grupo Nacional Provincial, S.A.B.',
    `Por medio de la presente, yo, ${nombre}, me dirijo a ustedes para solicitar de manera formal la cancelación de mi póliza número ${poliza}. El motivo de mi decisión es ${motivoOracion}`,
    'Agradeceré que me informen si existe algún valor de rescate disponible para este período o qué opciones de recuperación tengo.',
    'Anexo a la presente una copia de mi identificación oficial vigente para los fines administrativos y legales correspondientes.',
    'Saludos cordiales,',
    '',
    '',
    '________________________________________________',
    nombre,
  ];
}

/**
 * Greedy word wrap. `measure(text)` returns the rendered width in points;
 * pdf-lib passes Helvetica metrics, the tests pass a character estimate.
 * Nothing is ever truncated: a word longer than the line stands alone.
 */
export function envolver(texto, measure, ancho) {
  const palabras = trim(texto).split(/\s+/).filter(Boolean);
  const lineas = [];
  let actual = '';
  for (const palabra of palabras) {
    const candidato = actual ? `${actual} ${palabra}` : palabra;
    if (actual && measure(candidato) > ancho) {
      lineas.push(actual);
      actual = palabra;
    } else {
      actual = candidato;
    }
  }
  if (actual) lineas.push(actual);
  return lineas;
}

/**
 * Render the letter from scratch. Validates first so a bad value never reaches
 * pdf-lib (and a test never needs the network).
 */
export async function buildCarta({data} = {}) {
  const errores = validarCarta(data);
  if (errores.length) throw new Error(errores[0]);
  const {PDFDocument, StandardFonts} = await import(PDF_LIB);
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([612, 792]);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const negrita = await pdf.embedFont(StandardFonts.HelveticaBold);

  let y = 792 - MARGEN;
  const linea = (texto, {size = 11, fuente = regular, salto = 15} = {}) => {
    page.drawText(texto, {x: MARGEN, y, size, font: fuente});
    y -= salto;
  };
  const parrafo = texto => {
    const size = 11;
    for (const l of envolver(texto, t => regular.widthOfTextAtSize(t, size), ANCHO)) {
      linea(l, {size, salto: size + 4});
    }
    y -= 6;
  };

  const parrafos = textoCarta(data);
  const ultimo = parrafos.at(-1);
  for (const p of parrafos) {
    if (!p) { y -= 16; continue; } // espacio entre bloques
    if (p === 'VIDA') { linea(p, {size: 12, fuente: negrita, salto: 26}); continue; }
    if (p.startsWith('_')) { y -= 40; linea(p, {salto: 20}); continue; } // firma del cliente
    if (p === 'Grupo Nacional Provincial, S.A.B.') { linea(p, {fuente: negrita, salto: 22}); continue; }
    if (p === 'Saludos cordiales,' || p === ultimo) { linea(p, {salto: 20}); continue; }
    parrafo(p); // líneas cortas y párrafos largos, ajustados al ancho de la página
  }
  return pdf.save();
}
