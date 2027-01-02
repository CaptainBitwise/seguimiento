import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {quote} from './engine.js';
import {generateNative, aniosProyeccion, plazoPago} from './projection-engine.js';
import {PROJECTION_COLUMNS, COLUMN_GLOSSARY} from './projection-catalog.js';
import {FORMAT_SECTIONS} from './format-sections.js';
import {defaultLayout, printableColumns, PRINT_COLUMN_LIMIT} from './projection-model.js';
import {newConsolidaDraft, consolidaFormHtml, consolidaReviewHtml} from './consolida-ui.js';

const view = readFileSync(new URL('./view.js', import.meta.url), 'utf8');
const projectionsSrc = readFileSync(new URL('./projections.js', import.meta.url), 'utf8');

// Grupos que el portal exige para Consolida (Nautilus sólo define «Básicas»,
// «Costos y Valores del Seguro», «Aportaciones y Retiros» y «Proyecciones»).
const GRUPOS = ['Básicas', 'Protección', 'Aportaciones y Retiros'];
// Cotizaciones reales de Nautilus v3.1.11.12 (edad 27, Hombre, No fumador).
const CASES = [
  {name: 'Regulares 400k Cob I', plan: 1, sa: 400000, tc: 1, seleccion: [1, 8, 2], total: 9412, ded: 5352},
  {name: 'VPL 10 700k Cob I', plan: 4, sa: 700000, tc: 1, total: 38724, ded: 26432},
  {name: 'VPL 10 700k Cob II', plan: 4, sa: 700000, tc: 2, total: 41615, ded: 27944},
];
const cotizar = c => quote({
  product: 'con', edad: 27, genero: 1, habito: 'no_fumador',
  plan: c.plan, plazo: 22, sa: c.sa, tc: c.tc, seleccion: c.seleccion ?? [1, 8, 2, 7],
});
const snapshot = c => {
  const result = cotizar(c);
  assert.equal(result.ok, true, `${c.name}: ${JSON.stringify(result.errors)}`);
  return {input: {product: 'con', edad: 27, genero: 1, habito: 'no_fumador', plan: c.plan, plazo: 22, sa: c.sa, tc: c.tc, seleccion: result.rows.map(r => r.id), inflacion: 3.5}, result};
};

test('Consolida publica 13 columnas con sus grupos y glosario de Nautilus', () => {
  const cols = PROJECTION_COLUMNS.con;
  assert.equal(cols.length, 13);
  assert.deepEqual([...new Set(cols.map(c => c.group))].sort(), [...GRUPOS].sort());
  for (const col of cols) {
    assert.ok(col.label && col.id, JSON.stringify(col));
    const key = col.label.trim().replace(/\s+/g, ' ').toLowerCase();
    assert.ok(COLUMN_GLOSSARY.con[key], `falta tooltip para «${col.label}»`);
  }
  const labels = cols.map(c => c.label);
  for (const requerida of ['Año', 'Edad', 'Prima Anual', 'Prima Total  Acumulada', 'Monto Deducible al Art. 185',
    'Protección Total Garantizada', 'Protección Total Proyectada', 'Recuperación Garantizada',
    'Ahorro Adicional', 'Recuperación Proyectada', 'Ahorro Adicional Proyectado', 'Aportación Total Acumulada']) {
    assert.ok(labels.includes(requerida), `falta la columna ${requerida}`);
  }
  // La etiqueta literal de Nautilus trae doble espacio (IdColumna 43).
  assert.ok(labels.includes('Prima Total  Acumulada'));
});

