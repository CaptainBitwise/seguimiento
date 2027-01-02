// Nautilus Flexible-format sections: selection, placeholders and block resolution.
// Sections and blocks come from format-sections.js (REA extraction). This module
// turns them into renderable content for the current quote and projection.
import {STANDARD_PRODUCTS as PRODUCTS} from './products.js';
import {formatMoney} from './engine.js';
import {FORMAT_SECTIONS} from './format-sections.js';
import {COLUMN_GLOSSARY} from './projection-catalog.js';
import {scenarioValues, formatRate, formatPonderada} from './scenario-catalog.js';
import {printableColumns, SIN_NOMBRE} from './projection-model.js';
import {paymentForms} from './payment-forms.js';
import {plazoPago} from './projection-engine.js';
import {CON_NATIVE_BLOCKS, consolidaPlaceholders} from './con-native-format.js';
import {profesionalPlaceholders} from './profesional.js';
import {menoresPlaceholders} from './trasciende-menores.js';

const PROJECTION_SECTION = 44;
const NAME_SECTION = 53;
const MARKER = /\|[\w-]+\|/g;

// All non-structural sections of a product for the selection panel.
// locked sections always render (greeting, welcome, quote data, coverage, savings).
export function sectionOptions(product) {
  return (FORMAT_SECTIONS[product] || []).filter(s => !s.structural)
    .map(s => ({id: s.id, name: s.name, selected: !!s.selected, locked: !s.selectable}));
}

// Initial checkbox state for the selectable sections of a product.
export function defaultSectionState(product) {
  return Object.fromEntries(sectionOptions(product).filter(s => !s.locked).map(s => [s.id, s.selected]));
}

// Sections the given format always includes, regardless of the selection.
export function forcedSections(format) {
  return format === 'proyeccion' ? [PROJECTION_SECTION] : [];
}

// Active section ids in catalog order. `state` is either the checkbox map of
// selectable sections or an array of already active ids; unknown entries are ignored.
export function normalizeSections(product, state, format) {
  const catalog = FORMAT_SECTIONS[product] || [];
  const ids = new Set();
  const asArray = Array.isArray(state);
  for (const section of catalog) {
    if (section.structural) continue;
    let on;
    if (!section.selectable) on = true;
    else if (asArray) on = state.includes(section.id);
    else on = state && section.id in state ? !!state[section.id] : !!section.selected;
    if (on) ids.add(section.id);
  }
  for (const id of forcedSections(format)) if (catalog.some(s => s.id === id)) ids.add(id);
  return catalog.filter(s => ids.has(s.id)).map(s => s.id);
}

