// Pure, DOM-free H107 PDF module.
// No `window`, no `document`, no canvas: it is importable by Deno for tests
// and by the browser view. pdf-lib is loaded on demand from js/vendor/ (served by
// the portal, no CDN) so it is not paid for on every page view.
//
// Data contract used by validateH107() and buildH107():
// {
//   poliza: '0123456789',
//   fecha: 'YYYY-MM-DD',
//   contratante: {paterno, materno, nombres, sexo:'F'|'M'|'', gobierno:'si'|'no'|'', cargo, dependencia},
//   movement: 'periodicidad'|'rehabilitar'|'beneficiarios'|'otro',
//   periodicidad: string, otraPeriodicidad: string,
//   motivo: string,
//   beneficiarios: [{paterno, materno, nombres, parentesco, parentescoOtro, porcentaje, fecha:'YYYY-MM-DD'}],
//   agente: {clave, zona, nombre},
//   otro: {tipo: '', nombreCorregido: ''}
// }

import {H107_FIELDS as F, MOTIVO_LINEAS, MOTIVO_MAX_CHARS, WRITABLE_FIELDS} from './fields.js';
import {PERIODICIDADES, MAX_BENEFICIARIOS} from './config.js';
import {validatePayment} from './payment.js';

const PDF_LIB_URL = '../vendor/pdf-lib-1.17.1.esm.min.js';