test('La muestra de Consolida deja 7 columnas visibles y sus grupos', () => {
  const columns = generateNative(snapshot(CASES[1]), 3.5, aniosProyeccion('con', 4, 27, 22)).columns;
  const layout = defaultLayout(columns, 'consolida', 'con');
  const visibles = layout.order.filter(id => !layout.hidden.includes(id)).map(id => columns.find(c => c.id === id).label);
  assert.deepEqual(visibles, ['Año', 'Edad', 'Prima Anual', 'Prima Total  Acumulada',
    'Protección Total Garantizada', 'Protección Total Proyectada', 'Recuperación Garantizada']);
  for (const col of columns) {
    const meta = PROJECTION_COLUMNS.con.find(c => c.label === col.label);
    assert.equal(layout.groups[col.id], meta.group, `grupo de ${col.label}`);
  }
  // Límite de impresión de Nautilus: 8 columnas por producto.
  assert.equal(PRINT_COLUMN_LIMIT, 8);
  layout.hidden = [];
  assert.equal(printableColumns({columns, rows: []}, layout).length, 8);
});

test('El horizonte de Consolida es 65 − edad y el plazo de pago según el plan', () => {
  assert.equal(aniosProyeccion('con', 1, 27, 22), 38);
  assert.equal(aniosProyeccion('con', 4, 27, 22), 38);
  assert.equal(plazoPago('con', 1, 27), 38);   // Regulares: hasta la edad 65
  assert.equal(plazoPago('con', 3, 27), 5);    // VPL 5
  assert.equal(plazoPago('con', 4, 27), 10);   // VPL 10
  assert.equal(plazoPago('con', 5, 27), 15);   // VPL 15
  assert.equal(plazoPago('con', 6, 27), 20);   // VPL 20
  assert.equal(aniosProyeccion('con', 4, 64, 22), 1);
});

test('Las cifras verificadas contra los PDF coinciden', () => {
  for (const c of CASES) {
    const snap = snapshot(c);
    assert.equal(snap.result.totalAnual, c.total, `${c.name}: total anual`);
    const years = aniosProyeccion('con', c.plan, 27, 22);
    const gen = generateNative(snap, 3.5, years);
    assert.equal(gen.rows.length, 38, `${c.name}: 38 anualidades`);
    const col = Object.fromEntries(gen.columns.map(x => [x.label, x.id]));
    const cell = (label, i) => gen.rows[i][col[label]];
    const pago = plazoPago('con', c.plan, 27);

    // Año / Edad: secuencia real del solicitante.
    assert.equal(cell('Año', 0), '1');
    assert.equal(cell('Edad', 37), '64');

    // Prima Anual = rhu(aport × 1.035^(n−1)) sólo hasta el plazo de pago.
    assert.equal(cell('Prima Anual', 0), String(c.total));
    assert.ok(Number(cell('Prima Anual', Math.min(pago, 37) - 1)) > Number(cell('Prima Anual', 0)));
    for (let i = pago; i < 38; i++) assert.equal(cell('Prima Anual', i), '0', `${c.name}: año ${i + 1} sin prima`);

    // Prima Total  Acumulada: suma sin redondear por paso; se congela al vencer.
    assert.equal(cell('Prima Total  Acumulada', 0), String(c.total));
    if (pago < 38) assert.equal(cell('Prima Total  Acumulada', pago), cell('Prima Total  Acumulada', pago - 1));
    assert.ok(Number(cell('Prima Total  Acumulada', 37)) > Number(cell('Prima Total  Acumulada', 0)));

    // Monto Deducible al Art. 151 (PPR): rhu(ded1 × 1.035^(n−1)) sólo hasta el pago.
    assert.equal(cell('Monto Deducible al Art. 151 (PPR)', 0), String(c.ded));
    for (let i = pago; i < 38; i++) assert.equal(cell('Monto Deducible al Art. 151 (PPR)', i), '0', `${c.name}: deducible ${i + 1} sin prima`);
    assert.ok(gen.rows.every(r => r[col['Monto Deducible al Art. 185']] === '0'), `${c.name}: Art. 185 sin asignación`);

    // PTG is constant in Cover I; Cover II adds its monthly reserve.
    assert.equal(cell('Protección Total Garantizada', 37), c.tc === 1 ? String(c.sa) : '1401464');
    assert.equal(cell('Recuperación Garantizada', 0), '0');
    assert.ok(Number(cell('Recuperación Garantizada', 37)) > 0);
    assert.ok(Number(cell('Protección Total Proyectada', 37)) > c.sa);

  }
});

