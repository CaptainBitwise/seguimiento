import assert from 'node:assert/strict';
import test from 'node:test';
import {quote, cuota, MIN_SUM_INSURED} from './engine.js';

test('Consolida generic coverage rates fill missing keys without replacing VPL10-specific rates', () => {
  const input = {product:'con',edad:25,genero:1,habito:'no_fumador',plan:1,
    plazo:22,sa:400000,tc:2,seleccion:[1,8,2,7]};
  const regular = quote(input);
  assert.equal(regular.ok,true,JSON.stringify(regular.errors));
  assert.equal(cuota('con',7,25,1,1,22,2,2),12000);
  assert.equal(cuota('con',3,25,1,1,22,2,2),25000);
  assert.equal(regular.rows.find(row => row.id === 7)?.prima,480);
  assert.equal(regular.totalAnual,9796);

  const vpl = quote({...input,edad:27,plan:4,tc:1});
  assert.equal(vpl.ok,true,JSON.stringify(vpl.errors));
  assert.equal(cuota('con',7,27,4,1,22,2,1),38300);
  assert.equal(vpl.rows.find(row => row.id === 7)?.prima,1532);
  assert.equal(vpl.totalAnual,23328);
});

// Tres cotizaciones reales de Nautilus v3.1.11.12 (misma versión del snapshot)
// extraídas de los PDF de GNP: edad 27, Hombre, No fumador, plan 4 (VPL 10).
const FIXTURES = [
  {name: '400k Cob I', sa: 400000, tc: 1, esp: {1: 19272, 8: 264, 2: 2260, 7: 1532}, total: 23328, ded: 15104},
  {name: '700k Cob I', sa: 700000, tc: 1, esp: {1: 31626, 8: 462, 2: 3955, 7: 2681}, total: 38724, ded: 26432},
  {name: '700k Cob II', sa: 700000, tc: 2, esp: {1: 34475, 8: 504, 2: 3955, 7: 2681}, total: 41615, ded: 27944},
];

for (const f of FIXTURES) {
  const r = quote({product: 'con', edad: 27, genero: 1, habito: 'no_fumador', plan: 4, plazo: 22, sa: f.sa, tc: f.tc, seleccion: [1, 8, 2, 7]});
  assert.equal(r.ok, true, `${f.name}: quote debe ser ok — ${JSON.stringify(r.errors)}`);
  for (const [id, prima] of Object.entries(f.esp)) {
    const row = r.coverages.find(c => c.id === Number(id));
    assert.ok(row, `${f.name}: falta cob ${id}`);
    assert.equal(row.prima, Number(prima), `${f.name}: cob ${id} = ${row.prima}, esperado ${prima}`);
  }
  assert.equal(r.totalAnual, f.total, `${f.name}: total ${r.totalAnual} vs ${f.total}`);
  // Deducible Art.151 = prima plana de la cobertura 14 (Supervivencia)
  const ded = cuota('con', 14, 27, 4, 1, 22, 2, f.tc);
  assert.equal(Math.floor(ded * f.sa / 10000000 + 0.5), f.ded, `${f.name}: deducible`);
  console.log(`  ${f.name}: total ${r.totalAnual} ✓  deducible ${f.ded} ✓`);
}

assert.equal(MIN_SUM_INSURED.con, 400000);

// Rangos reales del catálogo: RestriccionEdad filtrada por IdEnfoque=1.
const rango = quote({product: 'con', edad: 70, genero: 1, plan: 4, plazo: 22, sa: 400000, tc: 1});
assert.equal(rango.ok, false, 'edad 70 fuera de rango');
console.log('  edad fuera de rango →', rango.errors[0].message);

// ── Tabla anual de Consolida contra los datos verificados de Nautilus ───
const {newConsolidaDraft, consolidaQuote, consolidaReviewHtml} = await import('./consolida-ui.js');
const {generateNative, aniosProyeccion} = await import('./projection-engine.js');
const draft = {...newConsolidaDraft(), edad: '27', genero: '1', habito: 'no_fumador',
  pago: '4', cobertura: 'I', sa: '400000', inflacion: '3.50',
  coberturas: ['fallecimiento', 'bit', 'ise', 'ima']};   // las del PDF de referencia
const result = consolidaQuote(draft);
assert.equal(result.ok, true, `quote del borrador: ${JSON.stringify(result.errors)}`);
assert.equal(result.totalAnual, 23328, 'aportación total = prima anual año 1');
const proyeccion=generateNative({input:{product:'con',edad:27,genero:1,habito:'no_fumador',plan:4,plazo:22,sa:400000,tc:1},result},3.5,aniosProyeccion('con',4,27,22));
const columns=Object.fromEntries(proyeccion.columns.map(col=>[col.label,col.id]));
const actual=proyeccion.rows.slice(0,7).map(row=>[
  row[columns['Año']],row[columns['Edad']],
  row[columns['Prima Anual']],row[columns['Prima Total  Acumulada']],
  row[columns['Protección Total Garantizada']],row[columns['Recuperación Garantizada']]
]);
const expected=[
  ['1','27','23328','23328','400000','0'],
  ['2','28','24144','47472','400000','1674'],
  ['3','29','24990','72462','400000','14058'],
  ['4','30','25864','98326','400000','26289'],
  ['5','31','26769','125096','400000','42839'],
  ['6','32','27706','152802','400000','58560'],
  ['7','33','28676','181478','400000','74177'],
];
assert.deepEqual(actual,expected,'7 anualidades verificadas, sin inventar recuperación');
assert.doesNotMatch(consolidaReviewHtml(draft,result),/Vista previa de proyección/);
console.log('  Consolida 7 anualidades y 3 primas verificadas ✓');
console.log('consolida engine fixtures: OK');