// WinAnsiEncoding (the encoding of the standard Helvetica used to fill the
// form): Latin-1 plus the typographic extras of code points 0x80-0x9F.
const ES_WINANSI = /^[\u0020-\u00ff\u0152\u0153\u0160\u0161\u0178\u017d\u017e\u02c6\u02dc\u2013\u2014\u2018\u2019\u201a\u201c\u201d\u201e\u2020\u2021\u2022\u2026\u2030\u2039\u203a\u20ac\u2122]$/;
const FS_INCOMPATIBLE = /[\\/:*?"<>|-]/g;
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

// Guiones tipográficos, espacios no separables e invisibles que el teclado o
// el copiar/pegar introduce sin que el usuario los vea.
const GUIONES = /[‐-―−﹣－]/g;
const ESPACIOS = /[    ]/g;
const INVISIBLES = /[­​‌‍⁠﻿]/g;

/**
 * Bring a captured value to the exact form the WinAnsi-encoded Helvetica of
 * the template can render: a combining accent becomes a composed á, a
 * typographic dash becomes a hyphen, a non-breaking space becomes a space and
 * a zero-width character disappears. Characters that still cannot be
 * represented stay in place so the validator can name them; nothing is ever
 * truncated.
 */
export function normalizarWinAnsi(texto) {
  return String(texto ?? '')
    .normalize('NFC')
    .replace(GUIONES, '-')
    .replace(ESPACIOS, ' ')
    .replace(INVISIBLES, '');
}

// Characters the WinAnsi-encoded standard Helvetica cannot render. Shared by
// the H107 validator and the cancellation letter so both name them the same way.
export const caracteresInvalidos = texto =>
  [...new Set([...normalizarWinAnsi(texto)].filter(c => !ES_WINANSI.test(c)))];

// «emoji» (U+1F600): the agent must be able to locate the offending character.
export const describeChar = c => `«${c}» (U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')})`;

const trim = v => String(v ?? '').trim();

export function esFechaValida(iso) {
 const m = ISO.exec(trim(iso));
 if (!m) return false;
 const [, y, mo, d] = m.map(Number);
 const date = new Date(Date.UTC(y, mo - 1, d));
 return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

export function esFechaFutura(iso) {
 if (!esFechaValida(iso)) return false;
 const [, y, mo, d] = ISO.exec(trim(iso)).map(Number);
 const f = new Date(Date.UTC(y, mo - 1, d));
 const hoy = new Date();
 hoy.setHours(0, 0, 0, 0);
 return f.getTime() > hoy.getTime();
}

export function formatFecha(iso) {
 if (!esFechaValida(iso)) return '';
 const [, y, mo, d] = ISO.exec(trim(iso));
 return `${d}/${mo}/${y}`;
}

// Printed date boxes already provide the separators: one digit per box.
export const formatFechaPdf=iso=>formatFecha(iso).replaceAll('/','');

const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];

// Long Spanish date used by the cancellation letter: "02 de julio del 2026".
export function formatFechaLarga(iso) {
 if (!esFechaValida(iso)) return '';
 const [, y, mo, d] = ISO.exec(trim(iso)).map(Number);
 return `${String(d).padStart(2, '0')} de ${MESES[mo - 1]} del ${y}`;
}

export function formatPorcentaje(v) {
 const n = Number(v);
 return Number.isFinite(n) ? String(n) : '';
}

export function nombreCompleto(partes) {
 return partes.map(trim).filter(Boolean).join(' ');
}

export function parentescoTexto(b) {
 const base = trim(b?.parentesco);
 if (base === 'Otro') return `Otro: ${trim(b?.parentescoOtro)}`.trim();
 return base;
}

// Only filesystem-incompatible characters are removed, and only from the
// download filename: the value written into the PDF keeps leading zeros.
export function safeFileName(poliza) {
 const limpio = String(poliza ?? '').replace(FS_INCOMPATIBLE, '').trim().replace(/\s+/g, ' ');
 return `H107-${limpio || 'POLIZA'}.pdf`;
}

/**
 * Split the motive text into the two real lines of the official form.
 * `measure(text, size)` returns the rendered width in points; the view passes
 * a canvas measureText implementation, buildH107 passes Helvetica metrics.
 * Nothing is ever truncated: leftover words are reported in `rest`.
 */
export function splitTwoLines(texto, measure, lineas = MOTIVO_LINEAS) {
 const limpio = trim(normalizarWinAnsi(texto)).replace(/\s+/g, ' ');
 if (!limpio) return {ok: false, lines: ['', ''], rest: '', reason: 'vacio'};
 const palabras = limpio.split(' ');
 const [l1, l2] = lineas;
 let i = 0;
 let a = '';
 for (; i < palabras.length; i++) {
  const cand = a ? `${a} ${palabras[i]}` : palabras[i];
  if (measure(cand, l1.size) <= l1.width) a = cand;
  else break;
 }
 if (!a) return {ok: false, lines: ['', ''], rest: limpio, reason: 'palabra'};
 let b = '';
 for (; i < palabras.length; i++) {
  const cand = b ? `${b} ${palabras[i]}` : palabras[i];
  if (measure(cand, l2.size) <= l2.width) b = cand;
  else break;
 }
 const rest = palabras.slice(i).join(' ');
 return {ok: !rest, lines: [a, b], rest, reason: rest ? 'sobra' : ''};
}

function revisarCaracteres(meta, valor, errors) {
 const malos = caracteresInvalidos(valor);
 if (malos.length) {
  errors.push(`${meta.meaning}: el formato PDF no admite estos caracteres: ${malos.slice(0, 6).map(describeChar).join(', ')}. Usa letras del alfabeto español (á, é, í, ó, ú, ñ), números y signos comunes; corrígelos para poder generar el H107.`);
  return false;
 }
 return true;
}

function revisarAjuste(meta, valor, errors, warnings) {
 const len = valor.length;
 if (len > meta.hardMaxChars) {
  errors.push(`${meta.meaning}: el texto no cabe en el campo del formato (${len} caracteres; máximo ${meta.hardMaxChars}). Acórtalo sin perder información.`);
  return false;
 }
 if (len > meta.maxChars) {
  warnings.push(`${meta.meaning}: el texto es largo; al generar se reducirá un poco el tamaño de letra para que quepa en el formato.`);
 }
 return true;
}

function revisarTexto(meta, valor, errors, warnings, {requerido = true} = {}) {
 // Se valida ya normalizado: una tilde capturada como combinación no debe
 // bloquear al agente, y la longitud que se mide es la que verá el PDF.
 const v = normalizarWinAnsi(trim(valor));
 if (!v) {
  if (requerido) errors.push(`${meta.meaning}: es obligatorio.`);
  return;
 }
 revisarCaracteres(meta, v, errors);
 revisarAjuste(meta, v, errors, warnings);
}

function totalPorcentajes(beneficiarios) {
 return beneficiarios.reduce((sum, b) => {
  const n = Number(trim(b?.porcentaje));
  return sum + (Number.isFinite(n) ? n : 0);
 }, 0);
}

function formatPuntos(n) {
 const r = Math.round(n * 100) / 100;
 return Number.isInteger(r) ? String(r) : String(r);
}

/**
 * Structural validation. Pass `{measure}` (text, size) => width in points to
 * get the authoritative two-line check for the motive; without it the module
 * only warns about the approximate character budget.
 */
export function validateH107(data, options = {}) {
 const errors = [];
 const warnings = [];
 const measure = typeof options.measure === 'function' ? options.measure : null;
 const d = data || {};
 const c = d.contratante || {};
 const agente = d.agente || {};

 // 1. Póliza
 const poliza = trim(d.poliza);
 if (!poliza) errors.push('Escribe el número de póliza.');
 else {
  if (!/[0-9a-z]/i.test(poliza)) errors.push('El número de póliza debe incluir letras o números.');
  revisarTexto(F.poliza, poliza, errors, warnings);
  if (FS_INCOMPATIBLE.test(poliza.replace(FS_INCOMPATIBLE, ''))) {
   warnings.push('La póliza contiene caracteres que no se pueden usar en un nombre de archivo; se omiten solo al descargar, nunca en el documento.');
  }
 }

 // 2. Fecha de solicitud
 if (!esFechaValida(d.fecha)) errors.push('Indica una fecha de solicitud válida.');
 else if (esFechaFutura(d.fecha)) warnings.push('La fecha de solicitud es posterior a hoy; revisa el dato.');

 // 3. Contratante persona física
 revisarTexto(F.contratanteNombre, nombreCompleto([c.paterno, c.materno, c.nombres]), errors, warnings);
 if (!trim(c.paterno)) errors.push('Indica el apellido paterno del contratante.');
 if (!trim(c.nombres)) errors.push('Indica el nombre(s) del contratante.');
 if (!['F', 'M'].includes(c.sexo)) errors.push('Selecciona el sexo al nacer (Femenino o Masculino).');
 if (!['si', 'no'].includes(c.gobierno)) {
  errors.push('Responde la pregunta sobre cargos gubernamentales (Sí o No).');
 } else if (c.gobierno === 'si') {
  if (!trim(c.cargo)) errors.push('Indica el cargo desempeñado dentro del gobierno.');
  if (!trim(c.dependencia)) errors.push('Indica la dependencia gubernamental.');
  if (trim(c.cargo) && trim(c.dependencia)) {
   revisarTexto(F.cargoDependencia, `${trim(c.cargo)} — ${trim(c.dependencia)}`, errors, warnings);
  }
 } else if (trim(c.cargo) || trim(c.dependencia)) {
  warnings.push('El cargo y la dependencia no se escriben en el formato porque respondiste "No".');
 }

 // 4. Movimiento
 const movimientos = ['periodicidad', 'rehabilitar', 'beneficiarios', 'cancelacion', 'otro'];
 if (!movimientos.includes(d.movement)) errors.push('Selecciona el movimiento solicitado.');
 else if (d.movement === 'periodicidad') {
  if (!PERIODICIDADES.includes(d.periodicidad)) errors.push('Elige la periodicidad que quieres solicitar.');
  else if (d.periodicidad === 'Otra periodicidad' && !trim(d.otraPeriodicidad)) {
   errors.push('Indica la periodicidad deseada: se usa para redactar el motivo porque el formato no tiene un campo aparte.');
  }
 } else if (d.movement === 'otro' && d.otro?.tipo === 'corregir_nombre') {
  revisarTexto(F.corregirNombreLinea, d.otro.nombreCorregido, errors, warnings);
 }

 // 5. Motivo (two real lines of page 4)
 const motivo = normalizarWinAnsi(trim(d.motivo));
 if (!motivo) {
  errors.push('Escribe el motivo de la solicitud.');
 } else {
  revisarCaracteres(F.motivo1, motivo, errors);
  if (measure) {
   const split = splitTwoLines(motivo, measure);
   if (!split.ok) {
    errors.push(
     split.reason === 'palabra'
      ? 'El motivo contiene una palabra que no cabe en los renglones del formato; rescribe la frase.'
      : `El motivo no cabe en los dos renglones del formato. Resume el texto; sobran ${split.rest.length} caracteres.`
    );
   }
  } else if (motivo.length > MOTIVO_MAX_CHARS) {
   warnings.push(`El motivo es largo (${motivo.length} caracteres aproximados); es probable que no quepa en los dos renglones del formato.`);
  }
 }

 // 6. Beneficiarios (only for the "Actualizar beneficiarios" movement)
 if (d.movement === 'beneficiarios') {
  const bs = Array.isArray(d.beneficiarios) ? d.beneficiarios : [];
  if (!bs.length) errors.push('Agrega al menos un beneficiario.');
  if (bs.length > MAX_BENEFICIARIOS) {
   errors.push(`El formato H107 solo tiene ${MAX_BENEFICIARIOS} renglones para beneficiarios. Revisa el anexo o el procedimiento aceptado por GNP para registrar a los demás; no se omite a nadie del documento.`);
  }
  let porcentajesOk = true;
  bs.forEach((b, i) => {
   const n = i + 1;
   revisarTexto(F.benNombre[i], nombreCompleto([b?.paterno, b?.materno, b?.nombres]), errors, warnings);
   if (!trim(b?.paterno)) errors.push(`Beneficiario ${n}: indica el apellido paterno.`);
   if (!trim(b?.nombres)) errors.push(`Beneficiario ${n}: indica el nombre(s).`);
   const parentesco = trim(b?.parentesco);
   if (!parentesco) errors.push(`Beneficiario ${n}: selecciona el parentesco.`);
   else if (parentesco === 'Otro' && !trim(b?.parentescoOtro)) errors.push(`Beneficiario ${n}: especifica el parentesco "Otro".`);
   else revisarTexto(F.benParentesco[i], parentescoTexto(b), errors, warnings);

   const p = trim(b?.porcentaje);
   const num = Number(p);
   if (p === '' || !Number.isFinite(num)) {
    errors.push(`Beneficiario ${n}: el porcentaje debe ser un número.`);
    porcentajesOk = false;
   } else if (num <= 0) {
    errors.push(`Beneficiario ${n}: el porcentaje debe ser mayor que cero.`);
    porcentajesOk = false;
   } else if (num > 100) {
    errors.push(`Beneficiario ${n}: el porcentaje no puede ser mayor que 100.`);
    porcentajesOk = false;
   } else if (Math.round(num * 100) !== num * 100 && String(p).replace(/0+$/, '').split('.')[1]?.length > 2) {
    errors.push(`Beneficiario ${n}: usa como máximo dos decimales en el porcentaje.`);
    porcentajesOk = false;
   }

   const fecha = trim(b?.fecha);
   if (!esFechaValida(fecha)) errors.push(`Beneficiario ${n}: indica una fecha de nacimiento válida.`);
   else if (esFechaFutura(fecha)) errors.push(`Beneficiario ${n}: la fecha de nacimiento no puede ser futura.`);
  });
  if (porcentajesOk && bs.length) {
   const total = totalPorcentajes(bs);
   const dif = Math.round((100 - total) * 100) / 100;
   if (dif > 0) errors.push(`Faltan ${formatPuntos(dif)} puntos porcentuales.`);
   else if (dif < 0) errors.push(`Sobran ${formatPuntos(-dif)} puntos porcentuales.`);
  }
 }

 // 7. Datos del agente: clave, zona y nombre completo son requeridos.
 revisarTexto(F.agenteNombre, agente.nombre, errors, warnings);
 const clave = trim(agente.clave);
 const zona = trim(agente.zona);
 revisarTexto(F.agenteClave, clave, errors, warnings);
 revisarTexto(F.agenteZona, zona, errors, warnings);

 errors.push(...validatePayment(d));
 return {ok: errors.length === 0, errors, warnings};
}

/**
 * Fill the official template and return the resulting PDF bytes.
 * Only the fields listed in WRITABLE_FIELDS are written; signature fields and
 * every other field stay untouched, and `form.updateFieldAppearances()` is
 * never called (appearances are regenerated per field, only where we wrote).
 */
export async function buildH107({templateBytes, data}) {
 if (!(templateBytes instanceof Uint8Array)) throw new Error('Plantilla H107 no válida.');
 const {PDFDocument, StandardFonts} = await import(PDF_LIB_URL);
 const pdf = await PDFDocument.load(templateBytes);
 const form = pdf.getForm();
 const font = await pdf.embedFont(StandardFonts.Helvetica);
 const measure = (text, size) => font.widthOfTextAtSize(text, size);

 const check = validateH107(data, {measure});
 if (!check.ok) throw new Error(check.errors[0]);

 const setText = (meta, valor) => {
  // El PDF recibe siempre el texto normalizado que la validación aprobó.
  const v = normalizarWinAnsi(trim(valor));
  if (!v) return;
  const field = form.getTextField(meta.name);
  const rect = field.acroField.getWidgets()[0].getRectangle();
  const avail = rect.width - 2; // pdf-lib pads 1pt per side for single-line text
  let size = meta.fontSize;
  while (size > meta.minFontSize && measure(v, size) > avail) size -= 0.5;
  if (measure(v, size) > avail) throw new Error(`${meta.meaning}: el texto no cabe en el campo del formato.`);
   // Dates use exactly eight digits and retain the template's original cap.
   // Other fields may relax an interactive cap only after measuring the text;
   // values are never truncated.
  const max = typeof field.getMaxLength === 'function' ? field.getMaxLength() : undefined;
  if (max !== undefined && max !== null && v.length > max) field.setMaxLength(v.length);
  field.setText(v);
  if (size !== meta.fontSize) field.setFontSize(size);
  field.defaultUpdateAppearances(font);
 };

 const setCheck = meta => {
  const box = form.getCheckBox(meta.name);
  box.check();
  box.defaultUpdateAppearances();
 };

 // Page 1 — Datos del Contratante persona física
 setText(F.poliza, data.poliza);
 setText(F.fecha, formatFechaPdf(data.fecha));
 const c = data.contratante || {};
 setText(F.contratanteNombre, nombreCompleto([c.paterno, c.materno, c.nombres]));
 if (c.sexo === 'F') setCheck(F.sexoF);
 else if (c.sexo === 'M') setCheck(F.sexoM);
 if (c.gobierno === 'si') {
  setCheck(F.gobiernoSi);
  setText(F.cargoDependencia, `${trim(c.cargo)} — ${trim(c.dependencia)}`);
 } else if (c.gobierno === 'no') {
  setCheck(F.gobiernoNo);
 }

 // Page 3 — Cambio de Beneficiarios (only for that movement; rows 1..3)
 if (data.movement === 'beneficiarios') {
  (data.beneficiarios || []).slice(0, MAX_BENEFICIARIOS).forEach((b, i) => {
   setText(F.benNombre[i], nombreCompleto([b?.paterno, b?.materno, b?.nombres]));
   setText(F.benParentesco[i], parentescoTexto(b));
   setText(F.benPorcentaje[i], formatPorcentaje(b?.porcentaje));
   setText(F.benFecha[i], formatFechaPdf(b?.fecha));
  });
 }

 // Page 4 — IV. Otros cambios: the two real ruled lines
 const split = splitTwoLines(data.motivo, measure);
 if (!split.ok) throw new Error('El motivo no cabe en los dos renglones del formato H107.');
 setText(F.motivo1, split.lines[0]);
 setText(F.motivo2, split.lines[1]);
 if (data.movement === 'otro' && data.otro?.tipo === 'corregir_nombre') {
  setCheck(F.corregirNombreCheck);
  setText(F.corregirNombreLinea, data.otro.nombreCorregido);
 }

 // Page 5 — Datos del Agente (signatures stay untouched)
 const agente = data.agente || {};
 setText(F.agenteClave, agente.clave);
 setText(F.agenteZona, agente.zona);
 setText(F.agenteNombre, agente.nombre);

 // Belt and braces: never let pdf.lib run a blanket appearance pass.
 return await pdf.save({updateFieldAppearances: false});
}

export {WRITABLE_FIELDS};