test('Native zero-contribution columns satisfy invariants independently of the PDF comparison', () => {
  for (const c of CASES) {
    const gen = generateNative(snapshot(c),3.5,aniosProyeccion('con',c.plan,27,22));
    const columns = Object.fromEntries(gen.columns.map(column => [column.label,column.id]));
    for (const row of gen.rows) {
      assert.equal(row[columns['Ahorro Adicional']],'0',c.name);
      assert.equal(row[columns['Ahorro Adicional Proyectado']],'0',c.name);
      assert.match(row[columns['Recuperación Proyectada']],/^\d+$/,c.name);
    }
    assert.equal(gen.rows[0][columns['Recuperación Proyectada']],'0',c.name);
  }
});

test('Consolida uses its native format and enables PDF only for valid current data', () => {
  assert.match(view, /const CONSOLIDA_ENABLED = true/);
  assert.match(view, /mountProjections\(host\.querySelector\('#cz-con-generate'\)/);
  // El escenario propio de Consolida vive en el paso de Proyecciones.
  assert.match(projectionsSrc, /if\(product==='con'\)\{/);
  assert.match(projectionsSrc, /Escenario financiero · Consolida/);
  assert.match(projectionsSrc, /getConsolidaScenario/);
  assert.match(projectionsSrc, /onConsolidaScenarioChange/);
  assert.match(projectionsSrc, /if\(product==='con'\)delivery='tradicional';/);
  assert.doesNotMatch(consolidaFormHtml(newConsolidaDraft(),''), /Vista rápida de proyección|Tasa de inflación|Renta vitalicia con garantía/);
  assert.match(projectionsSrc, /function refreshPdfAvailability/);
  assert.match(projectionsSrc, /validateDocument\(\{snapshot:getQuote\(\)/);
  assert.match(projectionsSrc, /button\.disabled=busy\|\|Boolean\(reason\)/);
  assert.doesNotMatch(projectionsSrc, /if\(product==='con'\)throw new Error\('El PDF de Consolida se habilita/);
  // Secciones reales de Nautilus para el formato (incluye «Proyección»).
  assert.ok(FORMAT_SECTIONS.con.some(s => s.id === 44 && s.name === 'Proyección'));
  assert.equal(FORMAT_SECTIONS.con.filter(s => s.structural).length, 2);
});

test('Consolida additional-saving cells commit per year across the full retirement horizon',()=>{
  assert.match(projectionsSrc,/data-cp-saving-cell/);
  assert.match(projectionsSrc,/c\.label==='Ahorro Adicional'/);
  assert.match(projectionsSrc,/data-cp-con-saving="\$\{i\+1\}"/);
  assert.match(projectionsSrc,/event\.target\.blur\(\)/);
  assert.match(projectionsSrc,/t\.reportValidity\(\)/);
  assert.match(view,/year>65-Number\(conDraft\.edad\)/);
  assert.doesNotMatch(view,/\^ahorroAdicional_\[1-7\]/);
});

test('El último paso usa el escenario propio y el nombre del paso Solicitante',()=>{
  const draft={...newConsolidaDraft(),nombre:'Edgar',apellidos:'Reyes'};
  const form=consolidaFormHtml(draft,'');
  const review=consolidaReviewHtml(draft);
  assert.doesNotMatch(form,/cz-con-preview|Vista rápida de proyección|data-cp-scenario/);
  assert.doesNotMatch(review,/Vista previa de proyección/);
  assert.match(view,/getClient: \(\) => form.product === 'con'/);
  assert.match(projectionsSrc,/String\(getClient\?\.\(\)\|\|''\)\.trim\(\)/);
  assert.doesNotMatch(projectionsSrc,/cp-client/);
  assert.match(projectionsSrc,/cp-con-saving/);
});
