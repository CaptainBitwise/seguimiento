// Propuesta comercial: paridad HTML/PDF y casos límite. Datos sintéticos.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {quote} from './engine.js';
import {buildCommercialModel} from './commercial-model.js';
import {buildCommercialHtml, proposalData} from './commercial-html.js';
import {buildCommercialPdf} from './commercial-pdf.js';
import {loadCommercialLogos} from './commercial-assets.js';

const require = createRequire(import.meta.url);
const lib = process.env.PDF_LIB_MODULE ? require(process.env.PDF_LIB_MODULE) : null;
const skip = lib ? false : 'Define PDF_LIB_MODULE para probar el PDF';
const root = new URL('../../', import.meta.url);
const serveLocal = async url => {
  const file = fileURLToPath(new URL(String(url).replace(/^https?:\/\/portal\.test\//, ''), root));
  if (!existsSync(file)) return {ok: false, arrayBuffer: async () => new ArrayBuffer(0)};
  const bytes = readFileSync(file);
  return {ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)};
};
async function assets(theme, fetcher = serveLocal) {
  const previous = {fetch: globalThis.fetch, location: globalThis.location};
  globalThis.fetch = fetcher; globalThis.location = {href: 'http://portal.test/'};
  try { return await loadCommercialLogos(theme); }
  finally { globalThis.fetch = previous.fetch; globalThis.location = previous.location; }
}

const rates = {inflation: 4, rate10: 9.5, extras: {rate5: 8}};
const cap = genero => ({product: 'cap', edad: 34, genero, plan: 10, plazo: 100, habito: 'no_fumador', sa: 500000, ahorro: 30000, seleccion: []});
function snapshot(input) {
  // Primera combinación de plan y plazo que el motor acepte.
  for (const plan of [input.plan, 1, 2, 3, 4, 5, 10]) for (const plazo of [input.plazo, 1, 2, 3, 24, 65, 99]) {
    const candidate = {...input, plan, plazo}, result = quote(candidate);
    if (result.ok) return {input: candidate, result};
  }
  throw new Error('Sin combinación válida para la prueba');
}
const profile = {full_name: 'Asesor de Prueba', phone: '9610000000', email: 'asesor@example.com'};
const model = (extra = {}) => buildCommercialModel({snapshot: snapshot(cap(2)), client: 'Persona Sintética', profile, paymentFormId: 4, rates, issuedAt: new Date('2026-12-14T18:00:00Z'), ...extra});
const money = v => new Intl.NumberFormat('es-MX', {style: 'currency', currency: 'MXN', maximumFractionDigits: 0}).format(v);
const pages = async bytes => (await lib.PDFDocument.load(bytes)).getPageCount();

test('el HTML muestra los importes del modelo y la modalidad elegida', () => {
  const m = model(), html = buildCommercialHtml(m);
  for (const value of [m.sa, m.annual, m.insurance, m.savings, ...m.payments.flatMap(p => [p.prima, p.anualizada]), ...m.coverages.map(c => c.prima)])
    assert.ok(html.includes(money(value)), `falta ${money(value)}`);
  assert.match(html, new RegExp(`data-pay="${m.selectedPaymentId}" aria-pressed="true"`));
  assert.equal(html.match(/aria-pressed="true"/g).length, 1);
});

test('el tema sale del género y no altera las cifras', () => {
  const rose = model(), blue = buildCommercialModel({snapshot: snapshot(cap(1)), client: 'Persona Sintética', profile, rates, issuedAt: new Date('2026-12-14T18:00:00Z')});
  assert.match(buildCommercialHtml(rose), /class="proposal rose"/);
  assert.match(buildCommercialHtml(blue), /class="proposal blue"/);
  assert.equal(rose.sa, blue.sa);
});

test('los renderers no modifican el modelo', async () => {
  const m = model(), before = structuredClone(m);
  buildCommercialHtml(m);
  if (lib) await buildCommercialPdf(m, {}, lib);
  assert.deepEqual(m, before);
});

test('la campaña no aparece fuera de su vigencia', () => {
  const m = model();
  assert.equal(m.event, null);
  assert.doesNotMatch(buildCommercialHtml(m), /sin costo/i);
});

test('sin proyección no hay sección ni gráfica', () => {
  const m = model({rates: null}), html = buildCommercialHtml(m);
  assert.equal(m.timeline, null);
  assert.doesNotMatch(html, /id="s-proyeccion"|data-goto="s-proyeccion"|<svg class="chart"/);
});

test('las tasas de 10 y 5 años van identificadas por separado', () => {
  const m = model();
  assert.ok(m.timeline.hasRate5);
  const html = buildCommercialHtml(m);
  assert.match(html, /Escenario con tasa histórica de 10 años \(9\.5%\)/);
  assert.match(html, /Escenario con tasa histórica de 5 años \(8%\)/);
  assert.match(html, /no están garantizadas/);
});

test('el HTML es autónomo, escapa textos y no embebe el snapshot', () => {
  const m = model({client: '<img src=x onerror=alert(1)></script>', profile: {full_name: '"><b>x</b>', phone: '', email: ''}});
  const html = buildCommercialHtml(m);
  assert.doesNotMatch(html, /<img src=x|<b>x<\/b>/);
  assert.equal(html.match(/<\/script>/g).length, 1);
  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//, 'sin recursos externos cuando no hay teléfono');
  assert.doesNotMatch(html, /wa\.me\/|href="tel:|href="mailto:/);
  assert.deepEqual(Object.keys(proposalData(m)), ['payments', 'timeline']);
});

test('el arte se carga por tema como PNG y SVG locales', async () => {
  for (const theme of ['blue', 'rose']) {
    const {art, aguilar} = await assets(theme);
    assert.ok(aguilar);
    for (const key of ['hero', 'closing', 'divider', 'calendar', 'wallet', 'growth', 'shield', 'contact']) {
      assert.match(art.png[key] || '', /^data:image\/png;base64,/, `${theme} png ${key}`);
      assert.match(art.svg[key] || '', /^data:image\/svg\+xml;base64,/, `${theme} svg ${key}`);
    }
  }
  assert.equal((await assets()).art, undefined, 'la llamada anterior sigue devolviendo sólo logos');
});

test('un recurso inválido o ausente se omite', async () => {
  const bad = text => async () => ({ok: true, arrayBuffer: async () => new TextEncoder().encode(text).buffer});
  const {art, aguilar} = await assets('blue', bad('<svg onload="x()"></svg>'));
  assert.equal(aguilar, null);
  assert.ok(Object.values(art.png).every(v => v === null) && Object.values(art.svg).every(v => v === null));
  const m = model();
  assert.match(buildCommercialHtml(m, {aguilar: null, gnp: null, art}), /<strong>Aguilar y Asociados<\/strong>/);
});

test('PDF Letter con metadatos, enlaces y sin recursos', {skip}, async () => {
  const bytes = await buildCommercialPdf(model(), {}, lib), pdf = await lib.PDFDocument.load(bytes);
  for (const page of pdf.getPages()) assert.deepEqual(page.getSize(), {width: 612, height: 792});
  assert.match(pdf.getTitle(), /Persona Sintética/);
  const links = pdf.getPages().flatMap(p => p.node.Annots()?.asArray() ?? [])
    .map(ref => pdf.context.lookup(ref).lookup(lib.PDFName.of('A')).lookup(lib.PDFName.of('URI')).decodeText());
  assert.deepEqual(links.sort(), ['https://wa.me/529610000000', 'mailto:asesor@example.com', 'tel:9610000000']);
});

test('PDF con arte pesa menos de 2 MB', {skip}, async () => {
  for (const theme of ['blue', 'rose']) {
    const bytes = await buildCommercialPdf({...model(), theme}, await assets(theme), lib);
    assert.ok(bytes.length < 2 * 1024 * 1024, `${theme}: ${bytes.length}`);
  }
});

test('PDF soporta datos largos, caracteres fuera de WinAnsi y muchas coberturas', {skip}, async () => {
  const m = model({client: `Łucía 😀 ${'Fernández-Echeverría '.repeat(6)}${'x'.repeat(120)}`});
  const many = {...m, coverages: Array.from({length: 40}, (_, i) => ({id: i, nombre: `Cobertura sintética ${i} con una descripción larga que debe partirse en renglones`, sa: i % 2 ? null : 1000000, prima: 1000}))};
  assert.ok(await pages(await buildCommercialPdf(many, {}, lib)) > await pages(await buildCommercialPdf(m, {}, lib)));
});

test('sin proyección el PDF se compacta', {skip}, async () => {
  const logos = await assets('rose');
  assert.ok(await pages(await buildCommercialPdf(model({rates: null}), logos, lib)) < await pages(await buildCommercialPdf(model(), logos, lib)));
});
