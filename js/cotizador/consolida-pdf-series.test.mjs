import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {quote} from './engine.js';
import {generateNative, aniosProyeccion} from './projection-engine.js';
import {pendingConsolidaLabels} from './consolida-reserves.js';

// Grilla literal de los cuatro PDF de Nautilus v3.1.11.12 (edad 27, Hombre,
// No fumador, inflación 3.50%), una fila por anualidad: el cotejo es celda a
// celda durante las 38 anualidades, no sólo en la primera fila.
const serie = JSON.parse(readFileSync(new URL('./consolida-pdf-series.json', import.meta.url), 'utf8'));

for (const caso of serie.cases) {
  test(`Consolida reproduce las 38 anualidades del PDF ${caso.name}`, () => {
    const quoteInput = {product: 'con', edad: 27, genero: 1, habito: 'no_fumador',
      plan: caso.plan, plazo: 22, sa: caso.sa, tc: caso.tc,
      seleccion: caso.plan === 1 ? [1, 8, 2] : [1, 8, 2, 7], art151:100,art185:0,art93:0};
    const result = quote(quoteInput);
    assert.equal(result.ok, true, `${caso.name}: ${JSON.stringify(result.errors)}`);
    assert.equal(result.totalAnual, caso.total, `${caso.name}: aportación anual`);

    const gen = generateNative({input: {...quoteInput, inflacion: 3.5}, result}, 3.5,
      aniosProyeccion('con', caso.plan, 27, 22));
    assert.equal(gen.rows.length, caso.rows.length, `${caso.name}: anualidades`);
    const col = Object.fromEntries(gen.columns.map(c => [c.label, c.id]));
    const cell = (label, i) => gen.rows[i][col[label]];

    for (let i = 0; i < caso.rows.length; i++) {
      const [anio, edad, prima, pta, ptg, ptp, ded151, rg] = caso.rows[i];
      const año = i + 1;
      assert.equal(Number(cell('Año', i)), anio, `${caso.name}: año ${año}`);
      assert.equal(Number(cell('Edad', i)), edad, `${caso.name}: edad en año ${año}`);
      // Prima Anual y Deducible 151: rhu(base × 1.035^(n−1)) sólo hasta el pago.
      assert.equal(Number(cell('Prima Anual', i)), prima, `${caso.name}: prima año ${año}`);
      assert.equal(Number(cell('Monto Deducible al Art. 151 (PPR)', i)), ded151, `${caso.name}: deducible 151 año ${año}`);
      assert.equal(Number(cell('Monto Deducible al Art. 185', i)), 0, `${caso.name}: deducible 185 año ${año}`);
      // Aportación Total Acumulada: suma sin redondear por paso, congela al vencer.
      assert.equal(Number(cell('Prima Total  Acumulada', i)), pta, `${caso.name}: aportación acumulada año ${año}`);
      // Both cover types include the full monthly reserve and its rescue charge.
      assert.equal(Number(cell('Protección Total Garantizada', i)), ptg, `${caso.name}: PTG año ${año}`);
      assert.equal(Number(cell('Protección Total Proyectada', i)), ptp, `${caso.name}: PTP año ${año}`);
      assert.equal(Number(cell('Recuperación Garantizada', i)), rg, `${caso.name}: RG año ${año}`);
    }
  });
}

test('Zero-contribution native invariants hold for all seven reference scenarios', () => {
  // These three columns are not printed in the PDFs: this is not a PDF comparison.
  const art185 = JSON.parse(readFileSync(new URL('./consolida-art185-series.json',import.meta.url),'utf8'));
  const cases = [
    ...serie.cases.map(c => ({...c,age:27,
      selection:c.plan === 1 ? [1,8,2] : [1,8,2,7],art151:100,art185:0,art93:0})),
    ...art185.cases.map(c => ({...c,name:c.file,...art185.source.fiscalAllocation})),
  ];
  assert.equal(cases.length,7);
  for (const c of cases) {
    const input = {product:'con',edad:c.age,genero:1,habito:'no_fumador',
      plan:c.plan,plazo:22,sa:c.sa,tc:c.tc,seleccion:c.selection,
      art93:c.art93,art151:c.art151,art185:c.art185};
    const result = quote(input);
    assert.equal(result.ok,true,`${c.name}: ${JSON.stringify(result.errors)}`);
    const table = generateNative({input,result},3.5,aniosProyeccion('con',c.plan,c.age,22));
    assert.equal(table.columns.length,12,c.name);
    assert.equal(table.rows.length,65-c.age,c.name);
    assert.deepEqual([...pendingConsolidaLabels(table)],[],c.name);
    const columns = Object.fromEntries(table.columns.map(column => [column.label,column.id]));
    for (const [i,row] of table.rows.entries()) {
      for (const column of table.columns) {
        assert.match(row[column.id],/^-?\d+$/,`${c.name}: year ${i+1}, ${column.label}`);
      }
      assert.equal(row[columns['Ahorro Adicional']],'0',`${c.name}: year ${i+1}, contribution`);
      assert.equal(row[columns['Ahorro Adicional Proyectado']],'0',`${c.name}: year ${i+1}, projected saving`);
      assert.match(row[columns['Recuperación Proyectada']],/^\d+$/,`${c.name}: year ${i+1}, projected recovery`);
    }
    assert.equal(table.rows[0][columns['Recuperación Proyectada']],'0',`${c.name}: first-year projected recovery`);
  }
});

test('La serie de PDF cubre las cuatro combinaciones homologadas', () => {
  assert.equal(serie.cases.length, 4);
  assert.deepEqual(serie.cases.map(c => c.name),
    ['Regulares 400k Cob I', 'VPL10 400k Cob I', 'VPL10 700k Cob I', 'VPL10 700k Cob II']);
  for (const caso of serie.cases) assert.equal(caso.rows.length, 38, caso.name);
  assert.match(serie.source, /Nautilus v3\.1\.11\.12/);
});