// Marker values for one document. Markers absent from the quote context resolve
// to '' so their block collapses; visibility markers resolve to 'none'/'inline'.
export function buildPlaceholders(document) {
  const {snapshot, projection, client = ''} = document || {};
  const input = snapshot?.input || {};
  const result = snapshot?.result || {};
  const product = input.product;
  const catalog = PRODUCTS[product] || {};
  const dotalPago = product === 'dot' ? plazoPago('dot', input.plan, input.edad, input.plazo) : null;
  const plazo = (catalog.plazos || []).find(x => x.id === Number(input.plazo)) || {};
  const plan = (catalog.planes || []).find(x => x.id === Number(input.plan)) || {};
  const edad = Number(input.edad) || 0;
  const genero = Number(input.genero);
  const ahorro = result.primaAhorro;
  const isCap = product === 'cap';
  const money = value => (value === null || value === undefined || value === '' ? '' : formatMoney(Number(value)));
  // The portal generates plain integers; imported text is printed verbatim.
  const pesos = value => (/^\d+$/.test(value) ? formatMoney(Number(value)) : value);
  // Projection column at the end of the payment term: Nautilus prints the figures
  // of the maturity year, also when the plan runs to age 100 (reference H38).
  // Patterns are tried in order so the 10-year column wins over a 5-year one.
  const cell = (...patterns) => {
    const rows = projection?.rows || [];
    for (const pattern of patterns) {
      const column = projection?.columns?.find(c => pattern.test(String(c.label)));
      if (!column || !rows.length) continue;
      const value = String(rows[Math.min(rows.length, years > 0 ? years : rows.length) - 1][column.id] ?? '').trim();
      if (value && value !== '—') return pesos(value);
    }
    return '—';
  };
  const years = (() => {
    if (dotalPago) return dotalPago;
    const label = String(plan.label || '');
    const term = label.match(/^(\d+)\s*a/i);
    if (term) return Number(term[1]);
    const target = label.match(/edad\s*(\d+)/i);
    if (target && edad) return Number(target[1]) - edad;
    return null;
  })();
  const maturity = years && years > 0 ? String(new Date().getFullYear() + years) : '—';
  const dash = '—';
  const scenario = scenarioValues(product, document?.scenario);
  const payment = paymentForms(product, result.totalAnual, input.plan)
    .find(p => p.id === Number(document?.paymentFormId || 1));
  const period = ({1:'anuales',2:'semestrales',3:'trimestrales',4:'mensuales'})[payment?.id] || 'anuales';
  // Capitaliza: Nautilus escribe "Edad 65" cuando el plazo es Temporal o A edad 65 y
  // conserva "A edad 100 años" para el plazo completo (resource_41ffd2, PlazoCapitaliza).
  const plazoSeleccionado = !plazo.label ? ''
    : isCap && !/^a edad 100\b/i.test(plazo.label) ? 'Edad 65'
      : plazo.label;
  // Glosario de la proyeccion: cada columna visible con la descripcion de su
  // catalogo, en el mismo orden y con la misma puntuacion que Nautilus
  // (resource_413505, textoDescripcionProyeccion: "<li ><b>Etiqueta:</b>Tooltip</li>").
  const glossary = () => {
    const catalog = COLUMN_GLOSSARY[product] || {};
    const items = [];
    for (const column of printableColumns(projection || {columns: []}, document?.layout)) {
      const key = String(column.label || '').trim().replace(/\s+/g, ' ').toLowerCase();
      const tooltip = catalog[key];
      if (tooltip) items.push(`• ${column.label}:${tooltip}`);
    }
    return items.join('\n');
  };
  // Nautilus turns a plan labelled "A edad N" into N - edad (plazoPago > 20) and keeps
  // a plain "N años" as it is; "Aportación Anual del Ahorro" uses the singular for Capitaliza.
  const termOf = label => {
    const text = String(label || '').trim();
    const until = text.match(/^a\s*edad\s*(\d+)/i);
    if (until) return Math.max(0, Number(until[1]) - (edad || 0));
    const term = text.match(/^(\d+)\s*a/i);
    return term ? Number(term[1]) : null;
  };
  const termLabel = label => {
    const term = termOf(label);
    return term == null ? String(label || '') : `${term} ${term === 1 ? 'año' : 'años'}`;
  };
  // |PLAZO_AO1| prints "%1 años" over the payment term of the objective: a plan
  // labelled "A edad 65" becomes "65 años" (resource_41ffd2, plazoAO1).
  const aoPlazo = label => {
    const text = String(label || '').trim();
    const until = text.match(/^a\s*edad\s*(\d+)/i);
    return until ? `${until[1]} años` : text;
  };
  // Nautilus prints the first "Aportación Anual" of the imported projection
  // ($30,000); engine.js rounds per row, so totalAnual sums to $30,001.
  const aportacionAnual = (() => {
    const column = projection?.columns?.find(c => /^aportaci[oó]n anual$/i.test(String(c.label).trim()));
    const value = column && projection?.rows?.length ? String(projection.rows[0][column.id] ?? '').trim() : '';
    return value && value !== '—' ? pesos(value) : null;
  })();
  const placeholders = {
    '|PRODUCTO|': catalog.nombre || '',
    '|MONEDA|': 'Nacional',
    '|MONEDAPROTECCION|': 'pesos',
    '|NOMBRE|': String(client || '').trim(),
    '|EDADSOL|': edad ? String(edad) : '',
    '|SEXOSOL|': genero === 1 ? 'Hombre' : genero === 2 ? 'Mujer' : '',
    '|HABITOSOL|': input.habito === 'fumador' ? 'Fumador' : 'No Fumador',
    '|RIESGOSOL|': 'Estándar',
    '|LABELEDADDESCUENTO|': 'Edad del solicitante',
    '|EDADEQUIVALENTE|': edad ? `${edad} años` : '',
    '|AOTOTAL|': isCap && ahorro ? '1' : '',
    '|PROTECCION|': money(input.sa),
    '|PLAZOSELECCIONADO|': plazoSeleccionado,
    '|PLAZOPAGOSELECCIONADO|': isCap || !plan.label || (dotalPago && Number(input.plan) === 1) ? '' : `Plazo de pago: ${termLabel(plan.label)}`,
    '|PLAZO_REAL_SIN_PREFIJO|': dotalPago ? `${dotalPago} años` : termLabel(plan.label),
    '|PERIODICIDAD|': period,
    '|PERIODICIDADPLURAL|': isCap ? (payment?.id===4?'Mensual':'Anual') : period,
    '|PRIMA|': payment && payment.id!==1 ? money(payment.prima) : aportacionAnual || (result.totalAnual != null ? money(result.totalAnual) : money(result.primaSeguro)),
    '|PRIMA-AUTOFINANCIABLE|': '',
    '|AportacionMensualAhorro|': isCap && ahorro ? money(ahorro) : '',
    '|APORTACION|': payment?.id===4 ? money(payment.prima) : '',
    '|INFLACION|': formatRate(scenario.inflation),
    '|COBERTURA|': '',
    '|COMENTARIOSADICIONALES|': '',
    '|DescripcionProyeccion|': glossary(),
    '|LEYENDAENCABEZADOPROYECCION|': isCap
      ? 'Las tasas de interés utilizadas únicamente son ilustrativas. Las tasas que se acrediten efectivamente a la póliza dependerán de las condiciones reales de los mercados financieros.'
      : 'Las tasas de interés utilizadas únicamente son ilustrativas. Las tasas que se acrediten efectivamente a la póliza dependerán de las condiciones reales del plan al final del plazo.',
    '|ACLARACIONESPROTECCIONCONTRATADA|': '¡Tu protección no pierde valor con el tiempo, ya que se actualiza en moneda nacional con base en la inflación y en dólares de acuerdo al tipo de cambio!',
    // Nautilus elige el comentario de opcionales por necesidad: HOMBRECLAVE (10)
    // recibe la versión corta, cualquier otra la completa (resource_41ffd2, 6903).
    '|ProteccionOpcionalComentarios|': catalog.necesidad === 10
      ? 'Coberturas Opcionales que te ofrecen protección por invalidez.'
      : 'Coberturas Opcionales que te ofrecen protección por invalidez, muerte accidental y enfermedades propias de la mujer.',
    '|EDADVC|': '',
    '|HABITOVC|': '',
    '|SEXOVC|': '',
    '|RIESGOVC|': '',
    '|EDADCONTRATANTE|': '',
    '|EDADMENOR|': '',
    '|EXTRA_PERSONAS|': 'none',
    '|MUESTRACOBERTURA|': 'none',
    '|MuestraTasaInteres|': isCap ? 'none' : 'inline-block',
    // Nautilus sólo lo muestra en el producto Trasciende (también en Menores) con pago mensual.
    '|MENSAJEMENSUAL|': ['tra','trm'].includes(input.product) && payment?.id===4 ? 'inline' : 'none',
    '|FOOTERTAG|': 'none',
    '|LEYENDAMENORES|': 'none',
    '|LEYENDADOLARES|': 'none',
    '|LEYENDA-PRIMAA-ADELANTADA1|': 'inline',
    '|LEYENDA-PRIMAA-ADELANTADA2|': 'none',
    '|APLICA_AO2|': 'none',
    '|APLICA_AO3|': 'none',
    '|TasaInteres|': isCap ? '' : formatRate(scenario.nominal),
    '|TASA10PONDERADA|': isCap ? `${formatPonderada(scenario.rate10)}%` : dash,
    '|TASA5PONDERADA|': isCap ? `${formatPonderada(scenario.rate5)}%` : dash,
    '|OBJETIVOAHORRO|': '',
    '|PLAZO_AO1|': aoPlazo(plan.label) || dash,
    '|ANIOVENCIMIENTO_AO1|': maturity,
    '|PREMIOLEALTAD10|': cell(/prem.*leal.*10/i, /prem.*leal(?!.*de 5\b)/i),
    '|AHORROTOTAL10|': cell(/^proyec\. del obj\. de ahorro\/.*10\b/i, /saldo.*10\b/i, /saldo\s*total/i),
    '|APORTACIONANUALINICIAL_AO1|': isCap && ahorro ? money(ahorro) : '',
    // Objective only: additional savings are not part of "Ahorro Total" (H73).
    '|PREMIOLEALTAD5|': cell(/prem.*leal.*5/i),
    '|AHORROTOTAL5|': cell(/^proyec\. del obj\. de ahorro\/.*5\b/i, /saldo.*5\b/i),
    '|OBJETIVOAHORRO2|': dash,
    '|OBJETIVOAHORRO3|': dash,
    '|PLAZO_AO2|': dash,
    '|PLAZO_AO3|': dash,
    '|ANIOVENCIMIENTO_AO2|': dash,
    '|ANIOVENCIMIENTO_AO3|': dash,
    '|AHORROTOTAL_AO2|': dash,
    '|AHORROTOTAL_AO2_10|': dash,
    '|AHORROTOTAL_AO3|': dash,
    '|AHORROTOTAL_AO3_10|': dash,
    '|PREMIOLEALTAD_AO2_5|': dash,
    '|PREMIOLEALTAD_AO2_10|': dash,
    '|PREMIOLEALTAD_AO3_5|': dash,
    '|PREMIOLEALTAD_AO3_10|': dash,
    '|APORTACIONANUALINICIAL_AO2|': '',
    '|APORTACIONANUALINICIAL_AO3|': '',
  };
  if (product === 'pro' || product === 'pab') return profesionalPlaceholders(document, placeholders);
  if (product === 'trm') return menoresPlaceholders(document, placeholders);
  return product === 'con' ? consolidaPlaceholders(document, placeholders) : placeholders;
}

// Substitute markers by plain concatenation. The template already carries every
// separator: Nautilus renders "del Ahorro:<span>$28,340</span>" with no space,
// so a colon glued to the marker must stay glued. Gaps left by empty markers
// collapse to a single space.
function substitute(value, placeholders) {
  return String(value ?? '')
    .replace(MARKER, marker => (marker in placeholders ? placeholders[marker] : ''))
    .replace(/ {2,}/g, ' ')
    .trim();
}

// Resolve one block against the placeholders. Returns the renderable block or
// null when its condition or content collapses.
export function resolveBlock(block, placeholders) {
  if (block.when) {
    const when = substitute(block.when, placeholders).toLowerCase();
    if (!when || when === 'none') return null;
  }
  if (block.kind === 'dynamic') return {kind: 'dynamic', name: block.name};
  if (block.kind === 'pair') {
    const label = substitute(block.label, placeholders);
    const value = substitute(block.value, placeholders);
    if (!label || !/[\p{L}\p{N}]/u.test(value)) return null;
    return {kind: 'pair', label, value};
  }
  if (block.kind === 'table') {
    const headers = (block.headers || []).map(header => substitute(header, placeholders));
    const rows = [];
    for (const row of block.rows || []) {
      if (row.when) {
        const when = substitute(row.when, placeholders).toLowerCase();
        if (!when || when === 'none') continue;
      }
      const cells = (row.cells || []).map(cell => substitute(cell, placeholders));
      if (!cells.some(cell => /[\p{L}\p{N}]/u.test(cell))) continue;
      rows.push({cells});
    }
    if (!rows.length) return null;
    return {kind: 'table', headers, rows};
  }
  const source = String(block.text ?? '');
  const text = substitute(source, placeholders);
  if (!text) return null;
  // "Etiqueta:|MARCA|" with an empty marker leaves a dangling label.
  if (/:\s*\|[\w-]+\|\s*$/.test(source) && /:\s*$/.test(text)) return null;
  return {kind: block.kind, text};
}

// Active sections for a document with their blocks resolved and empty sections
// removed. A section's `head` block becomes a `title` block printed at its own
// position (Nautilus draws the intro lines of 33/52 before the .titulos bar),
// keeping the original wording including Nautilus' own typos. Section 46 is
// only its original benefit artwork, so it survives on the title alone.
export function buildFormatBlocks(document) {
  const product = document?.snapshot?.input?.product;
  const catalog = FORMAT_SECTIONS[product] || [];
  const active = new Set(normalizeSections(product, document?.sections, document?.format));
  const placeholders = buildPlaceholders(document);
  // Nautilus hides the whole optional-coverages section when no coverage is
  // offered (muestraSeccionCoberturasOpcionales = "none", jsFormatos 6780).
  const hasOptional = (document?.snapshot?.result?.coverages || []).some(c => !c.seleccionada && c.disponible);
  const sections = [];
  for (const section of catalog) {
    if (section.structural || !active.has(section.id)) continue;
    const sourceBlocks = product === 'con' ? CON_NATIVE_BLOCKS[section.id] || [] : section.blocks || [];
    const offersOptional = sourceBlocks.some(b => b.kind === 'dynamic' && b.name === 'optional');
    if (offersOptional && !hasOptional) continue;
    const blocks = [];
    for (const block of sourceBlocks) {
      const resolved = resolveBlock(block, placeholders);
      if (!resolved) continue;
      // `head` prints where it sits, as the Nautilus title bar.
      blocks.push(resolved.kind === 'head' ? {kind: 'title', text: resolved.text} : resolved);
    }
    // Sin nombre capturado, el saludo queda sólo en «Apreciable».
    if (!blocks.length && section.id === NAME_SECTION) blocks.push({kind: 'line', text: SIN_NOMBRE});
    if (!blocks.length) continue;
    if (blocks.every(block => block.kind === 'title') && section.id !== 46) continue;
    sections.push({id: section.id, name: section.name, blocks});
  }
  return sections;
}
